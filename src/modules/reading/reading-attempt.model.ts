import mongoose, { Schema, Document, Model } from "mongoose";
import { ATTEMPT_STATUSES, type AttemptStatus } from "./reading.types.js";

export interface IAttemptAnswer {
  questionKey: string;
  userAnswer: string | null;
  isCorrect: boolean;
}

export interface IReadingAttempt extends Document {
  userId: mongoose.Types.ObjectId;
  passageId: mongoose.Types.ObjectId;
  status: AttemptStatus;
  answers: IAttemptAnswer[];
  trueFalseCorrect: number;
  trueFalseTotal: number;
  fillBlankCorrect: number;
  fillBlankTotal: number;
  totalCorrect: number;
  totalQuestions: number;
  /** 0-100, one decimal. Only set once completed. */
  scorePercentage?: number;
  startedAt: Date;
  completedAt?: Date;
}

const attemptAnswerSchema = new Schema<IAttemptAnswer>(
  {
    questionKey: { type: String, required: true },
    userAnswer: { type: String, default: null, maxlength: 500 },
    isCorrect: { type: Boolean, required: true },
  },
  { _id: false }
);

const readingAttemptSchema = new Schema<IReadingAttempt>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  passageId: {
    type: Schema.Types.ObjectId,
    ref: "ReadingPassage",
    required: true,
  },
  status: {
    type: String,
    enum: ATTEMPT_STATUSES,
    default: "in_progress",
    required: true,
  },
  answers: { type: [attemptAnswerSchema], default: [] },
  trueFalseCorrect: { type: Number, default: 0, min: 0 },
  trueFalseTotal: { type: Number, default: 0, min: 0 },
  fillBlankCorrect: { type: Number, default: 0, min: 0 },
  fillBlankTotal: { type: Number, default: 0, min: 0 },
  totalCorrect: { type: Number, default: 0, min: 0 },
  totalQuestions: { type: Number, default: 0, min: 0 },
  scorePercentage: { type: Number, min: 0, max: 100 },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
});

// A learner can have only ONE open attempt per passage. This is what makes
// "start attempt" safe to call repeatedly and from concurrent requests.
readingAttemptSchema.index(
  { userId: 1, passageId: 1 },
  { unique: true, partialFilterExpression: { status: "in_progress" } }
);

// Progress history (step 5): newest completed attempts per user.
readingAttemptSchema.index(
  { userId: 1, completedAt: -1 },
  { partialFilterExpression: { status: "completed" } }
);

readingAttemptSchema.index({ passageId: 1 });

export const ReadingAttempt: Model<IReadingAttempt> =
  mongoose.models.ReadingAttempt ||
  mongoose.model<IReadingAttempt>("ReadingAttempt", readingAttemptSchema);
