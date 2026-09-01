import express, { Router } from "express";
import {
  breakEnd,
  breakStart,
  clockIn,
  clockOut,
  getAttendanceHistory,
  getAttendanceStatus,
} from "../controllers/attendance.controller";
import {
  getAttendanceLogs,
  getEmployeeAttendance,
  updateAttendance,
} from "../controllers/attendanceAdmin.controller";
import { exportMonthlyAttendance } from "../controllers/attendanceExport.controller";
import { authMiddleware } from "../middleware/jwtAuth";
import { requireFeature } from "../middleware/planGuard";

const router: express.Router = Router();

router.use(authMiddleware);

// ── Core attendance actions ──
router.post("/clock-in", clockIn);
router.post("/clock-out", clockOut);
router.post("/break-start", breakStart);
router.post("/break-end", breakEnd);
router.get("/status", getAttendanceStatus);
router.get("/history", getAttendanceHistory);

// Aliases to match the desktop app endpoint names
router.post("/checkin", clockIn);
router.post("/checkout", clockOut);
router.post("/pause", breakStart);
router.post("/resume", breakEnd);

// ── Admin endpoints ──
router.get(
  "/export-monthly",
  // requireFeature("reportsExport"), // TEST: feature gate bypassed
  exportMonthlyAttendance,
);
router.get("/logs/:employeeId?", getAttendanceLogs);
router.get("/employee/:userId", getEmployeeAttendance);
router.put("/:employeeId/:date", updateAttendance);

export default router;
