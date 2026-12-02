import { AppError } from "../../utils/app-error.js";
import { ReadingPassage, type IReadingPassage } from "./reading.model.js";
import { ReadingAnswerKey } from "./reading-answer-key.model.js";
import {
  ReadingAttempt,
  type IReadingAttempt,
} from "./reading-attempt.model.js";
import { gradeAnswers } from "./reading.grading.js";
import type { ListPassagesQuery } from "./reading.validation.js";

// ---------------------------------------------------------------- helpers

/** True/false questions first, then fill-in-the-blank, each by sortOrder. */
function sortQuestions<T extends { type: string; sortOrder: number }>(
  questions: T[]
): T[] {
  const rank = (type: string) => (type === "true_false" ? 0 : 1);

  return [...questions].sort(
    (a, b) => rank(a.type) - rank(b.type) || a.sortOrder - b.sortOrder
  );
}

function toAttemptSummary(attempt: IReadingAttempt) {
  return {
    id: attempt._id.toString(),
    passageId: attempt.passageId.toString(),
    status: attempt.status,
    startedAt: attempt.startedAt,
  };
}

/** Matches a passage by id or by slug (ids are 24 hex characters). */
function passageRefFilter(ref: string) {
  return /^[a-f\d]{24}$/i.test(ref)
    ? { $or: [{ _id: ref }, { slug: ref.toLowerCase() }] }
    : { slug: ref.toLowerCase() };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

// ---------------------------------------------------------------- passages

export async function listPassages(query: ListPassagesQuery) {
  const filter: Record<string, unknown> = { published: true };

  if (query.level) filter.level = query.level;

  const [passages, total] = await Promise.all([
    ReadingPassage.find(filter)
      .select("slug title description level estimatedReadingMinutes questions.key")
      .sort({ createdAt: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    ReadingPassage.countDocuments(filter),
  ]);

  return {
    items: passages.map((passage) => ({
      id: passage._id.toString(),
      slug: passage.slug,
      title: passage.title,
      description: passage.description ?? null,
      level: passage.level,
      estimatedReadingMinutes: passage.estimatedReadingMinutes,
      questionCount: passage.questions.length,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPassage(ref: string) {
  const passage = await ReadingPassage.findOne({
    published: true,
    ...passageRefFilter(ref),
  });

  if (!passage) {
    throw new AppError("Reading passage not found", 404);
  }

  // Questions here never include answers (they live in ReadingAnswerKey).
  return {
    id: passage._id.toString(),
    slug: passage.slug,
    title: passage.title,
    description: passage.description ?? null,
    level: passage.level,
    estimatedReadingMinutes: passage.estimatedReadingMinutes,
    content: passage.content,
    questions: sortQuestions(passage.questions).map((q) => ({
      id: q.key,
      type: q.type,
      text: q.text,
      sortOrder: q.sortOrder,
    })),
    vocabulary: [...passage.vocabulary]
      .sort((a, b) => a.word.localeCompare(b.word))
      .map((v) => ({
        word: v.word,
        definition: v.definition,
        exampleSentence: v.exampleSentence ?? null,
      })),
  };
}

// ---------------------------------------------------------------- attempts

/** Idempotent: returns the learner's open attempt for the passage, or opens one. */
export async function startAttempt(userId: string, passageRef: string) {
  const passage = await ReadingPassage.findOne({
    published: true,
    ...passageRefFilter(passageRef),
  }).select("_id");

  if (!passage) {
    throw new AppError("Reading passage not found", 404);
  }

  const passageId = passage._id;

  const openFilter = { userId, passageId, status: "in_progress" as const };

  const existing = await ReadingAttempt.findOne(openFilter);

  if (existing) {
    return { attempt: toAttemptSummary(existing), created: false };
  }

  try {
    const attempt = await ReadingAttempt.create({ userId, passageId });

    return { attempt: toAttemptSummary(attempt), created: true };
  } catch (error) {
    // Lost a race with a concurrent request: the unique partial index
    // guarantees only one open attempt, so return the winner.
    if (isDuplicateKeyError(error)) {
      const winner = await ReadingAttempt.findOne(openFilter);

      if (winner) {
        return { attempt: toAttemptSummary(winner), created: false };
      }
    }

    throw error;
  }
}

export async function submitAttempt(
  userId: string,
  attemptId: string,
  submittedAnswers: Record<string, string | null>
) {
  const attempt = await ReadingAttempt.findOne({ _id: attemptId, userId });

  if (!attempt) {
    throw new AppError("Attempt not found", 404);
  }

  // Idempotent: submitting twice (double click, retry) returns the same results.
  if (attempt.status === "completed") {
    return buildResults(attempt);
  }

  const [passage, answerKey] = await Promise.all([
    ReadingPassage.findById(attempt.passageId),
    ReadingAnswerKey.findOne({ passageId: attempt.passageId }),
  ]);

  if (!passage || !answerKey) {
    throw new AppError("Reading passage not found", 404);
  }

  if (passage.questions.length === 0) {
    throw new AppError("This passage has no questions", 409);
  }

  const validKeys = new Set(passage.questions.map((q) => q.key));
  const submitted = new Map(Object.entries(submittedAnswers));

  for (const key of submitted.keys()) {
    if (!validKeys.has(key)) {
      throw new AppError("Answer refers to an unknown question", 400);
    }
  }

  const keyByQuestion = new Map(
    answerKey.answers.map((entry) => [entry.questionKey, entry])
  );

  const { answers, score } = gradeAnswers(
    passage.questions,
    keyByQuestion,
    submitted
  );

  // Only one concurrent submission can flip in_progress -> completed.
  const completed = await ReadingAttempt.findOneAndUpdate(
    { _id: attempt._id, userId, status: "in_progress" },
    {
      $set: {
        status: "completed",
        answers,
        ...score,
        completedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );

  const finalAttempt = completed ?? (await ReadingAttempt.findById(attempt._id));

  if (!finalAttempt) {
    throw new AppError("Attempt not found", 404);
  }

  return buildResults(finalAttempt);
}

export async function getAttemptResults(userId: string, attemptId: string) {
  const attempt = await ReadingAttempt.findOne({ _id: attemptId, userId });

  if (!attempt) {
    throw new AppError("Attempt not found", 404);
  }

  if (attempt.status !== "completed") {
    throw new AppError("Attempt is not completed yet", 409);
  }

  return buildResults(attempt);
}

// ---------------------------------------------------------------- results

/** Correct answers are revealed only here, i.e. only after completion. */
async function buildResults(attempt: IReadingAttempt) {
  const [passage, answerKey] = await Promise.all([
    ReadingPassage.findById(attempt.passageId),
    ReadingAnswerKey.findOne({ passageId: attempt.passageId }),
  ]);

  if (!passage || !answerKey) {
    throw new AppError("Reading passage not found", 404);
  }

  const keyByQuestion = new Map(
    answerKey.answers.map((entry) => [entry.questionKey, entry])
  );
  const givenByQuestion = new Map(
    attempt.answers.map((answer) => [answer.questionKey, answer])
  );

  return {
    attempt: {
      id: attempt._id.toString(),
      passageId: attempt.passageId.toString(),
      passageTitle: passage.title,
      passageLevel: passage.level,
      trueFalseCorrect: attempt.trueFalseCorrect,
      trueFalseTotal: attempt.trueFalseTotal,
      fillBlankCorrect: attempt.fillBlankCorrect,
      fillBlankTotal: attempt.fillBlankTotal,
      totalCorrect: attempt.totalCorrect,
      totalQuestions: attempt.totalQuestions,
      scorePercentage: attempt.scorePercentage ?? 0,
      completedAt: attempt.completedAt ?? null,
    },
    questions: sortQuestions(passage.questions).map((q) => {
      const key = keyByQuestion.get(q.key);
      const given = givenByQuestion.get(q.key);

      return {
        id: q.key,
        type: q.type,
        text: q.text,
        sortOrder: q.sortOrder,
        userAnswer: given?.userAnswer ?? null,
        isCorrect: given?.isCorrect ?? false,
        correctAnswer: key?.correctAnswer ?? null,
        explanation: key?.explanation ?? null,
        vocabularyWord: key?.vocabularyWord ?? null,
      };
    }),
    vocabulary: [...passage.vocabulary]
      .sort((a, b) => a.word.localeCompare(b.word))
      .map((v) => ({
        word: v.word,
        definition: v.definition,
        exampleSentence: v.exampleSentence ?? null,
      })),
  };
}

export type { IReadingPassage };
