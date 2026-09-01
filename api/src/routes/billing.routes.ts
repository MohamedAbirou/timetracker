import express, { Router } from "express";
import { authMiddleware, requireOrg } from "../middleware/jwtAuth";
import { roleGuard } from "../middleware/roleGuard";
import {
  createCheckout,
  completeCheckoutSession,
  completeOnboardingCheckoutSession,
  getSubscription,
  createPortal,
  listPlans,
  handleWebhook,
} from "../controllers/billing.controller";

const router: express.Router = Router();

// Stripe webhook needs raw body — must be registered BEFORE json middleware
// This is handled by mounting with express.raw() in index.ts
router.post("/webhook", handleWebhook);

// Public — list available plans (no auth needed)
router.get("/plans", listPlans);
router.post("/checkout/onboarding-complete", completeOnboardingCheckoutSession);

// Protected billing endpoints
router.post("/checkout/complete", authMiddleware, completeCheckoutSession);
router.post(
  "/checkout",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  createCheckout,
);
router.get("/subscription", authMiddleware, requireOrg, getSubscription);
router.post(
  "/portal",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  createPortal,
);

export default router;
