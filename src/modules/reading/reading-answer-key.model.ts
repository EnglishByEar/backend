import mongoose, { Schema, Document, Model } from "mongoose";

export interface IAnswerKeyEntry {
  questionKey: string;
  correctAnswer: string;
  /** Other spellings that are also accepted, e.g. "neighbour". */
  acceptedAnswers: string[];
  explanation?: string;
  /** Vocabulary word this fill-in-the-blank question practises. */
  vocabularyWord?: string;
}

export interface IReadingAnswerKey extends Document {
  passageId: mongoose.Types.ObjectId;
  answers: IAnswerKeyEntry[];
}

const answerKeyEntrySchema = new Schema<IAnswerKeyEntry>(
  {
    questionKey: { type: String, required: true },
    correctAnswer: { type: String, required: true, trim: true, maxlength: 500 },
    acceptedAnswers: { type: [String], default: [] },
    explanation: { type: String, trim: true, maxlength: 1000 },
    vocabularyWord: { type: String, trim: true },
  },
  { _id: false }
);

// Deliberately a separate collection from ReadingPassage: nothing that serves
// passages to learners can ever leak correct answers by mistake.
const readingAnswerKeySchema = new Schema<IReadingAnswerKey>({
  passageId: {
    type: Schema.Types.ObjectId,
    ref: "ReadingPassage",
    required: true,
    unique: true,
  },
  answers: { type: [answerKeyEntrySchema], default: [] },
});

export const ReadingAnswerKey: Model<IReadingAnswerKey> =
  mongoose.models.ReadingAnswerKey ||
  mongoose.model<IReadingAnswerKey>("ReadingAnswerKey", readingAnswerKeySchema);
