/**
 * CRM → Tracker Data Migration Script
 *
 * Migrates tracking-related data from the main CRM MySQL database
 * to the tracker microservice PostgreSQL database.
 *
 * Tables migrated:
 *   companies           → companies
 *   employees            → local_users
 *   employee_companies   → user_companies
 *   attendance + events  → attendance_logs
 *   time_tracker_activities → time_tracker_activities
 *   time_tracker_screenshots → time_tracker_screenshots
 *   (device_id from activities/events/screenshots) → devices
 *
 * Usage:
 *   npx tsx scripts/migrate-from-crm.ts
 *
 * Environment:
 *   DATABASE_URL          — Tracker PostgreSQL connection string  (from .env)
 *   CRM_DATABASE_URL      — CRM MySQL connection string           (add to .env)
 *
 * Safety:
 *   - Idempotent: uses upserts so re-running is safe
 *   - Batched:    processes rows in configurable batches to avoid OOM
 *   - Logged:     detailed console output for every step
 */

import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import mysql from "mysql2/promise";

// ── Configuration ──────────────────────────────────────────────

const BATCH_SIZE = 500; // rows per INSERT batch

const CRM_DB_URL =
  process.env.CRM_DATABASE_URL ||
  "mysql://devuser:devuser@localhost:3306/whatsapp_marketing_dev";

// ── Clients ────────────────────────────────────────────────────

const prisma = new PrismaClient();

let crmPool: mysql.Pool;

// ── Helpers ────────────────────────────────────────────────────

function log(section: string, msg: string) {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`[${ts}] [${section}] ${msg}`);
}

function logCount(section: string, count: number, entity: string) {
  log(section, `  → ${count} ${entity} processed`);
}

async function crmQuery<T = any>(
  sql: string,
  params: any[] = [],
): Promise<T[]> {
  const [rows] = await crmPool.execute(sql, params);
  return rows as T[];
}

// ── Migration Steps ────────────────────────────────────────────

/**
 * Step 1: Migrate companies
 */
async function migrateCompanies() {
  log("COMPANIES", "Fetching companies from CRM...");

  const companies = await crmQuery<{
    id: number;
    name: string;
    is_active: number | boolean;
  }>("SELECT id, name, is_active FROM companies WHERE name IS NOT NULL");

  log("COMPANIES", `Found ${companies.length} companies in CRM`);

  let upserted = 0;
  for (const c of companies) {
    await prisma.company.upsert({
      where: { crmCompanyId: c.id },
      create: {
        crmCompanyId: c.id,
        name: c.name,
        isActive: !!c.is_active,
      },
      update: {
        name: c.name,
        isActive: !!c.is_active,
      },
    });
    upserted++;
  }

  logCount("COMPANIES", upserted, "companies upserted");
}

/**
 * Step 2: Migrate employees → local_users
 */
async function migrateEmployees() {
  log("EMPLOYEES", "Fetching active employees from CRM...");

  const employees = await crmQuery<{
    id: number;
    full_name: string;
    email: string;
    job_title: string;
    access_level: string | null;
    password_hash: string;
  }>(
    `SELECT id, full_name, email, job_title, access_level, password_hash
     FROM employees
     WHERE email IS NOT NULL AND full_name IS NOT NULL`,
  );

  log("EMPLOYEES", `Found ${employees.length} employees in CRM`);

  let upserted = 0;
  for (const emp of employees) {
    const roles = (emp.access_level || "").split(",").map((r) => r.trim());
    const isPlatformAdmin = roles.some((r) =>
      ["super-admin", "admin", "hr"].includes(r),
    );

    await prisma.localUser.upsert({
      where: { crmEmployeeId: emp.id },
      create: {
        crmEmployeeId: emp.id,
        email: emp.email,
        fullName: emp.full_name,
        jobTitle: emp.job_title || null,
        accessLevel: emp.access_level || null,
        passwordHash: emp.password_hash || null,
        platformRole: isPlatformAdmin ? "PLATFORM_ADMIN" : "SUBSCRIBER",
      },
      update: {
        email: emp.email,
        fullName: emp.full_name,
        jobTitle: emp.job_title || null,
        accessLevel: emp.access_level || null,
        platformRole: isPlatformAdmin ? "PLATFORM_ADMIN" : "SUBSCRIBER",
      },
    });
    upserted++;
  }

  logCount("EMPLOYEES", upserted, "employees upserted");
}

