/**
 * setup-crm-key.ts
 *
 * Idempotent script that creates (or re-uses) a CRM Integration org and API key.
 * Run once on the tracker-backend VPS after deploying the CRM_MEMBER migration.
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/setup-crm-key.ts
 *
 * The script prints the raw API key once — copy it to TRACKER_API_KEY in the
 * CRM backend's .env file.
 */

import { PrismaClient } from "@prisma/client";
import { generateApiKey } from "../src/lib/apiKey";

const prisma = new PrismaClient();

const CRM_ORG_NAME = "CRM Integration (Internal)";
const KEY_NAME = "crm-sync";
const SYSTEM_USER_EMAIL = "crm-system@internal.local";

async function main() {
  console.log("=== Tracker CRM Key Setup ===\n");

  // 1. Find or create the internal CRM integration org
  let org = await prisma.organization.findFirst({
    where: { name: CRM_ORG_NAME },
    select: { id: true, name: true },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: { name: CRM_ORG_NAME },
      select: { id: true, name: true },
    });
    console.log(`Created org: "${org.name}" (id: ${org.id})`);
  } else {
    console.log(`Found org: "${org.name}" (id: ${org.id})`);
  }

  // 2. Find or create a system user to own the key (required FK)
  let systemUser = await prisma.localUser.findUnique({
    where: { email: SYSTEM_USER_EMAIL },
    select: { id: true },
  });

  if (!systemUser) {
    systemUser = await prisma.localUser.create({
      data: {
        email: SYSTEM_USER_EMAIL,
        fullName: "CRM System",
        passwordHash: null as any, // system account — no login
        platformRole: "PLATFORM_ADMIN" as any,
        emailVerified: true,
      },
      select: { id: true },
    });

    // Add membership to the CRM org
    await prisma.membership.create({
      data: {
        userId: systemUser.id,
        orgId: org.id,
        role: "ADMIN",
      },
    });

    console.log(`Created system user (id: ${systemUser.id})`);
  } else {
    console.log(`Found system user (id: ${systemUser.id})`);
  }

  // 3. Check whether an active key already exists for this org
  const existing = await prisma.apiKey.findFirst({
    where: { orgId: org.id, name: KEY_NAME, isActive: true },
    select: { id: true, hint: true },
  });

  if (existing) {
    console.log(
      `\nAPI key "${KEY_NAME}" already exists (hint: ...${existing.hint}).`,
    );
    console.log(
      "If you need to rotate it, delete the existing key in the database and re-run this script.",
    );
    console.log(
      "\nMake sure TRACKER_API_KEY in the CRM .env matches this key.",
    );
    return;
  }

  // 4. Generate and store a new key
  const { raw, hash, hint } = generateApiKey();

  await prisma.apiKey.create({
    data: {
      name: KEY_NAME,
      keyHash: hash,
      hint,
      orgId: org.id,
      createdByUserId: systemUser.id,
      isActive: true,
      scopes: [
        "users:read",
        "users:write",
        "activities:read",
        "screenshots:read",
        "attendance:read",
        "attendance:write",
      ],
    },
  });

  console.log(`\nNew API key created!`);
  console.log("─".repeat(60));
  console.log(`  Key: ${raw}`);
  console.log("─".repeat(60));
  console.log("\nAdd this to the CRM backend .env:");
  console.log(`  TRACKER_API_URL=<your-tracker-vps-url>`);
  console.log(`  TRACKER_API_KEY=${raw}`);
  console.log(
    "\nIMPORTANT: This key will NOT be shown again. Store it securely.",
  );
}

main()
  .catch((e) => {
    console.error("Setup failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
