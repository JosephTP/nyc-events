import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent } from "@/lib/events";
import { formatEventDay, formatEventTime } from "@/lib/time";

export const dynamic = "force-dynamic";

const SOURCE_LABELS: Record<string, string> = {
  ticketmaster: "Ticketmaster",
  seatgeek: "SeatGeek",
  bandsintown: "Bandsintown",
  nyc_open_data: "NYC Open Data",
  eventbrite: "Eventbrite",
  jsonld_met: "MET",
  jsonld_moma: "MoMA",
  jsonld_whitney: "Whitney",
  jsonld_brooklyn_museum: "Brooklyn Museum",
  jsonld_bam: "BAM",
  jsonld_lincoln_center: "Lincoln Center",
  jsonld_webster_hall: "Webster Hall",
  jsonld_bowery_ballroom: "Bowery Ballroom",
  jsonld_other: "Other",
};

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const event = await getEvent(id);
  if (!event) notFound();

  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const venueLat = event.venue.lat;
  const venueLng = event.venue.lng;
  const showMap = mapboxToken && venueLat != null && venueLng != null;

  return (
    <article className="mx-auto max-w-4xl px-4 py-6">
      <Link
        href="/"
        className="text-sm text-[var(--color-text-dim)] hover:text-[var(--color-text)]"
      >
        ← Back to browse
      </Link>

      <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="relative aspect-[16/9] w-full bg-[var(--color-surface-2)]">
          {event.imageUrl ? (
            <Image
              src={event.imageUrl}
              alt=""
              fill
              priority
              sizes="(max-width: 768px) 100vw, 800px"
              className="object-cover"
            />
          ) : null}
        </div>

        <div className="space-y-6 p-6">
          <header>
            <div className="text-sm uppercase tracking-wider text-[var(--color-text-dim)]">
              {formatEventDay(event.startsAt)} · {formatEventTime(event.startsAt)}
            </div>
            <h1 className="mt-2 text-3xl font-bold leading-tight">{event.title}</h1>
            <div className="mt-2 text-base text-[var(--color-text-dim)]">
              {event.venue.name}
              {event.venue.neighborhood && ` · ${event.venue.neighborhood}`}
            </div>
          </header>

          <PriceLine event={event} />

          {(event.categories.length > 0 || event.tags.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {event.categories.map((c) => (
                <span
                  key={c.category.slug}
                  className="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs uppercase tracking-wider text-[var(--color-text-dim)]"
                >
                  {c.category.label}
                </span>
              ))}
              {event.tags.map((t) => (
                <span
                  key={t.tag.slug}
                  className="rounded-full border border-[var(--color-accent)]/40 px-3 py-1 text-xs text-[var(--color-accent-dim)]"
                >
                  {t.tag.label}
                </span>
              ))}
            </div>
          )}

          {event.descriptionRaw && (
            <p className="whitespace-pre-line text-base leading-relaxed text-[var(--color-text-dim)]">
              {event.descriptionRaw}
            </p>
          )}

          {event.ticketUrl && (
            <a
              href={event.ticketUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-full bg-[var(--color-accent)] px-6 py-3 font-semibold text-white transition hover:bg-[var(--color-accent-dim)]"
            >
              Get tickets →
            </a>
          )}

          {showMap && (
            <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
              <Image
                src={`https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/pin-l+ff5a3c(${venueLng},${venueLat})/${venueLng},${venueLat},14,0/640x320@2x?access_token=${mapboxToken}`}
                alt={`Map of ${event.venue.name}`}
                width={640}
                height={320}
                className="w-full"
                unoptimized
              />
            </div>
          )}

          {event.sources.length > 0 && (
            <details className="text-sm text-[var(--color-text-dim)]">
              <summary className="cursor-pointer uppercase tracking-wider">
                Sources ({event.sources.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {event.sources.map((s) => (
                  <li key={s.id}>
                    {SOURCE_LABELS[s.source] ?? s.source}
                    {s.sourceUrl && (
                      <>
                        {" — "}
                        <a
                          href={s.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-[var(--color-text)]"
                        >
                          original listing
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </article>
  );
}

function PriceLine({
  event,
}: {
  event: NonNullable<Awaited<ReturnType<typeof getEvent>>>;
}) {
  if (event.isFree) {
    return <p className="text-lg font-semibold text-emerald-400">Free</p>;
  }
  if (event.priceMin == null && event.priceMax == null) return null;
  if (event.priceMin === event.priceMax) {
    return <p className="text-lg font-semibold">${Math.round(event.priceMin ?? 0)}</p>;
  }
  if (event.priceMin != null && event.priceMax != null) {
    return (
      <p className="text-lg font-semibold">
        ${Math.round(event.priceMin)} – ${Math.round(event.priceMax)}
      </p>
    );
  }
  if (event.priceMin != null) {
    return <p className="text-lg font-semibold">From ${Math.round(event.priceMin)}</p>;
  }
  return null;
}
