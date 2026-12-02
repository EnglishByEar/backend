import { Router } from "express";
import { list, getOne, start, submit, results } from "./reading.controller.js";
import {
  listPassagesQuerySchema,
  passageRefParamSchema,
  attemptIdParamSchema,
  submitAttemptSchema,
} from "./reading.validation.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";

const router = Router();

router.get("/passages", validate(listPassagesQuerySchema, "query"), list);

router.get("/passages/:id", validate(passageRefParamSchema, "params"), getOne);

router.post(
  "/passages/:id/attempts",
  authenticate,
  validate(passageRefParamSchema, "params"),
  start
);

router.post(
  "/attempts/:attemptId/submit",
  authenticate,
  validate(attemptIdParamSchema, "params"),
  validate(submitAttemptSchema),
  submit
);

router.get(
  "/attempts/:attemptId/results",
  authenticate,
  validate(attemptIdParamSchema, "params"),
  results
);

export default router;
