import { z } from "zod";

// Send `null` to clear username / avatarUrl; omit a field to leave it unchanged.
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(50).optional(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_]{3,20}$/,
        "Username must be 3-20 characters: letters, numbers and underscores"
      )
      .nullable()
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(500)
      .url("Avatar must be a valid URL")
      .refine((value) => value.startsWith("https://"), "Avatar URL must use https")
      .nullable()
      .optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: "Provide at least one field to update",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
