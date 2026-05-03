import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// Ticketmaster Discovery API. Free tier is 5,000 requests/day with a 5 req/s
// rate limit. NYC is `marketId=35`. We page until we exhaust results or hit
// `INGEST_HORIZON_DAYS` worth of events.
//
// Docs: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/

const API_KEY = process.env.TICKETMASTER_API_KEY;
const BASE = "https://app.ticketmaster.com/discovery/v2/events.json";
const NYC_MARKET_ID = "35";
const PAGE_SIZE = 200;
const MAX_PAGES = 5; // 5 * 200 = 1000 events per run, well under daily quota

interface TmImage {
  url: string;
  width: number;
  height: number;
  ratio?: string;
}

interface TmVenue {
  name?: string;
  url?: string;
  postalCode?: string;
  city?: { name?: string };
  state?: { stateCode?: string };
  address?: { line1?: string };
  location?: { latitude?: string; longitude?: string };
}

interface TmClassification {
  segment?: { name?: string };
  genre?: { name?: string };
  subGenre?: { name?: string };
}

interface TmEvent {
  id: string;
  name: string;
  url?: string;
  info?: string;
  description?: string;
  pleaseNote?: string;
  dates?: {
    start?: { dateTime?: string; localDate?: string; localTime?: string; dateTBD?: boolean };
    end?: { dateTime?: string };
    status?: { code?: string };
  };
  images?: TmImage[];
  classifications?: TmClassification[];
  priceRanges?: Array<{ min?: number; max?: number; currency?: string }>;
  _embedded?: { venues?: TmVenue[] };
}

function pickImage(images: TmImage[] | undefined): string | undefined {
  if (!images?.length) return undefined;
  // Prefer 16:9 ratio, then largest area.
  const ranked = [...images].sort((a, b) => {
    const aWide = a.ratio === "16_9" ? 1 : 0;
    const bWide = b.ratio === "16_9" ? 1 : 0;
    if (aWide !== bWide) return bWide - aWide;
    return b.width * b.height - a.width * a.height;
  });
  return ranked[0]?.url;
}

function classificationToCategory(c: TmClassification | undefined): string | undefined {
  const seg = c?.segment?.name?.toLowerCase();
  if (!seg) return undefined;
  if (seg === "music") return "concert";
  if (seg === "sports") return "sports";
  if (seg === "arts & theatre") {
    const genre = c?.genre?.name?.toLowerCase() ?? "";
    if (genre.includes("comedy")) return "comedy";
    if (genre.includes("classical") || genre.includes("opera")) return "concert";
    return "theater";
  }
  if (seg === "miscellaneous") return undefined;
  if (seg === "film") return undefined;
  if (seg === "family") return "family";
  return undefined;
}

function mapEvent(ev: TmEvent): RawEvent | null {
  const startIso = ev.dates?.start?.dateTime;
  if (!startIso || ev.dates?.start?.dateTBD) return null;
  const startsAt = new Date(startIso);
  if (Number.isNaN(startsAt.getTime())) return null;
  const venue = ev._embedded?.venues?.[0];
  if (!venue?.name) return null;

  const status = ev.dates?.status?.code;
  // Skip cancelled events; postponed/rescheduled still flow through.
  if (status === "cancelled") return null;

  const lat = venue.location?.latitude ? Number(venue.location.latitude) : undefined;
  const lng = venue.location?.longitude ? Number(venue.location.longitude) : undefined;
  const price = ev.priceRanges?.[0];
  const cat = classificationToCategory(ev.classifications?.[0]);

  return {
    source: "ticketmaster",
    sourceEventId: ev.id,
    sourceUrl: ev.url,
    title: ev.name,
    description: ev.info ?? ev.description,
    startsAt,
    endsAt: ev.dates?.end?.dateTime ? new Date(ev.dates.end.dateTime) : undefined,
    imageUrl: pickImage(ev.images),
    ticketUrl: ev.url,
    priceMin: price?.min,
    priceMax: price?.max,
    isFree: typeof price?.min === "number" ? price.min === 0 : undefined,
    venue: {
      name: venue.name,
      lat,
      lng,
      address: [
        venue.address?.line1,
        venue.city?.name,
        venue.state?.stateCode,
        venue.postalCode,
      ]
        .filter(Boolean)
        .join(", "),
      website: venue.url,
    },
    categorySlugs: cat ? [cat] : undefined,
    rawPayload: ev,
  };
}

async function fetchPage(opts: {
  page: number;
  startDateTime: string;
  endDateTime: string;
}): Promise<{ events: TmEvent[]; totalPages: number }> {
  const url = new URL(BASE);
  url.searchParams.set("apikey", API_KEY!);
  url.searchParams.set("marketId", NYC_MARKET_ID);
  url.searchParams.set("size", String(PAGE_SIZE));
  url.searchParams.set("page", String(opts.page));
  url.searchParams.set("startDateTime", opts.startDateTime);
  url.searchParams.set("endDateTime", opts.endDateTime);
  url.searchParams.set("sort", "date,asc");

  const res = await fetch(url, { next: { revalidate: 0 } });
  if (!res.ok) {
    throw new Error(`Ticketmaster ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    _embedded?: { events?: TmEvent[] };
    page?: { totalPages?: number };
  };
  return {
    events: data._embedded?.events ?? [],
    totalPages: data.page?.totalPages ?? 0,
  };
}

function toIsoZ(d: Date): string {
  // Ticketmaster wants `YYYY-MM-DDTHH:mm:ssZ` (no millis).
  return d.toISOString().replace(/\.\d{3}/, "");
}

export const ticketmasterSource: SourceConnector = {
  id: "ticketmaster",
  label: "Ticketmaster",
  async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
    if (!API_KEY) {
      console.warn("[ticketmaster] TICKETMASTER_API_KEY not set — skipping");
      return [];
    }
    const startDateTime = toIsoZ(from);
    const endDateTime = toIsoZ(to);
    const out: RawEvent[] = [];
    let page = 0;
    while (page < MAX_PAGES) {
      const { events, totalPages } = await fetchPage({
        page,
        startDateTime,
        endDateTime,
      });
      for (const ev of events) {
        const mapped = mapEvent(ev);
        if (mapped) out.push(mapped);
        if (maxEvents && out.length >= maxEvents) return out;
      }
      page += 1;
      if (page >= totalPages) break;
      // Rate-limit cushion: 5 req/s allowed; we do ~1 req/200ms.
      await new Promise((r) => setTimeout(r, 220));
    }
    return out;
  },
};
