import type { Request, Response } from "express";
import { requireUserId } from "../../utils/request.js";
import { getLeaderboard, getMyLeaderboardEntry } from "./leaderboard.service.js";
import type { LeaderboardQuery, MyEntryQuery } from "./leaderboard.validation.js";

export async function list(req: Request, res: Response) {
  const { period, limit } = req.query as unknown as LeaderboardQuery;

  res.status(200).json({
    success: true,
    period,
    entries: await getLeaderboard(period, limit),
  });
}

export async function me(req: Request, res: Response) {
  const { period } = req.query as unknown as MyEntryQuery;

  res.status(200).json({
    success: true,
    period,
    entry: await getMyLeaderboardEntry(requireUserId(req), period),
  });
}
