import type { Request } from "express";
import { AppError } from "./app-error.js";

export function requireUserId(req: Request): string {
  const userId = req.auth?.userId;

  if (!userId) {
    throw new AppError("Authentication required", 401);
  }

  return userId;
}