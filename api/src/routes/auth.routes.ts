import express, { Router } from "express";
import {
  signup,
  login,
  logout,
  refresh,
  getMe,
  selectOrg,
  deselectOrg,
  updateProfile,
  changePassword,
} from "../controllers/auth.standalone.controller";
import {
  acceptInvitation,
  getInvitationDetails,
} from "../controllers/invitations.controller";
import { checkOrgName, onboard } from "../controllers/onboarding.controller";
import {
  validateSetPasswordToken,
  setPassword,
} from "../controllers/setPassword.controller";
import { forgotPassword } from "../controllers/forgotPassword.controller";
import { authMiddleware } from "../middleware/jwtAuth";

const router: express.Router = Router();

// ── Public: onboarding ────────────────────────────────────────────────────────
router.get("/check-org-name", checkOrgName);
router.post("/onboard", onboard);

// ── Public: set password (email link) ────────────────────────────────────────
router.post("/forgot-password", forgotPassword);
router.get("/set-password/:token", validateSetPasswordToken);
router.post("/set-password/:token", setPassword);

// ── Public: legacy signup + login ─────────────────────────────────────────────
router.post("/signup", signup);
router.post("/login", login);
router.post("/refresh", refresh);

// ── Public: invitation acceptance ────────────────────────────────────────────
router.get("/invitations/:token", getInvitationDetails);
router.post("/invitations/accept/:token", acceptInvitation);

// ── Authenticated ─────────────────────────────────────────────────────────────
router.get("/me", authMiddleware, getMe);
router.post("/logout", logout);
router.post("/select-org", authMiddleware, selectOrg);
router.post("/deselect-org", authMiddleware, deselectOrg);
router.patch("/profile", authMiddleware, updateProfile);
router.post("/change-password", authMiddleware, changePassword);

export default router;
