import { Prisma } from "@prisma/client";
import prisma from "./prisma";

const CRM_MANAGED_ORG_FILTER = {
  crmCompanyId: { not: null },
} satisfies Prisma.OrganizationWhereInput;

export function crmManagedOrgWhere(
  extra?: Prisma.OrganizationWhereInput,
): Prisma.OrganizationWhereInput {
  return extra
    ? { AND: [CRM_MANAGED_ORG_FILTER, extra] }
    : CRM_MANAGED_ORG_FILTER;
}

interface CrmManagedUserOptions {
  memberOnly?: boolean;
  excludePlatformAdmins?: boolean;
  excludeUserId?: number;
}

function buildManagedUserWhere(
  options?: CrmManagedUserOptions,
): Prisma.LocalUserWhereInput | undefined {
  const filters: Prisma.LocalUserWhereInput = {};

  if (options?.excludePlatformAdmins) {
    filters.platformRole = { not: "PLATFORM_ADMIN" };
  }

  if (typeof options?.excludeUserId === "number") {
    filters.id = { not: options.excludeUserId };
  }

  return Object.keys(filters).length > 0 ? filters : undefined;
}

export async function isCrmManagedOrg(orgId: string): Promise<boolean> {
  const org = await prisma.organization.findFirst({
    where: crmManagedOrgWhere({ id: orgId }),
    select: { id: true },
  });

  return Boolean(org);
}

export async function getCrmManagedUserIds(options?: {
  memberOnly?: boolean;
  excludePlatformAdmins?: boolean;
  excludeUserId?: number;
}): Promise<number[]> {
  const userWhere = buildManagedUserWhere(options);

  const memberships = await prisma.membership.findMany({
    where: {
      isActive: true,
      ...(options?.memberOnly ? { role: "MEMBER" } : {}),
      org: { is: CRM_MANAGED_ORG_FILTER },
      ...(userWhere ? { user: { is: userWhere } } : {}),
    },
    select: { userId: true },
  });

  return [...new Set(memberships.map((membership) => membership.userId))];
}

export async function isUserVisibleInOrg(
  userId: number,
  orgId: string,
  options?: CrmManagedUserOptions,
): Promise<boolean> {
  if (options?.excludeUserId === userId) {
    return false;
  }

  const userWhere = buildManagedUserWhere(options);

  const membership = await prisma.membership.findFirst({
    where: {
      userId,
      orgId,
      isActive: true,
      ...(options?.memberOnly ? { role: "MEMBER" } : {}),
      ...(userWhere ? { user: { is: userWhere } } : {}),
    },
    select: { id: true },
  });

  return Boolean(membership);
}

export async function canPlatformAdminAccessUser(
  userId: number,
  options?: CrmManagedUserOptions,
): Promise<boolean> {
  if (options?.excludeUserId === userId) {
    return false;
  }

  const userWhere = buildManagedUserWhere(options);

  const membership = await prisma.membership.findFirst({
    where: {
      userId,
      isActive: true,
      ...(options?.memberOnly ? { role: "MEMBER" } : {}),
      org: { is: CRM_MANAGED_ORG_FILTER },
      ...(userWhere ? { user: { is: userWhere } } : {}),
    },
    select: { id: true },
  });

  return Boolean(membership);
}