/**
 * Step 3: Migrate employee_companies → user_companies
 */
async function migrateEmployeeCompanies() {
  log("EMP_COMPANIES", "Fetching employee-company mappings from CRM...");

  const mappings = await crmQuery<{
    employee_id: number;
    company_id: number;
  }>("SELECT employee_id, company_id FROM employee_companies");

  log("EMP_COMPANIES", `Found ${mappings.length} employee-company mappings`);

  // Build lookup maps: CRM ID → local ID
  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u.id]));

  const localCompanies = await prisma.company.findMany({
    select: { id: true, crmCompanyId: true },
  });
  const companyMap = new Map(localCompanies.map((c) => [c.crmCompanyId, c.id]));

  let created = 0;
  let skipped = 0;

  for (const m of mappings) {
    const localUserId = userMap.get(m.employee_id);
    const localCompanyId = companyMap.get(m.company_id);

    if (!localUserId || !localCompanyId) {
      skipped++;
      continue;
    }

    try {
      await prisma.userCompany.upsert({
        where: {
          userId_companyId: {
            userId: localUserId,
            companyId: localCompanyId,
          },
        },
        create: {
          userId: localUserId,
          companyId: localCompanyId,
        },
        update: {}, // no-op on conflict
      });
      created++;
    } catch {
      skipped++;
    }
  }

  logCount("EMP_COMPANIES", created, "mappings upserted");
  if (skipped > 0)
    log("EMP_COMPANIES", `  → ${skipped} skipped (missing user/company)`);
}

/**
 * Step 4: Migrate attendance + time_tracking_events → attendance_logs
 *
 * The CRM has two systems:
 *   a) Legacy attendance table with check-in/out times + pause_events JSON
 *   b) New time_tracking_events table with individual events
 *
 * We convert both into flat attendance_logs rows.
 */
