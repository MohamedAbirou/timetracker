-- Migration: add CRM_MEMBER to PlatformRole enum + create team_assignments table

-- Step 1: Add CRM_MEMBER to the PlatformRole enum
-- PostgreSQL requires altering the enum type
ALTER TYPE "PlatformRole" ADD VALUE IF NOT EXISTS 'CRM_MEMBER' BEFORE 'SUBSCRIBER';

-- Step 2: Create team_assignments table
CREATE TABLE IF NOT EXISTS "team_assignments" (
    "id"            SERIAL       NOT NULL,
    "teamLeaderId"  INTEGER      NOT NULL,
    "memberId"      INTEGER      NOT NULL,
    "orgId"         TEXT         NOT NULL,

    CONSTRAINT "team_assignments_pkey" PRIMARY KEY ("id")
);

-- Step 3: Unique constraint
ALTER TABLE "team_assignments"
    ADD CONSTRAINT "team_assignments_teamLeaderId_memberId_orgId_key"
    UNIQUE ("teamLeaderId", "memberId", "orgId");

-- Step 4: Foreign keys
ALTER TABLE "team_assignments"
    ADD CONSTRAINT "team_assignments_teamLeaderId_fkey"
    FOREIGN KEY ("teamLeaderId")
    REFERENCES "local_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "team_assignments"
    ADD CONSTRAINT "team_assignments_memberId_fkey"
    FOREIGN KEY ("memberId")
    REFERENCES "local_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "team_assignments"
    ADD CONSTRAINT "team_assignments_orgId_fkey"
    FOREIGN KEY ("orgId")
    REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Step 5: Indexes for fast lookups
CREATE INDEX IF NOT EXISTS "team_assignments_teamLeaderId_orgId_idx"
    ON "team_assignments"("teamLeaderId", "orgId");

CREATE INDEX IF NOT EXISTS "team_assignments_memberId_orgId_idx"
    ON "team_assignments"("memberId", "orgId");
