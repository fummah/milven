-- Persisted PDF processing progress and per-page extraction outcomes.
-- Publication status remains independent from processing/indexing status.

ALTER TABLE "FormulaBookPdf"
  ADD COLUMN IF NOT EXISTS "pendingPageCount" INTEGER,
  ADD COLUMN IF NOT EXISTS "indexedPageCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "searchablePageCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "FormulaBookPdfPage"
  ADD COLUMN IF NOT EXISTS "extractionStatus" TEXT NOT NULL DEFAULT 'INDEXED',
  ADD COLUMN IF NOT EXISTS "extractionError" TEXT;

ALTER TABLE "ModuleNotePdf"
  ADD COLUMN IF NOT EXISTS "pendingPageCount" INTEGER,
  ADD COLUMN IF NOT EXISTS "indexedPageCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "searchablePageCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ModuleNotePdfPage"
  ADD COLUMN IF NOT EXISTS "extractionStatus" TEXT NOT NULL DEFAULT 'INDEXED',
  ADD COLUMN IF NOT EXISTS "extractionError" TEXT;

ALTER TABLE "SummarySheet"
  ADD COLUMN IF NOT EXISTS "pendingPageCount" INTEGER,
  ADD COLUMN IF NOT EXISTS "indexedPageCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "searchablePageCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "SummarySheetPage"
  ADD COLUMN IF NOT EXISTS "extractionStatus" TEXT NOT NULL DEFAULT 'INDEXED',
  ADD COLUMN IF NOT EXISTS "extractionError" TEXT;

-- Existing pages without text are legitimately unsearchable (for example covers,
-- blank pages or formula images) and must not be confused with failed pages.
UPDATE "FormulaBookPdfPage"
SET "extractionStatus" = 'NO_TEXT'
WHERE "extractionStatus" = 'INDEXED' AND ("text" IS NULL OR btrim("text") = '');

UPDATE "ModuleNotePdfPage"
SET "extractionStatus" = 'NO_TEXT'
WHERE "extractionStatus" = 'INDEXED' AND ("text" IS NULL OR btrim("text") = '');

UPDATE "SummarySheetPage"
SET "extractionStatus" = 'NO_TEXT'
WHERE "extractionStatus" = 'INDEXED' AND ("text" IS NULL OR btrim("text") = '');
