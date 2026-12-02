import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../../src/app.js";
import { ExerciseResult } from "../../src/modules/exercises/exercise-result.model.js";
import { Exercise } from "../../src/modules/exercises/exercise.model.js";
import { ReadingAttempt } from "../../src/modules/reading/reading-attempt.model.js";
import { ReadingPassage } from "../../src/modules/reading/reading.model.js";
import { clearTestDb, startTestDb, stopTestDb } from "../helpers/db.js";
import { at, bearer, createExercise, createUser } from "../helpers/users.js";

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const oid = (id: string) => new mongoose.Types.ObjectId(id);

async function addListening(
  userId: string,
  exerciseId: mongoose.Types.ObjectId,
  accuracy: number,
  mistakes: number,
  completedAt: Date
) {
  return ExerciseResult.create({
    userId: oid(userId),
    exerciseId,
    userText: "private typed text",
    accuracy,
    mistakes,
    totalWords: 10,
    completedAt,
  });
}

async function createPassage(slug: string) {
  return ReadingPassage.create({
    slug,
    title: `Passage ${slug}`,
    level: "Elementary",
    content: "Text.",
    published: true,
  });
}

async function addReading(
  userId: string,
  passageId: mongoose.Types.ObjectId,
  scorePercentage: number,
  completedAt: Date | null
) {
  return ReadingAttempt.create({
    userId: oid(userId),
    passageId,
    status: completedAt ? "completed" : "in_progress",
    totalQuestions: 4,
    totalCorrect: Math.round((scorePercentage / 100) * 4),
    scorePercentage: completedAt ? scorePercentage : undefined,
    completedAt: completedAt ?? undefined,
  });
}

describe("GET /api/progress/listening", () => {
  it("lists my results newest first, with exercise info and no typed text", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("bus-stop", "The Bus Stop");
    await addListening(me.id, exercise._id, 70, 3, at(3));
    await addListening(me.id, exercise._id, 90, 1, at(1));
    await addListening(me.id, exercise._id, 80, 2, at(2));

    const res = await request(app).get("/api/progress/listening").set(bearer(me.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { accuracy: number }) => i.accuracy)).toEqual([90, 80, 70]);
    expect(res.body.items[0].exercise).toMatchObject({ slug: "bus-stop", title: "The Bus Stop" });
    expect(res.body.pagination).toMatchObject({ total: 3, totalPages: 1 });
    expect(JSON.stringify(res.body)).not.toContain("private typed text");
  });

  it("paginates", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("bus-stop");
    for (let i = 1; i <= 5; i++) await addListening(me.id, exercise._id, 50 + i, 0, at(i));

    const page2 = await request(app)
      .get("/api/progress/listening?limit=2&page=2")
      .set(bearer(me.accessToken));

    expect(page2.body.items).toHaveLength(2);
    expect(page2.body.pagination).toMatchObject({ page: 2, total: 5, totalPages: 3 });
  });

  it("never shows other users' results", async () => {
    const me = await createUser("Maria Lopez");
    const other = await createUser("Other Person");
    const exercise = await createExercise("bus-stop");
    await addListening(other.id, exercise._id, 100, 0, at(1));

    const res = await request(app).get("/api/progress/listening").set(bearer(me.accessToken));

    expect(res.body.items).toHaveLength(0);
  });

  it("keeps results whose exercise was deleted (exercise: null)", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("gone");
    await addListening(me.id, exercise._id, 88, 1, at(1));
    await Exercise.deleteOne({ _id: exercise._id });

    const res = await request(app).get("/api/progress/listening").set(bearer(me.accessToken));

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].exercise).toBeNull();
  });
});

describe("GET /api/progress/reading", () => {
  it("lists only my completed attempts, newest first", async () => {
    const me = await createUser("Maria Lopez");
    const other = await createUser("Other Person");
    const p1 = await createPassage("one");
    const p2 = await createPassage("two");
    await addReading(me.id, p1._id, 50, at(2));
    await addReading(me.id, p2._id, 75, at(1));
    await addReading(me.id, p1._id, 0, null); // in progress: hidden
    await addReading(other.id, p1._id, 100, at(1)); // someone else: hidden

    const res = await request(app).get("/api/progress/reading").set(bearer(me.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { scorePercentage: number }) => i.scorePercentage)).toEqual([75, 50]);
    expect(res.body.items[0].passage).toMatchObject({ slug: "two", level: "Elementary" });
    expect(res.body.pagination.total).toBe(2);
    expect(JSON.stringify(res.body)).not.toContain("questionKey"); // no raw answers
  });
});

