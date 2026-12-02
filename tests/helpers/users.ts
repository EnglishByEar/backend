import { User } from "../../src/modules/auth/auth.model.js";
import { Exercise } from "../../src/modules/exercises/exercise.model.js";
import { registerAndLogin } from "./auth.js";

export async function createUser(
  name: string,
  options: { username?: string; isActive?: boolean } = {}
) {
  const email = `${name.toLowerCase().replace(/\W/g, "")}@example.com`;
  const { accessToken } = await registerAndLogin({
    name,
    email,
    password: "correct-horse-battery",
  });

  const user = await User.findOne({ email });

  if (!user) throw new Error("Test user was not created");

  const patch: Record<string, unknown> = {};
  if (options.username) patch.username = options.username;
  if (options.isActive === false) patch.isActive = false;
  if (Object.keys(patch).length > 0) await User.updateOne({ _id: user._id }, patch);

  return { id: user._id.toString(), accessToken, email };
}

export async function createExercise(slug: string, title = slug) {
  return Exercise.create({
    slug,
    title,
    difficulty: "Simple",
    category: "Elementary",
    text: "Some transcript text.",
    published: true,
  });
}

/** 12:00 UTC, `daysAgo` days before today (UTC). */
export function at(daysAgo: number, hourUtc = 12): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  date.setUTCHours(hourUtc, 0, 0, 0);

  return date;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
