-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('PLATFORM_ADMIN', 'SUBSCRIBER');

-- AlterTable
ALTER TABLE "local_users" ADD COLUMN     "platformRole" "PlatformRole" NOT NULL DEFAULT 'SUBSCRIBER';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "onboardingData" JSONB;
