import express, { Router } from "express";
import { authMiddleware } from "../middleware/jwtAuth";
import {
  requirePlatformAdmin,
  requireAdminAccess,
} from "../middleware/requirePlatformAdmin";
import {
  getStats,
  listOrganizations,
  getOrganization,
  listSubscriptions,
  listPlans,
  updatePlan,
  createPlan,
  archivePlan,
} from "../controllers/admin.controller";

const router: express.Router = Router();

// All admin routes require JWT auth + at least CRM_MEMBER level
router.use(authMiddleware, requireAdminAccess);

// PLATFORM_ADMIN only — platform-wide stats, billing, plans, settings
router.get("/stats", requirePlatformAdmin, getStats);
router.get("/subscriptions", requirePlatformAdmin, listSubscriptions);
router.get("/plans", requirePlatformAdmin, listPlans);
router.post("/plans", requirePlatformAdmin, createPlan);
router.patch("/plans/:planId", requirePlatformAdmin, updatePlan);
router.delete("/plans/:planId", requirePlatformAdmin, archivePlan);

// Available to both PLATFORM_ADMIN and CRM_MEMBER (controller handles scoping)
router.get("/organizations", listOrganizations);
router.get("/organizations/:orgId", getOrganization);

export default router;
