import express, { Router } from "express";
import {
  logActivity,
  logActivityBatch,
  getActivities,
  getActivitySummary,
} from "../controllers/activities.controller";
import { authMiddleware } from "../middleware/jwtAuth";

const router: express.Router = Router();

router.use(authMiddleware);

router.post("/", logActivity);
router.post("/batch", logActivityBatch);
router.get("/summary", getActivitySummary);
router.get("/", getActivities);

export default router;
