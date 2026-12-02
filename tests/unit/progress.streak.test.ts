import { describe, expect, it } from "vitest";
import {
  computeStreaks,
  todayInTimeZone,
} from "../../src/modules/progress/progress.streak.js";

describe("computeStreaks", () => {
  it("is zero with no activity", () => {
    expect(computeStreaks([], "2026-12-02")).toEqual({ current: 0, longest: 0 });
  });

  it("counts a run ending today", () => {
    expect(computeStreaks(["2026-11-30", "2026-12-01", "2026-12-02"], "2026-12-02")).toEqual({
      current: 3,
      longest: 3,
    });
  });

  it("keeps the streak alive when the last activity was yesterday", () => {
    expect(computeStreaks(["2026-11-30", "2026-12-01"], "2026-12-02").current).toBe(2);
  });

  it("resets the current streak after a missed day, but keeps the longest", () => {
    const result = computeStreaks(
      ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-12-01"],
      "2026-12-03"
    );

    expect(result).toEqual({ current: 0, longest: 4 });
  });

  it("handles duplicates, unsorted input and month/year boundaries", () => {
    const result = computeStreaks(
      ["2027-01-01", "2026-12-31", "2026-12-30", "2026-12-31"],
      "2027-01-01"
    );

    expect(result).toEqual({ current: 3, longest: 3 });
  });

  it("a single day today or yesterday is a streak of 1", () => {
    expect(computeStreaks(["2026-12-02"], "2026-12-02").current).toBe(1);
    expect(computeStreaks(["2026-12-01"], "2026-12-02").current).toBe(1);
    expect(computeStreaks(["2026-11-30"], "2026-12-02").current).toBe(0);
  });
});

describe("todayInTimeZone", () => {
  it("returns the local calendar date for the time zone", () => {
    const instant = new Date("2026-12-02T23:30:00Z");

    expect(todayInTimeZone("UTC", instant)).toBe("2026-12-02");
    expect(todayInTimeZone("Europe/Berlin", instant)).toBe("2026-12-03");
    expect(todayInTimeZone("America/Los_Angeles", instant)).toBe("2026-12-02");
  });
});
