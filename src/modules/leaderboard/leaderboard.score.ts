/**
 * Leaderboard rules, ported from the old SQL (leaderboard_score and the period
 * logic in leaderboard_ranked). Only LISTENING results count, as before.
 *
 *   score = exercises * 10 + exercises * bonus(averageAccuracy)
 *   bonus: > 95 -> 20, > 85 -> 15, > 70 -> 10, > 50 -> 5, otherwise 0
 */

export const LEADERBOARD_PERIODS = ["allTime", "weekly", "monthly"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

/** Postgres round(): halves round up (MongoDB's $round would round to even). */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function accuracyBonus(averageAccuracy: number): number {
  if (averageAccuracy > 95) return 20;
  if (averageAccuracy > 85) return 15;
  if (averageAccuracy > 70) return 10;
  if (averageAccuracy > 50) return 5;
  return 0;
}

export function leaderboardScore(
  exercises: number,
  averageAccuracy: number
): number {
  return exercises * 10 + exercises * accuracyBonus(averageAccuracy);
}

/** Start of the period, or null for all time. Monthly = one CALENDAR month back. */
export function periodStart(
  period: LeaderboardPeriod,
  now = new Date()
): Date | null {
  if (period === "allTime") return null;

  if (period === "weekly") {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }

  // Like Postgres: Mar 31 minus one month is Feb 28/29, not "Feb 31" = Mar 3.
  const start = new Date(now.getTime());
  const day = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)
  ).getUTCDate();
  start.setUTCDate(Math.min(day, lastDayOfTargetMonth));

  return start;
}