describe("GET /api/progress/stats", () => {
  it("returns zeros and nulls for a brand-new learner", async () => {
    const me = await createUser("Maria Lopez");

    const res = await request(app).get("/api/progress/stats").set(bearer(me.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.listening).toMatchObject({ attempts: 0, averageAccuracy: null, bestAccuracy: null });
    expect(res.body.reading).toMatchObject({ attempts: 0, averageScore: null, bestScore: null });
    expect(res.body.activity).toMatchObject({
      totalAttempts: 0, currentStreak: 0, longestStreak: 0, lastActivityAt: null,
    });
  });

  it("aggregates listening and reading statistics", async () => {
    const me = await createUser("Maria Lopez");
    const e1 = await createExercise("one");
    const e2 = await createExercise("two");
    await addListening(me.id, e1._id, 80, 4, at(3));
    await addListening(me.id, e1._id, 90, 2, at(2));
    await addListening(me.id, e2._id, 100, 0, at(1));

    const p1 = await createPassage("one");
    const p2 = await createPassage("two");
    await addReading(me.id, p1._id, 50, at(2));
    await addReading(me.id, p2._id, 75, at(1));
    await addReading(me.id, p2._id, 0, null); // in progress: ignored

    const res = await request(app).get("/api/progress/stats").set(bearer(me.accessToken));

    expect(res.body.listening).toMatchObject({
      attempts: 3, exercisesCompleted: 2, averageAccuracy: 90, bestAccuracy: 100, totalMistakes: 6,
    });
    expect(res.body.reading).toMatchObject({
      attempts: 2, passagesCompleted: 2, averageScore: 62.5, bestScore: 75,
    });
    expect(res.body.activity).toMatchObject({ totalAttempts: 5, activeDays: 3, timezone: "UTC" });
  });

  it("computes streaks across listening and reading activity", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("one");
    const passage = await createPassage("one");
    await addListening(me.id, exercise._id, 90, 1, at(0));
    await addListening(me.id, exercise._id, 90, 1, at(2));
    await addReading(me.id, passage._id, 100, at(1)); // fills the gap on day -1
    await addListening(me.id, exercise._id, 90, 1, at(6)); // after a gap

    const res = await request(app).get("/api/progress/stats").set(bearer(me.accessToken));

    expect(res.body.activity).toMatchObject({ activeDays: 4, currentStreak: 3, longestStreak: 3 });
  });

  it("keeps the streak alive when the last activity was yesterday", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("one");
    await addListening(me.id, exercise._id, 90, 1, at(1));
    await addListening(me.id, exercise._id, 90, 1, at(2));

    const res = await request(app).get("/api/progress/stats").set(bearer(me.accessToken));

    expect(res.body.activity.currentStreak).toBe(2);
  });

  it("splits days by the learner's time zone", async () => {
    const me = await createUser("Maria Lopez");
    const exercise = await createExercise("one");
    // 23:30 UTC and 00:30 UTC next day: two UTC days, but ONE day in Berlin (CET).
    await addListening(me.id, exercise._id, 90, 1, new Date("2026-03-10T23:30:00Z"));
    await addListening(me.id, exercise._id, 90, 1, new Date("2026-03-11T00:30:00Z"));

    const utc = await request(app).get("/api/progress/stats").set(bearer(me.accessToken));
    const berlin = await request(app)
      .get("/api/progress/stats?timezone=Europe/Berlin")
      .set(bearer(me.accessToken));

    expect(utc.body.activity).toMatchObject({ activeDays: 2, longestStreak: 2, timezone: "UTC" });
    expect(berlin.body.activity).toMatchObject({ activeDays: 1, longestStreak: 1, timezone: "Europe/Berlin" });
  });

  it("rejects unknown time zones", async () => {
    const me = await createUser("Maria Lopez");

    const res = await request(app)
      .get("/api/progress/stats?timezone=Mars/Olympus")
      .set(bearer(me.accessToken));

    expect(res.status).toBe(400);
  });
});
