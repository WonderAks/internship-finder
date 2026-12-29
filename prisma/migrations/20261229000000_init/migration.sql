-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Provider" AS ENUM ('GREENHOUSE', 'LEVER', 'SAMPLE');

-- CreateEnum
CREATE TYPE "Workplace" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED');

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "provider" "Provider" NOT NULL,
    "board" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "department" TEXT,
    "commitment" TEXT,
    "locations" TEXT[],
    "locationText" TEXT NOT NULL,
    "workplace" "Workplace" NOT NULL DEFAULT 'UNKNOWN',
    "skills" TEXT[],
    "skillsText" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alternates" JSONB NOT NULL DEFAULT '[]',
    "postedAt" TIMESTAMP(3) NOT NULL,
    "sourceUpdatedAt" TIMESTAMP(3),
    "contentHash" TEXT NOT NULL,
    "classifierScore" INTEGER NOT NULL,
    "classifierReasons" TEXT[],
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    -- Kept in step by PostgreSQL itself. Weights: A title, B company and skills, C department, D description.
    "searchVector" tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('english'::regconfig, "title"), 'A') ||
        setweight(to_tsvector('english'::regconfig, "company" || ' ' || "skillsText"), 'B') ||
        setweight(to_tsvector('english'::regconfig, coalesce("department", '')), 'C') ||
        setweight(to_tsvector('english'::regconfig, "description"), 'D')
    ) STORED,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedJob" (
    "visitorHash" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedJob_pkey" PRIMARY KEY ("visitorHash","jobId")
);

-- CreateTable
CREATE TABLE "EtlRun" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "EtlRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EtlSourceRun" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "provider" "Provider" NOT NULL,
    "board" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "status" "RunStatus" NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "fetched" INTEGER NOT NULL DEFAULT 0,
    "invalid" INTEGER NOT NULL DEFAULT 0,
    "kept" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "unchanged" INTEGER NOT NULL DEFAULT 0,
    "closed" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "finishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EtlSourceRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Job_isSample_closedAt_postedAt_idx" ON "Job"("isSample", "closedAt", "postedAt" DESC);

-- CreateIndex
CREATE INDEX "Job_searchVector_idx" ON "Job" USING GIN ("searchVector");

-- CreateIndex
CREATE INDEX "Job_skills_idx" ON "Job" USING GIN ("skills");

-- CreateIndex
CREATE UNIQUE INDEX "Job_provider_board_externalId_key" ON "Job"("provider", "board", "externalId");

-- CreateIndex
CREATE INDEX "SavedJob_jobId_idx" ON "SavedJob"("jobId");

-- CreateIndex
CREATE INDEX "EtlRun_startedAt_idx" ON "EtlRun"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "EtlSourceRun_provider_board_finishedAt_idx" ON "EtlSourceRun"("provider", "board", "finishedAt" DESC);

-- AddForeignKey
ALTER TABLE "SavedJob" ADD CONSTRAINT "SavedJob_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EtlSourceRun" ADD CONSTRAINT "EtlSourceRun_runId_fkey" FOREIGN KEY ("runId") REFERENCES "EtlRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
