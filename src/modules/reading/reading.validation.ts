import { z } from "zod";
import { READING_LEVELS } from "./reading.types.js";

const objectId = (label: string) =>
  z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${label}`);

export const listPassagesQuerySchema = z.object({
  level: z.enum(READING_LEVELS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// A passage can be addressed by its id OR its slug, e.g.
//   /api/reading/passages/6740c1f2a9b3e4d5c6f7a8b9
//   /api/reading/passages/farmers-market
export const passageRefParamSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .max(100)
    .refine((value) => OBJECT_ID_PATTERN.test(value) || SLUG_PATTERN.test(value), {
      message: "Invalid passage id or slug",
    }),
});

export const attemptIdParamSchema = z.object({
  attemptId: objectId("attempt id"),
});

// Answers are keyed by question id: { "tf-1": "true", "fb-2": "stall" }.
// Booleans are accepted for true/false questions; null or "" means "left blank".
export const submitAttemptSchema = z.object({
  answers: z
    .record(
      z.string().min(1).max(30),
      z
        .union([z.string(), z.boolean(), z.null()])
        .transform((value) => (value === null ? null : String(value).slice(0, 500)))
    )
    .refine((answers) => Object.keys(answers).length <= 100, {
      message: "Too many answers",
    }),
});

export type ListPassagesQuery = z.infer<typeof listPassagesQuerySchema>;
export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>;
