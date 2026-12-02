import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app.js";
import { ReadingPassage } from "../../src/modules/reading/reading.model.js";
import { ReadingAnswerKey } from "../../src/modules/reading/reading-answer-key.model.js";
import { ReadingAttempt } from "../../src/modules/reading/reading-attempt.model.js";
import { clearTestDb, startTestDb, stopTestDb } from "../helpers/db.js";
import { registerAndLogin } from "../helpers/auth.js";

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const otherUser = {
  name: "Other User",
  email: "other@example.com",
  password: "another-long-password",
};

async function seedPassages() {
  const published = await ReadingPassage.create({
    slug: "farmers-market",
    title: "A Saturday at the Market",
    level: "Elementary",
    content: "Maria goes to the market every Saturday. Tom sells honey.",
    estimatedReadingMinutes: 2,
    published: true,
    questions: [
      { key: "tf-1", type: "true_false", text: "Maria goes on Saturdays.", sortOrder: 1 },
      { key: "tf-2", type: "true_false", text: "Tom sells bread.", sortOrder: 2 },
      { key: "fb-1", type: "fill_blank", text: "Honey is sold at a _____.", sortOrder: 1 },
      { key: "fb-2", type: "fill_blank", text: "My _____ lives next door.", sortOrder: 2 },
    ],
    vocabulary: [
      { word: "stall", definition: "a small table where goods are sold" },
      { word: "neighbor", definition: "a person who lives near you", exampleSentence: "My neighbor is kind." },
    ],
  });

  await ReadingAnswerKey.create({
    passageId: published._id,
    answers: [
      { questionKey: "tf-1", correctAnswer: "true", explanation: "She goes every Saturday." },
      { questionKey: "tf-2", correctAnswer: "false", explanation: "Tom sells honey." },
      { questionKey: "fb-1", correctAnswer: "stall", vocabularyWord: "stall" },
      { questionKey: "fb-2", correctAnswer: "neighbor", acceptedAnswers: ["neighbour"], vocabularyWord: "neighbor" },
    ],
  });

  const draft = await ReadingPassage.create({
    slug: "draft",
    title: "Unfinished",
    level: "Advanced",
    content: "Not ready.",
    published: false,
  });

  return { published, draft };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function startAttempt(token: string, passageId: string) {
  return request(app)
    .post(`/api/reading/passages/${passageId}/attempts`)
    .set(auth(token));
}

const perfectAnswers = { "tf-1": "true", "tf-2": "false", "fb-1": "stall", "fb-2": "neighbor" };

describe("GET /api/reading/passages", () => {
  it("lists only published passages with question counts and no answers", async () => {
    await seedPassages();

    const res = await request(app).get("/api/reading/passages");

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      slug: "farmers-market",
      level: "Elementary",
      questionCount: 4,
    });
    expect(res.body.items[0].content).toBeUndefined();
    expect(res.body.pagination).toMatchObject({ total: 1, totalPages: 1 });
  });

  it("filters by level", async () => {
    await seedPassages();

    const none = await request(app).get("/api/reading/passages?level=Advanced");
    expect(none.body.items).toHaveLength(0); // the Advanced one is unpublished

    const some = await request(app).get("/api/reading/passages?level=Elementary");
    expect(some.body.items).toHaveLength(1);
  });
});

describe("GET /api/reading/passages/:id", () => {
  it("returns content, ordered questions and vocabulary, but never answers", async () => {
    const { published } = await seedPassages();

    const res = await request(app).get(`/api/reading/passages/${published.id}`);

    expect(res.status).toBe(200);
    expect(res.body.passage.content).toContain("Maria goes");
    expect(res.body.passage.questions.map((q: { id: string }) => q.id)).toEqual([
      "tf-1", "tf-2", "fb-1", "fb-2",
    ]);
    expect(res.body.passage.vocabulary.map((v: { word: string }) => v.word)).toEqual([
      "neighbor", "stall",
    ]);

    const body = JSON.stringify(res.body);
    expect(body).not.toContain("correctAnswer");
    expect(body).not.toContain("explanation");
    expect(body).not.toContain("She goes every Saturday");
    expect(body).not.toContain("neighbour"); // accepted alternative
  });

  it("404s for unknown and unpublished passages", async () => {
    const { draft } = await seedPassages();

    expect((await request(app).get(`/api/reading/passages/${draft.id}`)).status).toBe(404);
    expect(
      (await request(app).get("/api/reading/passages/507f1f77bcf86cd799439011")).status
    ).toBe(404);
  });
});

