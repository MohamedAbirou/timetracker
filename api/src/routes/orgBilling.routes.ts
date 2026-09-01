/**
 * Organization Billing Routes
 * Org owner subscription management (upgrade, downgrade, seat management, cancellation).
 */

import express, { Router } from "express";
import { authMiddleware, requireOrg } from "../middleware/jwtAuth";
import { roleGuard } from "../middleware/roleGuard";
import {
  upgradeSubscriptionPlan,
  updateSeatCount,
  cancelSubscription,
} from "../controllers/orgBilling.controller";

const router: express.Router = Router();

// All org billing routes require auth, org context, and OWNER role
router.use(authMiddleware, requireOrg, roleGuard("OWNER"));

// ── Subscription Management ──────────────────────────
router.post("/:orgId/upgrade-plan", upgradeSubscriptionPlan);
router.post("/:orgId/manage-seats", updateSeatCount);
router.post("/:orgId/cancel-subscription", cancelSubscription);

export default router;
