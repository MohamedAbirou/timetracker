export type LegacyPlatformRole = "PLATFORM_ADMIN" | "CRM_MEMBER" | "SUBSCRIBER";
export type SaaSPlatformRole =
  | "platform_owner"
  | "org_admin"
  | "customer"
  | "unknown";

export function normalizePlatformRoleForSaaS(
  role: LegacyPlatformRole | string | null | undefined,
): SaaSPlatformRole {
  switch (role) {
    case "PLATFORM_ADMIN":
      return "platform_owner";
    case "CRM_MEMBER":
      return "org_admin";
    case "SUBSCRIBER":
      return "customer";
    default:
      return "unknown";
  }
}

export function isPlatformOwner(
  role: LegacyPlatformRole | string | null | undefined,
): boolean {
  return normalizePlatformRoleForSaaS(role) === "platform_owner";
}

export function isOrgScopedAdmin(
  role: LegacyPlatformRole | string | null | undefined,
): boolean {
  return normalizePlatformRoleForSaaS(role) === "org_admin";
}

export function describePlatformRole(
  role: LegacyPlatformRole | string | null | undefined,
): SaaSPlatformRole {
  return normalizePlatformRoleForSaaS(role);
}
