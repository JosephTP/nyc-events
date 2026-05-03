// Date helpers for the browse UI. All "tonight"/"weekend" calculations are
// done in NYC local time (America/New_York) regardless of the requesting
// client's timezone, since this is fundamentally an NYC product.

const NYC_TZ = "America/New_York";

function nycNow(): Date {
  // Date arithmetic is in UTC, but we need "today in NYC" semantics. We use
  // the formatter to get the NYC wall-clock parts, then construct a Date
  // representing midnight at that wall-clock in NYC.
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NYC_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  // Treat the NYC wall clock as UTC for comparison purposes. This is fine
  // because all the date math (ranges, chips) is relative to "now in NYC".
  return new Date(
    `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}Z`,
  );
}

export type DateChip = "tonight" | "tomorrow" | "this_weekend" | "next_7_days";

export function chipRange(chip: DateChip): { from: Date; to: Date } {
  const now = nycNow();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setUTCDate(startOfTomorrow.getUTCDate() + 1);

  switch (chip) {
    case "tonight": {
      // From now (or 5pm, whichever is earlier) until end of today.
      const fivePm = new Date(startOfToday);
      fivePm.setUTCHours(17, 0, 0, 0);
      const from = now < fivePm ? fivePm : now;
      const to = new Date(startOfTomorrow);
      to.setUTCMilliseconds(-1);
      return { from, to };
    }
    case "tomorrow": {
      const to = new Date(startOfTomorrow);
      to.setUTCDate(to.getUTCDate() + 1);
      to.setUTCMilliseconds(-1);
      return { from: startOfTomorrow, to };
    }
    case "this_weekend": {
      // Friday 5pm through Sunday 11:59pm in NYC.
      const dow = startOfToday.getUTCDay(); // 0 = Sun
      const fridayOffset = (5 - dow + 7) % 7;
      const friday = new Date(startOfToday);
      friday.setUTCDate(friday.getUTCDate() + fridayOffset);
      friday.setUTCHours(17, 0, 0, 0);
      const sundayEnd = new Date(friday);
      sundayEnd.setUTCDate(sundayEnd.getUTCDate() + 2);
      sundayEnd.setUTCHours(23, 59, 59, 999);
      // If we're already past Friday 5pm, include "now" through Sunday end.
      const from = now > friday ? now : friday;
      return { from, to: sundayEnd };
    }
    case "next_7_days": {
      const to = new Date(now);
      to.setUTCDate(to.getUTCDate() + 7);
      return { from: now, to };
    }
  }
}

export function formatEventTime(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NYC_TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function formatEventDay(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NYC_TZ,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}
