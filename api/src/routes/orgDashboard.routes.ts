/**
 * Organization Dashboard Routes
 * Org owner and admin features for managing their organization.
 * These are separate from platform admin routes.
 */

import express, { Router } from "express";
import { authMiddleware, requireOrg } from "../middleware/jwtAuth";
import { roleGuard } from "../middleware/roleGuard";
import {
  getOrgSettings,
  updateOrgSettings,
  listOrgMembers,
  getOrgBillingStatus,
} from "../controllers/orgDashboard.controller";

const router: express.Router = Router();

// All org dashboard routes require auth and org context
router.use(authMiddleware, requireOrg);

// ── Settings ────────────────────────────────────────────
router.get("/:orgId/settings", roleGuard("OWNER", "ADMIN"), getOrgSettings);
router.patch("/:orgId/settings", roleGuard("OWNER"), updateOrgSettings);

// ── Members ─────────────────────────────────────────────
router.get("/:orgId/members", roleGuard("OWNER", "ADMIN"), listOrgMembers);

// ── Billing ─────────────────────────────────────────────
router.get("/:orgId/billing", roleGuard("OWNER", "ADMIN"), getOrgBillingStatus);

export default router;
