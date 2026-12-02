import type { QuestionType } from "./reading.types.js";

/**
 * Pure grading logic (no database), ported from the old reading_normalize /
 * submit_reading_attempt SQL functions so behaviour stays identical.
 */

export interface GradableQuestion {
  key: string;
  type: QuestionType;
}

export interface AnswerKeyLike {
  correctAnswer: string;
  acceptedAnswers: string[];
}

export interface GradedAnswer {
  questionKey: string;
  userAnswer: string | null;
  isCorrect: boolean;
}

export interface AttemptScore {
  trueFalseCorrect: number;
  trueFalseTotal: number;
  fillBlankCorrect: number;
  fillBlankTotal: number;
  totalCorrect: number;
  totalQuestions: number;
  scorePercentage: number;
}

/** Lowercase, trim and collapse inner whitespace. Punctuation is NOT removed. */
export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isAnswerCorrect(
  userAnswer: string | null | undefined,
  key: AnswerKeyLike
): boolean {
  if (userAnswer == null || userAnswer.trim() === "") return false;

  const given = normalizeAnswer(userAnswer);

  return (
    given === normalizeAnswer(key.correctAnswer) ||
    key.acceptedAnswers.some((accepted) => normalizeAnswer(accepted) === given)
  );
}

/**
 * Grades EVERY question of the passage; unanswered questions count as wrong.
 * `submitted` maps question key -> raw answer (null = left blank).
 */
export function gradeAnswers(
  questions: GradableQuestion[],
  keys: Map<string, AnswerKeyLike>,
  submitted: Map<string, string | null>
): { answers: GradedAnswer[]; score: AttemptScore } {
  const answers: GradedAnswer[] = [];

  const score: AttemptScore = {
    trueFalseCorrect: 0,
    trueFalseTotal: 0,
    fillBlankCorrect: 0,
    fillBlankTotal: 0,
    totalCorrect: 0,
    totalQuestions: 0,
    scorePercentage: 0,
  };

  for (const question of questions) {
    const key = keys.get(question.key);

    if (!key) {
      // Content error (a question without an answer key), not a user error.
      throw new Error(`Missing answer key for question "${question.key}"`);
    }

    const raw = submitted.get(question.key) ?? null;
    const trimmed = raw === null ? "" : raw.trim();
    const isCorrect = isAnswerCorrect(raw, key);

    answers.push({
      questionKey: question.key,
      userAnswer: trimmed === "" ? null : trimmed.slice(0, 500),
      isCorrect,
    });

    if (question.type === "true_false") {
      score.trueFalseTotal++;
      if (isCorrect) score.trueFalseCorrect++;
    } else {
      score.fillBlankTotal++;
      if (isCorrect) score.fillBlankCorrect++;
    }
  }

  score.totalQuestions = score.trueFalseTotal + score.fillBlankTotal;
  score.totalCorrect = score.trueFalseCorrect + score.fillBlankCorrect;
  score.scorePercentage =
    score.totalQuestions === 0
      ? 0
      : Math.round((score.totalCorrect / score.totalQuestions) * 1000) / 10;

  return { answers, score };
}
