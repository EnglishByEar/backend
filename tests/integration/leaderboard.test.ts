import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../../src/app.js";
import { ExerciseResult } from "../../src/modules/exercises/exercise-result.model.js";
import { leaderboardScore } from "../../src/modules/leaderboard/leaderboard.score.js";
import { clearTestDb, startTestDb, stopTestDb } from "../helpers/db.js";
import { at, bearer, createExercise, createUser } from "../helpers/users.js";

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

async function addResults(userId: string, accuracies: number[], completedAt = new Date()) {
  const exercise = await createExercise(`ex-${userId}-${accuracies.join("-")}-${completedAt.getTime()}`);

  await ExerciseResult.insertMany(
    accuracies.map((accuracy) => ({
      userId: new mongoose.Types.ObjectId(userId),
      exerciseId: exercise._id,
      userText: "x",
      accuracy,
      mistakes: 0,
      totalWords: 10,
      completedAt,
    }))
  );
}

async function seedRanking() {
  const alice = await createUser("Alice A", { username: "alice" });
  const bob = await createUser("Bob B", { username: "bob" });
  const carol = await createUser("Carol C", { username: "carol" });
  const gina = await createUser("Gina G", { username: "gina" });
  const nameless = await createUser("Nameless N"); // no username
  const dave = await createUser("Dave D", { username: "dave" });
  const eve = await createUser("Eve E", { username: "eve", isActive: false });
  const nobody = await createUser("No Results", { username: "nobody" });

  await addResults(alice.id, [100, 100, 100]); // 3 * 10 + 3 * 20 = 90
  await addResults(bob.id, [90, 90]); // avg 90 -> 2 * 10 + 2 * 15 = 50
  await addResults(carol.id, [90, 91]); // avg 90.5 -> 91 -> 50 (tie with bob)
  await addResults(gina.id, [70, 71]); // avg 70.5 -> rounds UP to 71 -> bonus 10 -> 40
  await addResults(nameless.id, [60]); // 10 + 5 = 15
  await addResults(dave.id, [40]); // 10 + 0 = 10
  await addResults(eve.id, [100, 100, 100, 100, 100]); // inactive: excluded

  return { alice, bob, carol, gina, nameless, dave, eve, nobody };
}

describe("GET /api/leaderboard", () => {
  it("ranks learners by the old score formula with tie-aware ranks", async () => {
    await seedRanking();

    const res = await request(app).get("/api/leaderboard"); // public: no token

    expect(res.status).toBe(200);
    expect(res.body.period).toBe("allTime");
    expect(
      res.body.entries.map((e: { rank: number; username: string; score: number }) => [e.rank, e.username, e.score])
    ).toEqual([
      [1, "alice", 90],
      [2, "bob", 50], // tie: same rank, ordered by username
      [2, "carol", 50],
      [4, "gina", 40], // next rank skips (1, 2, 2, 4)
      [5, "User", 15], // no username -> "User", never the real name
      [6, "dave", 10],
    ]);
  });

  it("matches the JS formula and exposes only public fields", async () => {
    await seedRanking();

    const res = await request(app).get("/api/leaderboard");

    for (const entry of res.body.entries) {
      expect(entry.score).toBe(leaderboardScore(entry.exercises, entry.accuracy));
      expect(Object.keys(entry).sort()).toEqual(
        ["accuracy", "avatarUrl", "exercises", "rank", "score", "userId", "username"]
      );
    }

    const body = JSON.stringify(res.body);
    expect(body).not.toContain("example.com"); // no emails
    expect(body).not.toContain("Alice A"); // no real names
    expect(body).not.toContain("Nameless");
  });

  it("rounds average accuracy half-up (70.5 -> 71, which earns the 10 bonus)", async () => {
    await seedRanking();

    const res = await request(app).get("/api/leaderboard");
    const gina = res.body.entries.find((e: { username: string }) => e.username === "gina");

    expect(gina).toMatchObject({ accuracy: 71, score: 40 });
  });

  it("excludes deactivated users without disturbing the ranks", async () => {
    await seedRanking();

    const res = await request(app).get("/api/leaderboard");

    expect(res.body.entries.some((e: { username: string }) => e.username === "eve")).toBe(false);
    expect(res.body.entries[0].username).toBe("alice");
  });

  it("includes the avatar when set", async () => {
    const { alice } = await seedRanking();
    await request(app)
      .patch("/api/users/me")
      .set(bearer(alice.accessToken))
      .send({ avatarUrl: "https://cdn.example.com/alice.png" });

    const res = await request(app).get("/api/leaderboard");

    expect(res.body.entries[0].avatarUrl).toBe("https://cdn.example.com/alice.png");
    expect(res.body.entries[1].avatarUrl).toBeNull();
  });

  it("limits the list, clamping out-of-range limits like the old SQL", async () => {
    await seedRanking();

    const two = await request(app).get("/api/leaderboard?limit=2");
    const zero = await request(app).get("/api/leaderboard?limit=0");
    const huge = await request(app).get("/api/leaderboard?limit=9999");

    expect(two.body.entries).toHaveLength(2);
    expect(zero.body.entries).toHaveLength(1);
    expect(huge.body.entries).toHaveLength(6);
  });

  it("filters by period: weekly, monthly and allTime", async () => {
    const x = await createUser("Xavier X", { username: "xavier" });
    await addResults(x.id, [100, 100], at(1)); // this week
    await addResults(x.id, [100], at(20)); // this month, not this week
    await addResults(x.id, [100, 100, 100], at(40)); // older than a month

    const get = async (period: string) =>
      (await request(app).get(`/api/leaderboard?period=${period}`)).body.entries[0];

    expect(await get("weekly")).toMatchObject({ exercises: 2, score: 60 });
    expect(await get("monthly")).toMatchObject({ exercises: 3, score: 90 });
    expect(await get("allTime")).toMatchObject({ exercises: 6, score: 180 });
  });

  it("is empty when nobody has results", async () => {
    await createUser("Alone A");

    const res = await request(app).get("/api/leaderboard");

    expect(res.body.entries).toEqual([]);
  });
});

describe("GET /api/leaderboard/me", () => {
  it("returns my rank among everyone, including ties", async () => {
    const { carol, alice } = await seedRanking();

    const mine = await request(app).get("/api/leaderboard/me").set(bearer(carol.accessToken));
    const top = await request(app).get("/api/leaderboard/me").set(bearer(alice.accessToken));

    expect(mine.status).toBe(200);
    expect(mine.body.entry).toMatchObject({ rank: 2, username: "carol", score: 50, exercises: 2 });
    expect(top.body.entry).toMatchObject({ rank: 1, score: 90 });
  });

  it("is null when I have no results in the period", async () => {
    const { nobody } = await seedRanking();

    const res = await request(app).get("/api/leaderboard/me").set(bearer(nobody.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.entry).toBeNull();
  });

  it("respects the period", async () => {
    const x = await createUser("Xavier X", { username: "xavier" });
    await addResults(x.id, [100], at(40));

    const allTime = await request(app).get("/api/leaderboard/me").set(bearer(x.accessToken));
    const weekly = await request(app)
      .get("/api/leaderboard/me?period=weekly")
      .set(bearer(x.accessToken));

    expect(allTime.body.entry).toMatchObject({ rank: 1 });
    expect(weekly.body.entry).toBeNull();
  });
});
