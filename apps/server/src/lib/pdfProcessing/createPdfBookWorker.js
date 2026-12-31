import fs from 'node:fs';
import {
  ACTIVE_PROCESSING_STATUSES,
  PAGE_EXTRACTION_STATUS,
  PROCESSING_STATUS,
  SEARCH_INDEX_STATUS,
  buildExtractionWarning,
  effectivePageCount,
  normalizeProcessingStatus
} from './lifecycle.js';
import { extractPdfDocument, inspectPdfSource } from './pdfText.js';
import { generatePdfThumbnail } from '../pdfThumbnails.js';
import { persistPdfNavigation, safeExtractPdfNavigation } from './pdfNavigationStore.js';
import { NAVIGATION_EXTRACTOR_VERSION } from './pdfNavigation.js';
import { autoMapPdfSections } from './pdfAcademicMapping.js';

function clampInt(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

/**
 * Builds a durable, idempotent PDF indexing worker for a book-style resource
 * (Formula Books, Module Notes, Summary Sheets). All jobs are persisted in the
 * database via processingStatus, so a container restart can resume them.
 */
export function createPdfBookWorker(adapter) {
  const prefix = adapter.logPrefix;
  const env = adapter.envPrefix;
  const maxConcurrency = clampInt(process.env[`${env}_CONCURRENCY`], 2, 1, 4);
  const maxAttempts = clampInt(process.env[`${env}_MAX_ATTEMPTS`], 3, 1, 10);
  const stallMinutes = clampInt(process.env[`${env}_STALL_TIMEOUT_MINUTES`], 30, 2, 24 * 60);
  const progressBatch = clampInt(process.env[`${env}_PROGRESS_BATCH`], 10, 1, 100);

  const queue = [];
  const queued = new Set();
  const activeIds = new Set();
  const navigationBackfillQueue = [];
  const navigationBackfillQueued = new Set();
  let navigationBackfillActive = 0;
  let active = 0;
  let prismaRef = null;
  let initialized = false;
  let pumping = false;
  let initialRecovery = null;

  const model = (prisma) => prisma[adapter.modelName];
  const pageModel = (prisma) => prisma[adapter.pageModelName];
  const fields = adapter.fields;
  const fk = adapter.pageForeignKey;

  const statusIn = (values) => fields.processingStatus ? { [fields.processingStatus]: { in: values } } : {};
  const activeWhere = () => ({ ...statusIn(ACTIVE_PROCESSING_STATUSES), ...(adapter.baseWhere || {}) });

  async function needsNavigationRefresh(prisma, resourceType, resourceId) {
    if (!prisma?.pdfNavigationDocument?.findUnique) return false;
    try {
      const row = await prisma.pdfNavigationDocument.findUnique({
        where: { resourceType_resourceId: { resourceType, resourceId } },
        select: { engine: true, metadata: true }
      });
      if (!row) return true;
      const version = Number(row.metadata && typeof row.metadata === 'object' ? row.metadata.extractorVersion : 0);
      return !Number.isFinite(version) || version < NAVIGATION_EXTRACTOR_VERSION;
    } catch {
      return false;
    }
  }

  function selection() {
    return {
      id: true,
      [fields.storageKey]: true,
      [fields.pendingStorageKey]: true,
      [fields.pendingFileHash]: true,
      [fields.pendingFileSize]: true,
      [fields.pendingPdfVersion]: true,
      [fields.pendingFilename]: true,
      [fields.originalFilename]: true,
      [fields.pageCount]: true,
      [fields.pendingPageCount]: true,
      [fields.indexedPageCount]: true,
      [fields.searchablePageCount]: true,
      [fields.processingStatus]: true,
      [fields.searchIndexStatus]: true,
      [fields.processingError]: true,
      [fields.processingWarning]: true,
      [fields.processingAttempts]: true,
      [fields.pdfVersion]: true,
      courseId: true,
      volumeId: true
    };
  }

  async function updateBook(prisma, id, data) {
    return model(prisma).update({ where: { id }, data });
  }

  function scheduleNavigationBackfill(prisma, job) {
    const key = `${job.resourceType}:${job.resourceId}`;
    if (navigationBackfillQueued.has(key) || navigationBackfillActive === 1 && navigationBackfillCurrentKey === key) return false;
    if (navigationBackfillQueued.has(key)) return false;
    if (navigationBackfillActive && navigationBackfillCurrentKey === key) return false;
    navigationBackfillQueued.add(key);
    navigationBackfillQueue.push({ ...job, prisma });
    pumpNavigationBackfills();
    return true;
  }

  let navigationBackfillCurrentKey = null;

  function pumpNavigationBackfills() {
    if (navigationBackfillActive) return;
    const next = navigationBackfillQueue.shift();
    if (!next) return;
    navigationBackfillActive = 1;
    navigationBackfillCurrentKey = `${next.resourceType}:${next.resourceId}`;
    (async () => {
      const navigation = await safeExtractPdfNavigation({ filePath: next.filePath, pageCount: next.pageCount });
      const pageTexts = await pageModel(next.prisma).findMany({
        where: { [fk]: next.resourceId },
        select: { pageNumber: true, text: true },
        orderBy: { pageNumber: 'asc' }
      }).catch(() => []);
      await next.prisma.$transaction(async (tx) => {
        await persistPdfNavigation(tx, {
          resourceType: next.resourceType,
          resourceId: next.resourceId,
          pdfVersion: next.pdfVersion,
          navigation
        });
        await autoMapPdfSections(tx, {
          resourceType: next.resourceType,
          resourceId: next.resourceId,
          courseId: next.courseId || null,
          volumeId: next.volumeId || null,
          pageCount: Number(navigation?.pageCount) || Number(next.pageCount) || pageTexts.length,
          navigation,
          pageTexts
        });
      }, { timeout: 180_000, maxWait: 30_000 });
    })().catch(err => {
      console.warn(`[${prefix}] metadata rebuild failed for ${next.resourceId}:`, err?.message ?? err);
    }).finally(() => {
      navigationBackfillQueued.delete(`${next.resourceType}:${next.resourceId}`);
      navigationBackfillCurrentKey = null;
      navigationBackfillActive = 0;
      setImmediate(pumpNavigationBackfills);
    });
  }

  async function reconcileNavigationMetadata(prisma = prismaRef) {
    if (!prisma || !adapter.resourceType) return { scanned: 0, queued: 0, missingFiles: 0 };
    const rows = await model(prisma).findMany({
      where: { ...(adapter.baseWhere || {}), [fields.processingStatus]: PROCESSING_STATUS.READY },
      select: {
        id: true,
        [fields.storageKey]: true,
        [fields.pdfVersion]: true,
        [fields.pageCount]: true,
        courseId: true,
        volumeId: true
      }
    }).catch(() => []);
    let queued = 0;
    let missingFiles = 0;
    for (const row of rows) {
      if (!(await needsNavigationRefresh(prisma, adapter.resourceType, row.id))) continue;
      const storageKey = row[fields.storageKey];
      const filePath = storageKey ? adapter.resolveStorageKey(storageKey) : null;
      if (!filePath || !fs.existsSync(filePath)) {
        missingFiles += 1;
        console.warn(`[${prefix}] metadata rebuild skipped for ${row.id}: original PDF file is missing from storage`);
        continue;
      }
      if (scheduleNavigationBackfill(prisma, {
        resourceType: adapter.resourceType,
        resourceId: row.id,
        filePath,
        pageCount: Number(row[fields.pageCount]) || 0,
        pdfVersion: row[fields.pdfVersion] || null,
        courseId: row.courseId || null,
        volumeId: row.volumeId || null
      })) queued += 1;
    }
    return { scanned: rows.length, queued, missingFiles };
  }

  async function markFailed(prisma, id, message, { searchFailed = true } = {}) {
    await updateBook(prisma, id, {
      [fields.processingStatus]: PROCESSING_STATUS.FAILED,
      [fields.searchIndexStatus]: searchFailed ? SEARCH_INDEX_STATUS.FAILED : SEARCH_INDEX_STATUS.PENDING,
      [fields.processingError]: String(message || 'PDF processing failed.').slice(0, 4000)
    }).catch(() => {});
  }

  async function init(prisma) {
    prismaRef = prisma;
    if (initialized) return;
    initialized = true;

    adapter.ensureSearchIndexes?.(prisma).catch((err) => {
      console.warn(`[${prefix}] search index setup skipped:`, err?.message ?? err);
    });

    // Reconcile verified documents first (correct status only when the actual
    // persisted pages prove indexing completed), then resume unfinished jobs.
    initialRecovery = (async () => {
      try {
        await reconcile(prisma);
      } catch (err) {
        console.warn(`[${prefix}] reconciliation failed:`, err?.message ?? err);
      }
      try {
        await recoverQueue(prisma);
      } catch (err) {
        console.warn(`[${prefix}] queue recovery failed:`, err?.message ?? err);
      }
      try {
        await recoverStalled(prisma);
      } catch { /* best effort */ }
      try {
        await reconcileNavigationMetadata(prisma);
      } catch (err) {
        console.warn(`[${prefix}] navigation metadata reconciliation failed:`, err?.message ?? err);
      }
    })();

    setInterval(() => {
      recoverStalled(prisma).catch(() => {});
    }, 5 * 60 * 1000).unref?.();
  }

  function enqueue(id) {
    if (!prismaRef || !id || queued.has(id) || activeIds.has(id)) return false;
    queued.add(id);
    queue.push(id);
    pump();
    return true;
  }

  function pump() {
    if (!prismaRef || pumping) return;
    pumping = true;
    try {
      while (active < maxConcurrency && queue.length) {
        const id = queue.shift();
        queued.delete(id);
        activeIds.add(id);
        active += 1;
        processPdfBook(prismaRef, id)
          .catch(err => console.error(`[${prefix}] processing error`, id, err))
          .finally(() => {
            active -= 1;
            activeIds.delete(id);
            pump();
          });
      }
    } finally {
      pumping = false;
    }
  }

  function isActive(id) {
    return queued.has(id) || activeIds.has(id);
  }

  async function recoverQueue(prisma = prismaRef) {
    if (!prisma) return [];
    const pending = await model(prisma).findMany({
      where: activeWhere(),
      select: { id: true }
    }).catch(() => []);
    const enqueued = [];
    for (const row of pending) {
      if (enqueue(row.id)) enqueued.push(row.id);
    }
    return enqueued;
  }

  async function recoverStalled(prisma = prismaRef) {
    if (!prisma) return 0;
    const cutoff = new Date(Date.now() - stallMinutes * 60 * 1000);
    const stalled = await model(prisma).findMany({
      where: {
        ...activeWhere(),
        updatedAt: { lt: cutoff }
      },
      select: { id: true, [fields.processingStatus]: true }
    }).catch(() => []);
    for (const row of stalled) {
      await updateBook(prisma, row.id, {
        [fields.processingStatus]: PROCESSING_STATUS.FAILED,
        [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.FAILED,
        [fields.processingError]: 'PDF indexing stalled or was interrupted. Retry processing to try again.'
      }).catch(() => {});
    }
    if (stalled.length) console.warn(`[${prefix}] marked ${stalled.length} stalled job(s) as failed`);
    return stalled.length;
  }

  async function reconcile(prisma = prismaRef) {
    if (!prisma) return { verified: 0, enqueued: 0, failed: 0 };
    const candidates = await model(prisma).findMany({
      where: {
        ...(adapter.baseWhere || {}),
        OR: [
          { [fields.processingStatus]: { not: PROCESSING_STATUS.READY } },
          { [fields.searchIndexStatus]: { not: SEARCH_INDEX_STATUS.READY } },
          { [fields.indexedPageCount]: 0 }
        ]
      },
      select: selection()
    }).catch(() => []);
    let verified = 0;
    let enqueued = 0;
    let failed = 0;

    for (const record of candidates) {
      const pendingKey = record[fields.pendingStorageKey];
      const currentTotal = effectivePageCount(record);
      const currentKey = record[fields.storageKey];
      const storageKey = pendingKey || currentKey;
      const sourcePath = storageKey ? adapter.resolveStorageKey(storageKey) : null;
      const fileExists = (() => {
        try { return Boolean(sourcePath && fs.existsSync(sourcePath)); } catch { return false; }
      })();

      if (pendingKey) {
        // A replacement PDF is waiting; old pages must not be treated as the new index.
        if (!fileExists) {
          await markFailed(prisma, record.id, 'Replacement PDF file is missing from storage.');
          failed += 1;
          continue;
        }
        if (enqueue(record.id)) enqueued += 1;
        continue;
      }

      const pages = currentTotal > 0
        ? await pageModel(prisma).findMany({
            where: { [fk]: record.id },
            select: { pageNumber: true, text: true, extractionStatus: true }
          }).catch(() => [])
        : [];
      const pageNumbers = new Set(pages.map(page => Number(page.pageNumber)));
      const pagesComplete = currentTotal > 0
        && pages.length === currentTotal
        && pageNumbers.size === currentTotal
        && Array.from({ length: currentTotal }, (_, index) => index + 1).every(number => pageNumbers.has(number));

      if (pagesComplete && fileExists) {
        const noTextPages = pages.filter(page => !page.text || !String(page.text).trim()).map(page => page.pageNumber);
        if (noTextPages.length) {
          await pageModel(prisma).updateMany({
            where: { [fk]: record.id, OR: [{ text: null }, { text: '' }], extractionStatus: PAGE_EXTRACTION_STATUS.INDEXED },
            data: { extractionStatus: PAGE_EXTRACTION_STATUS.NO_TEXT }
          }).catch(() => {});
        }
        const failedPages = pages.filter(page => page.extractionStatus === PAGE_EXTRACTION_STATUS.FAILED).map(page => page.pageNumber);
        const ocrPages = pages.filter(page => page.extractionStatus === PAGE_EXTRACTION_STATUS.OCR).map(page => page.pageNumber);
        const searchablePageCount = pages.filter(page => page.text && String(page.text).trim()).length;
        const warning = buildExtractionWarning({ noTextPages, failedPages, ocrPages }) || null;
        await updateBook(prisma, record.id, {
          [fields.processingStatus]: PROCESSING_STATUS.READY,
          [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.READY,
          [fields.indexedPageCount]: currentTotal,
          [fields.searchablePageCount]: searchablePageCount,
          [fields.processingError]: null,
          [fields.processingWarning]: warning,
          [fields.searchIndexedAt]: new Date()
        }).catch(() => {});
        // (searchIndexedAt is configured on every adapter)
        verified += 1;
        if (adapter.resourceType && (await needsNavigationRefresh(prisma, adapter.resourceType, record.id))) {
          scheduleNavigationBackfill(prisma, {
            resourceType: adapter.resourceType,
            resourceId: record.id,
            filePath: sourcePath,
            pageCount: currentTotal,
            pdfVersion: record[fields.pdfVersion] || null,
            courseId: record.courseId || null,
            volumeId: record.volumeId || null
          });
        }
        continue;
      }

      if (!fileExists) {
        await markFailed(prisma, record.id, 'Original PDF file is missing from storage.');
        failed += 1;
        continue;
      }
      if (normalizeProcessingStatus(record[fields.processingStatus]) !== PROCESSING_STATUS.FAILED || (record[fields.processingAttempts] || 0) < maxAttempts) {
        if (enqueue(record.id)) enqueued += 1;
      }
    }
    return { verified, enqueued, failed };
  }

  async function processPdfBook(prisma, id) {
    const sheet = await model(prisma).findUnique({ where: { id }, select: selection() });
    if (!sheet) return;

    const sourceKey = sheet[fields.pendingStorageKey] || sheet[fields.storageKey];
    if (!sourceKey) {
      await markFailed(prisma, id, 'Original PDF file is missing from storage.');
      return;
    }

    const attempts = (sheet[fields.processingAttempts] || 0) + 1;
    if (attempts > maxAttempts) {
      await markFailed(prisma, id, 'PDF indexing exceeded the maximum number of attempts. Retry processing after checking the file.');
      return;
    }

    const absolute = adapter.resolveStorageKey(sourceKey);
    if (!fs.existsSync(absolute)) {
      await markFailed(prisma, id, 'Original PDF file is missing from storage.');
      return;
    }

    const previousKey = sheet[fields.storageKey];
    const pendingKey = sheet[fields.pendingStorageKey];
    const nextKey = pendingKey || sheet[fields.storageKey];
    const nextVersion = sheet[fields.pendingPdfVersion] || sheet[fields.pdfVersion] || `pdf-${Date.now().toString(36)}`;

    try {
      await updateBook(prisma, id, {
        [fields.processingStatus]: PROCESSING_STATUS.PROCESSING,
        [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.PENDING,
        [fields.processingAttempts]: attempts,
        [fields.processingError]: null,
        [fields.processingWarning]: null,
        [fields.indexedPageCount]: 0,
        [fields.searchablePageCount]: 0
      });

      const inspected = await inspectPdfSource({ filePath: absolute });
      const expectedPageCount = Number(inspected.pageCount) || 0;
      if (expectedPageCount < 1) throw new Error('No pages could be read from this PDF.');

      await updateBook(prisma, id, {
        [fields.processingStatus]: PROCESSING_STATUS.INDEXING,
        [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.INDEXING,
        ...(pendingKey
          ? { [fields.pendingPageCount]: expectedPageCount }
          : { [fields.pageCount]: expectedPageCount }),
        [fields.indexedPageCount]: 0,
        [fields.searchablePageCount]: 0
      });

      const extracted = await extractPdfDocument({ filePath: absolute, expectedPageCount });
      const pages = extracted.pages;
      let searchableProgress = 0;
      let processedProgress = 0;
      for (let index = 0; index < pages.length; index += progressBatch) {
        const batch = pages.slice(index, index + progressBatch);
        processedProgress += batch.length;
        searchableProgress += batch.filter(page => [PAGE_EXTRACTION_STATUS.INDEXED, PAGE_EXTRACTION_STATUS.OCR].includes(page.extractionStatus)).length;
        await updateBook(prisma, id, {
          [fields.processingStatus]: PROCESSING_STATUS.INDEXING,
          [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.INDEXING,
          [fields.processingError]: null,
          [fields.indexedPageCount]: Math.min(processedProgress, pages.length),
          [fields.searchablePageCount]: searchableProgress
        });
      }

      let thumbnailWarning = null;
      try {
        const thumbnailPath = adapter.resolveThumbnailPath(adapter.thumbnailKey(id, nextVersion));
        await generatePdfThumbnail(absolute, thumbnailPath);
      } catch (err) {
        thumbnailWarning = `Thumbnail generation failed: ${String(err?.message || err).slice(0, 300)}`;
      }

      const navigation = adapter.resourceType
        ? await safeExtractPdfNavigation({ filePath: absolute, pageCount: pages.length })
        : null;
      const navigationWarning = navigation?.error
        ? `Navigation metadata could not be fully extracted: ${String(navigation.error).slice(0, 200)}`
        : null;

      const extractionWarning = buildExtractionWarning({
        noTextPages: extracted.noTextPages,
        failedPages: extracted.failedPages,
        ocrPages: extracted.ocrPages
      });
      const processingWarning = [extractionWarning, thumbnailWarning, navigationWarning].filter(Boolean).join(' ') || null;
      const pageCount = pages.length;
      const searchablePageCount = extracted.searchablePageCount;

      await prisma.$transaction(async (tx) => {
        const txPages = tx[adapter.pageModelName];
        await txPages.deleteMany({ where: { [fk]: id } });
        for (let index = 0; index < pages.length; index += 500) {
          const batch = pages.slice(index, index + 500);
          await txPages.createMany({
            data: batch.map(page => ({
              [fk]: id,
              pageNumber: page.pageNumber,
              text: page.text || null,
              normalizedText: page.normalizedText || null,
              extractionStatus: page.extractionStatus,
              extractionError: page.extractionError || null
            }))
          });
        }
        if (navigation && adapter.resourceType) {
          await persistPdfNavigation(tx, {
            resourceType: adapter.resourceType,
            resourceId: id,
            pdfVersion: nextVersion,
            navigation
          });
          await autoMapPdfSections(tx, {
            resourceType: adapter.resourceType,
            resourceId: id,
            courseId: sheet.courseId || null,
            volumeId: sheet.volumeId || null,
            pageCount,
            navigation,
            pageTexts: pages.map(page => ({ pageNumber: page.pageNumber, text: page.text || '' }))
          });
        }
        await tx[adapter.modelName].update({
          where: { id },
          data: {
            [fields.storageKey]: nextKey,
            [fields.originalFilename]: sheet[fields.pendingFilename] || sheet[fields.originalFilename],
            ...(sheet[fields.pendingFileHash] ? { [fields.fileHash]: sheet[fields.pendingFileHash] } : {}),
            ...(sheet[fields.pendingFileSize] != null ? { [fields.fileSize]: sheet[fields.pendingFileSize] } : {}),
            [fields.pdfVersion]: nextVersion,
            [fields.pageCount]: pageCount,
            [fields.pendingPageCount]: null,
            [fields.indexedPageCount]: pageCount,
            [fields.searchablePageCount]: searchablePageCount,
            [fields.processingStatus]: PROCESSING_STATUS.READY,
            [fields.searchIndexStatus]: SEARCH_INDEX_STATUS.READY,
            [fields.processingError]: null,
            [fields.processingWarning]: processingWarning,
            [fields.searchIndexedAt]: new Date(),
            [fields.pendingStorageKey]: null,
            [fields.pendingFileHash]: null,
            [fields.pendingFileSize]: null,
            [fields.pendingPdfVersion]: null,
            [fields.pendingFilename]: null
          }
        });
      }, { timeout: 120_000, maxWait: 30_000 });

      if (previousKey && previousKey !== nextKey) {
        adapter.removeStorageKey(previousKey);
      }
      console.log(`[${prefix}] indexed ${id}: ${pageCount} pages, ${extracted.textLength} chars, ${searchablePageCount} searchable (${extracted.engine})`);
    } catch (err) {
      const message = String(err?.message || err).slice(0, 4000);
      await markFailed(prisma, id, message);
      // Keep the uploaded original and any previous working pages/thumbnails.
      console.error(`[${prefix}] failed ${id}:`, message);
    }
  }

  return {
    init,
    enqueue,
    process: processPdfBook,
    recoverQueue,
    recoverStalled,
    reconcile,
    reconcileNavigationMetadata,
    isActive,
    isInitialized: () => initialized,
    waitForInitialRecovery: () => initialRecovery || Promise.resolve()
  };
}
