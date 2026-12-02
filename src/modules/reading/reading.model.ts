import mongoose, { Schema, Document, Model } from "mongoose";
import {
  READING_LEVELS,
  QUESTION_TYPES,
  type ReadingLevel,
  type QuestionType,
} from "./reading.types.js";

export interface IReadingQuestion {
  /** Stable id within the passage, e.g. "tf-1" or "fb-3". Survives re-seeding. */
  key: string;
  type: QuestionType;
  text: string;
  sortOrder: number;
}

export interface IReadingVocabulary {
  word: string;
  definition: string;
  exampleSentence?: string;
}

export interface IReadingPassage extends Document {
  slug: string;
  title: string;
  description?: string;
  level: ReadingLevel;
  content: string;
  estimatedReadingMinutes: number;
  published: boolean;
  /** Questions never contain answers; those live in ReadingAnswerKey. */
  questions: IReadingQuestion[];
  vocabulary: IReadingVocabulary[];
  createdAt: Date;
  updatedAt: Date;
}

const questionSchema = new Schema<IReadingQuestion>(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      match: /^[a-z0-9-]+$/i,
      maxlength: 30,
    },
    type: { type: String, enum: QUESTION_TYPES, required: true },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    sortOrder: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const vocabularySchema = new Schema<IReadingVocabulary>(
  {
    word: { type: String, required: true, trim: true, maxlength: 80 },
    definition: { type: String, required: true, trim: true, maxlength: 500 },
    exampleSentence: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const readingPassageSchema = new Schema<IReadingPassage>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    level: { type: String, enum: READING_LEVELS, required: true },
    content: { type: String, required: true, trim: true, maxlength: 20000 },
    estimatedReadingMinutes: { type: Number, required: true, min: 1, default: 3 },
    published: { type: Boolean, default: false },
    questions: {
      type: [questionSchema],
      default: [],
      validate: {
        validator: (questions: IReadingQuestion[]) =>
          new Set(questions.map((q) => q.key)).size === questions.length,
        message: "Question keys must be unique within a passage",
      },
    },
    vocabulary: {
      type: [vocabularySchema],
      default: [],
      validate: {
        validator: (items: IReadingVocabulary[]) =>
          new Set(items.map((v) => v.word.toLowerCase())).size === items.length,
        message: "Vocabulary words must be unique within a passage",
      },
    },
  },
  { timestamps: true }
);

readingPassageSchema.index({ published: 1, level: 1 });

export const ReadingPassage: Model<IReadingPassage> =
  mongoose.models.ReadingPassage ||
  mongoose.model<IReadingPassage>("ReadingPassage", readingPassageSchema);
