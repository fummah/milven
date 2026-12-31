import { createPdfBookWorker } from '../pdfProcessing/createPdfBookWorker.js';
import {
  resolveSummaryKey,
  removeSummaryKey,
  summarySheetThumbnailKey,
  resolveSummaryThumbnailKey
} from './storage.js';

async function ensureSearchIndexes(prisma) {
  await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_trgm').catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "SummarySheetPage_fts_idx" ON "SummarySheetPage" USING GIN (to_tsvector('english', coalesce("text", '')))`
  ).catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "SummarySheetPage_text_trgm_idx" ON "SummarySheetPage" USING GIN ("text" gin_trgm_ops)`
  ).catch(() => {});
}

const worker = createPdfBookWorker({
  logPrefix: 'summary-sheets',
  envPrefix: 'SUMMARY_SHEET',
  modelName: 'summarySheet',
  pageModelName: 'summarySheetPage',
  resourceType: 'SUMMARY_SHEET',
  pageForeignKey: 'summarySheetId',
  baseWhere: { sourceType: 'UPLOADED_PDF' },
  ensureSearchIndexes,
  resolveStorageKey: resolveSummaryKey,
  removeStorageKey: removeSummaryKey,
  thumbnailKey: summarySheetThumbnailKey,
  resolveThumbnailPath: resolveSummaryThumbnailKey,
  fields: {
    storageKey: 'pdfStorageKey',
    pendingStorageKey: 'pendingPdfKey',
    fileHash: 'pdfFileHash',
    pendingFileHash: 'pendingPdfHash',
    fileSize: 'pdfFileSize',
    pendingFileSize: 'pendingPdfSize',
    pdfVersion: 'pdfVersion',
    pendingPdfVersion: 'pendingPdfVersion',
    originalFilename: 'originalFilename',
    pendingFilename: 'pendingFilename',
    pageCount: 'pdfPageCount',
    pendingPageCount: 'pendingPageCount',
    indexedPageCount: 'indexedPageCount',
    searchablePageCount: 'searchablePageCount',
    processingStatus: 'processingStatus',
    searchIndexStatus: 'searchIndexStatus',
    processingError: 'processingError',
    processingWarning: 'processingWarning',
    processingAttempts: 'processingAttempts',
    searchIndexedAt: 'searchIndexedAt'
  }
});

export const initSummarySheetWorker = worker.init;
export const enqueueSummarySheet = worker.enqueue;
export const processSummarySheet = worker.process;
export const recoverQueue = worker.recoverQueue;
export const recoverStalled = worker.recoverStalled;
export const reconcileSummarySheets = worker.reconcile;
export const isSummarySheetProcessing = worker.isActive;
