import type { Borough, Venue } from "@prisma/client";
import prisma from "@/lib/prisma";
import { normalizeVenueName } from "./text";
import { geocode } from "./geocode";

// Convert a lat or lng to a small integer "bucket" so two venues geocoded
// within ~50m of each other collide. NYC at lat ~40.75 has ~111km/deg lat
// and ~84km/deg lng. 0.0005 deg ≈ 55m lat, 42m lng — close enough.
const BUCKET_RESOLUTION = 0.0005;

export function quantize(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value / BUCKET_RESOLUTION);
}

function boroughFromLabel(label: string | undefined): Borough {
  if (!label) return "unknown";
  const v = label.toLowerCase();
  if (v.includes("manhattan")) return "manhattan";
  if (v.includes("brooklyn")) return "brooklyn";
  if (v.includes("queens")) return "queens";
  if (v.includes("bronx")) return "bronx";
  if (v.includes("staten")) return "staten_island";
  return "unknown";
}

export interface VenueInput {
  name: string;
  lat?: number;
  lng?: number;
  address?: string;
  neighborhood?: string;
  website?: string;
}

// In-process cache keyed by normalized name + lat/lng bucket so we don't hit
// the DB once per event during a pipeline run.
const resolveCache = new Map<string, Venue>();

function cacheKey(normalized: string, latBucket: number | null, lngBucket: number | null) {
  return `${normalized}|${latBucket ?? "_"}|${lngBucket ?? "_"}`;
}

// Resolve a venue mention to a canonical `Venue` row, creating one if needed.
//
// Strategy (in order):
//   1. Exact match on (normalizedName, latBucket, lngBucket).
//   2. If we have lat/lng but no exact bucket match, look up by normalizedName
//      and pick the row whose centroid is within ~250m.
//   3. If we still have no lat/lng, geocode the venue name + "New York, NY".
//   4. Create a new row.
//
// The fuzzy step (2) handles the common case where Ticketmaster reports an
// address slightly off from a JSON-LD scrape. Step 3 handles indie venues
// that arrive without coordinates.
export async function resolveVenue(input: VenueInput): Promise<Venue> {
  const normalizedName = normalizeVenueName(input.name);
  let lat = input.lat ?? null;
  let lng = input.lng ?? null;
  let address = input.address;
  let neighborhood = input.neighborhood;
  let borough: Borough = "unknown";

  let latBucket = quantize(lat);
  let lngBucket = quantize(lng);
  const ck = cacheKey(normalizedName, latBucket, lngBucket);
  const cached = resolveCache.get(ck);
  if (cached) return cached;

  // Step 1: exact match on dedup key.
  if (latBucket != null && lngBucket != null) {
    const exact = await prisma.venue.findUnique({
      where: {
        venue_dedup_key: { normalizedName, latBucket, lngBucket },
      },
    });
    if (exact) {
      resolveCache.set(ck, exact);
      return exact;
    }
  }

  // Step 2: same name, different bucket — pick the closest within ~250m.
  if (lat != null && lng != null) {
    const sameName = await prisma.venue.findMany({
      where: { normalizedName },
      take: 10,
    });
    const close = sameName
      .filter((v) => v.lat != null && v.lng != null)
      .map((v) => ({
        v,
        d: haversineMeters(lat!, lng!, v.lat!, v.lng!),
      }))
      .sort((a, b) => a.d - b.d)[0];
    if (close && close.d < 250) {
      // Add the slightly-different coords as an alias for next time.
      const updated = await prisma.venue.update({
        where: { id: close.v.id },
        data: {
          aliases: Array.from(new Set([...close.v.aliases, input.name])),
        },
      });
      resolveCache.set(ck, updated);
      return updated;
    }
  }

  // Step 3: geocode if we still have no coordinates. We bias the query to
  // NYC via the bbox in geocode().
  if (lat == null || lng == null) {
    const query = address
      ? `${input.name}, ${address}`
      : `${input.name}, New York, NY`;
    const geo = await geocode(query);
    if (geo) {
      lat = geo.lat;
      lng = geo.lng;
      address = address ?? geo.address;
      neighborhood = neighborhood ?? geo.neighborhood;
      borough = boroughFromLabel(geo.borough ?? geo.address);
      latBucket = quantize(lat);
      lngBucket = quantize(lng);
      // Re-check exact match now that we have coords.
      if (latBucket != null && lngBucket != null) {
        const exact = await prisma.venue.findUnique({
          where: {
            venue_dedup_key: { normalizedName, latBucket, lngBucket },
          },
        });
        if (exact) {
          resolveCache.set(ck, exact);
          return exact;
        }
      }
    }
  } else if (borough === "unknown") {
    // Coordinates supplied but no borough hint — quick reverse classify by
    // bbox so the filter UI works.
    borough = boroughFromCoords(lat, lng);
  }

  // Step 4: create.
  // The unique constraint requires non-null lat/lng buckets. For venues we
  // genuinely couldn't geocode, fall back to a deterministic synthetic bucket
  // derived from the normalized name so the unique constraint still fires.
  if (latBucket == null || lngBucket == null) {
    const synthetic = syntheticBuckets(normalizedName);
    latBucket = synthetic.latBucket;
    lngBucket = synthetic.lngBucket;
  }

  const created = await prisma.venue.upsert({
    where: { venue_dedup_key: { normalizedName, latBucket, lngBucket } },
    create: {
      name: input.name,
      normalizedName,
      lat,
      lng,
      latBucket,
      lngBucket,
      address,
      neighborhood,
      borough,
      website: input.website,
      aliases: [input.name],
    },
    update: {
      // If we get here on a race, just touch updatedAt and add the alias.
      aliases: { push: input.name },
      ...(address && { address }),
      ...(neighborhood && { neighborhood }),
    },
  });
  resolveCache.set(ck, created);
  return created;
}

export function clearVenueCache() {
  resolveCache.clear();
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function boroughFromCoords(lat: number, lng: number): Borough {
  // Crude bbox classifier — covers the obvious case where geocoding gave us
  // coordinates but no borough label. Good enough for a UI filter; real
  // ambiguity gets resolved by geocode() above.
  if (lng > -73.93 && lat > 40.79) return "bronx";
  if (lng < -73.91 && lat > 40.7 && lat < 40.88) return "manhattan";
  if (lng < -73.7 && lat < 40.74) return "brooklyn";
  if (lng > -73.93 && lat < 40.79) return "queens";
  if (lat < 40.65) return "staten_island";
  return "unknown";
}

function syntheticBuckets(normalizedName: string): { latBucket: number; lngBucket: number } {
  // Keep buckets distinct per name, in a range that can't collide with real
  // NYC coordinates. Real NYC lat buckets are ~80,000-82,000; we use the
  // 9,000,000+ range. lng buckets are negative; we use 9,000,000+.
  let h = 0;
  for (let i = 0; i < normalizedName.length; i++) {
    h = (h * 31 + normalizedName.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(h);
  return {
    latBucket: 9_000_000 + (positive % 1_000_000),
    lngBucket: 9_000_000 + ((positive >>> 10) % 1_000_000),
  };
}
