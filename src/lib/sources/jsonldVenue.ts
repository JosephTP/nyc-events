import { load } from "cheerio";
import type { Source } from "@prisma/client";
import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// Generic JSON-LD `Event` extractor. Many venue + museum websites embed a
// well-formed `<script type="application/ld+json">` block on event listing
// or detail pages. We crawl a configured set of seed URLs per source and
// pull out anything that matches `@type: Event` (or any subtype thereof).
//
// This is intentionally small and tolerant — it does NOT chase pagination
// or follow into individual event detail pages. For v1 the seed URLs point
// to listing pages that already contain N events as JSON-LD.

interface JsonLdSourceConfig {
  id: Source;
  label: string;
  defaultVenueName: string;
  defaultVenueLat?: number;
  defaultVenueLng?: number;
  defaultNeighborhood?: string;
  // URLs to crawl. Most venues have a single calendar page that lists
  // upcoming events as JSON-LD.
  urls: string[];
  // Optional category hint applied to every event from this source.
  categorySlug?: string;
}

export const JSONLD_SOURCES: JsonLdSourceConfig[] = [
  {
    id: "jsonld_met",
    label: "The Metropolitan Museum of Art",
    defaultVenueName: "The Metropolitan Museum of Art",
    defaultVenueLat: 40.7794,
    defaultVenueLng: -73.9632,
    defaultNeighborhood: "Upper East Side",
    categorySlug: "museum",
    urls: ["https://www.metmuseum.org/events"],
  },
  {
    id: "jsonld_moma",
    label: "MoMA",
    defaultVenueName: "Museum of Modern Art",
    defaultVenueLat: 40.7614,
    defaultVenueLng: -73.9776,
    defaultNeighborhood: "Midtown",
    categorySlug: "museum",
    urls: ["https://www.moma.org/calendar/"],
  },
  {
    id: "jsonld_whitney",
    label: "Whitney Museum",
    defaultVenueName: "Whitney Museum of American Art",
    defaultVenueLat: 40.7396,
    defaultVenueLng: -74.009,
    defaultNeighborhood: "Meatpacking District",
    categorySlug: "museum",
    urls: ["https://whitney.org/events"],
  },
  {
    id: "jsonld_brooklyn_museum",
    label: "Brooklyn Museum",
    defaultVenueName: "Brooklyn Museum",
    defaultVenueLat: 40.6712,
    defaultVenueLng: -73.9636,
    defaultNeighborhood: "Prospect Heights",
    categorySlug: "museum",
    urls: ["https://www.brooklynmuseum.org/calendar"],
  },
  {
    id: "jsonld_bam",
    label: "Brooklyn Academy of Music",
    defaultVenueName: "BAM (Brooklyn Academy of Music)",
    defaultVenueLat: 40.6863,
    defaultVenueLng: -73.9787,
    defaultNeighborhood: "Fort Greene",
    categorySlug: "theater",
    urls: ["https://www.bam.org/calendar"],
  },
  {
    id: "jsonld_lincoln_center",
    label: "Lincoln Center",
    defaultVenueName: "Lincoln Center for the Performing Arts",
    defaultVenueLat: 40.7725,
    defaultVenueLng: -73.9835,
    defaultNeighborhood: "Upper West Side",
    categorySlug: "concert",
    urls: ["https://www.lincolncenter.org/series/all-events"],
  },
  {
    id: "jsonld_webster_hall",
    label: "Webster Hall",
    defaultVenueName: "Webster Hall",
    defaultVenueLat: 40.7311,
    defaultVenueLng: -73.9889,
    defaultNeighborhood: "East Village",
    categorySlug: "concert",
    urls: ["https://www.websterhall.com/events"],
  },
  {
    id: "jsonld_bowery_ballroom",
    label: "Bowery Ballroom",
    defaultVenueName: "Bowery Ballroom",
    defaultVenueLat: 40.7202,
    defaultVenueLng: -73.9932,
    defaultNeighborhood: "Lower East Side",
    categorySlug: "concert",
    urls: ["https://www.boweryballroom.com/shows/"],
  },
];

