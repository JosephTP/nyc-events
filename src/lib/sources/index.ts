import type { SourceConnector } from "./types";
import { ticketmasterSource } from "./ticketmaster";
import { seatgeekSource } from "./seatgeek";
import { bandsintownSource } from "./bandsintown";
import { nycOpenDataSource } from "./nycOpenData";
import { eventbritePublicSource } from "./eventbritePublic";
import { jsonldSources } from "./jsonldVenue";

// Source priority for canonical-field merging. Higher index wins when two
// sources disagree on title/image/description.
export const SOURCE_PRIORITY = [
  "nyc_open_data",
  "bandsintown",
  "eventbrite",
  "jsonld_other",
  "jsonld_brooklyn_museum",
  "jsonld_bowery_ballroom",
  "jsonld_webster_hall",
  "jsonld_lincoln_center",
  "jsonld_bam",
  "jsonld_whitney",
  "jsonld_moma",
  "jsonld_met",
  "seatgeek",
  "ticketmaster",
] as const;

export const ALL_SOURCES: SourceConnector[] = [
  ticketmasterSource,
  seatgeekSource,
  bandsintownSource,
  nycOpenDataSource,
  eventbritePublicSource,
  ...jsonldSources,
];

export function getSource(id: string): SourceConnector | undefined {
  return ALL_SOURCES.find((s) => s.id === id);
}

// Source connectors that are gated behind a master skip flag (read by the
// orchestrator). Returns the set of sources to actually run for this invocation.
export function activeSources(env = process.env): SourceConnector[] {
  const flagFor = (s: string): string => `SKIP_${s.toUpperCase()}`;
  return ALL_SOURCES.filter((s) => {
    if (env[flagFor(s.id)] === "true") return false;
    // jsonld:* sources share a single master switch.
    if (s.id.startsWith("jsonld_") && env.SKIP_JSONLD === "true") return false;
    return true;
  });
}
