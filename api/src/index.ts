import "dotenv/config";

import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { errorSanitizationMiddleware } from "./middleware/errorSanitization";
import { apiRateLimit, authRateLimit } from "./middleware/rateLimit";

// Route imports
import activitiesRoutes from "./routes/activities.routes";
import attendanceRoutes from "./routes/attendance.routes";
import authRoutes from "./routes/auth.routes";
import companiesRoutes from "./routes/companies.routes";
import dashboardRoutes, { activityRouter } from "./routes/dashboard.routes";
import devicesRoutes from "./routes/devices.routes";
import screenshotsRoutes from "./routes/screenshots.routes";
import organizationsRoutes from "./routes/organizations.routes";
import clientV1Routes from "./routes/clientV1.routes";
import billingRoutes from "./routes/billing.routes";
import adminRoutes from "./routes/admin.routes";
import orgDashboardRoutes from "./routes/orgDashboard.routes";
import orgBillingRoutes from "./routes/orgBilling.routes";
import csvImportRoutes from "./routes/csvImport.routes";

const app: express.Express = express();

// Middleware
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

app.use(morgan("combined"));
app.use("/api/billing/webhook", express.raw({ type: "application/json" }));

app.use(cookieParser());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

app.use(
  cors({
    origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()),
    credentials: true,
  }),
);

// Rate limiting - apply before routes
app.use("/api/auth", authRateLimit);
app.use("/api", apiRateLimit);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
  });
});

// ── Auth & organization routes ───────────────────────────────
app.use("/api/auth", authRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/organizations", organizationsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/org-dashboard", orgDashboardRoutes);
app.use("/api/org-billing", orgBillingRoutes);
app.use("/api/csv-import", csvImportRoutes);
// ── Internal API (JWT auth) ──────────────────────────────────
app.use("/api/companies", companiesRoutes);
app.use("/api/activities", activitiesRoutes);
app.use("/api/screenshots", screenshotsRoutes);
app.use("/api/devices", devicesRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/activity", activityRouter);

// Backward compatibility with desktop app
app.use("/api/time-tracker", activitiesRoutes);

// ── External API (API key auth) ──────────────────────────────
app.use("/client/v1", clientV1Routes);

// Global error handler
app.use(errorSanitizationMiddleware);
app.use(errorHandler);

// Start server
const server = app.listen(env.PORT, () => {
  console.log(`🚀 Tracker backend running on port ${env.PORT}`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("SIGTERM received. Shutting down gracefully...");
  server.close(() => {
    process.exit(0);
  });
});

export default app;
