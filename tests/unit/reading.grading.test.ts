import { describe, expect, it } from "vitest";
import {
  gradeAnswers,
  isAnswerCorrect,
  normalizeAnswer,
} from "../../src/modules/reading/reading.grading.js";

describe("normalizeAnswer", () => {
  it("trims, lowercases and collapses whitespace", () => {
    expect(normalizeAnswer("  Hello   WORLD \n")).toBe("hello world");
  });

  it("does not strip punctuation (same as the old SQL)", () => {
    expect(normalizeAnswer("stall.")).toBe("stall.");
  });
});

describe("isAnswerCorrect", () => {
  const key = { correctAnswer: "neighbor", acceptedAnswers: ["neighbour"] };

  it("matches the correct answer ignoring case and spacing", () => {
    expect(isAnswerCorrect("  NEIGHBOR ", key)).toBe(true);
  });

  it("matches an accepted alternative", () => {
    expect(isAnswerCorrect("Neighbour", key)).toBe(true);
  });

  it("rejects wrong, blank and missing answers", () => {
    expect(isAnswerCorrect("friend", key)).toBe(false);
    expect(isAnswerCorrect("   ", key)).toBe(false);
    expect(isAnswerCorrect(null, key)).toBe(false);
    expect(isAnswerCorrect(undefined, key)).toBe(false);
  });
});

describe("gradeAnswers", () => {
  const questions = [
    { key: "tf-1", type: "true_false" as const },
    { key: "tf-2", type: "true_false" as const },
    { key: "fb-1", type: "fill_blank" as const },
  ];
  const keys = new Map([
    ["tf-1", { correctAnswer: "true", acceptedAnswers: [] }],
    ["tf-2", { correctAnswer: "false", acceptedAnswers: [] }],
    ["fb-1", { correctAnswer: "stall", acceptedAnswers: [] }],
  ]);

  it("grades every question and counts blanks as wrong", () => {
    const { answers, score } = gradeAnswers(
      questions,
      keys,
      new Map([["tf-1", "True"]])
    );

    expect(answers).toEqual([
      { questionKey: "tf-1", userAnswer: "True", isCorrect: true },
      { questionKey: "tf-2", userAnswer: null, isCorrect: false },
      { questionKey: "fb-1", userAnswer: null, isCorrect: false },
    ]);
    expect(score).toMatchObject({
      trueFalseCorrect: 1,
      trueFalseTotal: 2,
      fillBlankCorrect: 0,
      fillBlankTotal: 1,
      totalCorrect: 1,
      totalQuestions: 3,
    });
  });

  it("rounds the score to one decimal", () => {
    const { score } = gradeAnswers(
      questions,
      keys,
      new Map([
        ["tf-1", "true"],
        ["tf-2", "false"],
      ])
    );

    expect(score.scorePercentage).toBe(66.7);
  });

  it("scores 100 for a perfect submission", () => {
    const { score } = gradeAnswers(
      questions,
      keys,
      new Map([
        ["tf-1", "true"],
        ["tf-2", "false"],
        ["fb-1", "Stall"],
      ])
    );

    expect(score.scorePercentage).toBe(100);
  });

  it("stores trimmed answers and treats whitespace-only as blank", () => {
    const { answers } = gradeAnswers(
      questions,
      keys,
      new Map([
        ["tf-1", "  true  "],
        ["fb-1", "   "],
      ])
    );

    expect(answers[0]!.userAnswer).toBe("true");
    expect(answers[2]!.userAnswer).toBeNull();
  });

  it("throws if a question has no answer key (content error)", () => {
    expect(() =>
      gradeAnswers(questions, new Map(), new Map())
    ).toThrow(/Missing answer key/);
  });
});
