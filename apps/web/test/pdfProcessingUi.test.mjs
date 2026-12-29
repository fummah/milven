import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  getPresentationPublicationBlockReason,
  getPublicationBlockReason,
  getResourcePageCounts,
  getResourceProcessingInfo,
  isResourceProcessing
} from '../src/lib/resourceProcessing.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('processing badges show real page progress and distinguish ready warnings and failures', () => {
  assert.equal(getResourceProcessingInfo({ processingStatus: 'UPLOADED', pageCount: 4 }).label, 'Uploading');
  assert.equal(getResourceProcessingInfo({ processingStatus: 'PROCESSING', pageCount: 4 }).label, 'Processing');
  const indexing = getResourceProcessingInfo({ processingStatus: 'INDEXING', pendingPageCount: 30, indexedPageCount: 24 });
  assert.equal(indexing.label, 'Indexing: 24/30 pages');
  assert.equal(indexing.total, 30);
  assert.equal(indexing.processed, 24);
  assert.equal(isResourceProcessing({ processingStatus: 'INDEXING' }), true);
  assert.equal(isResourceProcessing({ processingStatus: 'READY' }), false);
  assert.equal(isResourceProcessing({ processingStatus: 'FAILED' }), false);

  const ready = getResourceProcessingInfo({ processingStatus: 'READY', searchIndexStatus: 'READY', pageCount: 4, indexedPageCount: 4, searchablePageCount: 2, processingWarning: 'No extractable text found on 2 pages (2, 3).' });
  assert.equal(ready.label, 'Ready');
  assert.equal(ready.tone, 'warning');
  assert.match(ready.detail, /searchable text available on 2 of 4 pages/i);
  assert.match(ready.detail, /No extractable text/);

  const failed = getResourceProcessingInfo({ processingStatus: 'FAILED', processingError: 'Extractor failed' });
  assert.equal(failed.label, 'Failed');
  assert.equal(failed.tone, 'error');
  assert.match(failed.detail, /Extractor failed/);
  assert.deepEqual(getResourcePageCounts({ processingStatus: 'READY', pageCount: 4, indexedPageCount: 0, searchablePageCount: 0 }), { total: 4, processed: 4, searchable: 0 });
});

test('publication validation messages match lifecycle state and READY drafts can publish', () => {
  assert.equal(getPublicationBlockReason({ processingStatus: 'INDEXING', searchIndexStatus: 'INDEXING', pageCount: 24, indexedPageCount: 18 }), 'Search indexing is still in progress: 18 of 24 pages.');
  assert.equal(getPublicationBlockReason({ processingStatus: 'PROCESSING', searchIndexStatus: 'PENDING', pageCount: 24, indexedPageCount: 0 }), 'PDF processing is still in progress. Wait for indexing to finish before publishing.');
  assert.equal(getPublicationBlockReason({ processingStatus: 'FAILED', searchIndexStatus: 'FAILED', pageCount: 24 }), 'PDF indexing failed. Retry processing to continue.');
  assert.equal(getPublicationBlockReason({ processingStatus: 'READY', searchIndexStatus: 'READY', pageCount: 0, indexedPageCount: 0 }), 'PDF has no indexed pages yet. Re-index the PDF before publishing.');
  assert.equal(getPublicationBlockReason({ processingStatus: 'READY', searchIndexStatus: 'READY', pageCount: 4, indexedPageCount: 4, processingWarning: '2 pages have no text' }), null);
  assert.equal(getPresentationPublicationBlockReason({ processingStatus: 'PROCESSING', slideCount: 0 }), 'Presentation processing is still in progress. Wait for rendering to finish before publishing.');
});

