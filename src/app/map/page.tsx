// Placeholder map view — full Mapbox/Leaflet integration is V1.1. For now,
// render a static map of NYC pinned with the next 50 active events so the
// concept is visible end-to-end without pulling in a client-side map lib.

import Link from "next/link";
import Image from "next/image";
import { listEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export default async function MapPage() {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const { events } = await listEvents({ limit: 50 });
  const pins = events
    .filter((e) => e.venue.lat != null && e.venue.lng != null)
    .slice(0, 30)
    .map((e) => `pin-s+ff5a3c(${e.venue.lng},${e.venue.lat})`);

  if (!mapboxToken) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-[var(--color-text-dim)]">
        <p>Set NEXT_PUBLIC_MAPBOX_TOKEN to enable the map view.</p>
      </div>
    );
  }

  const mapUrl = `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/${pins.join(",") || "pin-s(-73.97,40.75)"}/-73.97,40.75,11,0/1200x600@2x?access_token=${mapboxToken}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
        <Image
          src={mapUrl}
          alt="Map of NYC events"
          width={1200}
          height={600}
          className="w-full"
          unoptimized
        />
      </div>
      <ul className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {events.slice(0, 30).map((e) => (
          <li key={e.id}>
            <Link
              href={`/event/${e.id}`}
              className="block rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm hover:border-[var(--color-accent)]"
            >
              <span className="font-medium">{e.title}</span>
              <span className="text-[var(--color-text-dim)]"> — {e.venue.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
