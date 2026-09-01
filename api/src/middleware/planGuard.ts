import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma";

// Simple in-memory cache: orgId → { flags, expiresAt }
const featureCache = new Map<
  string,
  { flags: Record<string, boolean>; expiresAt: number }
>();
const CACHE_TTL_MS = 60_000; // 60 seconds

/**
 * Canonical feature flags per plan tier.
 * These are used when the plan's `features` JSON does not contain an explicit
 * `flags` field (which is the case for plans seeded without flags).
 *
 * Feature definitions:
 *  - screenshots   : Screenshot monitoring (viewer in dashboard + electron capture)
 *  - liveMonitor   : Real-time team activity feed (/activity/team)
 *  - reportsExport : Export reports to XLSX
 *  - apiKeys       : Create/use API keys for third-party integrations
 *  - biometrics    : Biometric check-in/check-out via device
 */
const DEFAULT_FLAGS_BY_SLUG: Record<string, Record<string, boolean>> = {
  starter: {
    screenshots: true,
    liveMonitor: false,
    reportsExport: false,
    apiKeys: false,
    biometrics: false,
  },
  pro: {
    screenshots: true,
    liveMonitor: true,
    reportsExport: true,
    apiKeys: false,
    biometrics: false,
  },
  enterprise: {
    screenshots: true,
    liveMonitor: true,
    reportsExport: true,
    apiKeys: true,
    biometrics: true,
  },
};

export async function getFeatureFlags(
  orgId: string,
): Promise<Record<string, boolean>> {
  const cached = featureCache.get(orgId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.flags;
  }

  const subscription = await prisma.subscription.findUnique({
    where: { orgId },
    select: {
      status: true,
      plan: { select: { features: true, slug: true } },
    },
  });

  // No subscription or inactive → no features allowed
  if (!subscription || !["ACTIVE", "TRIALING"].includes(subscription.status)) {
    return {};
  }

  const features = subscription.plan.features as any;

  // Use explicit flags from DB if present; otherwise fall back to slug-based defaults.
  // This means existing plans work correctly without any DB migration.
  const flags: Record<string, boolean> =
    features?.flags && typeof features.flags === "object"
      ? features.flags
      : (DEFAULT_FLAGS_BY_SLUG[subscription.plan.slug] ?? {});

  featureCache.set(orgId, { flags, expiresAt: Date.now() + CACHE_TTL_MS });
  return flags;
}

/**
 * Factory: returns Express middleware that checks whether the org's plan
 * includes the given feature flag.
 *
 * Usage:
 *   router.get("/screenshots", authMiddleware, requireFeature("screenshots"), handler)
 */
export function requireFeature(flag: string) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const orgId = req.orgId;

    if (!orgId) {
      res.status(401).json({ message: "Organization context required" });
      return;
    }

    try {
      const flags = await getFeatureFlags(orgId);

      if (flags[flag] !== true) {
        res.status(403).json({
          message: "Feature not available on your current plan",
          upgradeRequired: true,
          feature: flag,
        });
        return;
      }

      next();
    } catch (error) {
      console.error(`[planGuard] Error checking feature "${flag}":`, error);
      // Fail open to avoid blocking legitimate requests due to DB errors
      next();
    }
  };
}

/** Invalidate the feature cache for an org (call after plan changes). */
export function invalidateFeatureCache(orgId: string): void {
  featureCache.delete(orgId);
}