interface JsonLdEvent {
  "@type"?: string | string[];
  "@id"?: string;
  identifier?: string;
  url?: string;
  name?: string;
  description?: string;
  image?: string | string[] | { url?: string };
  startDate?: string;
  endDate?: string;
  eventStatus?: string;
  isAccessibleForFree?: boolean;
  offers?:
    | {
        url?: string;
        price?: string | number;
        lowPrice?: string | number;
        highPrice?: string | number;
        priceCurrency?: string;
      }
    | Array<{
        url?: string;
        price?: string | number;
        lowPrice?: string | number;
        highPrice?: string | number;
      }>;
  location?:
    | {
        "@type"?: string;
        name?: string;
        url?: string;
        address?:
          | string
          | {
              streetAddress?: string;
              addressLocality?: string;
              addressRegion?: string;
              postalCode?: string;
            };
        geo?: { latitude?: number | string; longitude?: number | string };
      }
    | Array<{
        name?: string;
        address?: unknown;
        geo?: { latitude?: number | string; longitude?: number | string };
      }>;
}

function isEventType(t: string | string[] | undefined): boolean {
  if (!t) return false;
  const types = Array.isArray(t) ? t : [t];
  return types.some((x) => typeof x === "string" && /(^|:)Event$/i.test(x));
}

function flattenJsonLdNodes(node: unknown, out: JsonLdEvent[] = []): JsonLdEvent[] {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const child of node) flattenJsonLdNodes(child, out);
    return out;
  }
  if (typeof node !== "object") return out;
  const obj = node as Record<string, unknown>;
  // @graph wraps multiple nodes
  if (Array.isArray(obj["@graph"])) {
    flattenJsonLdNodes(obj["@graph"], out);
  }
  if (isEventType(obj["@type"] as string | string[] | undefined)) {
    out.push(obj as JsonLdEvent);
  }
  // Recurse into common nesting (subEvent, workPerformed, etc.)
  for (const key of ["subEvent", "subEvents", "workPerformed", "performer"]) {
    if (obj[key]) flattenJsonLdNodes(obj[key], out);
  }
  return out;
}

function pickImage(image: JsonLdEvent["image"]): string | undefined {
  if (!image) return undefined;
  if (typeof image === "string") return image;
  if (Array.isArray(image)) {
    const first: unknown = image[0];
    if (typeof first === "string") return first;
    if (first && typeof first === "object" && "url" in first) {
      const u = (first as { url?: unknown }).url;
      return typeof u === "string" ? u : undefined;
    }
    return undefined;
  }
  if (typeof image === "object" && "url" in image) return image.url as string | undefined;
  return undefined;
}

function pickOffer(offers: JsonLdEvent["offers"]): {
  ticketUrl?: string;
  priceMin?: number;
  priceMax?: number;
  isFree?: boolean;
} {
  if (!offers) return {};
  const arr = Array.isArray(offers) ? offers : [offers];
  const first = arr[0];
  if (!first) return {};
  const ticketUrl = first.url;
  const lo = first.lowPrice ?? first.price;
  const hi = first.highPrice ?? first.price;
  const priceMin = lo != null ? Number(lo) : undefined;
  const priceMax = hi != null ? Number(hi) : undefined;
  const isFree = priceMin != null ? priceMin === 0 : undefined;
  return { ticketUrl, priceMin, priceMax, isFree };
}

function pickLocation(loc: JsonLdEvent["location"]): {
  name?: string;
  address?: string;
  lat?: number;
  lng?: number;
  website?: string;
} {
  if (!loc) return {};
  const first = Array.isArray(loc) ? loc[0] : loc;
  if (!first) return {};
  const f = first as Record<string, unknown>;
  let address: string | undefined;
  if (typeof f.address === "string") {
    address = f.address;
  } else if (f.address && typeof f.address === "object") {
    const a = f.address as Record<string, unknown>;
    address = [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode]
      .filter(Boolean)
      .join(", ");
  }
  const geo = f.geo as { latitude?: number | string; longitude?: number | string } | undefined;
  return {
    name: typeof f.name === "string" ? f.name : undefined,
    address,
    lat: geo?.latitude != null ? Number(geo.latitude) : undefined,
    lng: geo?.longitude != null ? Number(geo.longitude) : undefined,
    website: typeof f.url === "string" ? (f.url as string) : undefined,
  };
}

