import express, { Router } from "express";
import {
  getActivityHeatmap,
  getDashboardOverview,
  getDashboardUsers,
  getTeamActivity,
  getTimeline,
  getTopApps,
  getUserActivity,
  getUserStats,
} from "../controllers/dashboard.controller";
import { exportReportsXLSX } from "../controllers/reportsExport.controller";
import { authMiddleware } from "../middleware/jwtAuth";
// import { requireFeature } from "../middleware/planGuard";

const router: express.Router = Router();

router.use(authMiddleware);

router.get("/overview", getDashboardOverview);
router.get("/activity-heatmap", getActivityHeatmap);
router.get("/top-apps", getTopApps);
router.get("/timeline", getTimeline);
router.get("/user-stats", getUserStats);
router.get("/users", getDashboardUsers);
router.get(
  "/export-reports",
  // requireFeature("reportsExport"), // TEST: feature gate bypassed
  exportReportsXLSX,
);

export default router;

// Separate router for /api/activity/* endpoints (mirrors CRM backend shape)
export const activityRouter: express.Router = Router();
activityRouter.use(authMiddleware);
// /activity/team is used by useEmployeesOverview which loads on every page — no backend gate here.
// The liveMonitor feature is enforced on the frontend (LiveMonitorPage shows UpgradeBanner).
activityRouter.get("/team", getTeamActivity);
activityRouter.get("/user/:userId", getUserActivity);
