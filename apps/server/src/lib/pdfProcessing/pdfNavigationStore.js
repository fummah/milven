import { extractPdfNavigation } from './pdfNavigation.js';

export const PDF_RESOURCE_TYPES = Object.freeze({
  FORMULA_BOOK: 'FORMULA_BOOK',
  MODULE_NOTES: 'MODULE_NOTES',
  SUMMARY_SHEET: 'SUMMARY_SHEET'
});

export async function safeExtractPdfNavigation({ filePath, pageCount }) {
  try {
    const navigation = await extractPdfNavigation({ filePath, pageCount });
    return { ...navigation, error: null };
  } catch (err) {
    const message = String(err?.message || err || 'Navigation extraction failed.').slice(0, 1000);
    console.warn('[pdf-navigation] extraction failed:', message);
    return {
      engine: 'unavailable',
      error: message,
      pageCount: Number(pageCount) || 0,
      outline: [],
      destinations: [],
      tocEntries: [],
      detectedHeadings: [],
      pages: []
    };
  }
}

/**
 * Persist extracted navigation metadata inside an existing transaction client.
 * Re-indexing replaces navigation pages atomically while manual section
 * mappings are preserved unless explicitly edited by an administrator.
 */
export async function persistPdfNavigation(tx, { resourceType, resourceId, pdfVersion, navigation }) {
  if (!tx?.pdfNavigationDocument || !tx?.pdfNavigationPage) return;
  const pages = Array.isArray(navigation?.pages) ? navigation.pages : [];
  const outline = Array.isArray(navigation?.outline) ? navigation.outline : [];
  const metadata = {
    tocEntries: navigation?.tocEntries || [],
    detectedHeadings: navigation?.detectedHeadings || [],
    error: navigation?.error || null
  };
  const documentData = {
    pdfVersion: pdfVersion || null,
    pageCount: Number(navigation?.pageCount) || pages.length || 0,
    engine: navigation?.engine || 'unknown',
    outline,
    sections: null,
    detectedHeadings: navigation?.detectedHeadings || [],
    destinations: navigation?.destinations || [],
    metadata,
    extractedAt: new Date()
  };
  await tx.pdfNavigationDocument.upsert({
    where: { resourceType_resourceId: { resourceType, resourceId } },
    create: { resourceType, resourceId, ...documentData },
    update: documentData
  });
  await tx.pdfNavigationPage.deleteMany({ where: { resourceType, resourceId } });
  for (let index = 0; index < pages.length; index += 40) {
    const batch = pages.slice(index, index + 40);
    await tx.pdfNavigationPage.createMany({
      data: batch.map(page => ({
        resourceType,
        resourceId,
        pageNumber: page.pageNumber,
        width: page.width || 0,
        height: page.height || 0,
        rotation: page.rotation || 0,
        links: page.links || [],
        words: page.words || []
      }))
    });
  }
}

export async function hasPdfNavigation(prisma, resourceType, resourceId) {
  if (!prisma?.pdfNavigationDocument?.findUnique) return true;
  try {
    const row = await prisma.pdfNavigationDocument.findUnique({
      where: { resourceType_resourceId: { resourceType, resourceId } },
      select: { id: true }
    });
    return Boolean(row);
  } catch {
    return true;
  }
}

export async function loadPdfNavigation(prisma, resourceType, resourceId) {
  if (!prisma?.pdfNavigationDocument?.findUnique) return null;
  const document = await prisma.pdfNavigationDocument.findUnique({
    where: { resourceType_resourceId: { resourceType, resourceId } }
  });
  if (!document) return null;
  const pages = await prisma.pdfNavigationPage.findMany({
    where: { resourceType, resourceId },
    select: { pageNumber: true, width: true, height: true, rotation: true },
    orderBy: { pageNumber: 'asc' }
  });
  const mappings = await prisma.pdfSectionMapping.findMany({
    where: { resourceType, resourceId },
    orderBy: [{ pageStart: 'asc' }, { createdAt: 'asc' }]
  });
  return { document, pages, mappings };
}

