import { getAccessibleCourseIds } from '../entitlements.js';

function unique(values) {
  return [...new Set((values || []).filter(Boolean).map(String))];
}

function normalizeText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function tokenOverlap(a, b) {
  const left = new Set(normalizeText(a).split(' ').filter(token => token.length > 2));
  const right = new Set(normalizeText(b).split(' ').filter(token => token.length > 2));
  if (!left.size || !right.size) return 0;
  let matches = 0;
  for (const token of left) if (right.has(token)) matches += 1;
  return matches / Math.min(left.size, right.size);
}

function exactSectionByMaps(page, maps) {
  if (!Number.isInteger(page)) return null;
  return (maps || []).find(map => page >= Number(map.pageStart) && page <= Number(map.pageEnd ?? map.pageStart));
}

async function resolveContext(prisma, { resourceType, resourceId, resource, page, section, sourcePageMaps, sourceMappings }) {
  const moduleIds = [];
  const topicIds = [];
  const conceptIds = [];
  const addMap = map => {
    if (!map) return;
    if (map.moduleId || map.module?.id) moduleIds.push(map.moduleId || map.module?.id);
    if (map.topicId || map.topic?.id) topicIds.push(map.topicId || map.topic?.id);
    if (map.conceptId || map.concept?.id) conceptIds.push(map.conceptId || map.concept?.id);
  };
  addMap(exactSectionByMaps(page, sourcePageMaps));
  if (prisma?.pdfSectionMapping?.findMany && Number.isInteger(page)) {
    const mappings = await prisma.pdfSectionMapping.findMany({
      where: { resourceType, resourceId, pageStart: { lte: page }, pageEnd: { gte: page } },
      orderBy: [{ source: 'asc' }, { pageStart: 'desc' }],
      take: 4
    }).catch(() => []);
    for (const mapping of mappings) addMap(mapping);
  }
  for (const mapping of sourceMappings || []) {
    const inPage = !Number.isInteger(page)
      || (page >= Number(mapping.pageStart) && page <= Number(mapping.pageEnd ?? mapping.pageStart));
    if (inPage) addMap(mapping);
  }
  if (resourceType === 'SUMMARY_SHEET' || resource.moduleId || resource.topicId || resource.topics || resource.concepts) {
    moduleIds.push(resource.moduleId);
    topicIds.push(resource.topicId);
    for (const topic of resource.topics || []) topicIds.push(topic.id || topic.topicId);
    for (const concept of resource.concepts || []) conceptIds.push(concept.id || concept.conceptId);
  }
  return {
    moduleIds: unique(moduleIds),
    topicIds: unique(topicIds),
    conceptIds: unique(conceptIds),
    courseId: resource.courseId || null,
    volumeId: resource.volumeId || null,
    sectionTitle: String(section || '').trim() || null
  };
}

function candidateAcademicIds(candidate) {
  const maps = [...(candidate.pageMaps || []), ...(candidate.sectionMappings || [])];
  return {
    moduleIds: unique([candidate.moduleId, ...(candidate.pageMapModuleIds || []), ...(candidate.moduleIds || []), ...maps.map(map => map.moduleId || map.module?.id)]),
    topicIds: unique([candidate.topicId, ...(candidate.topicIds || []), ...(candidate.pageMapTopicIds || []), ...(candidate.sectionTopicIds || []), ...maps.map(map => map.topicId || map.topic?.id)]),
    conceptIds: unique([...(candidate.conceptIds || []), ...(candidate.pageMapConceptIds || []), ...(candidate.sectionConceptIds || []), ...maps.map(map => map.conceptId || map.concept?.id)]),
    labels: maps.map(map => map.concept?.name || map.topic?.name || map.module?.name || map.title || '').filter(Boolean)
  };
}