async function migrateAttendance() {
  log("ATTENDANCE", "Fetching time_tracking_events from CRM...");

  // Build user map
  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u.id]));

  // --- Part A: Migrate time_tracking_events (new system) ---
  const eventCount = await crmQuery<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM time_tracking_events",
  );
  const totalEvents = eventCount[0]?.cnt || 0;
  log("ATTENDANCE", `Found ${totalEvents} time_tracking_events in CRM`);

  const actionMap: Record<string, string> = {
    check_in: "clock_in",
    check_out: "clock_out",
    pause: "break_start",
    resume: "break_end",
  };

  let offset = 0;
  let insertedEvents = 0;

  while (offset < totalEvents) {
    const events = await crmQuery<{
      id: number;
      employee_id: number;
      timestamp: Date;
      action: string;
      ip: string | null;
      location: string | null;
    }>(
      `SELECT id, employee_id, timestamp, action, ip, location
       FROM time_tracking_events
       ORDER BY id ASC
       LIMIT ? OFFSET ?`,
      [`${BATCH_SIZE}`, `${offset}`],
    );

    if (events.length === 0) break;

    const logsToCreate: Array<{
      userId: number;
      type: "clock_in" | "clock_out" | "break_start" | "break_end";
      timestamp: Date;
      note: string | null;
      ip: string | null;
      location: string | null;
    }> = [];

    for (const evt of events) {
      const localUserId = userMap.get(evt.employee_id);
      if (!localUserId) continue;

      const mappedType = actionMap[evt.action];
      if (!mappedType) continue;

      logsToCreate.push({
        userId: localUserId,
        type: mappedType as any,
        timestamp: new Date(evt.timestamp),
        note: null,
        ip: evt.ip || null,
        location: evt.location || null,
      });
    }

    if (logsToCreate.length > 0) {
      await prisma.attendanceLog.createMany({
        data: logsToCreate,
        skipDuplicates: true,
      });
      insertedEvents += logsToCreate.length;
    }

    offset += BATCH_SIZE;
    if (offset % 2000 === 0) {
      log("ATTENDANCE", `  → processed ${offset}/${totalEvents} events...`);
    }
  }

  logCount("ATTENDANCE", insertedEvents, "attendance log entries from events");

  // --- Part B: Migrate legacy attendance records (check-in/out + pause_events) ---
  log("ATTENDANCE", "Fetching legacy attendance records...");

  const legacyCount = await crmQuery<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM attendance WHERE is_legacy = 1 OR (check_in_time IS NOT NULL AND id NOT IN (SELECT DISTINCT attendance_id FROM time_tracking_events WHERE attendance_id IS NOT NULL))",
  );
  const totalLegacy = legacyCount[0]?.cnt || 0;
  log("ATTENDANCE", `Found ${totalLegacy} legacy attendance records`);

  // Get attendance IDs that have events (new system) to exclude
  const eventAttendanceIds = await crmQuery<{ attendance_id: number }>(
    "SELECT DISTINCT attendance_id FROM time_tracking_events WHERE attendance_id IS NOT NULL",
  );
  const hasEventsSet = new Set(eventAttendanceIds.map((r) => r.attendance_id));

  offset = 0;
  let insertedLegacy = 0;

  while (true) {
    const records = await crmQuery<{
      id: number;
      employee_id: number;
      check_in_time: Date | null;
      check_out_time: Date | null;
      check_in_ip: string | null;
      check_out_ip: string | null;
      check_in_location: string | null;
      check_out_location: string | null;
      pause_events: string | null;
    }>(
      `SELECT id, employee_id, check_in_time, check_out_time,
              check_in_ip, check_out_ip, check_in_location, check_out_location,
              pause_events
       FROM attendance
       WHERE check_in_time IS NOT NULL
       ORDER BY id ASC
       LIMIT ? OFFSET ?`,
      [`${BATCH_SIZE}`, `${offset}`],
    );

    if (records.length === 0) break;

    const logsToCreate: Array<{
      userId: number;
      type: "clock_in" | "clock_out" | "break_start" | "break_end";
      timestamp: Date;
      note: string | null;
      ip: string | null;
      location: string | null;
    }> = [];

    for (const rec of records) {
      // Skip records that have events in the new system
      if (hasEventsSet.has(rec.id)) continue;

      const localUserId = userMap.get(rec.employee_id);
      if (!localUserId) continue;

      // clock_in
      if (rec.check_in_time) {
        logsToCreate.push({
          userId: localUserId,
          type: "clock_in",
          timestamp: new Date(rec.check_in_time),
          note: "migrated from legacy",
          ip: rec.check_in_ip || null,
          location: rec.check_in_location || null,
        });
      }

      // pause events
      if (rec.pause_events) {
        try {
          const pauses: Array<{ pausedAt: string; resumedAt: string | null }> =
            typeof rec.pause_events === "string"
              ? JSON.parse(rec.pause_events)
              : rec.pause_events;

          for (const p of pauses) {
            if (p.pausedAt) {
              logsToCreate.push({
                userId: localUserId,
                type: "break_start",
                timestamp: new Date(p.pausedAt),
                note: "migrated from legacy",
                ip: null,
                location: null,
              });
            }
            if (p.resumedAt) {
              logsToCreate.push({
                userId: localUserId,
                type: "break_end",
                timestamp: new Date(p.resumedAt),
                note: "migrated from legacy",
                ip: null,
                location: null,
              });
            }
          }
        } catch {
          // skip malformed pause_events
        }
      }

      // clock_out
      if (rec.check_out_time) {
        logsToCreate.push({
          userId: localUserId,
          type: "clock_out",
          timestamp: new Date(rec.check_out_time),
          note: "migrated from legacy",
          ip: rec.check_out_ip || null,
          location: rec.check_out_location || null,
        });
      }
    }

    if (logsToCreate.length > 0) {
      await prisma.attendanceLog.createMany({
        data: logsToCreate,
        skipDuplicates: true,
      });
      insertedLegacy += logsToCreate.length;
    }

    offset += BATCH_SIZE;
  }

  logCount(
    "ATTENDANCE",
    insertedLegacy,
    "attendance log entries from legacy records",
  );
}

