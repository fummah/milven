import { loadPdfNavigation, buildSections, PDF_RESOURCE_TYPES } from '../pdfProcessing/pdfNavigationStore.js';
import { autoMapPdfSections } from '../pdfProcessing/pdfAcademicMapping.js';
import { loadRelatedLearning } from './related.js';
import { sanitizeExternalUrl } from '../pdfProcessing/pdfNavigation.js';
import { rebuildPdfNavigationForResource } from '../pdfProcessing/pdfRebuild.js';
import fs from 'node:fs';

function errorResponse(res, err, fallback) {
  const status = Number(err?.status) || 500;
  if (status >= 500) console.error('[smart-reader]', err?.message || err);
  return res.status(status).json({ error: err?.publicMessage || err?.message || fallback });
}

function guardedRoute(message, handler) {
  return async (req, res) => {
    try {
      return await handler(req, res);
    } catch (err) {
      return errorResponse(res, err, message);
    }
  };
}

function sanitizeLinks(links) {
  if (!Array.isArray(links)) return [];
  return links.map(link => {
    if (!link || !link.rect) return null;
    if (link.type === 'external') {
      const url = sanitizeExternalUrl(link.url);
      if (!url) return null;
      return { type: 'external', url, rect: link.rect };
    }
    if (link.type === 'internal' && Number.isInteger(link.pageNumber) && link.pageNumber >= 1) {
      return { type: 'internal', pageNumber: link.pageNumber, y: Number.isFinite(link.y) ? link.y : null, rect: link.rect };
    }
    return null;
  }).filter(Boolean);
}

function buildContents({ outline, document, mappings = [], pageMaps = [], sections = [] }) {
  const manualMappings = (mappings || []).filter(map => map.source === 'MANUAL' || !map.source);
  if (manualMappings.length) {
    return manualMappings
      .slice()
      .sort((a, b) => Number(a.pageStart) - Number(b.pageStart))
      .map(map => ({
        id: map.id || `manual-${map.pageStart}`,
        title: map.title,
        pageNumber: Number(map.pageStart),
        y: null,
        children: []
      }));
  }
  if (Array.isArray(outline) && outline.length) return outline;
  const metadata = document?.metadata && typeof document.metadata === 'object' ? document.metadata : {};
  const linkToc = Array.isArray(metadata.linkTocEntries) ? metadata.linkTocEntries : [];
  const printedToc = Array.isArray(metadata.tocEntries) ? metadata.tocEntries : [];
  const toc = linkToc.length >= 3 ? linkToc : printedToc;
  if (toc.length) {
    return toc.filter(entry => entry?.title && Number(entry.pageNumber) >= 1).map((entry, index) => ({
      id: `toc-${index + 1}`,
      title: entry.title,
      pageNumber: Number(entry.pageNumber),
      y: entry.y ?? null,
      children: []
    }));
  }
  const detected = metadata.detectedHeadings?.length ? metadata.detectedHeadings : document?.detectedHeadings;
  if (Array.isArray(detected) && detected.length) {
    const roots = [];
    const stack = [];
    detected.forEach((entry, index) => {
      if (!entry?.title || !Number(entry.pageNumber)) return;
      const node = {
        id: `heading-${index + 1}`,
        title: entry.title,
        pageNumber: Number(entry.pageNumber),
        y: entry.y ?? null,
        level: Number(entry.level) || 0,
        children: []
      };
      while (stack.length && (stack[stack.length - 1].level || 0) >= node.level) stack.pop();
      if (stack.length) stack[stack.length - 1].children.push(node);
      else roots.push(node);
      stack.push(node);
    });
    if (roots.length) return roots;
  }
  const autoMappings = (mappings || []).filter(map => map.source && map.source !== 'MANUAL');
  const academic = [...autoMappings, ...(pageMaps || [])].filter(map => map && Number(map.pageStart) >= 1);
  if (academic.length) {
    return academic
      .slice()
      .sort((a, b) => Number(a.pageStart) - Number(b.pageStart))
      .map((map, index) => ({
        id: map.id || `map-${index + 1}`,
        title: map.title || map.concept?.name || map.topic?.name || map.module?.name || `Pages ${map.pageStart}`,
        pageNumber: Number(map.pageStart),
        y: null,
        children: []
      }));
  }
  return (sections || []).map(section => ({
    id: section.id,
    title: section.title,
    pageNumber: Number(section.page || section.pageStart),
    y: section.y ?? null,
    children: []
  }));
}

