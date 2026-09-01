import express, { Router } from "express";
import {
  uploadScreenshot,
  getScreenshots,
} from "../controllers/screenshots.controller";
import { authMiddleware } from "../middleware/jwtAuth";
import { requireFeature } from "../middleware/planGuard";
import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
});

const router: express.Router = Router();

router.use(authMiddleware);

router.post(
  "/",
  // requireFeature("screenshots"), // TEST: feature gate bypassed
  upload.single("screenshot"),
  uploadScreenshot,
);
router.get("/", /* requireFeature("screenshots"), */ getScreenshots);

export default router;
