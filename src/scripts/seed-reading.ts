import { readFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDatabase } from "../config/database.js";
import { ReadingPassage } from "../modules/reading/reading.model.js";
import { ReadingAnswerKey } from "../modules/reading/reading-answer-key.model.js";
import { READING_LEVELS, QUESTION_TYPES } from "../modules/reading/reading.types.js";

// Run from the project root:  pnpm seed:reading
// Safe to run repeatedly: passages are upserted by slug, answer keys by passage.
// Question keys (tf-1, fb-2 ...) are stable, so existing attempts stay valid.

const questionSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/i),
  type: z.enum(QUESTION_TYPES),
  text: z.string().min(1),
  sortOrder: z.number().int().min(0),
  correctAnswer: z.string().min(1),
  acceptedAnswers: z.array(z.string()).default([]),
  explanation: z.string().nullable().optional(),
  vocabularyWord: z.string().nullable().optional(),
});

const passageSchema = z
  .object({
    slug: z.string().min(1),
    title: z.string().min(1),
    description: z.string().nullable().optional(),
    level: z.enum(READING_LEVELS),
    content: z.string().min(1),
    estimatedReadingMinutes: z.number().int().min(1),
    published: z.boolean(),
    questions: z.array(questionSchema),
    vocabulary: z.array(
      z.object({
        word: z.string().min(1),
        definition: z.string().min(1),
        exampleSentence: z.string().nullable().optional(),
      })
    ),
  })
  .superRefine((passage, ctx) => {
    const keys = new Set<string>();
    const words = new Set(passage.vocabulary.map((v) => v.word.toLowerCase()));

    for (const q of passage.questions) {
      if (keys.has(q.key)) {
        ctx.addIssue({ code: "custom", message: `Duplicate question key ${q.key}` });
      }
      keys.add(q.key);

      if (
        q.type === "true_false" &&
        !["true", "false"].includes(q.correctAnswer.toLowerCase())
      ) {
        ctx.addIssue({
          code: "custom",
          message: `${q.key}: true/false answer must be "true" or "false"`,
        });
      }

      if (q.vocabularyWord && !words.has(q.vocabularyWord.toLowerCase())) {
        ctx.addIssue({
          code: "custom",
          message: `${q.key}: vocabularyWord "${q.vocabularyWord}" is not in the vocabulary list`,
        });
      }
    }
  });

async function main() {
  const file = path.resolve(process.cwd(), "seed/reading.json");
  const passages = z
    .array(passageSchema)
    .parse(JSON.parse(await readFile(file, "utf8")));

  await connectDatabase();

  for (const item of passages) {
    const { questions, vocabulary, description, ...fields } = item;

    const passage = await ReadingPassage.findOneAndUpdate(
      { slug: item.slug },
      {
        $set: {
          ...fields,
          ...(description ? { description } : {}),
          // Public questions carry no answers.
          questions: questions.map(({ key, type, text, sortOrder }) => ({
            key,
            type,
            text,
            sortOrder,
          })),
          vocabulary: vocabulary.map((v) => ({
            word: v.word,
            definition: v.definition,
            ...(v.exampleSentence ? { exampleSentence: v.exampleSentence } : {}),
          })),
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    await ReadingAnswerKey.updateOne(
      { passageId: passage._id },
      {
        $set: {
          answers: questions.map((q) => ({
            questionKey: q.key,
            correctAnswer: q.correctAnswer,
            acceptedAnswers: q.acceptedAnswers,
            ...(q.explanation ? { explanation: q.explanation } : {}),
            ...(q.vocabularyWord ? { vocabularyWord: q.vocabularyWord } : {}),
          })),
        },
      },
      { upsert: true }
    );

    console.log(
      `✓ ${item.slug}: ${questions.length} questions, ${vocabulary.length} vocabulary words`
    );
  }

  console.log(`Reading passages seeded: ${passages.length} total`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Seeding failed:", error);
  await mongoose.disconnect();
  process.exit(1);
});
