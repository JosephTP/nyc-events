import OpenAI from "openai";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { CATEGORY_SLUGS, VIBE_TAG_SLUGS } from "@/lib/categories";

// Batched LLM enrichment. We pull events that have NO category attached yet
// (i.e. the source connector didn't give us a confident hint), feed ~20 at
// a time to gpt-4o-mini, and apply the returned categories + vibe tags.
//
// We constrain the LLM to the controlled vocab in lib/categories.ts so the
// filter UI stays sensible. Anything off-vocab is dropped.

const MODEL = process.env.OPENAI_ENRICH_MODEL || "gpt-4o-mini";
const BATCH_SIZE = 20;
const MAX_BATCHES_PER_RUN = 50; // 50 * 20 = 1000 events / run cap

const ItemSchema = z.object({
  id: z.string(),
  categories: z.array(z.enum(CATEGORY_SLUGS as [string, ...string[]])).max(3),
  tags: z.array(z.enum(VIBE_TAG_SLUGS as [string, ...string[]])).max(5),
});
const ResponseSchema = z.object({
  results: z.array(ItemSchema),
});

type EnrichInputEvent = {
  id: string;
  title: string;
  description: string | null;
  venueName: string;
};

function buildPrompt(events: EnrichInputEvent[]): string {
  const items = events
    .map(
      (e) =>
        `- id: ${e.id}\n  title: ${e.title}\n  venue: ${e.venueName}\n  description: ${(e.description ?? "").slice(0, 280)}`,
    )
    .join("\n");

  return `You are a concise NYC events classifier. For each event below, pick:
- 1-3 category slugs from this exact set: ${CATEGORY_SLUGS.join(", ")}
- 0-5 vibe tag slugs from this exact set: ${VIBE_TAG_SLUGS.join(", ")}

Only use slugs from the allowed sets. Do not invent new ones. If unsure, prefer fewer tags. Return strict JSON: { "results": [{ "id", "categories", "tags" }] }.

Events:
${items}`;
}

async function enrichBatch(
  client: OpenAI,
  events: EnrichInputEvent[],
): Promise<Map<string, { categories: string[]; tags: string[] }>> {
  const completion = await client.chat.completions.create({
    model: MODEL,
    response_format: { type: "json_object" },
    temperature: 0.1,
    messages: [
      {
        role: "system",
        content:
          "You return strict JSON only. No prose, no code fences. You only use slugs from the allowed sets I give you.",
      },
      { role: "user", content: buildPrompt(events) },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn("[enrich] LLM returned non-JSON, skipping batch");
    return new Map();
  }

  const validated = ResponseSchema.safeParse(parsed);
  if (!validated.success) {
    console.warn("[enrich] LLM response failed schema validation:", validated.error.message);
    return new Map();
  }

  const out = new Map<string, { categories: string[]; tags: string[] }>();
  for (const r of validated.data.results) {
    out.set(r.id, { categories: r.categories, tags: r.tags });
  }
  return out;
}

async function applyEnrichment(
  eventId: string,
  categories: string[],
  tags: string[],
): Promise<void> {
  for (const slug of categories) {
    const cat = await prisma.category.findUnique({ where: { slug } });
    if (!cat) continue;
    await prisma.categoryOnEvent.upsert({
      where: { eventId_categoryId: { eventId, categoryId: cat.id } },
      create: { eventId, categoryId: cat.id },
      update: {},
    });
  }
  for (const slug of tags) {
    const tag = await prisma.tag.findUnique({ where: { slug } });
    if (!tag) continue;
    await prisma.tagOnEvent.upsert({
      where: { eventId_tagId: { eventId, tagId: tag.id } },
      create: { eventId, tagId: tag.id },
      update: {},
    });
  }
}

// Main entry point. Returns the count of events enriched. Skips entirely if
// OPENAI_API_KEY isn't set.
export async function enrichEvents(): Promise<number> {
  if (!process.env.OPENAI_API_KEY) {
    console.warn("[enrich] OPENAI_API_KEY not set — skipping LLM enrichment");
    return 0;
  }
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  // Pull future events that have no category attached yet. Joining through
  // the relation is the cheapest signal that we haven't enriched them.
  const candidates = await prisma.event.findMany({
    where: {
      status: "active",
      startsAt: { gt: new Date() },
      categories: { none: {} },
    },
    take: BATCH_SIZE * MAX_BATCHES_PER_RUN,
    orderBy: { lastSeenAt: "desc" },
    include: { venue: { select: { name: true } } },
  });
  if (!candidates.length) return 0;

  console.log(`[enrich] processing ${candidates.length} candidates in batches of ${BATCH_SIZE}`);

  let enriched = 0;
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE).map((e) => ({
      id: e.id,
      title: e.title,
      description: e.descriptionRaw,
      venueName: e.venue.name,
    }));

    let results: Map<string, { categories: string[]; tags: string[] }>;
    try {
      results = await enrichBatch(client, batch);
    } catch (e) {
      console.warn(`[enrich] batch ${i / BATCH_SIZE} failed:`, e);
      continue;
    }

    for (const e of batch) {
      const r = results.get(e.id);
      if (!r) continue;
      await applyEnrichment(e.id, r.categories, r.tags);
      enriched += 1;
    }
  }

  return enriched;
}
