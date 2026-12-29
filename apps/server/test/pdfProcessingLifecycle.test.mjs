import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PAGE_EXTRACTION_STATUS,
  PROCESSING_STATUS,
  SEARCH_INDEX_STATUS,
  buildExtractionWarning,
  getPresentationPublicationBlockReason,
  getPublicationBlockReason
} from '../src/lib/pdfProcessing/lifecycle.js';
import { extractPdfDocument, inspectPdfSource, looksLikePdfBuffer } from '../src/lib/pdfProcessing/pdfText.js';

test('publication validation explains processing, indexing, failure and missing pages instead of a generic error', () => {
  const base = { pageCount: 30, publicationStatus: 'DRAFT', processingStatus: 'INDEXING', searchIndexStatus: 'INDEXING', indexedPageCount: 18 };
  assert.equal(getPublicationBlockReason(base), 'Search indexing is still in progress: 18 of 30 pages.');
  assert.equal(getPublicationBlockReason({ ...base, processingStatus: 'PROCESSING', indexedPageCount: 0 }), 'PDF processing is still in progress. Wait for indexing to finish before publishing.');
  assert.equal(getPublicationBlockReason({ ...base, processingStatus: 'FAILED', searchIndexStatus: 'FAILED' }), 'PDF indexing failed. Retry processing to continue.');
  assert.equal(getPublicationBlockReason({ ...base, processingStatus: 'READY', searchIndexStatus: 'READY', pageCount: 0, indexedPageCount: 0 }), 'PDF has no indexed pages yet. Re-index the PDF before publishing.');
  assert.equal(getPublicationBlockReason({ ...base, processingStatus: 'READY', searchIndexStatus: 'READY', indexedPageCount: 30 }), null);

  // READY and DRAFT are independent. A READY draft can be published; a DRAFT
  // PDF that is still processing cannot.
  const readyDraft = { pageCount: 4, indexedPageCount: 4, processingStatus: 'READY', searchIndexStatus: 'READY', publicationStatus: 'DRAFT' };
  assert.equal(getPublicationBlockReason(readyDraft), null);
  assert.equal(getPublicationBlockReason({ ...readyDraft, publicationStatus: 'PUBLISHED', processingStatus: 'READY' }), null);

  assert.equal(getPresentationPublicationBlockReason({ processingStatus: 'PROCESSING', slideCount: 0 }), 'Presentation processing is still in progress. Wait for rendering to finish before publishing.');
  assert.equal(getPresentationPublicationBlockReason({ processingStatus: 'FAILED', slideCount: 0 }), 'Presentation processing failed. Retry processing to continue.');
  assert.equal(getPresentationPublicationBlockReason({ processingStatus: 'READY', slideCount: 4 }), null);
});

test('extraction warning separates no-text pages from failed pages and records OCR recovery', () => {
  const warning = buildExtractionWarning({ noTextPages: [1, 6], failedPages: [9], ocrPages: [2] });
  assert.match(warning, /OCR recovered searchable text for 1 page/);
  assert.match(warning, /No extractable text found on 2 pages \(1, 6\)/);
  assert.match(warning, /Text extraction failed on 1 page \(9\)/);
  assert.equal(buildExtractionWarning({}), null);
});

test('PDF extraction handles formulas, blank pages and image-only pages without failing the document', async () => {
  const fixturePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'formula-sample.pdf');
  const buffer = await fs.promises.readFile(fixturePath);
  assert.equal(looksLikePdfBuffer(buffer), true);
  const inspected = await inspectPdfSource({ filePath: fixturePath });
  assert.equal(inspected.pageCount, 4);

  const parsed = await extractPdfDocument({ filePath: fixturePath, expectedPageCount: 4, allowOcr: false });
  assert.equal(parsed.pageCount, 4);
  assert.equal(parsed.searchablePageCount, 2);
  assert.deepEqual(parsed.noTextPages, [2, 3]);
  assert.deepEqual(parsed.failedPages, []);
  assert.equal(parsed.pages[0].extractionStatus, PAGE_EXTRACTION_STATUS.INDEXED);
  assert.match(parsed.pages[0].text, /Formula:/);
  assert.match(parsed.pages[0].text, /×/);
  assert.equal(parsed.pages[1].extractionStatus, PAGE_EXTRACTION_STATUS.NO_TEXT);
  assert.equal(parsed.pages[2].extractionStatus, PAGE_EXTRACTION_STATUS.NO_TEXT);
  assert.equal(parsed.pages[3].extractionStatus, PAGE_EXTRACTION_STATUS.INDEXED);
  assert.match(parsed.pages[3].text, /Search term present/);

  // The fallback parser in environments without Poppler must also keep
  // formula/text pages and distinguish empty pages, including the file-path path.
  const fileFallback = await extractPdfDocument({ filePath: fixturePath, allowOcr: false, allowPoppler: false });
  assert.equal(fileFallback.pageCount, 4);
  assert.equal(fileFallback.searchablePageCount, 2);
  assert.deepEqual(fileFallback.noTextPages, [2, 3]);
  assert.match(fileFallback.pages[0].text, /Formula:/);
  const fallback = await extractPdfDocument({ buffer, allowOcr: false });
  assert.equal(fallback.pageCount, 4);
  assert.equal(fallback.searchablePageCount, 2);
  assert.deepEqual(fallback.noTextPages, [2, 3]);
  assert.equal(fallback.failedPages.length, 0);
  assert.match(fallback.pages[0].text, /Formula:/);
  assert.match(fallback.pages[0].text, /×/);
  assert.doesNotMatch(fallback.pages[0].text, /\u0000/);

  const largePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'formula-large.pdf');
  const large = await extractPdfDocument({ filePath: largePath, expectedPageCount: 120, allowOcr: false });
  assert.equal(large.pageCount, 120);
  assert.equal(large.searchablePageCount, 12);
  assert.equal(large.failedPages.length, 0);
});

test('invalid PDF signatures are rejected during inspection and extraction', async () => {
  await assert.rejects(() => inspectPdfSource({ buffer: Buffer.from('not a pdf') }), /Invalid PDF file signature/);
  await assert.rejects(() => extractPdfDocument({ buffer: Buffer.from('not a pdf') }), /Invalid PDF file signature/);
});

test('processing lifecycle statuses expose all required stages', () => {
  assert.deepEqual(Object.values(PROCESSING_STATUS), ['UPLOADED', 'PROCESSING', 'INDEXING', 'READY', 'FAILED']);
  assert.deepEqual(Object.values(SEARCH_INDEX_STATUS), ['PENDING', 'INDEXING', 'READY', 'FAILED']);
});