function mapEvent(ev: JsonLdEvent, cfg: JsonLdSourceConfig): RawEvent | null {
  if (!ev.name || !ev.startDate) return null;
  const startsAt = new Date(ev.startDate);
  if (Number.isNaN(startsAt.getTime())) return null;
  if (ev.eventStatus && /Cancelled/i.test(ev.eventStatus)) return null;

  const offer = pickOffer(ev.offers);
  const loc = pickLocation(ev.location);

  // Identifier: prefer a stable `@id` / `identifier`, otherwise hash the URL
  // or fall back to `${name}@${startDate}`.
  const sourceEventId =
    (typeof ev["@id"] === "string" && ev["@id"]) ||
    (typeof ev.identifier === "string" && ev.identifier) ||
    ev.url ||
    `${ev.name}@${ev.startDate}`;

  return {
    source: cfg.id,
    sourceEventId,
    sourceUrl: ev.url,
    title: ev.name,
    description: typeof ev.description === "string" ? ev.description : undefined,
    startsAt,
    endsAt: ev.endDate ? new Date(ev.endDate) : undefined,
    imageUrl: pickImage(ev.image),
    ticketUrl: offer.ticketUrl ?? ev.url,
    priceMin: offer.priceMin,
    priceMax: offer.priceMax,
    isFree: offer.isFree ?? ev.isAccessibleForFree,
    venue: {
      name: loc.name ?? cfg.defaultVenueName,
      lat: loc.lat ?? cfg.defaultVenueLat,
      lng: loc.lng ?? cfg.defaultVenueLng,
      address: loc.address,
      neighborhood: cfg.defaultNeighborhood,
      website: loc.website,
    },
    categorySlugs: cfg.categorySlug ? [cfg.categorySlug] : undefined,
    rawPayload: ev,
  };
}

async function fetchUrl(url: string): Promise<JsonLdEvent[]> {
  const res = await fetch(url, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (compatible; nyc-events-bot/0.1; +https://nyc-events.example)",
      accept: "text/html,application/xhtml+xml",
    },
    next: { revalidate: 0 },
  });
  if (!res.ok) {
    console.warn(`[jsonld] ${url} -> HTTP ${res.status}`);
    return [];
  }
  const html = await res.text();
  const $ = load(html);
  const nodes: JsonLdEvent[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).contents().text().trim();
    if (!txt) return;
    try {
      const parsed = JSON.parse(txt);
      flattenJsonLdNodes(parsed, nodes);
    } catch {
      // Some sites embed multiple JSON objects newline-separated; try a
      // permissive split.
      for (const chunk of txt.split(/\}\s*\{/)) {
        const piece = chunk.startsWith("{") ? chunk : `{${chunk}`;
        const closed = piece.endsWith("}") ? piece : `${piece}}`;
        try {
          flattenJsonLdNodes(JSON.parse(closed), nodes);
        } catch {
          /* ignore */
        }
      }
    }
  });
  return nodes;
}

function buildSource(cfg: JsonLdSourceConfig): SourceConnector {
  return {
    id: cfg.id,
    label: cfg.label,
    async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
      const out: RawEvent[] = [];
      for (const url of cfg.urls) {
        try {
          const nodes = await fetchUrl(url);
          for (const node of nodes) {
            const mapped = mapEvent(node, cfg);
            if (!mapped) continue;
            if (mapped.startsAt < from || mapped.startsAt > to) continue;
            out.push(mapped);
            if (maxEvents && out.length >= maxEvents) return out;
          }
        } catch (e) {
          console.warn(`[jsonld] ${cfg.label} (${url}) failed:`, e);
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      return out;
    },
  };
}

// One SourceConnector per configured venue. Iterated by the orchestrator.
export const jsonldSources: SourceConnector[] = JSONLD_SOURCES.map(buildSource);
