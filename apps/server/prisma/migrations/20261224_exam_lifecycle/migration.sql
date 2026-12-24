-- Examination lifecycle management:
-- 1. Canonical string attempt statuses with submission reasons and terminal timestamps.
-- 2. Separate master admin-scheduled examination from independent per-student assignments.
-- 3. Lifecycle reconciliation metadata on MockExam.

ALTER TABLE "ExamAttempt"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "ExamAttempt"
  ALTER COLUMN "status" TYPE TEXT USING "status"::TEXT;

ALTER TABLE "ExamAttempt"
  ALTER COLUMN "status" SET DEFAULT 'IN_PROGRESS';

DROP TYPE IF EXISTS "AttemptStatus";

ALTER TABLE "ExamAttempt"
  ADD COLUMN IF NOT EXISTS "submissionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "terminatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ExamAttempt_userId_status_idx"
  ON "ExamAttempt"("userId", "status");

ALTER TABLE "MockExam"
  ADD COLUMN IF NOT EXISTS "statusReason" TEXT,
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "expiredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "terminatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "failedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedById" TEXT,
  ADD COLUMN IF NOT EXISTS "scheduledExamId" TEXT;

CREATE INDEX IF NOT EXISTS "MockExam_scheduledExamId_idx"
  ON "MockExam"("scheduledExamId");

CREATE INDEX IF NOT EXISTS "MockExam_status_availableUntil_idx"
  ON "MockExam"("status", "availableUntil");

CREATE TABLE IF NOT EXISTS "MockExamSchedule" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "scheduledById" TEXT NOT NULL,
  "session1ExamId" TEXT,
  "session2ExamId" TEXT,
  "breakMinutes" INTEGER NOT NULL DEFAULT 30,
  "session1Minutes" INTEGER NOT NULL DEFAULT 135,
  "session2Minutes" INTEGER NOT NULL DEFAULT 135,
  "availableFrom" TIMESTAMP(3),
  "availableUntil" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "statusReason" TEXT,
  "closedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "closedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MockExamSchedule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MockExamSchedule_session1ExamId_key"
  ON "MockExamSchedule"("session1ExamId");

CREATE UNIQUE INDEX IF NOT EXISTS "MockExamSchedule_session2ExamId_key"
  ON "MockExamSchedule"("session2ExamId");

CREATE INDEX IF NOT EXISTS "MockExamSchedule_courseId_status_idx"
  ON "MockExamSchedule"("courseId", "status");

CREATE INDEX IF NOT EXISTS "MockExamSchedule_availableFrom_availableUntil_idx"
  ON "MockExamSchedule"("availableFrom", "availableUntil");

ALTER TABLE "MockExamSchedule"
  ADD CONSTRAINT "MockExamSchedule_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MockExamSchedule"
  ADD CONSTRAINT "MockExamSchedule_scheduledById_fkey"
  FOREIGN KEY ("scheduledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MockExamSchedule"
  ADD CONSTRAINT "MockExamSchedule_session1ExamId_fkey"
  FOREIGN KEY ("session1ExamId") REFERENCES "Exam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MockExamSchedule"
  ADD CONSTRAINT "MockExamSchedule_session2ExamId_fkey"
  FOREIGN KEY ("session2ExamId") REFERENCES "Exam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MockExam"
  ADD CONSTRAINT "MockExam_scheduledExamId_fkey"
  FOREIGN KEY ("scheduledExamId") REFERENCES "MockExamSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
