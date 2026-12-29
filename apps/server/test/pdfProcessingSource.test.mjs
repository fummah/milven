import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('formula books, module notes and summary sheets share the durable PDF worker', () => {
  for (const file of [
    'src/lib/formulaBooks/worker.js',
    'src/lib/moduleNotePdfs/worker.js',
    'src/lib/summarySheets/worker.js'
  ]) {
    const source = read(file);
    assert.match(source, /createPdfBookWorker/);
    assert.match(source, /export const .* = worker\.enqueue/);
    assert.match(source, /export const .* = worker\.reconcile/);
  }
  const worker = read('src/lib/pdfProcessing/createPdfBookWorker.js');
  assert.match(worker, /reconcile\(prisma\)/);
  assert.match(worker, /recoverQueue\(prisma\)/);
  assert.match(worker, /recoverStalled\(prisma\)/);
  assert.match(worker, /activeIds\.has\(id\)/);
  assert.match(worker, /processingAttempts/);
  assert.match(worker, /processedProgress/);
  assert.match(worker, /searchableProgress/);
  assert.match(worker, /\$transaction\(async \(tx\)/);
  assert.match(worker, /processingStatus\]: PROCESSING_STATUS\.READY/);
  assert.match(worker, /searchIndexStatus\]: SEARCH_INDEX_STATUS\.READY/);
  assert.match(worker, /processingError\]: null/);
  assert.match(worker, /processingWarning\]/);
  assert.match(worker, /extractionStatus/);
  assert.match(worker, /pendingPageCount/);
});

test('publication routes explain lifecycle state and re-index endpoints preserve existing files and records', () => {
  for (const [file, subject] of [
    ['src/routes/formulaBookPdfs.js', 'Formula Book PDF'],
    ['src/routes/moduleNotePdfs.js', 'Module Notes PDF'],
    ['src/routes/summarySheets.js', 'Summary Sheet PDF']
  ]) {
    const source = read(file);
    assert.match(source, /getPublicationBlockReason/);
    assert.ok(source.includes(subject), `${file} uses subject-specific validation`);
    assert.match(source, /\/:id\/reindex/);
    assert.match(source, /is.*Processing/);
    assert.match(source, /PROCESSING_STATUS\.UPLOADED/);
    assert.match(source, /SEARCH_INDEX_STATUS\.PENDING/);
    assert.match(source, /Original PDF file is missing from storage/);
    assert.doesNotMatch(source, /Only fully indexed/);
  }
  const formulaRoute = read('src/routes/formulaBookPdfs.js');
  assert.match(formulaRoute, /isFormulaBookPdfProcessing/);
  assert.match(formulaRoute, /409/);
  assert.match(formulaRoute, /inspectPdfSource/);
  const moduleRoute = read('src/routes/moduleNotePdfs.js');
  assert.match(moduleRoute, /isModuleNotePdfProcessing/);
  assert.match(moduleRoute, /inspectPdfSource/);
  const summaryRoute = read('src/routes/summarySheets.js');
  assert.match(summaryRoute, /isSummarySheetProcessing/);
  assert.match(summaryRoute, /inspectPdfSource/);
});

test('shared extraction supports Poppler text extraction, legacy fallback, page statuses and optional OCR', () => {
  const source = read('src/lib/pdfProcessing/pdfText.js');
  assert.match(source, /pdftotext/);
  assert.match(source, /inspectPdfSource/);
  assert.match(source, /extractPdfDocument/);
  assert.match(source, /extractionStatus/);
  assert.match(source, /PAGE_EXTRACTION_STATUS\.NO_TEXT/);
  assert.match(source, /PAGE_EXTRACTION_STATUS\.FAILED/);
  assert.match(source, /tesseract/);
  assert.match(source, /PDF_EXTRACTION_TIMEOUT_MS/);
  const migration = read('prisma/migrations/20261229_pdf_processing_lifecycle/migration.sql');
  assert.match(migration, /pendingPageCount/);
  assert.match(migration, /indexedPageCount/);
  assert.match(migration, /searchablePageCount/);
  assert.match(migration, /extractionStatus/);
  assert.match(migration, /FormulaBookPdfPage/);
  assert.match(migration, /ModuleNotePdfPage/);
  assert.match(migration, /SummarySheetPage/);
});