/**
 * Step 5: Migrate time_tracker_activities
 */
async function migrateActivities() {
  log("ACTIVITIES", "Counting time_tracker_activities in CRM...");

  const countResult = await crmQuery<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM time_tracker_activities",
  );
  const total = countResult[0]?.cnt || 0;
  log("ACTIVITIES", `Found ${total} activity records to migrate`);

  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u.id]));

  const validInputs = new Set(["keyboard", "mouse", "both", "none", "system"]);

  let offset = 0;
  let inserted = 0;
  let skipped = 0;

  while (offset < total) {
    const activities = await crmQuery<{
      id: number;
      employee_id: number;
      timestamp: Date;
      app: string | null;
      window_title: string | null;
      input: string | null;
      activity_percent: number | null;
      device_id: string | null;
      platform: string | null;
      idempotency_key: string | null;
    }>(
      `SELECT id, employee_id, timestamp, app, window_title, input,
              activity_percent, device_id, platform, idempotency_key
       FROM time_tracker_activities
       ORDER BY id ASC
       LIMIT ? OFFSET ?`,
      [`${BATCH_SIZE}`, `${offset}`],
    );

    if (activities.length === 0) break;

    const toCreate: Array<{
      userId: number;
      timestamp: Date;
      app: string | null;
      windowTitle: string | null;
      input: "keyboard" | "mouse" | "both" | "none" | "system" | null;
      activityPercent: number | null;
      deviceId: string | null;
      platform: string | null;
      idempotencyKey: string | null;
    }> = [];

    for (const act of activities) {
      const localUserId = userMap.get(act.employee_id);
      if (!localUserId) {
        skipped++;
        continue;
      }

      toCreate.push({
        userId: localUserId,
        timestamp: new Date(act.timestamp),
        app: act.app || null,
        windowTitle: act.window_title || null,
        input: validInputs.has(act.input || "") ? (act.input as any) : null,
        activityPercent: act.activity_percent,
        deviceId: act.device_id || null,
        platform: act.platform || null,
        idempotencyKey: act.idempotency_key || null,
      });
    }

    if (toCreate.length > 0) {
      try {
        await prisma.timeTrackerActivity.createMany({
          data: toCreate,
          skipDuplicates: true,
        });
        inserted += toCreate.length;
      } catch (err: any) {
        // Handle unique constraint violations gracefully in batch
        log(
          "ACTIVITIES",
          `  ⚠ Batch at offset ${offset} had conflicts, inserting one-by-one...`,
        );
        for (const item of toCreate) {
          try {
            await prisma.timeTrackerActivity.create({ data: item });
            inserted++;
          } catch {
            skipped++;
          }
        }
      }
    }

    offset += BATCH_SIZE;
    if (offset % 5000 === 0) {
      log("ACTIVITIES", `  → processed ${offset}/${total}...`);
    }
  }

  logCount("ACTIVITIES", inserted, "activities inserted");
  if (skipped > 0)
    log("ACTIVITIES", `  → ${skipped} skipped (missing user or duplicate)`);
}

/**
 * Step 6: Migrate time_tracker_screenshots
 */