export function buildNavigationPayload({ document, pages, mappings, resourceType, resourceId, pageMaps = [], pageCount = 0 }) {
  const total = Number(document?.pageCount) || Number(pageCount) || 0;
  const geometryByPage = new Map((pages || []).map(page => [Number(page.pageNumber), page]));
  const pageGeometry = [];
  for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
    const geometry = geometryByPage.get(pageNumber);
    pageGeometry.push({
      pageNumber,
      width: geometry?.width || 0,
      height: geometry?.height || 0,
      rotation: geometry?.rotation || 0
    });
  }
  const sections = buildSections({ document, mappings, pageMaps });
  const outline = Array.isArray(document?.outline) ? document.outline : [];
  const metadata = document?.metadata && typeof document.metadata === 'object' ? document.metadata : {};
  const contents = buildContents({ outline, document, mappings, pageMaps, sections });
  return {
    resourceType,
    resourceId,
    pageCount: total,
    engine: document?.engine || null,
    hasMetadata: Boolean(document && document.engine && document.engine !== 'unavailable'),
    navigationError: metadata.error || null,
    outline,
    contents,
    sections,
    pages: pageGeometry,
    tocEntries: metadata.tocEntries || [],
    detectedHeadings: document?.detectedHeadings || metadata.detectedHeadings || [],
    destinations: document?.destinations || [],
    autoMappings: (mappings || []).filter(map => map.source && map.source !== 'MANUAL').map(map => ({
      id: map.id,
      pageStart: map.pageStart,
      pageEnd: map.pageEnd,
      title: map.title,
      moduleId: map.moduleId || null,
      topicId: map.topicId || null,
      conceptId: map.conceptId || null,
      confidence: map.confidence ?? null,
      provenance: map.provenance || null,
      reviewRequired: Boolean(map.reviewRequired)
    })),
    manualMappings: (mappings || []).filter(map => !map.source || map.source === 'MANUAL').map(map => ({
      id: map.id,
      pageStart: map.pageStart,
      pageEnd: map.pageEnd,
      title: map.title,
      moduleId: map.moduleId || null,
      topicId: map.topicId || null,
      conceptId: map.conceptId || null,
      confidence: map.confidence ?? null,
      provenance: map.provenance || 'manual',
      reviewRequired: Boolean(map.reviewRequired)
    }))
  };
}

