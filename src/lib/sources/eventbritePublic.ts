import { load } from "cheerio";
import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// Eventbrite no longer offers a free public Search API. Their public listing
// pages do, however, embed clean JSON-LD `Event` blocks. We crawl a curated
// set of NYC discovery pages (free events, tonight, weekend, etc.) and pull
// the embedded events.
//
// Crawl politely: 1 req/sec, no detail-page hydration, well-identified UA.

const SEED_URLS = [
  "https://www.eventbrite.com/d/ny--new-york/all-events/",
  "https://www.eventbrite.com/d/ny--new-york/free--events/",
  "https://www.eventbrite.com/d/ny--brooklyn/all-events/",
  "https://www.eventbrite.com/d/ny--new-york/events--this-weekend/",
  "https://www.eventbrite.com/d/ny--new-york/events--tonight/",
];

interface EbEvent {
  "@type"?: string | string[];
  name?: string;
  url?: string;
  description?: string;
  image?: string | string[];
  startDate?: string;
  endDate?: string;
  isAccessibleForFree?: boolean;
  offers?: { url?: string; price?: string | number; priceCurrency?: string };
  location?: {
    name?: string;
    address?:
      | string
      | {
          streetAddress?: string;
          addressLocality?: string;
          addressRegion?: string;
          postalCode?: string;
        };
    geo?: { latitude?: number | string; longitude?: number | string };
  };
}

function isEvent(t: string | string[] | undefined): boolean {
  if (!t) return false;
  const arr = Array.isArray(t) ? t : [t];
  return arr.some((x) => typeof x === "string" && /Event$/i.test(x));
}

function flatten(node: unknown, out: EbEvent[] = []): EbEvent[] {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const n of node) flatten(n, out);
    return out;
  }
  if (typeof node !== "object") return out;
  const obj = node as Record<string, unknown>;
  if (Array.isArray(obj["@graph"])) flatten(obj["@graph"], out);
  if (isEvent(obj["@type"] as string | string[] | undefined)) out.push(obj as EbEvent);
  return out;
}

function imageUrl(img: EbEvent["image"]): string | undefined {
  if (!img) return undefined;
  if (typeof img === "string") return img;
  if (Array.isArray(img) && typeof img[0] === "string") return img[0];
  return undefined;
}

function mapEvent(ev: EbEvent): RawEvent | null {
  if (!ev.name || !ev.startDate || !ev.location) return null;
  const startsAt = new Date(ev.startDate);
  if (Number.isNaN(startsAt.getTime())) return null;
  const loc = ev.location;
  const venueName = loc.name;
  if (!venueName) return null;

  let address: string | undefined;
  if (typeof loc.address === "string") address = loc.address;
  else if (loc.address) {
    const a = loc.address;
    address = [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode]
      .filter(Boolean)
      .join(", ");
  }

  const lat = loc.geo?.latitude != null ? Number(loc.geo.latitude) : undefined;
  const lng = loc.geo?.longitude != null ? Number(loc.geo.longitude) : undefined;

  const price = ev.offers?.price != null ? Number(ev.offers.price) : undefined;
  const isFree =
    ev.isAccessibleForFree === true ||
    (price != null ? price === 0 : undefined);

  // Use the canonical Eventbrite URL as the stable per-source ID.
  const sourceEventId = ev.url ?? `${ev.name}@${ev.startDate}`;

  return {
    source: "eventbrite",
    sourceEventId,
    sourceUrl: ev.url,
    title: ev.name,
    description: ev.description,
    startsAt,
    endsAt: ev.endDate ? new Date(ev.endDate) : undefined,
    imageUrl: imageUrl(ev.image),
    ticketUrl: ev.offers?.url ?? ev.url,
    priceMin: price,
    priceMax: price,
    isFree,
    venue: {
      name: venueName,
      lat,
      lng,
      address,
    },
    rawPayload: ev,
  };
}

async function crawl(url: string): Promise<EbEvent[]> {
  const res = await fetch(url, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (compatible; nyc-events-bot/0.1; +https://nyc-events.example)",
      accept: "text/html",
    },
    next: { revalidate: 0 },
  });
  if (!res.ok) {
    console.warn(`[eventbrite] ${url} -> HTTP ${res.status}`);
    return [];
  }
  const html = await res.text();
  const $ = load(html);
  const out: EbEvent[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).contents().text().trim();
    if (!txt) return;
    try {
      flatten(JSON.parse(txt), out);
    } catch {
      /* ignore */
    }
  });
  return out;
}

export const eventbritePublicSource: SourceConnector = {
  id: "eventbrite",
  label: "Eventbrite (public listings)",
  async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
    const out: RawEvent[] = [];
    for (const url of SEED_URLS) {
      try {
        const nodes = await crawl(url);
        for (const node of nodes) {
          const mapped = mapEvent(node);
          if (!mapped) continue;
          if (mapped.startsAt < from || mapped.startsAt > to) continue;
          out.push(mapped);
          if (maxEvents && out.length >= maxEvents) return out;
        }
      } catch (e) {
        console.warn(`[eventbrite] ${url} failed:`, e);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    return out;
  },
};
