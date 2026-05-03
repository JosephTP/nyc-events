import { createHash } from "node:crypto";
import { normalizeTitle, slug } from "./normalize/text";

// Round a Date to the nearest 2-hour bucket. This makes "8pm" and "8:30pm"
// listings of the same show collapse to the same canonical key, while still
// distinguishing matinee vs evening performances of the same play.
export function roundTo2hBucket(d: Date): string {
  const ms = 2 * 60 * 60 * 1000;
  const bucketed = new Date(Math.round(d.getTime() / ms) * ms);
  return bucketed.toISOString();
}

export function canonicalKey(args: {
  venueId: string;
  startsAt: Date;
  title: string;
}): string {
  const titleSlug = slug(normalizeTitle(args.title));
  const bucket = roundTo2hBucket(args.startsAt);
  const input = `${args.venueId}|${bucket}|${titleSlug}`;
  return createHash("sha1").update(input).digest("hex");
}
