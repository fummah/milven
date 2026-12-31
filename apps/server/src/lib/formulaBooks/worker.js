import { createPdfBookWorker } from '../pdfProcessing/createPdfBookWorker.js';
import {
  resolveFormulaBookKey,
  removeFormulaBookKey,
  formulaBookThumbnailKey,
  resolveFormulaBookThumbnailKey
} from './storage.js';

async function ensureSearchIndexes(prisma) {
  await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_trgm').catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FormulaBookPdfPage_fts_idx" ON "FormulaBookPdfPage" USING GIN (to_tsvector('english', coalesce("text", '')))`
  ).catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FormulaBookPdfPage_text_trgm_idx" ON "FormulaBookPdfPage" USING GIN ("text" gin_trgm_ops)`
  ).catch(() => {});
}

const worker = createPdfBookWorker({
  logPrefix: 'formula-books',
  envPrefix: 'FORMULA_BOOK',
  modelName: 'formulaBookPdf',
  pageModelName: 'formulaBookPdfPage',
  resourceType: 'FORMULA_BOOK',
  pageForeignKey: 'formulaBookPdfId',
  ensureSearchIndexes,
  resolveStorageKey: resolveFormulaBookKey,
  removeStorageKey: removeFormulaBookKey,
  thumbnailKey: formulaBookThumbnailKey,
  resolveThumbnailPath: resolveFormulaBookThumbnailKey,
  fields: {
    storageKey: 'storageKey',
    pendingStorageKey: 'pendingStorageKey',
    fileHash: 'fileHash',
    pendingFileHash: 'pendingFileHash',
    fileSize: 'fileSize',
    pendingFileSize: 'pendingFileSize',
    pdfVersion: 'pdfVersion',
    pendingPdfVersion: 'pendingPdfVersion',
    originalFilename: 'originalFilename',
    pendingFilename: 'pendingFilename',
    pageCount: 'pageCount',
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

export const initFormulaBookPdfWorker = worker.init;
export const enqueueFormulaBookPdf = worker.enqueue;
export const processFormulaBookPdf = worker.process;
export const recoverQueue = worker.recoverQueue;
export const recoverStalled = worker.recoverStalled;
export const reconcileFormulaBookPdfs = worker.reconcile;
export const isFormulaBookPdfProcessing = worker.isActive;
