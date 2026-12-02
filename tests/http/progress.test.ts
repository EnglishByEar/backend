import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app.js";

// None of these reach the database: every request is rejected earlier.
describe("Profile, progress and leaderboard: authentication and validation", () => {
  it.each([
    ["get", "/api/users/me"],
    ["patch", "/api/users/me"],
    ["get", "/api/progress/listening"],
    ["get", "/api/progress/reading"],
    ["get", "/api/progress/stats"],
    ["get", "/api/leaderboard/me"],
  ] as const)("%s %s requires authentication", async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
  });

  it("validates leaderboard query parameters", async () => {
    expect((await request(app).get("/api/leaderboard?period=daily")).status).toBe(400);
    expect((await request(app).get("/api/leaderboard?limit=abc")).status).toBe(400);
  });
});
