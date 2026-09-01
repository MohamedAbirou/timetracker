import express, { Router } from "express";
import { authMiddleware, requireOrg } from "../middleware/jwtAuth";
import { roleGuard } from "../middleware/roleGuard";
import { csvImportRateLimit } from "../middleware/rateLimit";
import {
  importEmployeesFromCSV,
  validateCSVFile,
} from "../controllers/csvImport.controller";

const router: express.Router = Router();

/**
 * CSV Import Routes
 * Requires: authenticated user with OWNER or ADMIN role
 */

/**
 * POST /:orgId/validate
 * Validate CSV file without importing
 * Returns preview and validation results
 */
router.post(
  "/:orgId/validate",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  csvImportRateLimit,
  validateCSVFile,
);

/**
 * POST /:orgId/import
 * Import employees from CSV file
 * Creates new members or updates existing ones
 */
router.post(
  "/:orgId/import",
  authMiddleware,
  requireOrg,
  roleGuard("OWNER", "ADMIN"),
  csvImportRateLimit,
  importEmployeesFromCSV,
);

export default router;
