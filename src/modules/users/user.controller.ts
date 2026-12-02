import type { Request, Response } from "express";
import { requireUserId } from "../../utils/request.js";
import { getProfile, updateProfile } from "./user.service.js";
import type { UpdateProfileInput } from "./user.validation.js";

export async function getMe(req: Request, res: Response) {
  const user = await getProfile(requireUserId(req));

  res.status(200).json({ success: true, user });
}

export async function updateMe(req: Request, res: Response) {
  const user = await updateProfile(
    requireUserId(req),
    req.body as UpdateProfileInput
  );

  res.status(200).json({ success: true, user });
}
