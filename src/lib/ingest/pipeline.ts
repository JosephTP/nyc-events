import type { Source, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { canonicalKey } from "@/lib/canonical";
import { resolveVenue } from "@/lib/normalize/venue";
import type { RawEvent, SourceConnector } from "@/lib/sources/types";
import { ALL_SOURCES, SOURCE_PRIORITY, activeSources } from "@/lib/sources";
import { enrichEvents } from "@/lib/enrich/llm";

interface RunSummary {
  source: Source;
  raw: number;
  newEvents: number;
  updatedEvents: number;
  errors: string[];
}

interface PipelineOptions {
  // Restrict the run to a single source (debug). Defaults to all active.
  only?: Source[];
  // Forwarded to each connector — defaults to "now" through `INGEST_HORIZON_DAYS`.
  from?: Date;
  to?: Date;
  // Cap per-source for dev. 0 = no cap.
  maxEventsPerSource?: number;
  // Whether to run the LLM enrichment pass at the end. Default: true unless
  // SKIP_LLM_ENRICH=true.
  enrich?: boolean;
}

function priorityOf(source: Source): number {
  const idx = SOURCE_PRIORITY.indexOf(source as (typeof SOURCE_PRIORITY)[number]);
  return idx === -1 ? -1 : idx;
}

function pickHorizon(): { from: Date; to: Date } {
  const now = new Date();
  const days = Number(process.env.INGEST_HORIZON_DAYS) || 90;
  const to = new Date(now);
  to.setDate(to.getDate() + days);
  return { from: now, to };
}

// Process a single RawEvent: resolve its venue, compute canonical key, then
// upsert the canonical Event and add (or refresh) the EventSource row.
async function ingestOne(raw: RawEvent): Promise<{ created: boolean; updated: boolean }> {
  const venue = await resolveVenue(raw.venue);
  const ck = canonicalKey({
    venueId: venue.id,
    startsAt: raw.startsAt,
    title: raw.title,
  });

  const existing = await prisma.event.findUnique({
    where: { canonicalKey: ck },
    select: { id: true, primarySource: true },
  });

  const incomingPriority = priorityOf(raw.source);
  const currentPriority = existing?.primarySource ? priorityOf(existing.primarySource) : -1;
  const wins = incomingPriority > currentPriority;

  // Build the canonical-field overrides only when this source outranks the
  // current owner. Fallback fields (priceMin/Max, ticketUrl) are merged in
  // a "best non-null" way regardless of priority.
  const canonicalOverrides: Prisma.EventUpdateInput = wins
    ? {
        title: raw.title,
        descriptionRaw: raw.description ?? undefined,
        imageUrl: raw.imageUrl ?? undefined,
        primarySource: raw.source,
      }
    : {};

  const event = await prisma.event.upsert({
    where: { canonicalKey: ck },
    create: {
      canonicalKey: ck,
      title: raw.title,
      descriptionRaw: raw.description,
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
      allDay: raw.allDay ?? false,
      imageUrl: raw.imageUrl,
      ticketUrl: raw.ticketUrl,
      priceMin: raw.priceMin,
      priceMax: raw.priceMax,
      isFree: raw.isFree ?? false,
      primarySource: raw.source,
      venueId: venue.id,
    },
    update: {
      ...canonicalOverrides,
      // Always-merged fields
      ticketUrl: raw.ticketUrl ?? undefined,
      priceMin: raw.priceMin ?? undefined,
      priceMax: raw.priceMax ?? undefined,
      isFree: raw.isFree ?? undefined,
      endsAt: raw.endsAt ?? undefined,
      lastSeenAt: new Date(),
      status: "active",
    },
  });

  // Upsert EventSource (one row per (source, sourceEventId)).
  await prisma.eventSource.upsert({
    where: {
      source_sourceEventId: {
        source: raw.source,
        sourceEventId: raw.sourceEventId,
      },
    },
    create: {
      eventId: event.id,
      source: raw.source,
      sourceEventId: raw.sourceEventId,
      sourceUrl: raw.sourceUrl,
      rawPayload: raw.rawPayload as Prisma.InputJsonValue,
    },
    update: {
      eventId: event.id,
      sourceUrl: raw.sourceUrl,
      rawPayload: raw.rawPayload as Prisma.InputJsonValue,
      lastFetchedAt: new Date(),
    },
  });

  // Apply category hints from the source if any aren't already attached.
  if (raw.categorySlugs?.length) {
    for (const slug of raw.categorySlugs) {
      const cat = await prisma.category.findUnique({ where: { slug } });
      if (!cat) continue;
      await prisma.categoryOnEvent.upsert({
        where: { eventId_categoryId: { eventId: event.id, categoryId: cat.id } },
        create: { eventId: event.id, categoryId: cat.id },
        update: {},
      });
    }
  }

  return { created: !existing, updated: !!existing };
}

async function runSource(
  connector: SourceConnector,
  opts: { from: Date; to: Date; maxEvents: number },
): Promise<RunSummary> {
  const summary: RunSummary = {
    source: connector.id,
    raw: 0,
    newEvents: 0,
    updatedEvents: 0,
    errors: [],
  };
  const run = await prisma.ingestionRun.create({
    data: { source: connector.id },
  });

  console.log(`\n--- ${connector.label} (${connector.id}) ---`);
  let raws: RawEvent[] = [];
  try {
    raws = await connector.fetchEvents({
      from: opts.from,
      to: opts.to,
      maxEvents: opts.maxEvents,
    });
    summary.raw = raws.length;
    console.log(`  fetched ${raws.length} raw events`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    summary.errors.push(`fetch: ${msg}`);
    console.error(`  fetch error: ${msg}`);
    await prisma.ingestionRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), errorMessage: msg, rawCount: 0 },
    });
    return summary;
  }

  for (const raw of raws) {
    try {
      const r = await ingestOne(raw);
      if (r.created) summary.newEvents += 1;
      else if (r.updated) summary.updatedEvents += 1;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      summary.errors.push(`ingest "${raw.title}": ${msg}`);
      // Continue on individual failures rather than abandoning the source.
      console.warn(`  ingest "${raw.title}" failed: ${msg}`);
    }
  }

  console.log(
    `  ingested: ${summary.newEvents} new, ${summary.updatedEvents} updated, ${summary.errors.length} errors`,
  );

  await prisma.ingestionRun.update({
    where: { id: run.id },
    data: {
      finishedAt: new Date(),
      rawCount: summary.raw,
      newEvents: summary.newEvents,
      updatedEvents: summary.updatedEvents,
      errorMessage: summary.errors.length ? summary.errors.slice(0, 5).join("\n") : null,
    },
  });

  return summary;
}

