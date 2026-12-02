import { describe, expect, it } from "vitest";
import {
  accuracyBonus,
  leaderboardScore,
  periodStart,
  roundHalfUp,
} from "../../src/modules/leaderboard/leaderboard.score.js";

describe("accuracyBonus (thresholds are strictly greater-than)", () => {
  it.each([
    [100, 20], [96, 20], [95, 15],
    [86, 15], [85, 10],
    [71, 10], [70, 5],
    [51, 5], [50, 0], [0, 0],
  ])("average %i -> bonus %i", (accuracy, bonus) => {
    expect(accuracyBonus(accuracy)).toBe(bonus);
  });
});

describe("leaderboardScore", () => {
  it("is exercises * 10 plus exercises * bonus", () => {
    expect(leaderboardScore(3, 100)).toBe(90);
    expect(leaderboardScore(2, 90)).toBe(50);
    expect(leaderboardScore(1, 40)).toBe(10);
    expect(leaderboardScore(0, 100)).toBe(0);
  });
});

describe("roundHalfUp", () => {
  it("rounds halves up like Postgres (not to even like MongoDB $round)", () => {
    expect(roundHalfUp(70.5)).toBe(71);
    expect(roundHalfUp(71.5)).toBe(72);
    expect(roundHalfUp(70.49)).toBe(70);
    expect(roundHalfUp(100)).toBe(100);
  });
});

describe("periodStart", () => {
  const now = new Date("2026-12-02T10:00:00Z");

  it("is null for all time", () => {
    expect(periodStart("allTime", now)).toBeNull();
  });

  it("is exactly 7 days back for weekly", () => {
    expect(periodStart("weekly", now)?.toISOString()).toBe("2026-11-25T10:00:00.000Z");
  });

  it("is one calendar month back for monthly", () => {
    expect(periodStart("monthly", now)?.toISOString()).toBe("2026-11-02T10:00:00.000Z");
    expect(periodStart("monthly", new Date("2026-01-15T08:00:00Z"))?.toISOString()).toBe(
      "2025-12-15T08:00:00.000Z"
    );
  });

  it("clamps to the end of shorter months, like Postgres", () => {
    expect(periodStart("monthly", new Date("2026-03-31T12:00:00Z"))?.toISOString()).toBe(
      "2026-02-28T12:00:00.000Z"
    );
    expect(periodStart("monthly", new Date("2024-03-31T12:00:00Z"))?.toISOString()).toBe(
      "2024-02-29T12:00:00.000Z"
    );
  });
});
