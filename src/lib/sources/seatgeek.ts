import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// SeatGeek Platform API. Free tier: client_id-only auth, generous rate limit.
// We pull events filtered to the NYC metro and map their schema to RawEvent.
//
// Docs: https://platform.seatgeek.com/

const CLIENT_ID = process.env.SEATGEEK_CLIENT_ID;
const BASE = "https://api.seatgeek.com/2/events";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

interface SgVenue {
  name?: string;
  url?: string;
  address?: string;
  extended_address?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  location?: { lat?: number; lon?: number };
}

interface SgEvent {
  id: number;
  title: string;
  short_title?: string;
  url?: string;
  datetime_utc?: string;
  datetime_local?: string;
  type?: string;
  taxonomies?: Array<{ name?: string; parent_id?: number | null }>;
  venue?: SgVenue;
  performers?: Array<{ image?: string; images?: Record<string, string> }>;
  stats?: { lowest_price?: number | null; highest_price?: number | null };
  description?: string;
}

function pickImage(ev: SgEvent): string | undefined {
  for (const p of ev.performers ?? []) {
    if (p.image) return p.image;
    if (p.images) {
      const huge = p.images["huge"] ?? p.images["large"] ?? p.images["mongo"];
      if (huge) return huge;
    }
  }
  return undefined;
}

function taxonomyToCategory(ev: SgEvent): string | undefined {
  const types = (ev.taxonomies ?? []).map((t) => t.name?.toLowerCase() ?? "");
  const t = ev.type?.toLowerCase() ?? "";
  if (types.includes("concert") || t.includes("concert") || t === "music_festival") return "concert";
  if (types.some((x) => x.includes("sport")) || t.includes("sport") || t === "mlb" || t === "nba" || t === "nfl" || t === "nhl") return "sports";
  if (types.some((x) => x.includes("comedy")) || t === "comedy") return "comedy";
  if (types.some((x) => x.includes("theater")) || t === "theater") return "theater";
  if (types.some((x) => x.includes("classical")) || t === "classical") return "concert";
  if (types.some((x) => x.includes("family")) || t === "family") return "family";
  if (t === "music_festival" || t === "festival") return "festival";
  return undefined;
}

function mapEvent(ev: SgEvent): RawEvent | null {
  const startIso = ev.datetime_utc;
  if (!startIso) return null;
  const startsAt = new Date(`${startIso}Z`);
  if (Number.isNaN(startsAt.getTime())) return null;
  const venue = ev.venue;
  if (!venue?.name) return null;

  const cat = taxonomyToCategory(ev);
  return {
    source: "seatgeek",
    sourceEventId: String(ev.id),
    sourceUrl: ev.url,
    title: ev.short_title ?? ev.title,
    description: ev.description,
    startsAt,
    imageUrl: pickImage(ev),
    ticketUrl: ev.url,
    priceMin: ev.stats?.lowest_price ?? undefined,
    priceMax: ev.stats?.highest_price ?? undefined,
    venue: {
      name: venue.name,
      lat: venue.location?.lat,
      lng: venue.location?.lon,
      address: [
        venue.address,
        venue.extended_address,
        venue.city,
        venue.state,
        venue.postal_code,
      ]
        .filter(Boolean)
        .join(", "),
      website: venue.url,
    },
    categorySlugs: cat ? [cat] : undefined,
    rawPayload: ev,
  };
}

export const seatgeekSource: SourceConnector = {
  id: "seatgeek",
  label: "SeatGeek",
  async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
    if (!CLIENT_ID) {
      console.warn("[seatgeek] SEATGEEK_CLIENT_ID not set — skipping");
      return [];
    }
    const out: RawEvent[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(BASE);
      url.searchParams.set("client_id", CLIENT_ID);
      // SeatGeek lets us filter by city. New York covers Manhattan/Brooklyn/
      // Queens/Bronx; Brooklyn-specific venues sometimes set city=Brooklyn,
      // so we include both via two passes if needed (kept simple for v1).
      url.searchParams.set("venue.city", "New York");
      url.searchParams.set("datetime_utc.gte", from.toISOString());
      url.searchParams.set("datetime_utc.lte", to.toISOString());
      url.searchParams.set("per_page", String(PAGE_SIZE));
      url.searchParams.set("page", String(page));
      url.searchParams.set("sort", "datetime_utc.asc");

      const res = await fetch(url, { next: { revalidate: 0 } });
      if (!res.ok) {
        throw new Error(`SeatGeek ${res.status}: ${await res.text()}`);
      }
      const data = (await res.json()) as { events?: SgEvent[]; meta?: { total?: number } };
      const events = data.events ?? [];
      if (events.length === 0) break;
      for (const ev of events) {
        const mapped = mapEvent(ev);
        if (mapped) out.push(mapped);
        if (maxEvents && out.length >= maxEvents) return out;
      }
      if (events.length < PAGE_SIZE) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    return out;
  },
};