test('Formula Book Master shows processing badges, retry/re-index action and pauses polling on READY or FAILED', () => {
  const page = read('src/pages/admin/AdminFormulas.jsx');
  assert.match(page, /ResourceProcessingBadge/);
  assert.match(page, /isResourceProcessing\(item\)/);
  assert.match(page, /isResourceProcessing\(record\)/);
  assert.match(page, /reindexPdf/);
  assert.match(page, /\/reindex/);
  assert.match(page, /Retry Processing/);
  assert.match(page, /Re-index PDF/);
  assert.match(page, /getPublicationBlockReason\(record, \{ subject: 'Formula Book PDF' \}\)/);
  assert.match(page, /disabled=\{Boolean\(blockReason\)\}/);
  assert.match(page, /if \(!hasProcessingPdf\) return undefined;/);
  assert.match(page, /result\?\.status === 429/);
  assert.match(page, /document\.hidden/);
  assert.match(page, /setTimeout\(poll, delay\)/);
  assert.doesNotMatch(page, /\['UPLOADED', 'INDEXING'\]/);

  const card = read('src/components/resources/FormulaResourceCard.jsx');
  assert.match(card, /ResourceProcessingBadge/);
  assert.match(card, /onReindexPdf/);
  assert.match(card, /disabled=\{Boolean\(publishBlockReason\)\}/);
  assert.match(card, /Retry Processing/);

  const drawer = read('src/components/formulaBooks/AdminFormulaBookPdfDrawer.jsx');
  assert.match(drawer, /getPublicationBlockReason\(book/);
  assert.match(drawer, /disabled=\{mode === 'edit' && book && book\.publicationStatus !== 'PUBLISHED' && Boolean\(getPublicationBlockReason\(book/);
});

test('Module Notes and Summary Sheets use the same shared processing UI and recover actions', () => {
  const modulePage = read('src/pages/admin/AdminModuleNotes.jsx');
  assert.match(modulePage, /ResourceProcessingBadge/);
  assert.match(modulePage, /reindexPdf/);
  assert.match(modulePage, /\/api\/module-note-pdfs\/\$\{resource\.resourceId \|\| resource\.id\}\/reindex/);
  assert.match(modulePage, /getPublicationBlockReason\(resource, \{ subject: 'Module Notes PDF' \}\)/);
  assert.match(modulePage, /if \(!hasProcessingPdf\) return undefined;/);
  assert.match(modulePage, /result\?\.status === 429/);
  assert.doesNotMatch(modulePage, /\['UPLOADED', 'INDEXING'\]/);

  const moduleCard = read('src/components/resources/ModuleNoteResourceCard.jsx');
  assert.match(moduleCard, /ResourceProcessingBadge/);
  assert.match(moduleCard, /onReindexPdf/);
  assert.match(moduleCard, /disabled=\{Boolean\(publishBlockReason\)\}/);

  const moduleDrawer = read('src/components/moduleNotePdfs/AdminModuleNotePdfDrawer.jsx');
  assert.match(moduleDrawer, /getPublicationBlockReason\(book/);

  const summaryPage = read('src/pages/admin/AdminSummarySheets.jsx');
  assert.match(summaryPage, /ResourceProcessingBadge/);
  assert.match(summaryPage, /reindexPdf/);
  assert.match(summaryPage, /\/api\/summary-sheets\/\$\{record\.id\}\/reindex/);
  assert.match(summaryPage, /getPublicationBlockReason\(record, \{ subject: 'Summary Sheet PDF' \}\)/);
  assert.match(summaryPage, /isResourceProcessing\(sheet\)/);
  assert.match(summaryPage, /result\?\.status === 429/);

  const summaryDrawer = read('src/components/summarySheets/AdminSummaryPdfDrawer.jsx');
  assert.match(summaryDrawer, /getPublicationBlockReason\(sheet/);
});

test('viewer and slides expose failure/processing state instead of a misleading static indexing tag', () => {
  const viewer = read('src/components/viewers/ProtectedPdfViewer.jsx');
  assert.match(viewer, /getResourceProcessingInfo/);
  assert.match(viewer, /processingInfo\.label/);
  assert.match(viewer, /processingInfo\.tone === 'error' \? 'error' : 'processing'/);
  assert.doesNotMatch(viewer, /meta\?\.processingStatus !== 'READY' && <Tag color="processing"[^>]*>Indexing<\/Tag>/);

  const slides = read('src/pages/admin/AdminSlides.jsx');
  assert.match(slides, /getPresentationPublicationBlockReason/);
  assert.match(slides, /disabled: presentation\.status !== 'PUBLISHED' && Boolean\(getPresentationPublicationBlockReason\(presentation\)\)/);
  assert.match(slides, /if \(blockReason\) \{ message\.error\(blockReason\); return; \}/);
});
