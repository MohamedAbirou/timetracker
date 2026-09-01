-- CreateTable
CREATE TABLE "attendance_audit_logs" (
    "id" SERIAL NOT NULL,
    "targetUserId" INTEGER NOT NULL,
    "changedByUserId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "changeType" TEXT NOT NULL,
    "oldCheckInTime" TIMESTAMP(3),
    "newCheckInTime" TIMESTAMP(3),
    "oldCheckOutTime" TIMESTAMP(3),
    "newCheckOutTime" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_audit_logs_targetUserId_date_idx" ON "attendance_audit_logs"("targetUserId", "date");

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