export function createReaderRouteHandlers({
  prisma,
  resourceType,
  resolveResource,
  getPageMaps = async () => [],
  getPageTexts = async () => [],
  resolveStoragePath = () => null,
  pageCountOf = record => Number(record?.pageCount ?? record?.pdfPageCount) || 0,
  notFoundMessage = 'Document not found.',
  forbiddenMessage = 'You do not have access to this document.'
}) {
  async function resolveAuthorized(req) {
    const resolved = await resolveResource(req);
    if (!resolved?.resource) {
      throw Object.assign(new Error(notFoundMessage), { status: 404, publicMessage: notFoundMessage });
    }
    if (!resolved.allowed) {
      throw Object.assign(new Error(forbiddenMessage), { status: 403, publicMessage: forbiddenMessage });
    }
    return resolved.resource;
  }

  const navigation = guardedRoute('Could not load document navigation.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const pageMaps = await getPageMaps(resource, req);
    const loaded = await loadPdfNavigation(prisma, resourceType, resource.id);
    const payload = buildNavigationPayload({
      document: loaded?.document || null,
      pages: loaded?.pages || [],
      mappings: loaded?.mappings || [],
      resourceType,
      resourceId: resource.id,
      pageMaps,
      pageCount: pageCountOf(resource)
    });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ navigation: payload });
  });

  const pageMetadata = guardedRoute('Could not load page links.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const total = pageCountOf(resource);
    const pageNumber = Number(req.params.page);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || (total && pageNumber > total)) {
      return res.status(400).json({ error: 'Invalid page number.' });
    }
    let page = null;
    if (prisma?.pdfNavigationPage?.findUnique) {
      page = await prisma.pdfNavigationPage.findUnique({
        where: { resourceType_resourceId_pageNumber: { resourceType, resourceId: resource.id, pageNumber } },
        select: { pageNumber: true, width: true, height: true, rotation: true, links: true }
      }).catch(() => null);
    }
    return res.json({
      page: {
        pageNumber,
        width: page?.width || 0,
        height: page?.height || 0,
        rotation: page?.rotation || 0,
        links: sanitizeLinks(page?.links || [])
      }
    });
  });

  const related = guardedRoute('Could not load related learning.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const pageNumber = Number(req.query.page);
    const pageMaps = await getPageMaps(resource, req);
    const items = await loadRelatedLearning(prisma, req.user, {
      resourceType,
      resourceId: resource.id,
      resource,
      page: Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber : null,
      section: typeof req.query.section === 'string' ? req.query.section : null,
      sourcePageMaps: pageMaps
    });
    return res.json({ related: items });
  });

  const getSectionMappings = guardedRoute('Could not load section mappings.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const mappings = await prisma.pdfSectionMapping.findMany({
      where: { resourceType, resourceId: resource.id },
      orderBy: [{ pageStart: 'asc' }, { createdAt: 'asc' }]
    });
    const modules = resource.volumeId
      ? await prisma.module.findMany({
          where: { volumeId: resource.volumeId },
          orderBy: [{ order: 'asc' }, { name: 'asc' }],
          select: { id: true, name: true, topics: { select: { id: true, name: true } } }
        }).catch(() => [])
      : [];
    return res.json({ mappings, modules });
  });

  const putSectionMappings = guardedRoute('Could not save section mappings.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const total = pageCountOf(resource);
    const rawMappings = Array.isArray(req.body?.mappings) ? req.body.mappings : null;
    if (!rawMappings) return res.status(400).json({ error: 'mappings must be an array.' });
    if (rawMappings.length > 500) return res.status(400).json({ error: 'Too many section mappings.' });
    const normalized = [];
    for (const raw of rawMappings) {
      const pageStart = Number(raw?.pageStart);
      const pageEnd = Number(raw?.pageEnd ?? raw?.pageStart);
      const title = String(raw?.title || '').trim().slice(0, 200);
      if (!title) return res.status(400).json({ error: 'Each section mapping needs a title.' });
      if (!Number.isInteger(pageStart) || !Number.isInteger(pageEnd) || pageStart < 1 || pageEnd < pageStart || (total && pageEnd > total)) {
        return res.status(400).json({ error: `Invalid page range for "${title}".` });
      }
      const moduleId = raw?.moduleId ? String(raw.moduleId) : null;
      const topicId = raw?.topicId ? String(raw.topicId) : null;
      const conceptId = raw?.conceptId ? String(raw.conceptId) : null;
      if (moduleId) {
        const moduleRecord = await prisma.module.findUnique({ where: { id: moduleId }, select: { id: true, volumeId: true, courseId: true } });
        if (!moduleRecord || (resource.volumeId && moduleRecord.volumeId !== resource.volumeId) || (resource.courseId && moduleRecord.courseId && moduleRecord.courseId !== resource.courseId)) {
          return res.status(400).json({ error: `Module for "${title}" does not belong to this document's volume.` });
        }
      }
      if (topicId) {
        const topic = await prisma.topic.findUnique({ where: { id: topicId }, select: { id: true, module: { select: { volumeId: true, courseId: true } } } });
        if (!topic || (resource.volumeId && topic.module?.volumeId !== resource.volumeId)) {
          return res.status(400).json({ error: `Topic for "${title}" does not belong to this document's volume.` });
        }
      }
      if (conceptId) {
        const concept = await prisma.concept.findUnique({ where: { id: conceptId }, select: { id: true, topic: { select: { module: { select: { volumeId: true } } } } } });
        if (!concept || (resource.volumeId && concept.topic?.module?.volumeId !== resource.volumeId)) {
          return res.status(400).json({ error: `Concept for "${title}" does not belong to this document's volume.` });
        }
      }
      normalized.push({ resourceType, resourceId: resource.id, pageStart, pageEnd, title, moduleId, topicId, conceptId, source: 'MANUAL' });
    }
    await prisma.$transaction([
      prisma.pdfSectionMapping.deleteMany({ where: { resourceType, resourceId: resource.id } }),
      ...(normalized.length ? [prisma.pdfSectionMapping.createMany({ data: normalized })] : [])
    ]);
    const mappings = await prisma.pdfSectionMapping.findMany({
      where: { resourceType, resourceId: resource.id },
      orderBy: [{ pageStart: 'asc' }, { createdAt: 'asc' }]
    });
    return res.json({ ok: true, mappings });
  });

  const rebuildNavigation = guardedRoute('Could not rebuild document contents.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const storageKey = resource.storageKey || resource.pdfStorageKey || null;
    let filePath = null;
    try {
      if (!storageKey) throw Object.assign(new Error('Original PDF file is missing from storage.'), { status: 400, code: 'PDF_MISSING' });
      filePath = resolveStoragePath(resource);
      if (!filePath || !fs.existsSync(filePath)) {
        throw Object.assign(new Error('Original PDF file is missing from storage. Upload a replacement PDF before rebuilding contents.'), { status: 400, code: 'PDF_MISSING' });
      }
    } catch (err) {
      if (err?.code === 'PDF_MISSING') return res.status(400).json({ error: err.message });
      return res.status(400).json({ error: 'Original PDF storage path is invalid.' });
    }
    try {
      const pageTexts = await getPageTexts(resource);
      const result = await rebuildPdfNavigationForResource(prisma, {
        resourceType,
        resourceId: resource.id,
        filePath,
        pageCount: pageCountOf(resource),
        pdfVersion: resource.pdfVersion || null,
        courseId: resource.courseId || null,
        volumeId: resource.volumeId || null,
        pageTexts,
        autoMap: true
      });
      return res.json({
        ok: true,
        message: `Contents rebuilt: ${result.outlineCount} bookmarks, ${result.linkTocCount + result.tocCount} TOC entries, ${result.detectedHeadingCount} detected headings, ${result.mappedCount} auto-mapped section(s).`,
        result
      });
    } catch (err) {
      console.error('[smart-reader.rebuild]', resourceType, resource.id, err?.message || err);
      return res.status(422).json({ error: err?.message || 'Could not rebuild contents from the original PDF.' });
    }
  });

  const autoMapSections = guardedRoute('Could not auto-map learning modules.', async (req, res) => {
    const resource = await resolveAuthorized(req);
    const loaded = await loadPdfNavigation(prisma, resourceType, resource.id);
    const pageTexts = await getPageTexts(resource);
    const mapped = await prisma.$transaction(async (tx) => autoMapPdfSections(tx, {
      resourceType,
      resourceId: resource.id,
      courseId: resource.courseId || null,
      volumeId: resource.volumeId || null,
      pageCount: pageCountOf(resource),
      document: loaded?.document || null,
      navigation: loaded?.document || null,
      pageTexts
    }), { timeout: 60_000 });
    const reviewCount = (mapped.mappings || []).filter(mapping => mapping.reviewRequired).length;
    return res.json({
      ok: true,
      message: mapped.skippedForManualMappings
        ? 'Manual mappings already exist and were preserved.'
        : `Matched ${mapped.count} academic section(s)${reviewCount ? `; ${reviewCount} marked for review` : ''}.`,
      result: { mappedCount: mapped.count, reviewCount, skippedForManualMappings: Boolean(mapped.skippedForManualMappings) }
    });
  });

  return { navigation, pageMetadata, related, getSectionMappings, putSectionMappings, rebuildNavigation, autoMapSections };
}

export { PDF_RESOURCE_TYPES };
