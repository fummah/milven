import fs from 'node:fs';
import { extractPdfNavigation } from './pdfNavigation.js';
import { persistPdfNavigation } from './pdfNavigationStore.js';
import { autoMapPdfSections } from './pdfAcademicMapping.js';

export const REBUILD_PIPELINE_VERSION = 2;

export async function rebuildPdfNavigationForResource(prisma, {
  resourceType,
  resourceId,
  filePath,
  pageCount = 0,
  pdfVersion = null,
  courseId = null,
  volumeId = null,
  pageTexts = [],
  autoMap = true
}) {
  if (!resourceType || !resourceId || !filePath || !fs.existsSync(filePath)) {
    throw Object.assign(new Error('Original PDF file is missing from storage.'), {
      code: 'PDF_MISSING',
      status: 400
    });
  }
  const navigation = await extractPdfNavigation({ filePath, pageCount });
  const total = Number(navigation?.pageCount) || Number(pageCount) || 0;
  const result = await prisma.$transaction(async (tx) => {
    await persistPdfNavigation(tx, {
      resourceType,
      resourceId,
      pdfVersion,
      navigation
    });
    let mapped = { mappings: [], count: 0 };
    if (autoMap) {
      mapped = await autoMapPdfSections(tx, {
        resourceType,
        resourceId,
        courseId,
        volumeId,
        pageCount: total,
        navigation,
        pageTexts
      });
    }
    return { mapped };
  }, { timeout: 180_000, maxWait: 30_000 });

  return {
    pageCount: total,
    engine: navigation.engine,
    outlineCount: Array.isArray(navigation.outline) ? navigation.outline.length : 0,
    linkTocCount: Array.isArray(navigation.linkTocEntries) ? navigation.linkTocEntries.length : 0,
    tocCount: Array.isArray(navigation.tocEntries) ? navigation.tocEntries.length : 0,
    detectedHeadingCount: Array.isArray(navigation.detectedHeadings) ? navigation.detectedHeadings.length : 0,
    mappedCount: result.mapped.count,
    reviewCount: (result.mapped.mappings || []).filter(mapping => mapping.reviewRequired).length,
    skippedAutoMapForManual: Boolean(result.mapped.skippedForManualMappings)
  };
}