// Mark events not seen by any source for >2 ingestion runs (~12h) as inactive.
// We compute the cutoff as: max(lastSeenAt) - some buffer. Concretely we use
// "any event whose lastSeenAt is older than 18h is considered stale". That
// gives a 6h cron run a 3-run grace window.
async function markStaleInactive(): Promise<number> {
  const cutoff = new Date(Date.now() - 18 * 60 * 60 * 1000);
  const result = await prisma.event.updateMany({
    where: {
      lastSeenAt: { lt: cutoff },
      status: "active",
      // Only stale FUTURE events. Past events naturally fall off the UI.
      startsAt: { gt: new Date() },
    },
    data: { status: "inactive" },
  });
  return result.count;
}

export async function runPipeline(opts: PipelineOptions = {}): Promise<RunSummary[]> {
  const { from, to } = opts.from && opts.to ? { from: opts.from, to: opts.to } : pickHorizon();
  const sources = opts.only?.length
    ? ALL_SOURCES.filter((s) => opts.only!.includes(s.id))
    : activeSources();

  console.log(
    `\n=== Ingest pipeline ===\nrange: ${from.toISOString()} → ${to.toISOString()}\nsources: ${sources.map((s) => s.id).join(", ") || "(none)"}\n`,
  );

  const summaries: RunSummary[] = [];
  for (const s of sources) {
    const summary = await runSource(s, {
      from,
      to,
      maxEvents: opts.maxEventsPerSource ?? 0,
    });
    summaries.push(summary);
  }

  const stale = await markStaleInactive();
  console.log(`\nmarked ${stale} stale events inactive`);

  const enrichEnabled =
    opts.enrich ?? (process.env.SKIP_LLM_ENRICH !== "true" && !!process.env.OPENAI_API_KEY);
  if (enrichEnabled) {
    const enriched = await enrichEvents();
    console.log(`enriched ${enriched} events with LLM categories/tags`);
  } else {
    console.log("LLM enrichment skipped");
  }

  return summaries;
}
