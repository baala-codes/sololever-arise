-- DropForeignKey
ALTER TABLE "Review" DROP CONSTRAINT "Review_problemId_fkey";

-- AlterTable
ALTER TABLE "Round" ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "pausedTotalMs" INTEGER NOT NULL DEFAULT 0;

-- DropTable
DROP TABLE "Problem";

-- DropTable
DROP TABLE "Review";

-- DropEnum
DROP TYPE "Difficulty";

-- DropEnum
DROP TYPE "Pattern";

-- DropEnum
DROP TYPE "ProblemStatus";

-- DropEnum
DROP TYPE "ReviewGrade";