describe("POST /api/reading/passages/:id/attempts", () => {
  it("opens an attempt (201) and is idempotent afterwards (200, same id)", async () => {
    const { published } = await seedPassages();
    const { accessToken } = await registerAndLogin();

    const first = await startAttempt(accessToken, published.id);
    const second = await startAttempt(accessToken, published.id);

    expect(first.status).toBe(201);
    expect(first.body.attempt.status).toBe("in_progress");
    expect(second.status).toBe(200);
    expect(second.body.attempt.id).toBe(first.body.attempt.id);
    expect(await ReadingAttempt.countDocuments()).toBe(1);
  });

  it("never creates duplicates under concurrent requests", async () => {
    const { published } = await seedPassages();
    const { accessToken } = await registerAndLogin();

    const responses = await Promise.all(
      Array.from({ length: 6 }, () => startAttempt(accessToken, published.id))
    );

    expect(responses.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(responses.map((r) => r.body.attempt.id)).size).toBe(1);
    expect(await ReadingAttempt.countDocuments()).toBe(1);
  });

  it("gives each user their own attempt", async () => {
    const { published } = await seedPassages();
    const a = await registerAndLogin();
    const b = await registerAndLogin(otherUser);

    const first = await startAttempt(a.accessToken, published.id);
    const second = await startAttempt(b.accessToken, published.id);

    expect(first.body.attempt.id).not.toBe(second.body.attempt.id);
  });

  it("404s for unpublished or unknown passages", async () => {
    const { draft } = await seedPassages();
    const { accessToken } = await registerAndLogin();

    expect((await startAttempt(accessToken, draft.id)).status).toBe(404);
    expect((await startAttempt(accessToken, "507f1f77bcf86cd799439011")).status).toBe(404);
  });

  it("allows a fresh attempt after the previous one is completed", async () => {
    const { published } = await seedPassages();
    const { accessToken } = await registerAndLogin();

    const first = await startAttempt(accessToken, published.id);
    await request(app)
      .post(`/api/reading/attempts/${first.body.attempt.id}/submit`)
      .set(auth(accessToken))
      .send({ answers: perfectAnswers });

    const second = await startAttempt(accessToken, published.id);

    expect(second.status).toBe(201);
    expect(second.body.attempt.id).not.toBe(first.body.attempt.id);
  });
});

