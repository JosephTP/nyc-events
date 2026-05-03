import type { Source } from "@prisma/client";

// Common intermediate shape returned by every source connector. The
// orchestrator handles dedup, geocoding, and enrichment downstream — sources
// only need to extract the fields they can confidently populate. Anything
// else can stay null.
export interface RawEvent {
  source: Source;
  // Stable per-source identifier. Used as the dedup key inside a single source
  // (vs `canonicalKey` which dedups across sources).
  sourceEventId: string;
  sourceUrl?: string;

  title: string;
  description?: string;
  startsAt: Date;
  endsAt?: Date;
  allDay?: boolean;

  imageUrl?: string;
  ticketUrl?: string;
  priceMin?: number;
  priceMax?: number;
  isFree?: boolean;

  // Venue data that the resolver will fuzzy-match against existing venues.
  // The fewer fields populated, the more the resolver has to guess.
  venue: {
    name: string;
    lat?: number;
    lng?: number;
    address?: string;
    neighborhood?: string;
    website?: string;
  };

  // Optional pre-populated category/tag hints from the source. The LLM
  // enrichment pass will skip events that already have at least one category.
  categorySlugs?: string[];
  tagSlugs?: string[];

  // Raw payload preserved on `EventSource.rawPayload` for debugging.
  rawPayload?: unknown;
}

export interface SourceConnector {
  id: Source;
  // Human-readable name used in logs.
  label: string;
  fetchEvents(opts: FetchOpts): Promise<RawEvent[]>;
}

export interface FetchOpts {
  // Inclusive; sources should only return events with start time >= from.
  from: Date;
  // Inclusive; sources should only return events with start time <= to.
  to: Date;
  // For dev: cap the number of events returned. 0 = no cap.
  maxEvents?: number;
}
