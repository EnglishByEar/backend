import type { UpdateQuery } from "mongoose";
import { AppError } from "../../utils/app-error.js";
import { isDuplicateKeyError } from "../../utils/mongo-errors.js";
import { User, type IUser } from "../auth/auth.model.js";
import type { UpdateProfileInput } from "./user.validation.js";

function toProfile(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    username: user.username ?? null,
    avatarUrl: user.avatarUrl ?? null,
    createdAt: user.createdAt,
  };
}

export async function getProfile(userId: string) {
  const user = await User.findById(userId);

  if (!user || !user.isActive) {
    throw new AppError("User not found", 404);
  }

  return toProfile(user);
}

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const set: Record<string, string> = {};
  const unset: Record<string, 1> = {};

  if (input.name !== undefined) set.name = input.name;

  // `null` removes the field (a unique sparse index would treat stored nulls
  // as duplicates of each other).
  if (input.username !== undefined) {
    if (input.username === null) unset.username = 1;
    else set.username = input.username;
  }

  if (input.avatarUrl !== undefined) {
    if (input.avatarUrl === null) unset.avatarUrl = 1;
    else set.avatarUrl = input.avatarUrl;
  }

  const update: UpdateQuery<IUser> = {};
  if (Object.keys(set).length > 0) update.$set = set;
  if (Object.keys(unset).length > 0) update.$unset = unset;

  try {
    const user = await User.findOneAndUpdate(
      { _id: userId, isActive: true },
      update,
      { returnDocument: "after", runValidators: true }
    );

    if (!user) {
      throw new AppError("User not found", 404);
    }

    return toProfile(user);
  } catch (error) {
    if (isDuplicateKeyError(error, "username")) {
      throw new AppError("Username is already taken", 409);
    }

    throw error;
  }
}
