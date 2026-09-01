/*
  Warnings:

  - A unique constraint covering the columns `[crmCompanyId]` on the table `organizations` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "crmCompanyId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "organizations_crmCompanyId_key" ON "organizations"("crmCompanyId");
