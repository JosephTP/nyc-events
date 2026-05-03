import type { Borough, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

export interface ListEventsParams {
  from?: Date;
  to?: Date;
  categories?: string[]; // category slugs
  tags?: string[]; // vibe tag slugs
  neighborhoods?: string[]; // free-form neighborhood strings
  boroughs?: Borough[];
  priceMax?: number;
  freeOnly?: boolean;
  q?: string; // free-text search on title/description
  bbox?: { minLng: number; minLat: number; maxLng: number; maxLat: number };
  limit?: number;
  // Cursor: opaque base64 of "${startsAt.iso}|${id}". The list is ordered by
  // (startsAt asc, id asc) so this gives a stable forward cursor.
  cursor?: string;
}

export interface ListEventsResult {
  events: Awaited<ReturnType<typeof fetchEvents>>;
  nextCursor?: string;
}

function decodeCursor(c?: string): { startsAt: Date; id: string } | undefined {
  if (!c) return undefined;
  try {
    const raw = Buffer.from(c, "base64url").toString("utf8");
    const [iso, id] = raw.split("|");
    if (!iso || !id) return undefined;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return undefined;
    return { startsAt: d, id };
  } catch {
    return undefined;
  }
}

function encodeCursor(startsAt: Date, id: string): string {
  return Buffer.from(`${startsAt.toISOString()}|${id}`).toString("base64url");
}

async function fetchEvents(where: Prisma.EventWhereInput, limit: number) {
  return prisma.event.findMany({
    where,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: limit + 1,
    include: {
      venue: {
        select: {
          id: true,
          name: true,
          neighborhood: true,
          borough: true,
          lat: true,
          lng: true,
        },
      },
      categories: {
        select: { category: { select: { slug: true, label: true } } },
      },
      tags: {
        select: { tag: { select: { slug: true, label: true } } },
      },
    },
  });
}

export async function listEvents(params: ListEventsParams): Promise<ListEventsResult> {
  const limit = Math.min(Math.max(params.limit ?? 24, 1), 100);
  const cursor = decodeCursor(params.cursor);

  const where: Prisma.EventWhereInput = {
    status: "active",
    startsAt: {
      ...(params.from ? { gte: params.from } : { gte: new Date() }),
      ...(params.to ? { lte: params.to } : {}),
    },
  };

  if (cursor) {
    where.OR = [
      { startsAt: { gt: cursor.startsAt } },
      { AND: [{ startsAt: cursor.startsAt }, { id: { gt: cursor.id } }] },
    ];
  }

  if (params.categories?.length) {
    where.categories = {
      some: { category: { slug: { in: params.categories } } },
    };
  }
  if (params.tags?.length) {
    where.tags = { some: { tag: { slug: { in: params.tags } } } };
  }
  if (params.boroughs?.length) {
    where.venue = { ...(where.venue as object), borough: { in: params.boroughs } };
  }
  if (params.neighborhoods?.length) {
    where.venue = {
      ...(where.venue as object),
      neighborhood: { in: params.neighborhoods },
    };
  }
  if (params.freeOnly) {
    where.OR = [...(where.OR ?? []), { isFree: true }, { priceMax: 0 }];
  } else if (typeof params.priceMax === "number") {
    where.OR = [
      ...(where.OR ?? []),
      { priceMax: { lte: params.priceMax } },
      { priceMax: null, priceMin: { lte: params.priceMax } },
    ];
  }
  if (params.q) {
    const q = params.q.trim();
    if (q) {
      where.OR = [
        ...(where.OR ?? []),
        { title: { contains: q, mode: "insensitive" } },
        { descriptionRaw: { contains: q, mode: "insensitive" } },
      ];
    }
  }
  if (params.bbox) {
    where.venue = {
      ...(where.venue as object),
      lat: { gte: params.bbox.minLat, lte: params.bbox.maxLat },
      lng: { gte: params.bbox.minLng, lte: params.bbox.maxLng },
    };
  }

  const rows = await fetchEvents(where, limit);
  const hasMore = rows.length > limit;
  const events = hasMore ? rows.slice(0, limit) : rows;
  const last = events[events.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(last.startsAt, last.id) : undefined;
  return { events, nextCursor };
}

export type EventListItem = ListEventsResult["events"][number];

export async function getEvent(id: string) {
  return prisma.event.findUnique({
    where: { id },
    include: {
      venue: true,
      sources: {
        select: {
          id: true,
          source: true,
          sourceUrl: true,
          lastFetchedAt: true,
        },
        orderBy: { lastFetchedAt: "desc" },
      },
      categories: { select: { category: { select: { slug: true, label: true } } } },
      tags: { select: { tag: { select: { slug: true, label: true } } } },
    },
  });
}

export type EventDetail = Awaited<ReturnType<typeof getEvent>>;
