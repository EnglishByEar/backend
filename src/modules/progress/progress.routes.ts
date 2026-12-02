import { Router } from "express";
import {
  listeningHistory,
  readingHistory,
  stats,
} from "./progress.controller.js";
import { historyQuerySchema, statsQuerySchema } from "./progress.validation.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";

const router = Router();

// Everything here is private to the logged-in learner.
router.use(authenticate);

router.get("/listening", validate(historyQuerySchema, "query"), listeningHistory);
router.get("/reading", validate(historyQuerySchema, "query"), readingHistory);
router.get("/stats", validate(statsQuerySchema, "query"), stats);

export default router;
