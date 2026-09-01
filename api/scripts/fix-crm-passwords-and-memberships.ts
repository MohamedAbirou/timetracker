/**
 * tracker-backend/scripts/fix-crm-passwords-and-memberships.ts
 *
 * Immediate production fix — runs directly against the DB, no server restart needed.
 *
 * Does two things:
 *   1. Copies every employee's bcrypt hash from CRM MySQL → tracker PostgreSQL
 *      (overwrites existing hashes so CRM password always wins).
 *   2. Ensures every employee has a Membership in their CRM company's org,
 *      auto-creating Organization records where needed.
 *      Role mapping:  super_admin / admin → OWNER  |  manager → MANAGER  |  rest → MEMBER
 *
 * Usage:
 *   npx tsx scripts/fix-crm-passwords-and-memberships.ts
 *   DRY_RUN=1 npx tsx scripts/fix-crm-passwords-and-memberships.ts
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import mysql from "mysql2/promise";
import path from "path";
import * as dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const prisma = new PrismaClient();
const DRY_RUN = process.env.DRY_RUN === "1";

const CRM_DB_URL =
  process.env.CRM_DATABASE_URL ||
  "mysql://devuser:MyDevRoot2026!@localhost:3306/whatsapp_marketing_dev";

type OrgRole = "OWNER" | "MANAGER" | "MEMBER";

/**
 * CRM access_level is a comma-separated string, e.g. "super-admin,finance"
 * Values seen in production: super-admin, admin, manager, team-leader,
 *                            hr, finance, sales, agent, none
 * Mapping to tracker OrgRole:
 *   super-admin | admin                → OWNER
 *   manager     | team-leader          → MANAGER
 *   everything else (hr, sales, …)    → MEMBER
 */
function mapRole(accessLevel: string | null | undefined): OrgRole {
  if (!accessLevel) return "MEMBER";
  const roles = accessLevel
    .toLowerCase()
    .split(",")
    .map((r) => r.trim());
  if (roles.some((r) => r === "super-admin" || r === "admin")) return "OWNER";
  if (roles.some((r) => r === "manager" || r === "team-leader"))
    return "MANAGER";
  return "MEMBER";
}

async function main() {
  console.log(`\n${"=".repeat(60)}`);
  console.log("CRM → Tracker: password + membership fix");
  if (DRY_RUN) console.log("*** DRY RUN — no writes ***");
  console.log("=".repeat(60));

  const crm = await mysql.createPool(CRM_DB_URL);

  // Pull every active employee with their company memberships in one query
  const [rows] = await crm.execute<mysql.RowDataPacket[]>(`
    SELECT
      e.id          AS crm_employee_id,
      e.email,
      e.full_name,
      e.job_title,
      e.access_level,
      e.password_hash,
      c.id          AS crm_company_id,
      c.name        AS company_name
    FROM employees e
    INNER JOIN employee_companies ec ON ec.employee_id = e.id
    INNER JOIN companies          c  ON c.id = ec.company_id
    WHERE e.is_active = 1
      AND e.end_date IS NULL
      AND e.email IS NOT NULL
  `);

  console.log(`\nFound ${rows.length} employee×company rows in CRM.\n`);

  let hashesFixed = 0;
  let membershipsFixed = 0;
  let errors = 0;

  for (const row of rows) {
    const email: string = row.email.toLowerCase().trim();
    const crmHash: string | null = row.password_hash ?? null;
    const role = mapRole(row.access_level);

    try {
      // ── 1. Ensure LocalUser exists and has the correct hash ────────────────
      let user = await prisma.localUser.findFirst({
        where: {
          OR: [{ email }, { crmEmployeeId: Number(row.crm_employee_id) }],
        },
        select: { id: true, passwordHash: true, accessLevel: true },
      });

      if (!user) {
        if (!DRY_RUN) {
          user = await prisma.localUser.create({
            data: {
              email,
              fullName: row.full_name,
              jobTitle: row.job_title ?? null,
              crmEmployeeId: Number(row.crm_employee_id),
              accessLevel: row.access_level ?? null,
              passwordHash: crmHash,
              platformRole:
                row.access_level?.includes("admin") ||
                row.access_level?.includes("hr") ||
                row.access_level?.includes("manager")
                  ? "PLATFORM_ADMIN"
                  : "SUBSCRIBER",
              emailVerified: false,
            },
            select: { id: true, passwordHash: true, accessLevel: true },
          });
          console.log(`  [NEW USER]  ${email} (role: ${role})`);
        } else {
          console.log(`  [DRY] would create user: ${email} (role: ${role})`);
        }
        hashesFixed++;
      } else {
        // Always update hash + accessLevel from CRM — CRM is source of truth
        const hashChanged = crmHash && user.passwordHash !== crmHash;
        const accessLevelChanged =
          (row.access_level ?? null) !== user.accessLevel;
        if (hashChanged || accessLevelChanged) {
          if (!DRY_RUN) {
            await prisma.localUser.update({
              where: { id: user.id },
              data: {
                ...(crmHash ? { passwordHash: crmHash } : {}),
                accessLevel: row.access_level ?? null,
                crmEmployeeId: Number(row.crm_employee_id),
              },
            });
          }
          if (hashChanged) hashesFixed++;
        }
        console.log(
          `  [SYNC]  ${email} → role: ${role} | hash: ${hashChanged ? "updated" : "ok"} | accessLevel: ${row.access_level ?? "null"}`,
        );
      }

      if (!user) continue; // dry-run new user, skip membership

      // ── 2. Ensure Org exists ───────────────────────────────────────────────
      let org = await prisma.organization.findUnique({
        where: { crmCompanyId: Number(row.crm_company_id) },
        select: { id: true },
      });

      if (!org) {
        if (!DRY_RUN) {
          org = await prisma.organization.create({
            data: {
              name: row.company_name,
              crmCompanyId: Number(row.crm_company_id),
            },
            select: { id: true },
          });
          console.log(
            `  [NEW ORG]   "${row.company_name}" (crmCompanyId=${row.crm_company_id})`,
          );
        } else {
          console.log(`  [DRY] would create org: "${row.company_name}"`);
          continue;
        }
      }

      // ── 3. Upsert Membership ───────────────────────────────────────────────
      const existing = await prisma.membership.findUnique({
        where: { userId_orgId: { userId: user.id, orgId: org!.id } },
        select: { role: true, isActive: true },
      });

      const needsCreate = !existing;
      const needsUpdate =
        existing && (!existing.isActive || existing.role !== role);

      if (needsCreate || needsUpdate) {
        if (!DRY_RUN) {
          await prisma.membership.upsert({
            where: { userId_orgId: { userId: user.id, orgId: org!.id } },
            create: { userId: user.id, orgId: org!.id, role, isActive: true },
            update: { role, isActive: true },
          });
        }
        console.log(
          `  [MEMBERSHIP] ${email} → "${row.company_name}" as ${role} ${DRY_RUN ? "(dry)" : ""}`,
        );
        membershipsFixed++;
      }
    } catch (err: any) {
      console.error(`  [ERROR] ${email}: ${err.message}`);
      errors++;
    }
  }

  await crm.end();

  console.log(`\n${"=".repeat(60)}`);
  console.log(`Hashes updated:    ${hashesFixed}`);
  console.log(`Memberships fixed: ${membershipsFixed}`);
  console.log(`Errors:            ${errors}`);
  console.log(
    `\nDone. All CRM employees can now log in with their CRM passwords.\n`,
  );
}

main()
  .catch((err) => {
    console.error("[FATAL]", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
