/**
 * SaaS Platform Flow Documentation
 *
 * This file documents the core SaaS workflows and permission model.
 *
 * ── Platform Owner Flow ──
 *
 * Platform owner (PLATFORM_ADMIN):
 * - Views all organizations and subscription metrics
 * - Manages plan definitions (create, update, archive)
 * - Configures billing settings and integrations
 * - Routes: GET /api/admin/stats, PATCH /api/admin/plans/:id, etc.
 *
 * ── Org Owner Flow ──
 *
 * Org owner (OWNER role in membership):
 * - Invites team members
 * - Manages org settings and billing subscription
 * - Can upgrade/downgrade plans
 * - Routes: POST /api/organizations/:orgId/members, POST /api/billing/checkout, etc.
 *
 * ── Customer Onboarding Flow ──
 *
 * 1. User visits web app
 * 2. Clicks "Sign Up" / "Create Organization"
 * 3. Enters: full name, org name, email, team size
 * 4. Selects a plan from /api/billing/plans
 * 5. If free: sends password setup email
 * 6. If paid: redirects to Stripe checkout
 * 7. After payment: org is created with subscription
 * 8. User becomes org OWNER
 *
 * ── CRM Migration Integration (Optional) ──
 *
 * CRM import is a separate integration layer:
 * - User can import employees from CRM via CSV or API
 * - Maps CRM employees to organization members
 * - Legacy CRM_MEMBER role is DEPRECATED for new customers
 *
 * ── SaaS Role Mapping ──
 *
 * PlatformRole (user property):
 *   PLATFORM_ADMIN -> normalizePlatformRoleForSaaS() -> "platform_owner"
 *   CRM_MEMBER     -> normalizePlatformRoleForSaaS() -> "org_admin" (legacy)
 *   SUBSCRIBER     -> normalizePlatformRoleForSaaS() -> "customer"
 *
 * OrgRole (membership property):
 *   OWNER   - full control of org
 *   ADMIN   - can manage members and settings
 *   MANAGER - can view team and manage specific members
 *   MEMBER  - standard employee
 *   (no VIEWER role yet, add if needed)
 */

export const SAAS_FLOW_DOCUMENTED = true;
