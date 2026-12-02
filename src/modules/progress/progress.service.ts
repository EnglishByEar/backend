import mongoose from "mongoose";
import { ExerciseResult } from "../exercises/exercise-result.model.js";
import { Exercise } from "../exercises/exercise.model.js";
import { ReadingAttempt } from "../reading/reading-attempt.model.js";
import { ReadingPassage } from "../reading/reading.model.js";
import { computeStreaks, todayInTimeZone } from "./progress.streak.js";
import type { HistoryQuery } from "./progress.validation.js";

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

function pagination(query: HistoryQuery, total: number) {
  return {
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.ceil(total / query.limit),
  };
}

// ----------------------------------------------------------------- history

export async function getListeningHistory(userId: string, query: HistoryQuery) {
  const [results, total] = await Promise.all([
    ExerciseResult.find({ userId })
      .select("-userText")
      .sort({ completedAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    ExerciseResult.countDocuments({ userId }),
  ]);

  const exercises = await Exercise.find({
    _id: { $in: results.map((r) => r.exerciseId) },
  }).select("slug title difficulty category");

  const exerciseById = new Map(exercises.map((e) => [e._id.toString(), e]));

  return {
    items: results.map((result) => {
      const exercise = exerciseById.get(result.exerciseId.toString());

      return {
        id: result._id.toString(),
        exercise: exercise
          ? {
              id: exercise._id.toString(),
              slug: exercise.slug,
              title: exercise.title,
              difficulty: exercise.difficulty,
              category: exercise.category,
            }
          : null, // the exercise was deleted after the learner finished it
        accuracy: result.accuracy,
        mistakes: result.mistakes,
        totalWords: result.totalWords,
        completedAt: result.completedAt,
      };
    }),
    pagination: pagination(query, total),
  };
}

export async function getReadingHistory(userId: string, query: HistoryQuery) {
  const filter = { userId, status: "completed" as const };

  const [attempts, total] = await Promise.all([
    ReadingAttempt.find(filter)
      .select("-answers")
      .sort({ completedAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    ReadingAttempt.countDocuments(filter),
  ]);

  const passages = await ReadingPassage.find({
    _id: { $in: attempts.map((a) => a.passageId) },
  }).select("slug title level");

  const passageById = new Map(passages.map((p) => [p._id.toString(), p]));

  return {
    items: attempts.map((attempt) => {
      const passage = passageById.get(attempt.passageId.toString());

      return {
        id: attempt._id.toString(),
        passage: passage
          ? {
              id: passage._id.toString(),
              slug: passage.slug,
              title: passage.title,
              level: passage.level,
            }
          : null,
        trueFalseCorrect: attempt.trueFalseCorrect,
        trueFalseTotal: attempt.trueFalseTotal,
        fillBlankCorrect: attempt.fillBlankCorrect,
        fillBlankTotal: attempt.fillBlankTotal,
        totalCorrect: attempt.totalCorrect,
        totalQuestions: attempt.totalQuestions,
        scorePercentage: attempt.scorePercentage ?? 0,
        completedAt: attempt.completedAt ?? null,
      };
    }),
    pagination: pagination(query, total),
  };
}

// ------------------------------------------------------------------- stats

interface SkillAggregate {
  attempts: number;
  distinct: number;
  average: number;
  best: number;
  last: Date;
  mistakes?: number;
}

export async function getStats(userId: string, timezone: string) {
  const id = new mongoose.Types.ObjectId(userId);
  const dayOf = (field: string) => ({
    $dateToString: { format: "%Y-%m-%d", date: field, timezone },
  });

  const [listeningRows, readingRows, listeningDays, readingDays] =
    await Promise.all([
      ExerciseResult.aggregate<SkillAggregate>([
        { $match: { userId: id } },
        {
          $group: {
            _id: null,
            attempts: { $sum: 1 },
            exercises: { $addToSet: "$exerciseId" },
            average: { $avg: "$accuracy" },
            best: { $max: "$accuracy" },
            mistakes: { $sum: "$mistakes" },
            last: { $max: "$completedAt" },
          },
        },
        {
          $project: {
            _id: 0,
            attempts: 1,
            distinct: { $size: "$exercises" },
            average: 1,
            best: 1,
            mistakes: 1,
            last: 1,
          },
        },
      ]),
      ReadingAttempt.aggregate<SkillAggregate>([
        { $match: { userId: id, status: "completed" } },
        {
          $group: {
            _id: null,
            attempts: { $sum: 1 },
            passages: { $addToSet: "$passageId" },
            average: { $avg: "$scorePercentage" },
            best: { $max: "$scorePercentage" },
            last: { $max: "$completedAt" },
          },
        },
        {
          $project: {
            _id: 0,
            attempts: 1,
            distinct: { $size: "$passages" },
            average: 1,
            best: 1,
            last: 1,
          },
        },
      ]),
      ExerciseResult.aggregate<{ _id: string }>([
        { $match: { userId: id } },
        { $group: { _id: dayOf("$completedAt") } },
      ]),
      ReadingAttempt.aggregate<{ _id: string }>([
        { $match: { userId: id, status: "completed" } },
        { $group: { _id: dayOf("$completedAt") } },
      ]),
    ]);

  const listening = listeningRows[0];
  const reading = readingRows[0];

  const activeDays = [
    ...new Set([...listeningDays, ...readingDays].map((row) => row._id)),
  ];
  const { current, longest } = computeStreaks(
    activeDays,
    todayInTimeZone(timezone)
  );

  const lastTimes = [listening?.last, reading?.last].filter(
    (date): date is Date => date instanceof Date
  );
  const lastActivityAt =
    lastTimes.length > 0
      ? new Date(Math.max(...lastTimes.map((d) => d.getTime())))
      : null;

  return {
    listening: {
      attempts: listening?.attempts ?? 0,
      exercisesCompleted: listening?.distinct ?? 0,
      averageAccuracy: listening ? oneDecimal(listening.average) : null,
      bestAccuracy: listening?.best ?? null,
      totalMistakes: listening?.mistakes ?? 0,
      lastActivityAt: listening?.last ?? null,
    },
    reading: {
      attempts: reading?.attempts ?? 0,
      passagesCompleted: reading?.distinct ?? 0,
      averageScore: reading ? oneDecimal(reading.average) : null,
      bestScore: reading?.best ?? null,
      lastActivityAt: reading?.last ?? null,
    },
    activity: {
      totalAttempts: (listening?.attempts ?? 0) + (reading?.attempts ?? 0),
      activeDays: activeDays.length,
      currentStreak: current,
      longestStreak: longest,
      timezone,
      lastActivityAt,
    },
  };
}
