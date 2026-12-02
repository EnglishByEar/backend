import { z } from "zod";
import { LEADERBOARD_PERIODS } from "./leaderboard.score.js";

const periodField = z.enum(LEADERBOARD_PERIODS).default("allTime");

export const leaderboardQuerySchema = z.object({
  period: periodField,
  // Like the old SQL, out-of-range limits are clamped to 1..100, not rejected.
  limit: z.coerce
    .number()
    .int()
    .default(10)
    .transform((value) => Math.min(Math.max(value, 1), 100)),
});

export const myEntryQuerySchema = z.object({ period: periodField });

export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
export type MyEntryQuery = z.infer<typeof myEntryQuerySchema>;
