/**
 * Streak logic on plain calendar days ("YYYY-MM-DD"), already converted to the
 * learner's time zone. Pure functions, easy to test.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/** Today's calendar date ("YYYY-MM-DD") in an IANA time zone. */
export function todayInTimeZone(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * current: consecutive active days ending today or yesterday (a streak is still
 *          alive until the learner misses a whole day).
 * longest: the longest run of consecutive active days ever.
 */
export function computeStreaks(
  activeDays: string[],
  today: string
): { current: number; longest: number } {
  const days = [...new Set(activeDays)].sort().map(dayNumber);

  if (days.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;

  for (let i = 1; i < days.length; i++) {
    run = days[i]! - days[i - 1]! === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  // `run` is now the length of the final run (the one ending on the last day).
  const gap = dayNumber(today) - days[days.length - 1]!;
  const current = gap === 0 || gap === 1 ? run : 0;

  return { current, longest };
}
