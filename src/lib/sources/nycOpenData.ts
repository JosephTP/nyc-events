import type { FetchOpts, RawEvent, SourceConnector } from "./types";

// NYC Open Data SODA endpoints. Free, official, generous quotas with an app
// token. We pull from:
//   - NYC Parks events: dataset `fudw-fgrp` (NYC Parks Events Listing)
//   - DCLA cultural events are a similar shape if/when added.
//
// Docs: https://dev.socrata.com/foundry/data.cityofnewyork.us/fudw-fgrp

const APP_TOKEN = process.env.NYC_OPEN_DATA_APP_TOKEN;

interface ParksRow {
  event_id?: string;
  title?: string;
  description?: string;
  start_date_time?: string;
  end_date_time?: string;
  location?: string; // free-form
  cost_free?: string; // "Yes"/"No"
  cost_description?: string;
  registration_url?: string;
  image?: string;
  must_see?: string;
  categories?: string;
  // Some rows include lat/lng under `address` joins; not reliable.
}

function parsePrice(row: ParksRow): { isFree?: boolean } {
  const f = row.cost_free?.trim().toLowerCase();
  if (f === "yes") return { isFree: true };
  if (f === "no") return { isFree: false };
  return {};
}

function categoryFromText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const t = text.toLowerCase();
  if (t.includes("concert") || t.includes("music")) return "concert";
  if (t.includes("fitness") || t.includes("yoga")) return "fitness";
  if (t.includes("kids") || t.includes("family") || t.includes("children")) return "family";
  if (t.includes("nature") || t.includes("hike")) return "outdoor";
  if (t.includes("festival")) return "festival";
  if (t.includes("workshop") || t.includes("class")) return "class";
  if (t.includes("talk") || t.includes("reading") || t.includes("lecture")) return "talk";
  return undefined;
}

function mapEvent(row: ParksRow): RawEvent | null {
  if (!row.event_id || !row.title || !row.start_date_time || !row.location) return null;
  const startsAt = new Date(row.start_date_time);
  if (Number.isNaN(startsAt.getTime())) return null;

  const cat = categoryFromText(row.categories) ?? categoryFromText(row.title);
  const { isFree } = parsePrice(row);
  return {
    source: "nyc_open_data",
    sourceEventId: row.event_id,
    sourceUrl: row.registration_url,
    title: row.title,
    description: row.description,
    startsAt,
    endsAt: row.end_date_time ? new Date(row.end_date_time) : undefined,
    imageUrl: row.image,
    ticketUrl: row.registration_url,
    isFree,
    venue: {
      // The Parks dataset gives us a free-form location string (e.g.
      // "Prospect Park, Bandshell"). We let the geocoder handle resolution.
      name: row.location,
    },
    categorySlugs: cat ? [cat] : undefined,
    rawPayload: row,
  };
}

const PARKS_DATASET = "https://data.cityofnewyork.us/resource/fudw-fgrp.json";

export const nycOpenDataSource: SourceConnector = {
  id: "nyc_open_data",
  label: "NYC Open Data — Parks",
  async fetchEvents({ from, to, maxEvents }: FetchOpts): Promise<RawEvent[]> {
    const where = `start_date_time between '${from.toISOString()}' and '${to.toISOString()}'`;
    const url = new URL(PARKS_DATASET);
    url.searchParams.set("$where", where);
    url.searchParams.set("$order", "start_date_time ASC");
    url.searchParams.set("$limit", String(maxEvents && maxEvents > 0 ? maxEvents : 5000));
    const headers: Record<string, string> = {};
    if (APP_TOKEN) headers["X-App-Token"] = APP_TOKEN;
    const res = await fetch(url, { headers, next: { revalidate: 0 } });
    if (!res.ok) {
      throw new Error(`NYC Open Data ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as ParksRow[];
    const out: RawEvent[] = [];
    for (const row of data) {
      const mapped = mapEvent(row);
      if (mapped) out.push(mapped);
    }
    return out;
  },
};
