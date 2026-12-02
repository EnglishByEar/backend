export const READING_LEVELS = ["Elementary", "Intermediate", "Advanced"] as const;
export const QUESTION_TYPES = ["true_false", "fill_blank"] as const;
export const ATTEMPT_STATUSES = ["in_progress", "completed"] as const;

export type ReadingLevel = (typeof READING_LEVELS)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];