async function migrateScreenshots() {
  log("SCREENSHOTS", "Counting time_tracker_screenshots in CRM...");

  const countResult = await crmQuery<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM time_tracker_screenshots",
  );
  const total = countResult[0]?.cnt || 0;
  log("SCREENSHOTS", `Found ${total} screenshot records to migrate`);

  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u.id]));

  let offset = 0;
  let inserted = 0;
  let skipped = 0;

  while (offset < total) {
    const screenshots = await crmQuery<{
      id: number;
      employee_id: number;
      timestamp: Date;
      screenshot_url: string;
      display_id: string | null;
      device_id: string | null;
      platform: string | null;
    }>(
      `SELECT id, employee_id, timestamp, screenshot_url, display_id, device_id, platform
       FROM time_tracker_screenshots
       ORDER BY id ASC
       LIMIT ? OFFSET ?`,
      [`${BATCH_SIZE}`, `${offset}`],
    );

    if (screenshots.length === 0) break;

    const toCreate: Array<{
      userId: number;
      timestamp: Date;
      screenshotUrl: string;
      displayId: string | null;
      deviceId: string | null;
      platform: string | null;
    }> = [];

    for (const ss of screenshots) {
      const localUserId = userMap.get(ss.employee_id);
      if (!localUserId) {
        skipped++;
        continue;
      }

      toCreate.push({
        userId: localUserId,
        timestamp: new Date(ss.timestamp),
        screenshotUrl: ss.screenshot_url,
        displayId: ss.display_id || null,
        deviceId: ss.device_id || null,
        platform: ss.platform || null,
      });
    }

    if (toCreate.length > 0) {
      await prisma.timeTrackerScreenshot.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
      inserted += toCreate.length;
    }

    offset += BATCH_SIZE;
    if (offset % 5000 === 0) {
      log("SCREENSHOTS", `  → processed ${offset}/${total}...`);
    }
  }

  logCount("SCREENSHOTS", inserted, "screenshots inserted");
  if (skipped > 0) log("SCREENSHOTS", `  → ${skipped} skipped (missing user)`);
}

/**
 * Step 7: Reconstruct devices from activity / event / screenshot data
 *
 * The tracker backend creates Device records when the Electron app
 * reports activity.  The CRM stores device_id + platform on
 * time_tracker_activities, time_tracking_events, and
 * time_tracker_screenshots.  We extract unique (employee_id, device_id)
 * pairs and upsert them.
 */
async function migrateDevices() {
  log("DEVICES", "Extracting unique device identifiers from CRM data...");

  // Build user map
  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u.id]));

  // Gather unique (employee_id, device_id, platform, hostname) from all three source tables
  const deviceRows = await crmQuery<{
    employee_id: number;
    device_id: string;
    platform: string | null;
  }>(
    `SELECT DISTINCT employee_id, device_id, platform
     FROM (
       SELECT employee_id, device_id, platform FROM time_tracker_activities WHERE device_id IS NOT NULL AND device_id != ''
       UNION
       SELECT employee_id, device_id, platform FROM time_tracking_events   WHERE device_id IS NOT NULL AND device_id != ''
       UNION
       SELECT employee_id, device_id, platform FROM time_tracker_screenshots WHERE device_id IS NOT NULL AND device_id != ''
     ) AS combined`,
  );

  log("DEVICES", `Found ${deviceRows.length} unique device identifiers`);

  // Also pull first_seen / last_seen from activities for each device
  const rangeRows = await crmQuery<{
    device_id: string;
    first_seen: Date;
    last_seen: Date;
  }>(
    `SELECT device_id, MIN(timestamp) AS first_seen, MAX(timestamp) AS last_seen
     FROM (
       SELECT device_id, timestamp FROM time_tracker_activities WHERE device_id IS NOT NULL AND device_id != ''
       UNION ALL
       SELECT device_id, timestamp FROM time_tracking_events   WHERE device_id IS NOT NULL AND device_id != ''
       UNION ALL
       SELECT device_id, timestamp FROM time_tracker_screenshots WHERE device_id IS NOT NULL AND device_id != ''
     ) AS combined
     GROUP BY device_id`,
  );
  const rangeMap = new Map(
    rangeRows.map((r) => [
      r.device_id,
      { firstSeen: r.first_seen, lastSeen: r.last_seen },
    ]),
  );

  let upserted = 0;
  let skipped = 0;

  for (const row of deviceRows) {
    const localUserId = userMap.get(row.employee_id);
    if (!localUserId) {
      skipped++;
      continue;
    }

    const range = rangeMap.get(row.device_id);

    try {
      await prisma.device.upsert({
        where: { deviceId: row.device_id },
        create: {
          userId: localUserId,
          deviceId: row.device_id,
          hostname: null,
          platform: row.platform || null,
          firstSeen: range ? new Date(range.firstSeen) : new Date(),
          lastSeen: range ? new Date(range.lastSeen) : new Date(),
        },
        update: {
          platform: row.platform || undefined,
          lastSeen: range ? new Date(range.lastSeen) : undefined,
        },
      });
      upserted++;
    } catch {
      skipped++;
    }
  }

  logCount("DEVICES", upserted, "devices upserted");
  if (skipped > 0)
    log("DEVICES", `  → ${skipped} skipped (missing user or conflict)`);
}

