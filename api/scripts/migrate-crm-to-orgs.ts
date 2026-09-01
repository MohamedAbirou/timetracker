/**
 * tracker-backend/scripts/migrate-crm-to-orgs.ts
 *
 * PURPOSE
 * -------
 * Production rescue script for the CRM → standalone tracker migration.
 *
 * After the standalone deployment, employees have LocalUser records but:
 *   - No Organization / Membership records (orgs are a new concept)
 *   - Some may have passwordHash = NULL if the initial migration was
 *     incomplete or if new employees were added after the first run.
 *
 * This script:
 *   1. Reads every `Company` (legacy table) and ensures a matching
 *      `Organization` record exists (keyed by crmCompanyId).
 *   2. Reads every `UserCompany` join record and creates a `Membership`
 *      (skips duplicates).  Role mapping:
 *        accessLevel "super_admin" | "admin" → OWNER
 *        accessLevel "manager"               → MANAGER
 *        everything else                     → MEMBER
 *   3. Finds every LocalUser with passwordHash = NULL and looks up their
 *      bcrypt hash from the CRM MySQL DB, then copies it directly.
 *      No password reset needed — same bcrypt algorithm, hash is portable.
 *
 * USAGE
 *   npx tsx scripts/migrate-crm-to-orgs.ts
 *
 * ENVIRONMENT
 *   DATABASE_URL      — tracker PostgreSQL connection string  (from .env)
 *   CRM_DATABASE_URL  — CRM MySQL connection string           (add to .env)
 *
 * OPTIONS
 *   DRY_RUN=1   – print what would happen without writing to the database
 */

import { PrismaClient, OrgRole } from "@prisma/client";
import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
import path from "path";

// Load .env from the project root
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const prisma = new PrismaClient();

const DRY_RUN = process.env.DRY_RUN === "1";

const CRM_DB_URL =
  process.env.CRM_DATABASE_URL ||
  "mysql://devuser:MyDevRoot2026!@localhost:3306/whatsapp_marketing_dev";

// ── Role mapping ─────────────────────────────────────────────────────────────

function mapAccessLevelToOrgRole(
  accessLevel: string | null | undefined,
): OrgRole {
  if (!accessLevel) return OrgRole.MEMBER;
  const level = accessLevel.toLowerCase();
  if (level === "super_admin" || level === "admin") return OrgRole.OWNER;
  if (level === "manager") return OrgRole.MANAGER;
  return OrgRole.MEMBER;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(
    `\n${"=".repeat(70)}\nCRM → Standalone Tracker Migration Script\n${"=".repeat(70)}`,
  );
  if (DRY_RUN) console.log("*** DRY RUN MODE — no database writes ***\n");

  // ── STEP 1: Ensure Organization records exist for every Company ───────────

  console.log("\n[1/4] Syncing legacy Company → Organization ...");

  const companies = await prisma.company.findMany();
  let orgsCreated = 0;
  let orgsExisted = 0;

  for (const company of companies) {
    const existing = await prisma.organization.findUnique({
      where: { crmCompanyId: company.crmCompanyId },
    });

    if (existing) {
      orgsExisted++;
      continue;
    }

    if (!DRY_RUN) {
      await prisma.organization.create({
        data: {
          name: company.name,
          crmCompanyId: company.crmCompanyId,
        },
      });
    }
    orgsCreated++;
    console.log(
      `  + Created org: "${company.name}" (crmCompanyId=${company.crmCompanyId})`,
    );
  }

  console.log(
    `  Done: ${orgsCreated} created, ${orgsExisted} already existed.`,
  );

  // ── STEP 2: Create Membership records from UserCompany ────────────────────

  console.log("\n[2/4] Creating Membership records from UserCompany ...");

  const userCompanies = await prisma.userCompany.findMany({
    include: {
      user: { select: { id: true, email: true, accessLevel: true } },
      company: { select: { crmCompanyId: true, name: true } },
    },
  });

  let membershipsCreated = 0;
  let membershipsSkipped = 0;

  for (const uc of userCompanies) {
    const org = await prisma.organization.findUnique({
      where: { crmCompanyId: uc.company.crmCompanyId },
    });

    if (!org) {
      console.warn(
        `  ! No org found for crmCompanyId=${uc.company.crmCompanyId} (skipping userId=${uc.userId})`,
      );
      membershipsSkipped++;
      continue;
    }

    const existingMembership = await prisma.membership.findUnique({
      where: { userId_orgId: { userId: uc.userId, orgId: org.id } },
    });

    if (existingMembership) {
      membershipsSkipped++;
      continue;
    }

    const role = mapAccessLevelToOrgRole(uc.user.accessLevel);

    if (!DRY_RUN) {
      await prisma.membership.create({
        data: {
          userId: uc.userId,
          orgId: org.id,
          role,
        },
      });
    }

    membershipsCreated++;
  }

  console.log(
    `  Done: ${membershipsCreated} created, ${membershipsSkipped} already existed or skipped.`,
  );

  // ── STEP 3: Copy missing password hashes from CRM MySQL ──────────────────

  console.log("\n[3/3] Syncing missing password hashes from CRM MySQL ...");

  const passwordlessUsers = await prisma.localUser.findMany({
    where: { passwordHash: null, crmEmployeeId: { not: null } },
    select: { id: true, email: true, fullName: true, crmEmployeeId: true },
  });

  if (passwordlessUsers.length === 0) {
    console.log("  All users already have a password hash. Nothing to do.");
  } else {
    console.log(
      `  Found ${passwordlessUsers.length} users with no password hash. Connecting to CRM MySQL...`,
    );

    const crmPool = await mysql.createPool(CRM_DB_URL);

    let copied = 0;
    let notFound = 0;

    for (const user of passwordlessUsers) {
      const [rows] = await crmPool.execute<mysql.RowDataPacket[]>(
        "SELECT password_hash FROM employees WHERE id = ? LIMIT 1",
        [user.crmEmployeeId],
      );

      const hash: string | null = rows[0]?.password_hash ?? null;

      if (!hash) {
        console.warn(
          `  ! No CRM password_hash for ${user.email} (crmEmployeeId=${user.crmEmployeeId}) — skipping`,
        );
        notFound++;
        continue;
      }

      if (!DRY_RUN) {
        await prisma.localUser.update({
          where: { id: user.id },
          data: { passwordHash: hash },
        });
      }

      copied++;
      console.log(
        `  ✓ ${DRY_RUN ? "[DRY] would copy" : "Copied"} hash for ${user.email}`,
      );
    }

    await crmPool.end();
    console.log(
      `  Done: ${copied} hashes copied, ${notFound} not found in CRM.`,
    );
  }

  // ── Summary ───────────────────────────────────────────────────────────────

  console.log("\n" + "=".repeat(70));
  console.log(
    `Orgs processed: ${companies.length} | Memberships processed: ${userCompanies.length} | Passwords synced: ${passwordlessUsers.length}`,
  );
  console.log(
    "\nAll done. Employees can now log in with their existing CRM passwords.\n",
  );
}

main()
  .catch((err) => {
    console.error("\n[ERROR]", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
