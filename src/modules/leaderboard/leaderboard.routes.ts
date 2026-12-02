import { Router } from "express";
import { list, me } from "./leaderboard.controller.js";
import {
  leaderboardQuerySchema,
  myEntryQuerySchema,
} from "./leaderboard.validation.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";

const router = Router();

// Public: shows only username, avatar and score (never names or emails).
router.get("/", validate(leaderboardQuerySchema, "query"), list);

router.get("/me", authenticate, validate(myEntryQuerySchema, "query"), me);

export default router;