// ── Main Orchestrator ──────────────────────────────────────────

/**
 * Step 8: Migrate companies → organizations
 *
 * Creates one Organization per CRM company (idempotent via crmCompanyId).
 * Slug is generated from company name: lowercase, spaces→hyphens.
 */
async function migrateOrganizations() {
  log("ORGANIZATIONS", "Fetching companies from CRM...");

  const companies = await crmQuery<{
    id: number;
    name: string;
    is_active: number | boolean;
  }>("SELECT id, name, is_active FROM companies WHERE name IS NOT NULL");

  log("ORGANIZATIONS", `Found ${companies.length} companies`);

  let upserted = 0;

  for (const c of companies) {
    // Check if org already exists for this crmCompanyId
    const existing = await prisma.organization.findUnique({
      where: { crmCompanyId: c.id },
    });
    if (existing) {
      // Update name in case it changed in CRM
      await prisma.organization.update({
        where: { id: existing.id },
        data: { name: c.name },
      });
      upserted++;
      continue;
    }

    await prisma.organization.create({
      data: {
        name: c.name,
        timezone: "Asia/Dubai",
        crmCompanyId: c.id,
      },
    });
    upserted++;
  }

  logCount("ORGANIZATIONS", upserted, "organizations upserted");
}

/**
 * Step 9: Migrate employee_companies → memberships
 *
 * Creates a Membership (MEMBER role) for each employee-company link.
 * PLATFORM_ADMINs (admin/hr access) get ADMIN role.
 * Idempotent — uses upsert on the [userId, orgId] unique key.
 */
async function migrateMemberships() {
  log("MEMBERSHIPS", "Building user + org lookup maps...");

  const localUsers = await prisma.localUser.findMany({
    select: { id: true, crmEmployeeId: true, platformRole: true },
  });
  const userMap = new Map(localUsers.map((u) => [u.crmEmployeeId, u]));

  const orgs = await prisma.organization.findMany({
    where: { crmCompanyId: { not: null } },
    select: { id: true, crmCompanyId: true },
  });
  const orgMap = new Map(orgs.map((o) => [o.crmCompanyId, o.id]));

  const mappings = await crmQuery<{
    employee_id: number;
    company_id: number;
  }>("SELECT employee_id, company_id FROM employee_companies");

  log("MEMBERSHIPS", `Found ${mappings.length} employee-company links`);

  let upserted = 0;
  let skipped = 0;

  for (const m of mappings) {
    const localUser = userMap.get(m.employee_id);
    const orgId = orgMap.get(m.company_id);

    if (!localUser || !orgId) {
      skipped++;
      continue;
    }

    // PLATFORM_ADMIN users get ADMIN role in org, regular employees get MEMBER
    const role =
      localUser.platformRole === "PLATFORM_ADMIN" ? "ADMIN" : "MEMBER";

    await prisma.membership.upsert({
      where: { userId_orgId: { userId: localUser.id, orgId } },
      create: { userId: localUser.id, orgId, role, isActive: true },
      update: { isActive: true },
    });
    upserted++;
  }

  logCount("MEMBERSHIPS", upserted, "memberships upserted");
  if (skipped > 0)
    log("MEMBERSHIPS", `  → ${skipped} skipped (missing user or org)`);
}

/**
 * Step 10: Backfill orgId on activities, screenshots, attendance logs, devices
 *
 * All migrated records have orgId = null because we didn't have organizations yet.
 * We derive orgId from userId → UserCompany → Company → Organization.
 *
 * For users who belong to multiple companies, we use their PRIMARY company
 * (the first one in employee_companies by company_id ASC, i.e. earliest association).
 */
