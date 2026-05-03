import Link from "next/link";
import Image from "next/image";
import { formatEventTime } from "@/lib/time";

export interface EventCardData {
  id: string;
  title: string;
  startsAt: string;
  imageUrl?: string | null;
  isFree?: boolean | null;
  priceMin?: number | null;
  priceMax?: number | null;
  venue: {
    name: string;
    neighborhood?: string | null;
  };
  categories: Array<{ slug: string; label: string }>;
  tags?: Array<{ slug: string; label: string }>;
}

function priceLabel(e: EventCardData): string | null {
  if (e.isFree) return "Free";
  if (e.priceMin == null && e.priceMax == null) return null;
  if (e.priceMin === e.priceMax) return `$${Math.round(e.priceMin ?? 0)}`;
  if (e.priceMin != null && e.priceMax != null)
    return `$${Math.round(e.priceMin)}–$${Math.round(e.priceMax)}`;
  if (e.priceMin != null) return `From $${Math.round(e.priceMin)}`;
  return null;
}

export function EventCard({ event }: { event: EventCardData }) {
  const price = priceLabel(event);
  return (
    <Link
      href={`/event/${event.id}`}
      className="group block overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] transition hover:border-[var(--color-accent)]"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--color-surface-2)]">
        {event.imageUrl ? (
          <Image
            src={event.imageUrl}
            alt=""
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[var(--color-text-dim)]">
            <span className="text-2xl">{event.venue.name.slice(0, 1)}</span>
          </div>
        )}
        {price && (
          <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-1 text-xs font-medium backdrop-blur">
            {price}
          </span>
        )}
      </div>
      <div className="p-4">
        <div className="text-xs uppercase tracking-wider text-[var(--color-text-dim)]">
          {formatEventTime(new Date(event.startsAt))}
        </div>
        <h3 className="mt-1 line-clamp-2 text-base font-semibold leading-snug">
          {event.title}
        </h3>
        <div className="mt-2 text-sm text-[var(--color-text-dim)]">
          {event.venue.name}
          {event.venue.neighborhood && (
            <span className="opacity-70"> · {event.venue.neighborhood}</span>
          )}
        </div>
        {event.categories.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {event.categories.slice(0, 3).map((c) => (
              <span
                key={c.slug}
                className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-xs text-[var(--color-text-dim)]"
              >
                {c.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}
