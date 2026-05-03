import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// Bandsintown public API. We can fetch events at known venues via the
// `/venues/{name}/events` endpoint when the venue ID is known. For v1 we
// query a curated set of small/mid NYC music venues whose shows often miss
// Ticketmaster.
//
// Docs: https://artists.bandsintown.com/support/api
//
// Note: Bandsintown's public per-artist endpoint requires an APP_ID but is
// otherwise unauthenticated. The per-venue endpoint is less stable; if it
// returns nothing, the source quietly returns [] and the orchestrator moves
// on. We fall back to scanning a curated list of artist usernames if needed
// (out of scope for v1).

const APP_ID = process.env.BANDSINTOWN_APP_ID;

// Venue slugs as they appear in Bandsintown URLs. These are the ones most
// likely to host shows missed by Ticketmaster's NYC market feed.
const VENUE_SLUGS = [
  "bowery-ballroom-new-york",
  "music-hall-of-williamsburg-brooklyn",
  "mercury-lounge-new-york",
  "elsewhere-brooklyn",
  "baby's-all-right-brooklyn",
  "rough-trade-nyc-brooklyn",
  "le-poisson-rouge-new-york",
  "the-bowery-electric-new-york",
  "saint-vitus-bar-brooklyn",
];

interface BitEvent {
  id: string;
  url?: string;
  datetime?: string;
  description?: string;
  artist?: { name?: string; image_url?: string };
  venue?: {
    name?: string;
    location?: string;
    city?: string;
    region?: string;
    country?: string;
    latitude?: string;
    longitude?: string;
  };
  offers?: Array<{ type?: string; url?: string; status?: string }>;
}

function mapEvent(ev: BitEvent): RawEvent | null {
  if (!ev.datetime || !ev.venue?.name || !ev.artist?.name) return null;
  const startsAt = new Date(ev.datetime);
  if (Number.isNaN(startsAt.getTime())) return null;
  const ticketOffer = ev.offers?.find((o) => o.type === "Tickets");
  const lat = ev.venue.latitude ? Number(ev.venue.latitude) : undefined;
  const lng = ev.venue.longitude ? Number(ev.venue.longitude) : undefined;
  return {
    source: "bandsintown",
    sourceEventId: ev.id,
    sourceUrl: ev.url,
    title: ev.artist.name,
    description: ev.description,
    startsAt,
    imageUrl: ev.artist.image_url,
    ticketUrl: ticketOffer?.url ?? ev.url,
    venue: {
      name: ev.venue.name,
      lat,
      lng,
      address: [ev.venue.city, ev.venue.region, ev.venue.country]
        .filter(Boolean)
        .join(", "),
    },
    categorySlugs: ["concert"],
    rawPayload: ev,
  };
}

async function fetchVenue(slug: string): Promise<BitEvent[]> {
  const url = new URL(`https://rest.bandsintown.com/venues/${slug}/events`);
  url.searchParams.set("app_id", APP_ID!);
  const res = await fetch(url, { next: { revalidate: 0 } });
  if (!res.ok) {
    // Bandsintown returns 404s for stale slugs — silently skip rather than
    // failing the whole pipeline.
    if (res.status === 404) return [];
    throw new Error(`Bandsintown ${res.status}: ${await res.text()}`);
  }
  const text = await res.text();
  if (!text) return [];
  const data = JSON.parse(text) as BitEvent[] | { errors?: unknown };
  return Array.isArray(data) ? data : [];
}

export const bandsintownSource: SourceConnector = {
  id: "bandsintown",
  label: "Bandsintown",
  async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
    if (!APP_ID) {
      console.warn("[bandsintown] BANDSINTOWN_APP_ID not set — skipping");
      return [];
    }
    const out: RawEvent[] = [];
    for (const slug of VENUE_SLUGS) {
      try {
        const events = await fetchVenue(slug);
        for (const ev of events) {
          const mapped = mapEvent(ev);
          if (!mapped) continue;
          if (mapped.startsAt < from || mapped.startsAt > to) continue;
          out.push(mapped);
          if (maxEvents && out.length >= maxEvents) return out;
        }
      } catch (e) {
        console.warn(`[bandsintown] venue ${slug} failed:`, e);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return out;
  },
};