async function backfillOrgIds() {
  log("BACKFILL", "Computing userId → primary orgId mapping...");

  // Load all UserCompany records sorted by companyId ASC so the lowest company_id
  // wins as the primary org for users who belong to multiple companies.
  const userCompanies = await prisma.userCompany.findMany({
    include: {
      company: { select: { crmCompanyId: true } },
      user: { select: { id: true } },
    },
    orderBy: { companyId: "asc" },
  });

  // For each user, find their primary org (first company association)
  const userPrimaryOrg = new Map<number, string>();
  // Also build a full list of all orgs a user belongs to
  const userAllOrgs = new Map<number, string[]>();

  const orgs = await prisma.organization.findMany({
    where: { crmCompanyId: { not: null } },
    select: { id: true, crmCompanyId: true },
  });
  const crmIdToOrgId = new Map(orgs.map((o) => [o.crmCompanyId, o.id]));

  for (const uc of userCompanies) {
    const orgId = crmIdToOrgId.get(uc.company.crmCompanyId ?? -1);
    if (!orgId) continue;

    if (!userPrimaryOrg.has(uc.userId)) {
      userPrimaryOrg.set(uc.userId, orgId);
    }

    const list = userAllOrgs.get(uc.userId) ?? [];
    if (!list.includes(orgId)) list.push(orgId);
    userAllOrgs.set(uc.userId, list);
  }

  log("BACKFILL", `Mapped ${userPrimaryOrg.size} users to a primary org`);

  // ── Activities ──────────────────────────────────────────────
  log("BACKFILL", "Backfilling activities...");
  const nullActivities = await prisma.timeTrackerActivity.findMany({
    where: { orgId: null },
    select: { id: true, userId: true },
  });
  log(
    "BACKFILL",
    `  Found ${nullActivities.length} activities with null orgId`,
  );

  let actUpdated = 0;
  for (const a of nullActivities) {
    const orgId = userPrimaryOrg.get(a.userId);
    if (!orgId) continue;
    await prisma.timeTrackerActivity.update({
      where: { id: a.id },
      data: { orgId },
    });
    actUpdated++;
  }
  log("BACKFILL", `  → ${actUpdated} activities updated`);

  // ── Screenshots ─────────────────────────────────────────────
  log("BACKFILL", "Backfilling screenshots...");
  const nullScreenshots = await prisma.timeTrackerScreenshot.findMany({
    where: { orgId: null },
    select: { id: true, userId: true },
  });
  log(
    "BACKFILL",
    `  Found ${nullScreenshots.length} screenshots with null orgId`,
  );

  let ssUpdated = 0;
  for (const s of nullScreenshots) {
    const orgId = userPrimaryOrg.get(s.userId);
    if (!orgId) continue;
    await prisma.timeTrackerScreenshot.update({
      where: { id: s.id },
      data: { orgId },
    });
    ssUpdated++;
  }
  log("BACKFILL", `  → ${ssUpdated} screenshots updated`);

  // ── Attendance logs ──────────────────────────────────────────
  log("BACKFILL", "Backfilling attendance logs...");
  const nullLogs = await prisma.attendanceLog.findMany({
    where: { orgId: null },
    select: { id: true, userId: true },
  });
  log("BACKFILL", `  Found ${nullLogs.length} attendance logs with null orgId`);

  let logUpdated = 0;
  for (const l of nullLogs) {
    const orgId = userPrimaryOrg.get(l.userId);
    if (!orgId) continue;
    await prisma.attendanceLog.update({
      where: { id: l.id },
      data: { orgId },
    });
    logUpdated++;
  }
  log("BACKFILL", `  → ${logUpdated} attendance logs updated`);

  // ── Devices ──────────────────────────────────────────────────
  log("BACKFILL", "Backfilling devices...");
  const nullDevices = await prisma.device.findMany({
    where: { orgId: null },
    select: { id: true, userId: true },
  });
  log("BACKFILL", `  Found ${nullDevices.length} devices with null orgId`);

  let devUpdated = 0;
  for (const d of nullDevices) {
    const orgId = userPrimaryOrg.get(d.userId);
    if (!orgId) continue;
    await prisma.device.update({
      where: { id: d.id },
      data: { orgId },
    });
    devUpdated++;
  }
  log("BACKFILL", `  → ${devUpdated} devices updated`);

  log(
    "BACKFILL",
    `Done — activities: ${actUpdated}, screenshots: ${ssUpdated}, logs: ${logUpdated}, devices: ${devUpdated}`,
  );
}

