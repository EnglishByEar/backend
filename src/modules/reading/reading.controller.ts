import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import {
  listPassages,
  getPassage,
  startAttempt,
  submitAttempt,
  getAttemptResults,
} from "./reading.service.js";
import type {
  ListPassagesQuery,
  SubmitAttemptInput,
} from "./reading.validation.js";

function requireUserId(req: Request): string {
  const userId = req.auth?.userId;

  if (!userId) {
    throw new AppError("Authentication required", 401);
  }

  return userId;
}

export async function list(req: Request, res: Response) {
  const result = await listPassages(req.query as unknown as ListPassagesQuery);

  res.status(200).json({ success: true, ...result });
}

export async function getOne(req: Request<{ id: string }>, res: Response) {
  const passage = await getPassage(req.params.id);

  res.status(200).json({ success: true, passage });
}

export async function start(req: Request<{ id: string }>, res: Response) {
  const { attempt, created } = await startAttempt(
    requireUserId(req),
    req.params.id
  );

  // 201 when a new attempt was opened, 200 when the open one is returned.
  res.status(created ? 201 : 200).json({ success: true, attempt });
}

export async function submit(
  req: Request<{ attemptId: string }>,
  res: Response
) {
  const { answers } = req.body as SubmitAttemptInput;

  const results = await submitAttempt(
    requireUserId(req),
    req.params.attemptId,
    answers
  );

  res.status(200).json({ success: true, ...results });
}

export async function results(
  req: Request<{ attemptId: string }>,
  res: Response
) {
  const data = await getAttemptResults(requireUserId(req), req.params.attemptId);

  res.status(200).json({ success: true, ...data });
}
