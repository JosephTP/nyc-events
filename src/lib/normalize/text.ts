// Text normalization helpers shared across venue + event dedup.

const STOPWORDS_VENUE = new Set([
  "the",
  "and",
  "of",
  "at",
  "in",
  "on",
  "nyc",
  "new",
  "york",
  "ny",
  "city",
  "ballroom",
  "hall",
  "venue",
  "theatre",
  "theater",
  "club",
  "lounge",
]);

const STOPWORDS_TITLE = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "at",
  "in",
  "on",
  "with",
  "presents",
  "presented",
  "by",
  "feat",
  "featuring",
  "ft",
  "live",
  "tour",
]);

function stripPunctuation(s: string) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slug(s: string): string {
  return stripPunctuation(s.toLowerCase()).replace(/\s+/g, "-");
}

// Normalize a venue name for fuzzy matching. Drops stopwords, punctuation,
// and trailing markers like "(NYC)" or "- Brooklyn".
export function normalizeVenueName(raw: string): string {
  const cleaned = stripPunctuation(
    raw
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s+-\s+.*$/, " "),
  );
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t && !STOPWORDS_VENUE.has(t))
    .sort();
  return tokens.join(" ");
}

// Normalize an event title for canonical-key generation. We aggressively drop
// common boilerplate so that "Phoebe Bridgers" and "Phoebe Bridgers Live in
// Concert" collapse to the same key.
export function normalizeTitle(raw: string): string {
  const cleaned = stripPunctuation(raw.toLowerCase());
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t && !STOPWORDS_TITLE.has(t))
    .slice(0, 8);
  return tokens.join(" ");
}
