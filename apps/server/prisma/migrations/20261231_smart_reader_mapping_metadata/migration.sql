-- Automatic academic mapping provenance and review flags.
ALTER TABLE "PdfSectionMapping"
  ADD COLUMN IF NOT EXISTS "confidence" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "provenance" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewRequired" BOOLEAN NOT NULL DEFAULT false;
