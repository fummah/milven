/**
 * Shared processing lifecycle and publication rules for uploaded academic
 * documents. Publication state is deliberately independent from processing
 * state: a READY document may still be a DRAFT.
 */

export const PROCESSING_STATUS = Object.freeze({
  UPLOADED: 'UPLOADED',
  PROCESSING: 'PROCESSING',
  INDEXING: 'INDEXING',
  READY: 'READY',
  FAILED: 'FAILED'
});

export const SEARCH_INDEX_STATUS = Object.freeze({
  PENDING: 'PENDING',
  INDEXING: 'INDEXING',
  READY: 'READY',
  FAILED: 'FAILED'
});

export const PUBLICATION_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED'
});

export const PAGE_EXTRACTION_STATUS = Object.freeze({
  INDEXED: 'INDEXED',
  OCR: 'OCR',
  NO_TEXT: 'NO_TEXT',
  FAILED: 'FAILED'
});

export const ACTIVE_PROCESSING_STATUSES = Object.freeze([
  PROCESSING_STATUS.UPLOADED,
  PROCESSING_STATUS.PROCESSING,
  PROCESSING_STATUS.INDEXING
]);

export function normalizeProcessingStatus(value) {
  const status = String(value || '').toUpperCase();
  if (status === 'PENDING' || status === 'QUEUED' || status === 'UPLOADING') return PROCESSING_STATUS.UPLOADED;
  if (status === 'PROCESSING' || status === 'RENDERING') return PROCESSING_STATUS.PROCESSING;
  if (status === 'INDEXING') return PROCESSING_STATUS.INDEXING;
  if (status === 'READY' || status === 'COMPLETED') return PROCESSING_STATUS.READY;
  if (status === 'FAILED' || status === 'ERROR') return PROCESSING_STATUS.FAILED;
  return status || PROCESSING_STATUS.UPLOADED;
}

export function isProcessingActive(status) {
  return ACTIVE_PROCESSING_STATUSES.includes(normalizeProcessingStatus(status));
}

export function effectivePageCount(record) {
  const pending = Number(record?.pendingPageCount);
  if (Number.isFinite(pending) && pending > 0) return pending;
  return Number(record?.pageCount ?? record?.pdfPageCount) || 0;
}

export function effectiveIndexedPageCount(record) {
  const indexed = Number(record?.indexedPageCount);
  if (Number.isFinite(indexed) && indexed > 0) return indexed;
  if (normalizeProcessingStatus(record?.processingStatus) === PROCESSING_STATUS.READY) {
    return effectivePageCount(record);
  }
  return 0;
}

export function processingProgress(record) {
  const total = effectivePageCount(record);
  const processed = Math.min(total || Number.MAX_SAFE_INTEGER, Math.max(0, effectiveIndexedPageCount(record)));
  return { processed, total };
}

/**
 * Returns null when a document may be published, otherwise an explanation
 * suitable for both API errors and admin UI tooltips.
 *
 * Publication policy for searchable text: READY means every physical page has
 * been processed and accounted for. Pages with no text (covers, blanks, image
 * only formula pages) or individual text-extraction failures remain viewable as
 * rendered images and are reported in processingWarning; they do not keep an
 * otherwise complete document in processing forever. A document still fails
 * when the PDF itself cannot be opened/parsed or yields zero pages.
 */
export function getPublicationBlockReason(record, { subject = 'PDF' } = {}) {
  if (!record) return `${subject} was not found.`;
  const status = normalizeProcessingStatus(record.processingStatus);
  const total = effectivePageCount(record);
  const processed = effectiveIndexedPageCount(record);

  if (status === PROCESSING_STATUS.FAILED) {
    return 'PDF indexing failed. Retry processing to continue.';
  }
  if (status !== PROCESSING_STATUS.READY) {
    if (status === PROCESSING_STATUS.INDEXING && total > 0) {
      return `Search indexing is still in progress: ${Math.min(processed, total)} of ${total} pages.`;
    }
    return `${subject} processing is still in progress. Wait for indexing to finish before publishing.`;
  }
  const searchStatus = String(record.searchIndexStatus || '').toUpperCase();
  if (searchStatus && searchStatus !== SEARCH_INDEX_STATUS.READY) {
    if (searchStatus === SEARCH_INDEX_STATUS.FAILED) {
      return 'PDF indexing failed. Retry processing to continue.';
    }
    if (total > 0) {
      return `Search indexing is still in progress: ${Math.min(processed, total)} of ${total} pages.`;
    }
    return 'Search indexing is still in progress. Wait for indexing to finish before publishing.';
  }
  if (total < 1) {
    return `${subject} has no indexed pages yet. Re-index the PDF before publishing.`;
  }
  return null;
}

export function getPresentationPublicationBlockReason(record) {
  if (!record) return 'Presentation was not found.';
  const status = String(record.processingStatus || '').toUpperCase();
  if (status === 'FAILED') return 'Presentation processing failed. Retry processing to continue.';
  if (status !== 'READY') return 'Presentation processing is still in progress. Wait for rendering to finish before publishing.';
  if ((Number(record.slideCount) || 0) < 1) return 'Presentation has no rendered slides yet. Re-render it before publishing.';
  return null;
}

export function normalizePublicationStatus(value, fallback = PUBLICATION_STATUS.DRAFT) {
  const status = String(value || '').toUpperCase();
  if (status === PUBLICATION_STATUS.PUBLISHED) return PUBLICATION_STATUS.PUBLISHED;
  if (status === PUBLICATION_STATUS.ARCHIVED) return PUBLICATION_STATUS.ARCHIVED;
  if (status === PUBLICATION_STATUS.DRAFT) return PUBLICATION_STATUS.DRAFT;
  return fallback;
}

export function buildExtractionWarning({ noTextPages = [], failedPages = [], ocrPages = [] } = {}) {
  const summarizePages = (pages) => {
    const unique = [...new Set(pages)].sort((a, b) => a - b);
    const preview = unique.slice(0, 12).join(', ');
    return unique.length > 12 ? `${preview}… (+${unique.length - 12} more)` : preview;
  };
  const parts = [];
  if (ocrPages.length > 0) {
    parts.push(`OCR recovered searchable text for ${ocrPages.length} page${ocrPages.length === 1 ? '' : 's'}.`);
  }
  if (noTextPages.length > 0) {
    parts.push(`No extractable text found on ${noTextPages.length} page${noTextPages.length === 1 ? '' : 's'} (${summarizePages(noTextPages)}). Those pages remain viewable as images.`);
  }
  if (failedPages.length > 0) {
    parts.push(`Text extraction failed on ${failedPages.length} page${failedPages.length === 1 ? '' : 's'} (${summarizePages(failedPages)}). Those pages remain viewable as images.`);
  }
  return parts.join(' ') || null;
}
