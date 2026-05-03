import { NextRequest, NextResponse } from "next/server";
import type { Borough } from "@prisma/client";
import { listEvents } from "@/lib/events";

const VALID_BOROUGHS: Borough[] = [
  "manhattan",
  "brooklyn",
  "queens",
  "bronx",
  "staten_island",
  "unknown",
];

function parseDate(s: string | null): Date | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function parseList(s: string | null): string[] | undefined {
  if (!s) return undefined;
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

function parseBoroughs(s: string | null): Borough[] | undefined {
  const list = parseList(s);
  if (!list) return undefined;
  const valid = list.filter((b): b is Borough => VALID_BOROUGHS.includes(b as Borough));
  return valid.length ? valid : undefined;
}

function parseBbox(s: string | null) {
  if (!s) return undefined;
  const parts = s.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return undefined;
  const [minLng, minLat, maxLng, maxLat] = parts;
  return { minLng, minLat, maxLng, maxLat };
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const result = await listEvents({
    from: parseDate(sp.get("from")),
    to: parseDate(sp.get("to")),
    categories: parseList(sp.get("categories")),
    tags: parseList(sp.get("tags")),
    neighborhoods: parseList(sp.get("neighborhoods")),
    boroughs: parseBoroughs(sp.get("boroughs")),
    priceMax: sp.get("priceMax") ? Number(sp.get("priceMax")) : undefined,
    freeOnly: sp.get("freeOnly") === "true",
    q: sp.get("q") ?? undefined,
    bbox: parseBbox(sp.get("bbox")),
    limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
    cursor: sp.get("cursor") ?? undefined,
  });

  // Serialize the relation rows down to flat slugs for the client.
  const events = result.events.map((e) => ({
    id: e.id,
    title: e.title,
    description: e.descriptionClean ?? e.descriptionRaw,
    startsAt: e.startsAt.toISOString(),
    endsAt: e.endsAt?.toISOString() ?? null,
    imageUrl: e.imageUrl,
    ticketUrl: e.ticketUrl,
    priceMin: e.priceMin,
    priceMax: e.priceMax,
    isFree: e.isFree,
    venue: e.venue,
    categories: e.categories.map((c) => c.category),
    tags: e.tags.map((t) => t.tag),
  }));

  return NextResponse.json({ events, nextCursor: result.nextCursor });
}
