// Mapbox geocoding wrapper. Cheap (free tier ~100k req/mo) and tolerant of
// the messy address strings we get from JSON-LD scrapes. Calls are cached
// per-process to avoid wasting credits on repeated venue names.

const MAPBOX_TOKEN = process.env.MAPBOX_TOKEN;
const NYC_BBOX = "-74.2591,40.4774,-73.7004,40.9176"; // SW lng,lat — NE lng,lat

export interface GeocodeResult {
  lat: number;
  lng: number;
  address?: string;
  neighborhood?: string;
  borough?: string;
}

const cache = new Map<string, GeocodeResult | null>();

export async function geocode(query: string): Promise<GeocodeResult | null> {
  if (!query) return null;
  const key = query.toLowerCase().trim();
  if (cache.has(key)) return cache.get(key) ?? null;

  if (!MAPBOX_TOKEN) {
    cache.set(key, null);
    return null;
  }

  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`,
  );
  url.searchParams.set("access_token", MAPBOX_TOKEN);
  url.searchParams.set("bbox", NYC_BBOX);
  url.searchParams.set("limit", "1");
  url.searchParams.set("country", "us");

  try {
    const res = await fetch(url, { next: { revalidate: 0 } });
    if (!res.ok) {
      cache.set(key, null);
      return null;
    }
    const data = (await res.json()) as {
      features?: Array<{
        center?: [number, number];
        place_name?: string;
        context?: Array<{ id: string; text: string }>;
      }>;
    };
    const feature = data.features?.[0];
    if (!feature?.center) {
      cache.set(key, null);
      return null;
    }
    const [lng, lat] = feature.center;
    const ctx = feature.context ?? [];
    const neighborhood = ctx.find((c) => c.id.startsWith("neighborhood"))?.text;
    // Mapbox returns "Manhattan" / "Brooklyn" etc. as the locality for NYC
    // boroughs, with city = "New York".
    const borough =
      ctx.find((c) => c.id.startsWith("locality"))?.text ??
      ctx.find((c) => c.id.startsWith("place"))?.text;
    const result: GeocodeResult = {
      lat,
      lng,
      address: feature.place_name,
      neighborhood,
      borough,
    };
    cache.set(key, result);
    return result;
  } catch {
    cache.set(key, null);
    return null;
  }
}

export function clearGeocodeCache() {
  cache.clear();
}
