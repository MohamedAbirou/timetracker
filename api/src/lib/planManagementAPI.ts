/**
 * Plan Management API Documentation
 *
 * Platform owners can now create, update, and archive plans.
 * Customers only see active plans.
 *
 * ── PLATFORM OWNER ROUTES ──
 *
 * GET /api/admin/plans
 * List all plans (active and archived)
 * Response: { plans: [{ id, name, slug, maxSeats, pricePerSeatCents, features, trialDays, isActive, ... }] }
 *
 * POST /api/admin/plans
 * Create a new plan
 * Body: {
 *   name: string,                 // e.g. "Pro"
 *   slug: string,                 // unique, lowercase, e.g. "pro"
 *   maxSeats: number,             // max users allowed on this plan
 *   pricePerSeatCents: number,    // 0 for free, otherwise cents per seat per month
 *   stripePriceId?: string,       // Stripe price ID (null for free plans)
 *   features?: object,            // feature flags JSON
 *   trialDays?: number,           // default 14
 *   isActive?: boolean            // default true
 * }
 * Response: { message: "Plan created", plan: { ... } }
 *
 * PATCH /api/admin/plans/:planId
 * Update an existing plan
 * Body: { name?, features?, maxSeats?, trialDays?, isActive? }
 * Note: stripePriceId and slug cannot be modified
 * Response: { message: "Plan updated", plan: { ... } }
 *
 * DELETE /api/admin/plans/:planId
 * Archive a plan (soft delete)
 * Fails if plan has active subscriptions
 * Response: { message: "Plan archived", plan: { ... } }
 *
 * ── CUSTOMER ROUTES ──
 *
 * GET /api/billing/plans
 * List active plans only (no auth required)
 * Response: { plans: [{ id, name, slug, maxSeats, pricePerSeatCents, features, trialDays }] }
 *
 * ── WORKFLOW EXAMPLES ──
 *
 * Creating a new plan:
 *   POST /api/admin/plans
 *   {
 *     "name": "Enterprise",
 *     "slug": "enterprise",
 *     "maxSeats": 500,
 *     "pricePerSeatCents": 5000,
 *     "stripePriceId": "price_123abc",
 *     "features": {
 *       "customReporting": true,
 *       "sso": true,
 *       "apiAccess": true
 *     },
 *     "trialDays": 30,
 *     "isActive": true
 *   }
 *
 * Disabling a plan:
 *   PATCH /api/admin/plans/:planId
 *   { "isActive": false }
 *
 * Archiving a plan:
 *   DELETE /api/admin/plans/:planId
 *   (only works if no active subscriptions)
 */

export const PLAN_MANAGEMENT_API_DOCUMENTED = true;
