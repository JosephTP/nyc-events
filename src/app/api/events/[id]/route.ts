import { NextRequest, NextResponse } from "next/server";
import { getEvent } from "@/lib/events";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const ev = await getEvent(id);
  if (!ev) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({
    id: ev.id,
    title: ev.title,
    description: ev.descriptionClean ?? ev.descriptionRaw,
    startsAt: ev.startsAt.toISOString(),
    endsAt: ev.endsAt?.toISOString() ?? null,
    imageUrl: ev.imageUrl,
    ticketUrl: ev.ticketUrl,
    priceMin: ev.priceMin,
    priceMax: ev.priceMax,
    isFree: ev.isFree,
    venue: ev.venue,
    sources: ev.sources.map((s) => ({
      source: s.source,
      sourceUrl: s.sourceUrl,
      lastFetchedAt: s.lastFetchedAt.toISOString(),
    })),
    categories: ev.categories.map((c) => c.category),
    tags: ev.tags.map((t) => t.tag),
  });
}
