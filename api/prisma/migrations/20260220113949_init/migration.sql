-- CreateEnum
CREATE TYPE "InputType" AS ENUM ('keyboard', 'mouse', 'both', 'none', 'system');

-- CreateEnum
CREATE TYPE "AttendanceType" AS ENUM ('clock_in', 'clock_out', 'break_start', 'break_end');

-- CreateTable
CREATE TABLE "local_users" (
    "id" SERIAL NOT NULL,
    "crmEmployeeId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "jobTitle" TEXT,
    "accessLevel" TEXT,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_tokens" (
    "id" SERIAL NOT NULL,
    "token" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_tracker_activities" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "app" TEXT,
    "windowTitle" TEXT,
    "input" "InputType",
    "activityPercent" INTEGER,
    "deviceId" TEXT,
    "platform" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_tracker_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_tracker_screenshots" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "screenshotUrl" TEXT NOT NULL,
    "displayId" TEXT,
    "deviceId" TEXT,
    "platform" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_tracker_screenshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "deviceId" TEXT NOT NULL,
    "hostname" TEXT,
    "platform" TEXT,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_logs" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "type" "AttendanceType" NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "ip" TEXT,
    "location" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "local_users_crmEmployeeId_key" ON "local_users"("crmEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "local_users_email_key" ON "local_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "local_tokens_token_key" ON "local_tokens"("token");

-- CreateIndex
CREATE INDEX "time_tracker_activities_userId_timestamp_idx" ON "time_tracker_activities"("userId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "time_tracker_activities_userId_idempotencyKey_key" ON "time_tracker_activities"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "time_tracker_screenshots_userId_timestamp_idx" ON "time_tracker_screenshots"("userId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "devices_deviceId_key" ON "devices"("deviceId");

-- CreateIndex
CREATE INDEX "attendance_logs_userId_timestamp_idx" ON "attendance_logs"("userId", "timestamp");

-- AddForeignKey
ALTER TABLE "local_tokens" ADD CONSTRAINT "local_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_tracker_activities" ADD CONSTRAINT "time_tracker_activities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_tracker_screenshots" ADD CONSTRAINT "time_tracker_screenshots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
