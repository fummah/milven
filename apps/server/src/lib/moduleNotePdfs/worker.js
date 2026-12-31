import { createPdfBookWorker } from '../pdfProcessing/createPdfBookWorker.js';
import {
  resolveModuleNotePdfKey,
  removeModuleNotePdfKey,
  moduleNotePdfThumbnailKey,
  resolveModuleNotePdfThumbnailKey
} from './storage.js';

async function ensureSearchIndexes(prisma) {
  await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_trgm').catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "ModuleNotePdfPage_fts_idx" ON "ModuleNotePdfPage" USING GIN (to_tsvector('english', coalesce("text", '')))`
  ).catch(() => {});
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "ModuleNotePdfPage_text_trgm_idx" ON "ModuleNotePdfPage" USING GIN ("text" gin_trgm_ops)`
  ).catch(() => {});
}

const worker = createPdfBookWorker({
  logPrefix: 'module-note-pdfs',
  envPrefix: 'MODULE_NOTE_PDF',
  modelName: 'moduleNotePdf',
  pageModelName: 'moduleNotePdfPage',
  resourceType: 'MODULE_NOTES',
  pageForeignKey: 'moduleNotePdfId',
  ensureSearchIndexes,
  resolveStorageKey: resolveModuleNotePdfKey,
  removeStorageKey: removeModuleNotePdfKey,
  thumbnailKey: moduleNotePdfThumbnailKey,
  resolveThumbnailPath: resolveModuleNotePdfThumbnailKey,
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

export const initModuleNotePdfWorker = worker.init;
export const enqueueModuleNotePdf = worker.enqueue;
export const processModuleNotePdf = worker.process;
export const recoverQueue = worker.recoverQueue;
export const recoverStalled = worker.recoverStalled;
export const reconcileModuleNotePdfs = worker.reconcile;
export const isModuleNotePdfProcessing = worker.isActive;
