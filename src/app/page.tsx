import type { Borough } from "@prisma/client";
import { FilterBar } from "@/components/FilterBar";
import { EventCard, type EventCardData } from "@/components/EventCard";
import { listEvents } from "@/lib/events";
import { chipRange, type DateChip } from "@/lib/time";

export const dynamic = "force-dynamic";

const VALID_BOROUGHS: Borough[] = [
  "manhattan",
  "brooklyn",
  "queens",
  "bronx",
  "staten_island",
];

interface SearchParams {
  date?: string;
  categories?: string;
  tags?: string;
  boroughs?: string;
  freeOnly?: string;
  cursor?: string;
  q?: string;
}

function csvList(s: string | undefined): string[] | undefined {
  if (!s) return undefined;
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const date = (sp.date as DateChip | undefined) ?? "tonight";
  const range = chipRange(date);

  const result = await listEvents({
    from: range.from,
    to: range.to,
    categories: csvList(sp.categories),
    tags: csvList(sp.tags),
    boroughs: csvList(sp.boroughs)?.filter((b): b is Borough =>
      VALID_BOROUGHS.includes(b as Borough),
    ),
    freeOnly: sp.freeOnly === "true",
    q: sp.q,
    cursor: sp.cursor,
    limit: 36,
  });

  const events: EventCardData[] = result.events.map((e) => ({
    id: e.id,
    title: e.title,
    startsAt: e.startsAt.toISOString(),
    imageUrl: e.imageUrl,
    isFree: e.isFree,
    priceMin: e.priceMin,
    priceMax: e.priceMax,
    venue: { name: e.venue.name, neighborhood: e.venue.neighborhood },
    categories: e.categories.map((c) => c.category),
    tags: e.tags.map((t) => t.tag),
  }));

  return (
    <div className="min-h-screen">
      <FilterBar />
      <section className="mx-auto max-w-6xl px-4 py-6">
        {events.length === 0 ? (
          <EmptyState date={date} />
        ) : (
          <>
            <p className="mb-4 text-sm text-[var(--color-text-dim)]">
              Showing {events.length} event{events.length === 1 ? "" : "s"}
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
            {result.nextCursor && (
              <NextPageLink cursor={result.nextCursor} sp={sp} />
            )}
          </>
        )}
      </section>
    </div>
  );
}

function EmptyState({ date }: { date: DateChip }) {
  const labels: Record<DateChip, string> = {
    tonight: "tonight",
    tomorrow: "tomorrow",
    this_weekend: "this weekend",
    next_7_days: "in the next 7 days",
  };
  return (
    <div className="py-24 text-center">
      <p className="text-lg text-[var(--color-text-dim)]">
        Nothing matches your filters {labels[date]}.
      </p>
      <p className="mt-2 text-sm text-[var(--color-text-dim)]">
        Try clearing categories or expanding the date range.
      </p>
    </div>
  );
}

function NextPageLink({
  cursor,
  sp,
}: {
  cursor: string;
  sp: SearchParams;
}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (v != null) params.set(k, String(v));
  }
  params.set("cursor", cursor);
  return (
    <div className="mt-8 text-center">
      <a
        href={`/?${params.toString()}`}
        className="inline-block rounded-full border border-[var(--color-border)] px-6 py-2 text-sm hover:border-[var(--color-accent)] hover:text-[var(--color-accent-dim)]"
      >
        Show more
      </a>
    </div>
  );
}
