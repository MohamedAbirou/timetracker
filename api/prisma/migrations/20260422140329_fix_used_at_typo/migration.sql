/*
  Warnings:

  - You are about to drop the column `uedsAt` on the `password_set_tokens` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "password_set_tokens" DROP COLUMN "uedsAt",
ADD COLUMN     "usedAt" TIMESTAMP(3);
