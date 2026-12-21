-- Examination security, server-authoritative timing and integrity event logging.
ALTER TABLE "ExamAttempt"
  ADD COLUMN IF NOT EXISTS "deadlineAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "secureMode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "integrityWarningCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "integrityStatus" TEXT NOT NULL DEFAULT 'CLEAN',
  ADD COLUMN IF NOT EXISTS "integrityFlagged" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "integrityReviewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "integrityReviewedById" TEXT,
  ADD COLUMN IF NOT EXISTS "integrityReviewNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "activeSessionId" TEXT,
  ADD COLUMN IF NOT EXISTS "activeSessionSeenAt" TIMESTAMP(3);

ALTER TABLE "MockExam"
  ADD COLUMN IF NOT EXISTS "breakStartedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "breakEndsAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "ExamIntegrityEvent" (
  "id" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "session" INTEGER,
  "eventType" TEXT NOT NULL,
  "classification" TEXT NOT NULL DEFAULT 'CONFIRMED_VISIBILITY',
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "durationSec" INTEGER,
  "warningNumber" INTEGER,
  "actionTaken" TEXT,
  "reviewStatus" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
  "clientEventId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExamIntegrityEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExamIntegrityEvent_attemptId_clientEventId_key" ON "ExamIntegrityEvent"("attemptId", "clientEventId");
CREATE INDEX IF NOT EXISTS "ExamIntegrityEvent_attemptId_occurredAt_idx" ON "ExamIntegrityEvent"("attemptId", "occurredAt");
CREATE INDEX IF NOT EXISTS "ExamIntegrityEvent_userId_createdAt_idx" ON "ExamIntegrityEvent"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ExamAttempt_userId_status_secureMode_idx" ON "ExamAttempt"("userId", "status", "secureMode");
CREATE INDEX IF NOT EXISTS "ExamAttempt_deadlineAt_idx" ON "ExamAttempt"("deadlineAt");

ALTER TABLE "ExamIntegrityEvent"
  ADD CONSTRAINT "ExamIntegrityEvent_attemptId_fkey"
  FOREIGN KEY ("attemptId") REFERENCES "ExamAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamIntegrityEvent"
  ADD CONSTRAINT "ExamIntegrityEvent_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