function classifyCandidate(candidate, context) {
  const academic = candidateAcademicIds(candidate);
  const conceptHit = academic.conceptIds.some(id => context.conceptIds.includes(id));
  const topicHit = academic.topicIds.some(id => context.topicIds.includes(id));
  const moduleHit = academic.moduleIds.some(id => context.moduleIds.includes(id));
  const titleHit = Boolean(context.sectionTitle) && (
    tokenOverlap(candidate.title, context.sectionTitle) >= 0.6
    || academic.labels.some(label => tokenOverlap(label, context.sectionTitle) >= 0.6)
  );
  const sameVolume = Boolean(context.volumeId && candidate.volumeId === context.volumeId);
  if (!sameVolume && !conceptHit && !topicHit && !moduleHit && !titleHit) return null;

  const matchedModule = academic.moduleIds.find(id => context.moduleIds.includes(id))
    || (moduleHit ? academic.moduleIds.find(id => context.moduleIds.includes(id)) : null)
    || null;
  const moduleLabel = candidate.module?.name
    || (candidate.pageMaps || []).find(map => map.module?.name)?.module?.name
    || (candidate.sectionMappings || []).find(map => map.title)?.title
    || null;

  if (conceptHit || topicHit || moduleHit || titleHit) {
    const reason = conceptHit ? 'concept' : topicHit ? 'topic' : moduleHit ? 'module' : 'section title';
    return { matchType: 'exact', reason, matchedModuleId: matchedModule, group: moduleLabel || 'Exact academic match' };
  }
  const hasSectionContext = Boolean(context.sectionTitle || context.moduleIds.length || context.topicIds.length || context.conceptIds.length);
  if (hasSectionContext) {
    const partialTitle = context.sectionTitle && tokenOverlap(candidate.title, context.sectionTitle) >= 0.35;
    return {
      matchType: 'approximate',
      reason: partialTitle ? 'related title' : 'same volume',
      matchedModuleId: null,
      group: moduleLabel || 'Related volume resources'
    };
  }
  return {
    matchType: 'volume',
    reason: 'same volume',
    matchedModuleId: null,
    group: moduleLabel || 'Related volume resources'
  };
}

function mapForContext(candidate, context, { requireTitle = false } = {}) {
  const maps = [...(candidate.sectionMappings || []), ...(candidate.pageMaps || [])];
  if (context.sectionTitle) {
    const explicit = maps.find(map => {
      const label = map.concept?.name || map.topic?.name || map.module?.name || map.title || '';
      return label && tokenOverlap(label, context.sectionTitle) >= 0.5;
    });
    if (explicit) return { page: Number(explicit.pageStart) || 1, mapped: true };
  }
  if (requireTitle) return null;
  if (context.conceptIds.length) {
    const match = maps.find(map => context.conceptIds.includes(map.conceptId || map.concept?.id));
    if (match) return { page: Number(match.pageStart) || 1, mapped: true };
  }
  if (context.topicIds.length) {
    const match = maps.find(map => context.topicIds.includes(map.topicId || map.topic?.id));
    if (match) return { page: Number(match.pageStart) || 1, mapped: true };
  }
  if (context.moduleIds.length) {
    const match = maps.find(map => context.moduleIds.includes(map.moduleId || map.module?.id));
    if (match) return { page: Number(match.pageStart) || 1, mapped: true };
  }
  return null;
}

function candidateUrl(kind, id, { page, section, slide, q }) {
  const params = new URLSearchParams();
  if (kind === 'slide') {
    if (slide > 1) params.set('slide', String(slide));
  } else {
    if (page >= 1) params.set('page', String(page));
    if (section) params.set('section', String(section).slice(0, 180));
    if (q) params.set('q', String(q).replace(/^\s*\d+(?:\.\d+)*[\s.:)-]+/, '').slice(0, 120));
  }
  const query = params.toString();
  const base = kind === 'slide'
    ? `/learning/slides/${encodeURIComponent(id)}`
    : kind === 'formula'
      ? `/learning/formula-books/${encodeURIComponent(id)}`
      : kind === 'notes'
        ? `/learning/module-notes-pdf/${encodeURIComponent(id)}`
        : `/learning/summary-sheets/${encodeURIComponent(id)}`;
  return query ? `${base}?${query}` : base;
}

/**
 * Authorised, published related learning resources only. Hierarchical matching:
 * mapped concept/section > learning module > topic/content title > same
 * course+volume. Volume-level resources match on their existing volume
 * association even on a cover page with no module/section mapping.
 */