async function main() {
  console.log("═".repeat(60));
  console.log("  CRM → Tracker Data Migration");
  console.log("═".repeat(60));
  console.log();

  log(
    "INIT",
    `Connecting to CRM MySQL: ${CRM_DB_URL.replace(/:[^:@]+@/, ":***@")}`,
  );
  log(
    "INIT",
    `Tracker PostgreSQL: ${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ":***@") || "from env"}`,
  );
  console.log();

  crmPool = mysql.createPool({
    uri: CRM_DB_URL,
    waitForConnections: true,
    connectionLimit: 5,
  });

  // Verify connectivity
  try {
    await crmPool.execute("SELECT 1");
    log("INIT", "✓ CRM MySQL connected");
  } catch (err: any) {
    log("INIT", `✗ CRM MySQL connection failed: ${err.message}`);
    process.exit(1);
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    log("INIT", "✓ Tracker PostgreSQL connected");
  } catch (err: any) {
    log("INIT", `✗ Tracker PostgreSQL connection failed: ${err.message}`);
    process.exit(1);
  }

  console.log();

  const steps = [
    { name: "Companies", fn: migrateCompanies },
    { name: "Employees", fn: migrateEmployees },
    { name: "Employee-Company Mappings", fn: migrateEmployeeCompanies },
    { name: "Attendance & Events", fn: migrateAttendance },
    { name: "Activities", fn: migrateActivities },
    { name: "Screenshots", fn: migrateScreenshots },
    { name: "Devices", fn: migrateDevices },
    { name: "Organizations (from companies)", fn: migrateOrganizations },
    { name: "Memberships (from employee_companies)", fn: migrateMemberships },
    { name: "Backfill orgId on tracking data", fn: backfillOrgIds },
  ];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    console.log(`\n${"─".repeat(60)}`);
    log("STEP", `[${i + 1}/${steps.length}] ${step.name}`);
    console.log("─".repeat(60));

    const start = Date.now();
    try {
      await step.fn();
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      log("STEP", `✓ ${step.name} completed in ${elapsed}s`);
    } catch (err: any) {
      log("STEP", `✗ ${step.name} FAILED: ${err.message}`);
      console.error(err);
      // Continue to next step rather than aborting
    }
  }

  console.log(`\n${"═".repeat(60)}`);
  log("DONE", "Migration complete!");
  console.log("═".repeat(60));

  // Summary counts from tracker DB
  const [
    users,
    companies,
    organizations,
    memberships,
    userCompanies,
    logs,
    activities,
    screenshots,
    deviceCount,
  ] = await Promise.all([
    prisma.localUser.count(),
    prisma.company.count(),
    prisma.organization.count(),
    prisma.membership.count(),
    prisma.userCompany.count(),
    prisma.attendanceLog.count(),
    prisma.timeTrackerActivity.count(),
    prisma.timeTrackerScreenshot.count(),
    prisma.device.count(),
  ]);

  console.log("\n  Tracker DB Summary:");
  console.log(`    Users:              ${users}`);
  console.log(`    Companies (legacy): ${companies}`);
  console.log(`    Organizations:      ${organizations}`);
  console.log(`    Memberships:        ${memberships}`);
  console.log(`    User-Company links: ${userCompanies}`);
  console.log(`    Attendance logs:    ${logs}`);
  console.log(`    Activities:         ${activities}`);
  console.log(`    Screenshots:        ${screenshots}`);
  console.log(`    Devices:            ${deviceCount}`);
  console.log();

  await crmPool.end();
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
