import type { Request, Response } from "express";
import { requireUserId } from "../../utils/request.js";
import {
  getListeningHistory,
  getReadingHistory,
  getStats,
} from "./progress.service.js";
import type { HistoryQuery, StatsQuery } from "./progress.validation.js";

export async function listeningHistory(req: Request, res: Response) {
  const result = await getListeningHistory(
    requireUserId(req),
    req.query as unknown as HistoryQuery
  );

  res.status(200).json({ success: true, ...result });
}

export async function readingHistory(req: Request, res: Response) {
  const result = await getReadingHistory(
    requireUserId(req),
    req.query as unknown as HistoryQuery
  );

  res.status(200).json({ success: true, ...result });
}

export async function stats(req: Request, res: Response) {
  const { timezone } = req.query as unknown as StatsQuery;

  res
    .status(200)
    .json({ success: true, ...(await getStats(requireUserId(req), timezone)) });
}