function slugify(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

export function flattenOutline(nodes, depth = 0, acc = []) {
  for (const node of nodes || []) {
    if (!node || !node.title) continue;
    acc.push({
      id: node.id || `outline-${acc.length + 1}`,
      title: node.title,
      page: node.pageNumber || node.page || null,
      y: node.y ?? null,
      depth
    });
    flattenOutline(node.children || [], depth + 1, acc);
  }
  return acc;
}

export function buildSections({ document, mappings = [], pageMaps = [], fallbackSections = [] }) {
  const manual = (mappings || []).filter(map => map?.title && map.pageStart >= 1).map(map => ({
    id: `section-${map.id}`,
    title: map.title,
    pageStart: Number(map.pageStart),
    pageEnd: Number(map.pageEnd ?? map.pageStart),
    page: Number(map.pageStart),
    source: 'manual',
    moduleId: map.moduleId || null,
    topicId: map.topicId || null,
    conceptId: map.conceptId || null,
    manual: true
  }));
  if (manual.length) return manual.sort((a, b) => a.pageStart - b.pageStart);

  const academic = (pageMaps || [])
    .filter(map => map && Number.isInteger(Number(map.pageStart)))
    .map(map => ({
      id: `section-map-${map.id || `${map.pageStart}`}`,
      title: map.title || map.concept?.name || map.topic?.name || map.module?.name || `Pages ${map.pageStart}-${map.pageEnd || map.pageStart}`,
      pageStart: Number(map.pageStart),
      pageEnd: Number(map.pageEnd ?? map.pageStart),
      page: Number(map.pageStart),
      source: 'academic-mapping',
      moduleId: map.moduleId || map.module?.id || null,
      topicId: map.topicId || map.topic?.id || null,
      conceptId: map.conceptId || map.concept?.id || null
    }))
    .sort((a, b) => a.pageStart - b.pageStart);
  if (academic.length) return academic;

  const toc = (document?.metadata?.tocEntries || document?.sections || [])
    .filter(entry => entry && entry.title && Number.isInteger(Number(entry.pageNumber || entry.page)))
    .map((entry, index) => ({
      id: `section-toc-${index + 1}`,
      title: entry.title,
      pageStart: Number(entry.pageNumber || entry.page),
      pageEnd: Number(entry.pageNumber || entry.page),
      page: Number(entry.pageNumber || entry.page),
      source: 'extracted-toc'
    }))
    .sort((a, b) => a.pageStart - b.pageStart);
  if (toc.length) return toc;

  const headings = (document?.detectedHeadings || [])
    .filter(entry => entry && entry.title && Number.isInteger(Number(entry.pageNumber)))
    .map((entry, index) => ({
      id: `section-heading-${slugify(entry.title) || index + 1}`,
      title: entry.title,
      pageStart: Number(entry.pageNumber),
      pageEnd: Number(entry.pageNumber),
      page: Number(entry.pageNumber),
      y: entry.y ?? null,
      source: 'detected-heading'
    }));
  if (headings.length) return headings;
  if (fallbackSections.length) return fallbackSections;
  const outlineFlat = flattenOutline(document?.outline || []);
  return outlineFlat
    .filter(item => item.page)
    .map(item => ({
      id: item.id,
      title: item.title,
      pageStart: item.page,
      pageEnd: item.page,
      page: item.page,
      y: item.y,
      source: 'outline'
    }));
}

export async function deletePdfNavigation(prisma, resourceType, resourceId) {
  if (!prisma || !resourceType || !resourceId) return;
  await Promise.all([
    prisma.pdfNavigationDocument?.deleteMany?.({ where: { resourceType, resourceId } }),
    prisma.pdfNavigationPage?.deleteMany?.({ where: { resourceType, resourceId } }),
    prisma.pdfSectionMapping?.deleteMany?.({ where: { resourceType, resourceId } })
  ].filter(Boolean)).catch(() => {});
}
