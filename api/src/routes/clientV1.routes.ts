import express, { Router } from "express";
import { apiKeyAuth, requireScope } from "../middleware/apiKeyAuth";
import {
  listUsers,
  getUser,
  getUserActivity,
  getUserScreenshots,
  createUser,
  updateUser,
  deleteUser,
  syncTeamAssignments,
} from "../controllers/v1/users.controller";
import {
  getAttendanceLogs,
  getAttendanceStatus,
  clockIn,
  clockOut,
  breakStart,
  breakEnd,
  getAttendanceHistory,
  getEmployeeAttendance,
  updateAttendance,
  getAuditLogs,
  requireCrmEmployee,
} from "../controllers/v1/attendance.controller";
import {
  listBiometrics,
  registerBiometric,
  removeBiometric,
  updateBiometric,
} from "../controllers/v1/biometrics.controller";
import {
  listBiometricEvents,
  createBiometricEvent,
  updateBiometricEvent,
} from "../controllers/v1/biometricEvents.controller";
import {
  getTeamActivity,
  getUserActivity as getUserActivityByCrm,
  injectApiKeyAdminUser,
} from "../controllers/v1/activity.controller";
import { getDevices } from "../controllers/v1/devices.controller";
// import { requireFeature } from "../middleware/planGuard";

const router: express.Router = Router();

// All routes require API key auth
router.use(apiKeyAuth);

// ── Core Resources ───────────────────────────────────────────

router.get("/users", requireScope("users:read"), listUsers);
router.post("/users", requireScope("users:write"), createUser);
router.get("/users/:id", requireScope("users:read"), getUser);
router.patch("/users/:id", requireScope("users:write"), updateUser);
router.delete("/users/:id", requireScope("users:write"), deleteUser);
router.put(
  "/team-assignments",
  requireScope("users:write"),
  syncTeamAssignments,
);
router.get(
  "/users/:id/activity",
  requireScope("activities:read"),
  getUserActivity,
);
router.get(
  "/users/:id/screenshots",
  requireScope("screenshots:read"),
  getUserScreenshots,
);

// ── Attendance (read-only, org-scoped) ───────────────────────

router.get(
  "/attendance-logs",
  requireScope("attendance:read"),
  getAttendanceLogs,
);

// ── Attendance (user-scoped actions via X-CRM-EMPLOYEE-ID) ───

router.get(
  "/attendance/status",
  requireScope("attendance:read"),
  requireCrmEmployee,
  getAttendanceStatus,
);
router.get(
  "/attendance/history",
  requireScope("attendance:read"),
  requireCrmEmployee,
  getAttendanceHistory,
);
router.post(
  "/attendance/clock-in",
  requireScope("attendance:write"),
  requireCrmEmployee,
  clockIn,
);
router.post(
  "/attendance/clock-out",
  requireScope("attendance:write"),
  requireCrmEmployee,
  clockOut,
);
router.post(
  "/attendance/break-start",
  requireScope("attendance:write"),
  requireCrmEmployee,
  breakStart,
);
router.post(
  "/attendance/break-end",
  requireScope("attendance:write"),
  requireCrmEmployee,
  breakEnd,
);

// ── Attendance (admin, by CRM employee ID) ───────────────────

router.get(
  "/attendance/employee/:crmEmployeeId",
  requireScope("attendance:read"),
  getEmployeeAttendance,
);
router.put(
  "/attendance/employee/:crmEmployeeId/:date",
  requireScope("attendance:write"),
  updateAttendance,
);
router.patch(
  "/attendance/employee/:crmEmployeeId/:date",
  requireScope("attendance:write"),
  updateAttendance,
);
router.get(
  "/attendance/audit-logs/:crmEmployeeId",
  requireScope("attendance:read"),
  getAuditLogs,
);

// ── Activity (team + individual) ─────────────────────────────

router.get(
  "/activity/team",
  requireScope("activities:read"),
  injectApiKeyAdminUser,
  getTeamActivity,
);
router.get(
  "/activity/user/:crmEmployeeId",
  requireScope("activities:read"),
  injectApiKeyAdminUser,
  getUserActivityByCrm,
);

// ── Devices ──────────────────────────────────────────────────

router.get("/devices", requireScope("users:read"), getDevices);

// ── Biometric Registration ───────────────────────────────────

router.get(
  "/users/:id/biometrics",
  requireScope("biometrics:read"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  listBiometrics,
);
router.post(
  "/users/:id/biometrics",
  requireScope("biometrics:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  registerBiometric,
);
router.delete(
  "/users/:id/biometrics/:bioId",
  requireScope("biometrics:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  removeBiometric,
);
router.patch(
  "/users/:id/biometrics/:bioId",
  requireScope("biometrics:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  updateBiometric,
);

// ── Biometric Events ─────────────────────────────────────────

router.get(
  "/biometric-events",
  requireScope("events:read"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  listBiometricEvents,
);
router.post(
  "/biometric-event",
  requireScope("attendance:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  createBiometricEvent,
);
router.patch(
  "/biometric-event/:id",
  requireScope("attendance:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  updateBiometricEvent,
);
router.patch(
  "/biometric-events/:id",
  requireScope("attendance:write"),
  // requireFeature("biometrics"), // TEST: feature gate bypassed
  updateBiometricEvent,
);

export default router;
