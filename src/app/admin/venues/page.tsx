import prisma from "@/lib/prisma";
import { VenueMergeClient } from "./VenueMergeClient";

export const dynamic = "force-dynamic";

export default async function AdminVenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;

  // Pull suspected duplicates: venues that share a normalized name.
  const grouped = await prisma.venue.groupBy({
    by: ["normalizedName"],
    _count: { _all: true },
    having: { normalizedName: { _count: { gt: 1 } } },
    orderBy: { _count: { normalizedName: "desc" } },
    take: 50,
  });

  const dupNames = grouped.map((g) => g.normalizedName);
  const dupVenues = await prisma.venue.findMany({
    where: { normalizedName: { in: dupNames } },
    include: { _count: { select: { events: true } } },
    orderBy: [{ normalizedName: "asc" }, { name: "asc" }],
  });

  const matches = q
    ? await prisma.venue.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { normalizedName: { contains: q.toLowerCase(), mode: "insensitive" } },
            { aliases: { has: q } },
          ],
        },
        include: { _count: { select: { events: true } } },
        take: 25,
      })
    : [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold">Venue merge</h1>
      <p className="mt-1 text-sm text-[var(--color-text-dim)]">
        Pick a canonical venue, then add duplicates. Their events will be
        re-pointed to the canonical row and the duplicates deleted.
      </p>

      <form className="mt-6">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search venues by name…"
          className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
        />
      </form>

      <VenueMergeClient
        suspectedDuplicates={dupVenues.map(serialize)}
        searchResults={matches.map(serialize)}
      />
    </div>
  );
}

function serialize(v: {
  id: string;
  name: string;
  normalizedName: string;
  neighborhood: string | null;
  borough: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  _count: { events: number };
}) {
  return {
    id: v.id,
    name: v.name,
    normalizedName: v.normalizedName,
    neighborhood: v.neighborhood,
    borough: v.borough,
    lat: v.lat,
    lng: v.lng,
    address: v.address,
    eventCount: v._count.events,
  };
}
