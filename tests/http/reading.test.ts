import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app.js";

const ID = "507f1f77bcf86cd799439011";

// None of these reach the database: every request is rejected earlier.
describe("Reading routes: validation and authentication", () => {
  it("validates list query parameters", async () => {
    expect((await request(app).get("/api/reading/passages?level=Expert")).status).toBe(400);
    expect((await request(app).get("/api/reading/passages?limit=500")).status).toBe(400);
    expect((await request(app).get("/api/reading/passages?page=0")).status).toBe(400);
  });

  it("rejects passage references that are neither an id nor a slug", async () => {
    expect((await request(app).get("/api/reading/passages/bad_slug!")).status).toBe(400);
    expect((await request(app).get("/api/reading/passages/-leading-dash")).status).toBe(400);
    expect((await request(app).get("/api/reading/passages/UPPER%20CASE")).status).toBe(400);
  });

  it("requires authentication to start, submit and read results", async () => {
    const start = await request(app).post(`/api/reading/passages/${ID}/attempts`);
    const submit = await request(app)
      .post(`/api/reading/attempts/${ID}/submit`)
      .send({ answers: {} });
    const results = await request(app).get(`/api/reading/attempts/${ID}/results`);

    expect(start.status).toBe(401);
    expect(submit.status).toBe(401);
    expect(results.status).toBe(401);
  });
});