export async function loadRelatedLearning(prisma, user, {
  resourceType,
  resourceId,
  resource,
  page = null,
  section = null,
  sourcePageMaps = []
}) {
  if (!user || !resource?.courseId) return [];
  const allowedIds = await getAccessibleCourseIds(prisma, user);
  const courseId = resource.courseId;
  if (Array.isArray(allowedIds) && !allowedIds.includes(courseId)) return [];
  const resourceMappings = prisma?.pdfSectionMapping?.findMany
    ? await prisma.pdfSectionMapping.findMany({
        where: { resourceType, resourceId },
        select: { pageStart: true, pageEnd: true, moduleId: true, topicId: true, conceptId: true }
      }).catch(() => [])
    : [];
  const context = await resolveContext(prisma, {
    resourceType, resourceId, resource, page, section, sourcePageMaps, sourceMappings: resourceMappings
  });
  const volumeFilter = resource.volumeId ? { volumeId: resource.volumeId } : {};
  const pageMapsSelect = {
    select: {
      pageStart: true, pageEnd: true, moduleId: true, topicId: true, conceptId: true,
      module: { select: { id: true, name: true } },
      topic: { select: { id: true, name: true } },
      concept: { select: { id: true, name: true } }
    }
  };
  const publishedPdfWhere = {
    courseId,
    ...volumeFilter,
    publicationStatus: 'PUBLISHED',
    processingStatus: 'READY'
  };
  const [formulaBooks, moduleNotes, summarySheets, presentations] = await Promise.all([
    prisma.formulaBookPdf.findMany({
      where: publishedPdfWhere,
      select: { id: true, title: true, courseId: true, volumeId: true, pageMaps: pageMapsSelect },
      take: 40,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.moduleNotePdf.findMany({
      where: publishedPdfWhere,
      select: { id: true, title: true, courseId: true, volumeId: true, pageMaps: pageMapsSelect },
      take: 40,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.summarySheet.findMany({
      where: { courseId, ...volumeFilter, status: 'PUBLISHED', sourceType: 'UPLOADED_PDF', processingStatus: 'READY' },
      select: {
        id: true, title: true, courseId: true, volumeId: true, moduleId: true, topicId: true,
        module: { select: { id: true, name: true } },
        topicLinks: { select: { topicId: true } },
        conceptLinks: { select: { conceptId: true } }
      },
      take: 40,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.presentation.findMany({
      where: { courseId, ...volumeFilter, deletedAt: null, status: 'PUBLISHED', processingStatus: 'READY', slides: { some: {} } },
      select: {
        id: true, title: true, courseId: true, volumeId: true, moduleId: true,
        module: { select: { id: true, name: true } },
        topicLinks: { select: { topicId: true } },
        conceptLinks: { select: { conceptId: true } }
      },
      take: 40,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => [])
  ]);

  const candidates = [];
  for (const book of formulaBooks) {
    if (resourceType === 'FORMULA_BOOK' && book.id === resourceId) continue;
    candidates.push({
      kind: 'formula', resourceType: 'FORMULA_BOOK', id: book.id, title: book.title, volumeId: book.volumeId,
      pageMaps: book.pageMaps
    });
  }
  for (const book of moduleNotes) {
    if (resourceType === 'MODULE_NOTES' && book.id === resourceId) continue;
    candidates.push({
      kind: 'notes', resourceType: 'MODULE_NOTES', id: book.id, title: book.title, volumeId: book.volumeId,
      pageMaps: book.pageMaps
    });
  }
  for (const sheet of summarySheets) {
    if (resourceType === 'SUMMARY_SHEET' && sheet.id === resourceId) continue;
    candidates.push({
      kind: 'summary', resourceType: 'SUMMARY_SHEET', id: sheet.id, title: sheet.title, volumeId: sheet.volumeId,
      moduleId: sheet.moduleId, module: sheet.module, topicId: sheet.topicId,
      topicIds: (sheet.topicLinks || []).map(link => link.topicId),
      conceptIds: (sheet.conceptLinks || []).map(link => link.conceptId)
    });
  }
  for (const presentation of presentations) {
    if (resourceType === 'PRESENTATION' && presentation.id === resourceId) continue;
    candidates.push({
      kind: 'slide', resourceType: 'PRESENTATION', id: presentation.id, title: presentation.title,
      volumeId: presentation.volumeId, moduleId: presentation.moduleId, module: presentation.module,
      topicIds: (presentation.topicLinks || []).map(link => link.topicId),
      conceptIds: (presentation.conceptLinks || []).map(link => link.conceptId)
    });
  }

  if (candidates.length && prisma?.pdfSectionMapping?.findMany) {
    const ids = candidates.filter(candidate => candidate.kind !== 'slide').map(candidate => candidate.id);
    const mappings = ids.length
      ? await prisma.pdfSectionMapping.findMany({
          where: { resourceId: { in: ids } },
          select: {
            resourceId: true, pageStart: true, pageEnd: true, moduleId: true, topicId: true, conceptId: true,
            title: true
          }
        }).catch(() => [])
      : [];
    const byResource = new Map();
    for (const mapping of mappings) {
      if (!byResource.has(mapping.resourceId)) byResource.set(mapping.resourceId, []);
      byResource.get(mapping.resourceId).push(mapping);
    }
    for (const candidate of candidates) {
      if (candidate.kind === 'slide') continue;
      candidate.sectionMappings = byResource.get(candidate.id) || [];
    }
  }

  const scored = candidates.map(candidate => {
    const classification = classifyCandidate(candidate, context);
    if (!classification) return null;
    return { candidate, ...classification };
  }).filter(Boolean);

  scored.sort((a, b) => {
    const rank = { exact: 0, approximate: 1, volume: 2 };
    if (rank[a.matchType] !== rank[b.matchType]) return rank[a.matchType] - rank[b.matchType];
    if (a.matchType === 'exact' && b.matchType === 'exact') {
      const detail = reason => (reason === 'concept' ? 0 : reason === 'topic' ? 1 : reason === 'module' ? 2 : 3);
      if (detail(a.reason) !== detail(b.reason)) return detail(a.reason) - detail(b.reason);
    }
    if (a.matchType === 'volume' || a.matchType === 'approximate') {
      if (String(a.group).localeCompare(String(b.group)) !== 0) return String(a.group).localeCompare(String(b.group));
    }
    return String(a.candidate.title || '').localeCompare(String(b.candidate.title || ''));
  });

  const results = [];
  for (const item of scored.slice(0, 12)) {
    const { candidate } = item;
    let pageNumber = 1;
    let slide = null;
    let searchQuery = null;
    let targetSection = item.matchType === 'exact' ? (context.sectionTitle || null) : null;
    if (candidate.kind === 'slide') {
      slide = 1;
      if (context.sectionTitle) {
        const slideRow = await prisma.presentationSlide.findFirst({
          where: { presentationId: candidate.id, text: { contains: context.sectionTitle, mode: 'insensitive' } },
          orderBy: { slideNumber: 'asc' },
          select: { slideNumber: true }
        }).catch(() => null);
        if (slideRow?.slideNumber) slide = slideRow.slideNumber;
      }
    } else if (item.matchType === 'exact') {
      const mapped = mapForContext(candidate, context);
      if (mapped) pageNumber = mapped.page;
      else if (context.sectionTitle && candidate.kind !== 'summary') {
        // A matched section label that does not have a mapped page is never
        // presented as an exact page destination; search is populated instead.
        searchQuery = context.sectionTitle;
        targetSection = null;
      }
    } else {
      // Approximate/volume matches still navigate to a mapped page if the
      // candidate has a verified mapping for this context; otherwise page 1
      // and a search query to help find the topic.
      const mapped = mapForContext(candidate, context);
      if (mapped) pageNumber = mapped.page;
      if (!mapped && context.sectionTitle && candidate.kind !== 'summary') searchQuery = context.sectionTitle;
    }
    results.push({
      id: `${candidate.resourceType}:${candidate.id}`,
      resourceType: candidate.resourceType,
      title: candidate.title,
      matchType: item.matchType,
      reason: item.reason,
      group: item.group,
      page: candidate.kind === 'slide' ? undefined : pageNumber,
      slide: slide || undefined,
      section: targetSection || undefined,
      searchQuery: searchQuery || undefined,
      url: candidateUrl(candidate.kind, candidate.id, {
        page: pageNumber,
        slide: slide || 1,
        section: targetSection,
        q: searchQuery
      })
    });
  }
  return results;
}
