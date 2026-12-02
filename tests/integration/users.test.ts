import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app.js";
import { clearTestDb, startTestDb, stopTestDb } from "../helpers/db.js";
import { bearer, createUser } from "../helpers/users.js";

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const patchMe = (token: string, body: object) =>
  request(app).patch("/api/users/me").set(bearer(token)).send(body);

describe("GET /api/users/me", () => {
  it("returns the profile without secrets and with null optional fields", async () => {
    const { accessToken } = await createUser("Maria Lopez");

    const res = await request(app).get("/api/users/me").set(bearer(accessToken));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      name: "Maria Lopez",
      email: "marialopez@example.com",
      username: null,
      avatarUrl: null,
    });
    expect(JSON.stringify(res.body)).not.toContain("password");
  });
});

describe("PATCH /api/users/me", () => {
  it("updates name, username (normalised to lowercase) and avatar", async () => {
    const { accessToken } = await createUser("Maria Lopez");

    const res = await patchMe(accessToken, {
      name: "Maria L.",
      username: "  Maria_L  ",
      avatarUrl: "https://cdn.example.com/maria.png",
    });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      name: "Maria L.",
      username: "maria_l",
      avatarUrl: "https://cdn.example.com/maria.png",
    });
  });

  it("only changes the fields that were sent", async () => {
    const { accessToken } = await createUser("Maria Lopez");
    await patchMe(accessToken, { username: "maria" });

    const res = await patchMe(accessToken, { name: "Maria Lopez-Garcia" });

    expect(res.body.user).toMatchObject({ name: "Maria Lopez-Garcia", username: "maria" });
  });

  it("rejects a username that is already taken (case-insensitive) with 409", async () => {
    const first = await createUser("First User");
    const second = await createUser("Second User");
    await patchMe(first.accessToken, { username: "taken" });

    const res = await patchMe(second.accessToken, { username: "TAKEN" });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Username is already taken");
  });

  it("lets many users stay without a username (sparse unique index)", async () => {
    const a = await createUser("User A");
    const b = await createUser("User B");

    expect((await patchMe(a.accessToken, { name: "User Aa" })).status).toBe(200);
    expect((await patchMe(b.accessToken, { name: "User Bb" })).status).toBe(200);
  });

  it("clears username and avatar with null, freeing the username", async () => {
    const first = await createUser("First User");
    const second = await createUser("Second User");
    await patchMe(first.accessToken, {
      username: "freeme",
      avatarUrl: "https://cdn.example.com/a.png",
    });

    const cleared = await patchMe(first.accessToken, { username: null, avatarUrl: null });
    expect(cleared.body.user).toMatchObject({ username: null, avatarUrl: null });

    expect((await patchMe(second.accessToken, { username: "freeme" })).status).toBe(200);
  });

  it("validates input", async () => {
    const { accessToken } = await createUser("Maria Lopez");

    for (const body of [
      {},
      { username: "ab" },
      { username: "has space" },
      { username: "x".repeat(21) },
      { avatarUrl: "http://insecure.example.com/a.png" },
      { avatarUrl: "not a url" },
      { name: "A" },
    ]) {
      expect((await patchMe(accessToken, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});
