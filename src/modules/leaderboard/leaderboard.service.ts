import mongoose, { type PipelineStage } from "mongoose";
import { ExerciseResult } from "../exercises/exercise-result.model.js";
import { User } from "../auth/auth.model.js";
import { periodStart, type LeaderboardPeriod } from "./leaderboard.score.js";

interface RankedRow {
  _id: mongoose.Types.ObjectId;
  username: string;
  user: { avatarUrl?: string };
  score: number;
  exercises: number;
  accuracy: number;
  rank: number;
}

/**
 * One pipeline does everything the SQL did: per-user stats for the period,
 * score, join to ACTIVE users, then a tie-aware rank (1, 1, 3 ...).
 * Needs MongoDB 5.0+ ($setWindowFields).
 */
function rankedPipeline(period: LeaderboardPeriod): PipelineStage[] {
  const since = periodStart(period);

  return [
    ...(since ? [{ $match: { completedAt: { $gte: since } } }] : []),
    {
      $group: {
        _id: "$userId",
        exercises: { $sum: 1 },
        averageAccuracy: { $avg: "$accuracy" },
      },
    },
    // round half up, same as Postgres round()
    { $addFields: { accuracy: { $floor: { $add: ["$averageAccuracy", 0.5] } } } },
    {
      $addFields: {
        score: {
          $add: [
            { $multiply: ["$exercises", 10] },
            {
              $multiply: [
                "$exercises",
                {
                  $switch: {
                    branches: [
                      { case: { $gt: ["$accuracy", 95] }, then: 20 },
                      { case: { $gt: ["$accuracy", 85] }, then: 15 },
                      { case: { $gt: ["$accuracy", 70] }, then: 10 },
                      { case: { $gt: ["$accuracy", 50] }, then: 5 },
                    ],
                    default: 0,
                  },
                },
              ],
            },
          ],
        },
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "_id",
        foreignField: "_id",
        pipeline: [
          { $match: { isActive: true } },
          { $project: { username: 1, avatarUrl: 1 } },
        ],
        as: "user",
      },
    },
    { $unwind: "$user" }, // drops deactivated / deleted users before ranking
    { $setWindowFields: { sortBy: { score: -1 }, output: { rank: { $rank: {} } } } },
    { $addFields: { username: { $ifNull: ["$user.username", "User"] } } },
  ];
}

function toEntry(row: RankedRow) {
  return {
    rank: row.rank,
    userId: row._id.toString(),
    username: row.username,
    avatarUrl: row.user.avatarUrl ?? null,
    score: row.score,
    exercises: row.exercises,
    accuracy: row.accuracy,
  };
}

export async function getLeaderboard(period: LeaderboardPeriod, limit: number) {
  const rows = await ExerciseResult.aggregate<RankedRow>([
    ...rankedPipeline(period),
    { $sort: { rank: 1, username: 1, _id: 1 } },
    { $limit: limit },
  ]);

  return rows.map(toEntry);
}

/** The learner's own rank, or null if they have no results in the period. */
export async function getMyLeaderboardEntry(
  userId: string,
  period: LeaderboardPeriod
) {
  const rows = await ExerciseResult.aggregate<RankedRow>([
    ...rankedPipeline(period),
    { $match: { _id: new mongoose.Types.ObjectId(userId) } },
  ]);

  return rows[0] ? toEntry(rows[0]) : null;
}