describe("POST /api/reading/attempts/:attemptId/submit", () => {
  async function openAttempt() {
    const { published } = await seedPassages();
    const user = await registerAndLogin();
    const attempt = await startAttempt(user.accessToken, published.id);

    return { token: user.accessToken, attemptId: attempt.body.attempt.id as string };
  }

  const submit = (token: string, attemptId: string, body: unknown) =>
    request(app)
      .post(`/api/reading/attempts/${attemptId}/submit`)
      .set(auth(token))
      .send(body as object);

  it("grades a perfect submission and reveals answers and explanations", async () => {
    const { token, attemptId } = await openAttempt();

    const res = await submit(token, attemptId, { answers: perfectAnswers });

    expect(res.status).toBe(200);
    expect(res.body.attempt).toMatchObject({
      totalCorrect: 4,
      totalQuestions: 4,
      scorePercentage: 100,
      trueFalseCorrect: 2,
      fillBlankCorrect: 2,
      passageTitle: "A Saturday at the Market",
    });
    expect(res.body.questions[0]).toMatchObject({
      id: "tf-1",
      isCorrect: true,
      correctAnswer: "true",
      explanation: "She goes every Saturday.",
    });
    expect(res.body.vocabulary).toHaveLength(2);
  });

  it("counts wrong and missing answers as incorrect", async () => {
    const { token, attemptId } = await openAttempt();

    const res = await submit(token, attemptId, {
      answers: { "tf-1": "false", "fb-1": "market" },
    });

    expect(res.body.attempt).toMatchObject({
      totalCorrect: 0,
      totalQuestions: 4,
      scorePercentage: 0,
    });
    expect(res.body.questions.find((q: { id: string }) => q.id === "tf-2").userAnswer).toBeNull();
  });

  it("is forgiving about case, spacing and accepted spellings", async () => {
    const { token, attemptId } = await openAttempt();

    const res = await submit(token, attemptId, {
      answers: { "tf-1": true, "tf-2": "  FALSE ", "fb-1": " Stall ", "fb-2": "Neighbour" },
    });

    expect(res.body.attempt.scorePercentage).toBe(100);
  });

  it("rejects unknown question ids and malformed bodies", async () => {
    const { token, attemptId } = await openAttempt();

    const unknown = await submit(token, attemptId, { answers: { "tf-99": "true" } });
    expect(unknown.status).toBe(400);

    const malformed = await submit(token, attemptId, { answers: ["true"] });
    expect(malformed.status).toBe(400);

    const missing = await submit(token, attemptId, {});
    expect(missing.status).toBe(400);

    // A rejected submission must not complete the attempt.
    expect((await ReadingAttempt.findById(attemptId))?.status).toBe("in_progress");
  });

  it("is idempotent: a second submission returns the original results", async () => {
    const { token, attemptId } = await openAttempt();

    const first = await submit(token, attemptId, { answers: perfectAnswers });
    const second = await submit(token, attemptId, { answers: { "tf-1": "false" } });

    expect(second.status).toBe(200);
    expect(second.body.attempt.scorePercentage).toBe(first.body.attempt.scorePercentage);
    expect(second.body.attempt.completedAt).toBe(first.body.attempt.completedAt);
  });

  it("handles concurrent submissions without double-completing", async () => {
    const { token, attemptId } = await openAttempt();

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => submit(token, attemptId, { answers: perfectAnswers }))
    );

    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(new Set(responses.map((r) => r.body.attempt.completedAt)).size).toBe(1);
  });

  it("hides other users' attempts (404, not 403)", async () => {
    const { attemptId } = await openAttempt();
    const intruder = await registerAndLogin(otherUser);

    const res = await submit(intruder.accessToken, attemptId, { answers: perfectAnswers });

    expect(res.status).toBe(404);
    expect((await ReadingAttempt.findById(attemptId))?.status).toBe("in_progress");
  });
});

describe("GET /api/reading/attempts/:attemptId/results", () => {
  it("returns results for the owner once completed", async () => {
    const { published } = await seedPassages();
    const { accessToken } = await registerAndLogin();
    const attempt = await startAttempt(accessToken, published.id);
    const attemptId = attempt.body.attempt.id;

    await request(app)
      .post(`/api/reading/attempts/${attemptId}/submit`)
      .set(auth(accessToken))
      .send({ answers: perfectAnswers });

    const res = await request(app)
      .get(`/api/reading/attempts/${attemptId}/results`)
      .set(auth(accessToken));

    expect(res.status).toBe(200);
    expect(res.body.attempt.scorePercentage).toBe(100);
    expect(res.body.questions).toHaveLength(4);
  });

  it("is a 409 while the attempt is still in progress (no answer leak)", async () => {
    const { published } = await seedPassages();
    const { accessToken } = await registerAndLogin();
    const attempt = await startAttempt(accessToken, published.id);

    const res = await request(app)
      .get(`/api/reading/attempts/${attempt.body.attempt.id}/results`)
      .set(auth(accessToken));

    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain("correctAnswer");
  });

  it("404s for other users' attempts", async () => {
    const { published } = await seedPassages();
    const owner = await registerAndLogin();
    const attempt = await startAttempt(owner.accessToken, published.id);
    const intruder = await registerAndLogin(otherUser);

    const res = await request(app)
      .get(`/api/reading/attempts/${attempt.body.attempt.id}/results`)
      .set(auth(intruder.accessToken));

    expect(res.status).toBe(404);
  });
});
