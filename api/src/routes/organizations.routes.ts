import express, { Router } from "express";
import { authMiddleware, requireOrg } from "../middleware/jwtAuth";
import { roleGuard } from "../middleware/roleGuard";
import { seatGuard } from "../middleware/seatGuard";
import {
  createOrganization,
  listOrganizations,
  getOrganization,
  updateOrganization,
  deleteOrganization,
} from "../controllers/organizations.controller";
import {
  listMembers,
  updateMember,
  removeMember,
} from "../controllers/memberships.controller";
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
} from "../controllers/invitations.controller";
import {
  createApiKey,
  listApiKeys,
  updateApiKey,
  revokeApiKey,
} from "../controllers/apiKeys.controller";
import { requireFeature } from "../middleware/planGuard";

const router: express.Router = Router();

// ── Organization CRUD ────────────────────────────────────────
router.post("/", authMiddleware, createOrganization);
router.get("/", authMiddleware, listOrganizations);
router.get("/:orgId", authMiddleware, getOrganization);
router.patch(
  "/:orgId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  updateOrganization,
);
router.delete(
  "/:orgId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER"),
  deleteOrganization,
);

// ── Members ──────────────────────────────────────────────────
router.get("/:orgId/members", authMiddleware, requireOrg, listMembers);
router.patch(
  "/:orgId/members/:userId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  updateMember,
);
router.delete(
  "/:orgId/members/:userId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  removeMember,
);

// ── Invitations ──────────────────────────────────────────────
router.post(
  "/:orgId/invitations",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  // seatGuard, // TEST: seat limit bypassed
  createInvitation,
);
router.get(
  "/:orgId/invitations",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  listInvitations,
);
router.delete(
  "/:orgId/invitations/:invitationId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  revokeInvitation,
);

// ── API Keys (enterprise-only) ───────────────────────────────
router.post(
  "/:orgId/api-keys",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  // requireFeature("apiKeys"), // TEST: feature gate bypassed
  createApiKey,
);
router.get(
  "/:orgId/api-keys",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  // requireFeature("apiKeys"), // TEST: feature gate bypassed
  listApiKeys,
);
router.patch(
  "/:orgId/api-keys/:keyId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  // requireFeature("apiKeys"), // TEST: feature gate bypassed
  updateApiKey,
);
router.delete(
  "/:orgId/api-keys/:keyId",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  // requireFeature("apiKeys"), // TEST: feature gate bypassed
  revokeApiKey,
);

export default router;
