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

async function resolveContext(prisma, { resourceType, resourceId, resource, page, section, sourcePageMaps }) {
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
  if (resourceType === 'SUMMARY_SHEET') {
    moduleIds.push(resource.moduleId);
    topicIds.push(resource.topicId);
    for (const topic of resource.topics || []) topicIds.push(topic.id || topic.topicId);
    for (const concept of resource.concepts || []) conceptIds.push(concept.id || concept.conceptId);
  }
  if (!moduleIds.length) moduleIds.push(resource.moduleId);
  if (!topicIds.length) topicIds.push(resource.topicId);

  if (prisma?.pdfSectionMapping?.findMany && Number.isInteger(page)) {
    const mappings = await prisma.pdfSectionMapping.findMany({
      where: { resourceType, resourceId, pageStart: { lte: page }, pageEnd: { gte: page } },
      orderBy: { pageStart: 'desc' },
      take: 2
    }).catch(() => []);
    for (const mapping of mappings) addMap(mapping);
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

function mapMatches(exact) {
  return Boolean(exact);
}

function classifyCandidate(candidate, context) {
  const moduleIds = unique([candidate.moduleId, ...(candidate.pageMapModuleIds || [])]);
  const topicIds = unique([candidate.topicId, ...(candidate.topicIds || []), ...(candidate.pageMapTopicIds || [])]);
  const conceptIds = unique([...(candidate.conceptIds || []), ...(candidate.pageMapConceptIds || [])]);
  const moduleHit = moduleIds.some(id => context.moduleIds.includes(id));
  const topicHit = topicIds.some(id => context.topicIds.includes(id));
  const conceptHit = conceptIds.some(id => context.conceptIds.includes(id));
  const titleHit = context.sectionTitle && tokenOverlap(candidate.title, context.sectionTitle) >= 0.6;
  if (conceptHit || topicHit || moduleHit || titleHit) {
    const reason = conceptHit ? 'concept' : topicHit ? 'topic' : moduleHit ? 'module' : 'section title';
    return { matchType: 'exact', reason, matchedModuleId: moduleIds.find(id => context.moduleIds.includes(id)) || null };
  }
  if (context.volumeId && candidate.volumeId === context.volumeId) {
    return { matchType: 'approximate', reason: 'same volume', matchedModuleId: null };
  }
  return null;
}

function pageForCandidate(candidate, context, kind) {
  if (context.sectionTitle) {
    const match = (candidate.pageMaps || []).find(map => {
      const label = map.concept?.name || map.topic?.name || map.module?.name || '';
      return label && tokenOverlap(label, context.sectionTitle) >= 0.5;
    });
    if (match) return Number(match.pageStart) || 1;
  }
  if (context.moduleIds.length) {
    const match = (candidate.pageMaps || []).find(map => context.moduleIds.includes(map.moduleId || map.module?.id));
    if (match) return Number(match.pageStart) || 1;
  }
  if (context.topicIds.length) {
    const match = (candidate.pageMaps || []).find(map => context.topicIds.includes(map.topicId || map.topic?.id));
    if (match) return Number(match.pageStart) || 1;
  }
  return kind === 'slide' ? 1 : 1;
}

function candidateUrl(kind, id, { page, section, slide }) {
  const params = new URLSearchParams();
  if (kind === 'slide') {
    if (slide > 1) params.set('slide', String(slide));
  } else {
    if (page >= 1) params.set('page', String(page));
    if (section) params.set('section', String(section).slice(0, 180));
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
 * Authorised, published related learning resources only. Exact academic/section
 * matches are ranked first; same-volume resources are labelled approximate and
 * the current document is always excluded.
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
  const context = await resolveContext(prisma, { resourceType, resourceId, resource, page, section, sourcePageMaps });
  if (!context.moduleIds.length && !context.topicIds.length && !context.conceptIds.length && !context.sectionTitle) {
    // Still offer same-volume related resources as approximate matches, but
    // keep queries bounded to the same course.
  }
  const pageMapsSelect = {
    where: resource.volumeId ? { module: { volumeId: resource.volumeId } } : undefined,
    select: {
      pageStart: true,
      pageEnd: true,
      moduleId: true,
      topicId: true,
      conceptId: true,
      module: { select: { id: true, name: true } },
      topic: { select: { id: true, name: true } },
      concept: { select: { id: true, name: true } }
    }
  };
  const publishedPdfWhere = {
    courseId,
    publicationStatus: 'PUBLISHED',
    processingStatus: 'READY'
  };
  const [formulaBooks, moduleNotes, summarySheets, presentations] = await Promise.all([
    prisma.formulaBookPdf.findMany({
      where: publishedPdfWhere,
      select: { id: true, title: true, courseId: true, volumeId: true, pageMaps: pageMapsSelect },
      take: 12,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.moduleNotePdf.findMany({
      where: publishedPdfWhere,
      select: { id: true, title: true, courseId: true, volumeId: true, pageMaps: pageMapsSelect },
      take: 12,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.summarySheet.findMany({
      where: { courseId, status: 'PUBLISHED', sourceType: 'UPLOADED_PDF', processingStatus: 'READY' },
      select: {
        id: true, title: true, courseId: true, volumeId: true, moduleId: true, topicId: true,
        topicLinks: { select: { topicId: true } },
        conceptLinks: { select: { conceptId: true } }
      },
      take: 12,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => []),
    prisma.presentation.findMany({
      where: { courseId, deletedAt: null, status: 'PUBLISHED', processingStatus: 'READY', slides: { some: {} } },
      select: {
        id: true, title: true, courseId: true, volumeId: true, moduleId: true,
        topicLinks: { select: { topicId: true } },
        conceptLinks: { select: { conceptId: true } }
      },
      take: 12,
      orderBy: { updatedAt: 'desc' }
    }).catch(() => [])
  ]);

  const candidates = [];
  for (const book of formulaBooks) {
    if (resourceType === 'FORMULA_BOOK' && book.id === resourceId) continue;
    candidates.push({
      kind: 'formula', resourceType: 'FORMULA_BOOK', id: book.id, title: book.title, volumeId: book.volumeId,
      pageMaps: book.pageMaps, pageMapModuleIds: (book.pageMaps || []).map(map => map.moduleId || map.module?.id),
      pageMapTopicIds: (book.pageMaps || []).map(map => map.topicId || map.topic?.id),
      pageMapConceptIds: (book.pageMaps || []).map(map => map.conceptId || map.concept?.id)
    });
  }
  for (const book of moduleNotes) {
    if (resourceType === 'MODULE_NOTES' && book.id === resourceId) continue;
    candidates.push({
      kind: 'notes', resourceType: 'MODULE_NOTES', id: book.id, title: book.title, volumeId: book.volumeId,
      pageMaps: book.pageMaps, pageMapModuleIds: (book.pageMaps || []).map(map => map.moduleId || map.module?.id),
      pageMapTopicIds: (book.pageMaps || []).map(map => map.topicId || map.topic?.id),
      pageMapConceptIds: (book.pageMaps || []).map(map => map.conceptId || map.concept?.id)
    });
  }
  for (const sheet of summarySheets) {
    if (resourceType === 'SUMMARY_SHEET' && sheet.id === resourceId) continue;
    candidates.push({
      kind: 'summary', resourceType: 'SUMMARY_SHEET', id: sheet.id, title: sheet.title, volumeId: sheet.volumeId,
      moduleId: sheet.moduleId, topicId: sheet.topicId,
      topicIds: (sheet.topicLinks || []).map(link => link.topicId),
      conceptIds: (sheet.conceptLinks || []).map(link => link.conceptId)
    });
  }
  for (const presentation of presentations) {
    candidates.push({
      kind: 'slide', resourceType: 'PRESENTATION', id: presentation.id, title: presentation.title, volumeId: presentation.volumeId,
      moduleId: presentation.moduleId,
      topicIds: (presentation.topicLinks || []).map(link => link.topicId),
      conceptIds: (presentation.conceptLinks || []).map(link => link.conceptId)
    });
  }

  const scored = candidates.map(candidate => {
    const classification = classifyCandidate(candidate, context);
    if (!classification) return null;
    return { candidate, ...classification };
  }).filter(Boolean);

  scored.sort((a, b) => {
    const rank = { exact: 0, approximate: 1 };
    if (rank[a.matchType] !== rank[b.matchType]) return rank[a.matchType] - rank[b.matchType];
    const aSameModule = a.matchedModuleId && context.moduleIds.includes(a.matchedModuleId) ? 0 : 1;
    const bSameModule = b.matchedModuleId && context.moduleIds.includes(b.matchedModuleId) ? 0 : 1;
    if (aSameModule !== bSameModule) return aSameModule - bSameModule;
    return String(a.candidate.title || '').localeCompare(String(b.candidate.title || ''));
  });

  const results = [];
  for (const item of scored.slice(0, 8)) {
    const { candidate } = item;
    let pageNumber = 1;
    let slide = null;
    if (candidate.kind === 'slide') {
      slide = 1;
      if (context.sectionTitle || context.topicIds.length || context.conceptIds.length || context.moduleIds.length) {
        const slideRow = await prisma.presentationSlide.findFirst({
          where: {
            presentationId: candidate.id,
            OR: [
              ...(context.sectionTitle ? [{ text: { contains: context.sectionTitle, mode: 'insensitive' } }] : []),
              ...(context.moduleIds.length || context.topicIds.length || context.conceptIds.length
                ? [{ presentation: { id: candidate.id } }]
                : [])
            ].slice(0, 3)
          },
          orderBy: { slideNumber: 'asc' },
          select: { slideNumber: true }
        }).catch(() => null);
        if (slideRow?.slideNumber) slide = slideRow.slideNumber;
      }
    } else {
      pageNumber = pageForCandidate(candidate, context, candidate.kind);
      if (item.matchType === 'exact' && context.sectionTitle && candidate.kind !== 'summary') {
        const explicit = (candidate.pageMaps || []).find(map => {
          const label = map.concept?.name || map.topic?.name || map.module?.name || '';
          return label && tokenOverlap(label, context.sectionTitle) >= 0.6;
        });
        if (explicit) pageNumber = Number(explicit.pageStart) || pageNumber;
      }
    }
    results.push({
      id: `${candidate.resourceType}:${candidate.id}`,
      resourceType: candidate.resourceType,
      title: candidate.title,
      matchType: item.matchType,
      reason: item.reason,
      page: candidate.kind === 'slide' ? undefined : pageNumber,
      slide: slide || undefined,
      url: candidateUrl(candidate.kind, candidate.id, {
        page: pageNumber,
        slide: slide || 1,
        section: item.matchType === 'exact' ? (context.sectionTitle || null) : null
      })
    });
  }
  return results;
}
