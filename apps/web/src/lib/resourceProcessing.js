export const PROCESSING_STATUSES = Object.freeze(['UPLOADED', 'PROCESSING', 'INDEXING', 'READY', 'FAILED']);

export function normalizeProcessingStatus(value) {
  const status = String(value || '').toUpperCase();
  if (status === 'PENDING' || status === 'QUEUED' || status === 'UPLOADING') return 'UPLOADED';
  if (status === 'PROCESSING' || status === 'RENDERING') return 'PROCESSING';
  if (status === 'INDEXING') return 'INDEXING';
  if (status === 'READY' || status === 'COMPLETED') return 'READY';
  if (status === 'FAILED' || status === 'ERROR') return 'FAILED';
  return status || 'UPLOADED';
}

export function isResourceProcessing(resource) {
  const status = normalizeProcessingStatus(resource?.processingStatus);
  return ['UPLOADED', 'PROCESSING', 'INDEXING'].includes(status);
}

export function getResourcePageCounts(resource) {
  const hasPdfPageCount = resource?.pageCount != null || resource?.pdfPageCount != null || resource?.pendingPageCount != null;
  const isSlides = resource?.type === 'PRESENTATION'
    || resource?.kind === 'slides'
    || (resource?.slideCount != null && !hasPdfPageCount && !resource?.searchIndexStatus);
  if (isSlides) {
    const total = Number(resource?.slideCount ?? resource?.pageCount) || 0;
    const processed = normalizeProcessingStatus(resource?.processingStatus) === 'READY' ? total : Number(resource?.processedSlideCount) || 0;
    return { total, processed, searchable: total };
  }
  const pending = Number(resource?.pendingPageCount);
  const total = Number.isFinite(pending) && pending > 0
    ? pending
    : Number(resource?.pageCount ?? resource?.pdfPageCount) || 0;
  const rawIndexed = Number(resource?.indexedPageCount);
  const status = normalizeProcessingStatus(resource?.processingStatus);
  const processed = Number.isFinite(rawIndexed) && rawIndexed > 0
    ? Math.min(total || rawIndexed, rawIndexed)
    : (status === 'READY' ? total : 0);
  const rawSearchable = Number(resource?.searchablePageCount);
  const searchable = Number.isFinite(rawSearchable)
    ? Math.min(total || rawSearchable, rawSearchable)
    : (status === 'READY' ? total : 0);
  return { total, processed, searchable };
}

export function getResourceProcessingInfo(resource) {
  const status = normalizeProcessingStatus(resource?.processingStatus);
  const { total, processed, searchable } = getResourcePageCounts(resource);
  const error = resource?.processingError || '';
  const warning = resource?.processingWarning || '';
  let label = 'Uploading';
  let tone = 'processing';
  if (status === 'PROCESSING') label = 'Processing';
  else if (status === 'INDEXING') label = total > 0 ? `Indexing: ${processed}/${total} pages` : 'Indexing';
  else if (status === 'READY') {
    label = 'Ready';
    tone = warning ? 'warning' : 'success';
  } else if (status === 'FAILED') {
    label = 'Failed';
    tone = 'error';
  }
  const parts = [];
  if (status === 'FAILED') parts.push(error || 'PDF indexing failed. Retry processing to continue.');
  else if (status === 'READY') {
    parts.push(`Processed ${processed || total} of ${total || processed || 0} pages.`);
    parts.push(`Searchable text available on ${searchable} of ${total || searchable || 0} pages.`);
    if (warning) parts.push(warning);
  } else if (status === 'INDEXING' && total > 0) {
    parts.push(`Processed ${processed} of ${total} pages.`);
  } else if (error) {
    parts.push(error);
  }
  return { status, label, tone, total, processed, searchable, detail: parts.filter(Boolean).join(' '), warning, error };
}

export function getPublicationBlockReason(resource, { subject = 'PDF' } = {}) {
  if (!resource) return `${subject} was not found.`;
  const status = normalizeProcessingStatus(resource.processingStatus);
  const { total, processed } = getResourcePageCounts(resource);
  if (status === 'FAILED') return 'PDF indexing failed. Retry processing to continue.';
  if (status !== 'READY') {
    if (status === 'INDEXING' && total > 0) {
      return `Search indexing is still in progress: ${Math.min(processed, total)} of ${total} pages.`;
    }
    return `${subject} processing is still in progress. Wait for indexing to finish before publishing.`;
  }
  const searchStatus = String(resource.searchIndexStatus || '').toUpperCase();
  if (searchStatus && searchStatus !== 'READY') {
    if (searchStatus === 'FAILED') return 'PDF indexing failed. Retry processing to continue.';
    if (total > 0) return `Search indexing is still in progress: ${Math.min(processed, total)} of ${total} pages.`;
    return 'Search indexing is still in progress. Wait for indexing to finish before publishing.';
  }
  if (total < 1) return `${subject} has no indexed pages yet. Re-index the PDF before publishing.`;
  return null;
}

export function getPresentationPublicationBlockReason(presentation) {
  if (!presentation) return 'Presentation was not found.';
  const status = String(presentation.processingStatus || '').toUpperCase();
  if (status === 'FAILED') return 'Presentation processing failed. Retry processing to continue.';
  if (status !== 'READY') return 'Presentation processing is still in progress. Wait for rendering to finish before publishing.';
  if ((Number(presentation.slideCount) || 0) < 1) return 'Presentation has no rendered slides yet. Re-render it before publishing.';
  return null;
}
