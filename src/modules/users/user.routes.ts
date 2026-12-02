import { Router } from "express";
import { getMe, updateMe } from "./user.controller.js";
import { updateProfileSchema } from "./user.validation.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";

const router = Router();

router.get("/me", authenticate, getMe);
router.patch("/me", authenticate, validate(updateProfileSchema), updateMe);

export default router;
