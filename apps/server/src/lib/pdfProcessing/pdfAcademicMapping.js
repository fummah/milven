const REVIEW_THRESHOLD = 0.8;

export function normalizeAcademicName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\s*(?:module|topic|chapter|section|reading|part)\s*\d+[\s.:)-]*/i, '')
    .replace(/^\s*\d+(?:\.\d+)*[\s.:)-]+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantTokens(value) {
  return normalizeAcademicName(value).split(' ').filter(token => token.length > 2);
}

function tokenOverlapScore(left, right) {
  const a = new Set(significantTokens(left));
  const b = new Set(significantTokens(right));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

function scoreNameMatch(heading, targetName) {
  const h = normalizeAcademicName(heading);
  const t = normalizeAcademicName(targetName);
  if (!h || !t) return null;
  if (h === t) return { confidence: 0.98, provenance: 'heading-exact' };
  const shorter = h.length <= t.length ? h : t;
  const longer = h.length <= t.length ? t : h;
  if (shorter.length >= 5 && longer.includes(shorter)) {
    const ratio = shorter.length / longer.length;
    if (ratio >= 0.55) {
      return { confidence: Math.min(0.94, 0.78 + ratio * 0.16), provenance: 'heading-contains' };
    }
  }
  const overlap = tokenOverlapScore(h, t);
  if (overlap >= 0.78 && significantTokens(t).length >= 2) {
    return { confidence: 0.76 + overlap * 0.12, provenance: 'heading-similar' };
  }
  return null;
}

function stripRepeatedHeaderFooterText(text) {
  return String(text || '')
    .split(/\n+/)
    .map(line => line.trim())
    .filter(line => line && !/^(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findPageTextMatch(pageTexts, targetName) {
  const wanted = normalizeAcademicName(targetName);
  if (wanted.length < 7) return null;
  const phrase = wanted.replace(/\s+/g, ' ');
  for (const page of pageTexts) {
    const normalized = normalizeAcademicName(stripRepeatedHeaderFooterText(page.text));
    if (normalized.includes(phrase)) {
      const occurrences = normalized.split(phrase).length - 1;
      if (occurrences >= 1 && normalized.length > phrase.length * 1.5) {
        return { pageNumber: Number(page.pageNumber), occurrences };
      }
    }
  }
  return null;
}

function buildTargets(modules) {
  const targets = [];
  for (const module of modules || []) {
    if (!module?.id || !module?.name) continue;
    targets.push({ kind: 'module', name: module.name, moduleId: module.id, topicId: null, conceptId: null });
    for (const topic of module.topics || []) {
      if (!topic?.id || !topic?.name) continue;
      targets.push({ kind: 'topic', name: topic.name, moduleId: module.id, topicId: topic.id, conceptId: null });
      for (const concept of topic.concepts || []) {
        if (!concept?.id || !concept?.name) continue;
        targets.push({ kind: 'concept', name: concept.name, moduleId: module.id, topicId: topic.id, conceptId: concept.id });
      }
    }
  }
  return targets;
}

function collectHeadingCandidates(document, navigation) {
  const metadata = document?.metadata && typeof document.metadata === 'object' ? document.metadata : {};
  const sourceEntries = [
    ...(Array.isArray(navigation?.linkTocEntries) ? navigation.linkTocEntries : []),
    ...(Array.isArray(metadata.linkTocEntries) ? metadata.linkTocEntries : []),
    ...(Array.isArray(navigation?.tocEntries) ? navigation.tocEntries : []),
    ...(Array.isArray(metadata.tocEntries) ? metadata.tocEntries : []),
    ...(Array.isArray(navigation?.detectedHeadings) ? navigation.detectedHeadings : []),
    ...(Array.isArray(document?.detectedHeadings) ? document.detectedHeadings : []),
    ...(Array.isArray(metadata.detectedHeadings) ? metadata.detectedHeadings : [])
  ];
  const seen = new Set();
  const candidates = [];
  for (const entry of sourceEntries) {
    if (!entry?.title || !Number.isInteger(Number(entry.pageNumber))) continue;
    const key = `${Number(entry.pageNumber)}|${normalizeAcademicName(entry.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({
      title: String(entry.title).trim(),
      pageNumber: Number(entry.pageNumber),
      y: entry.y ?? null
    });
  }
  return candidates;
}

/**
 * Derives non-destructive automatic academic section mappings by matching
 * extracted headings and indexed page text against the real Learning Modules,
 * Topics and Concepts already stored for the resource's volume. Existing manual
 * mappings are always preserved and take precedence.
 */
export async function autoMapSectionCandidates(client, {
  resourceType,
  resourceId,
  volumeId,
  courseId,
  pageCount,
  headings = [],
  pageTexts = []
}) {
  if (!client?.module?.findMany || !volumeId || !pageCount) return { mappings: [], count: 0 };
  const manualCount = await client.pdfSectionMapping?.count?.({
    where: { resourceType, resourceId, source: 'MANUAL' }
  }).catch(() => 0);
  if (manualCount > 0) return { mappings: [], count: 0, skippedForManualMappings: true };
  const modules = await client.module.findMany({
    where: {
      volumeId,
      ...(courseId ? { courseId } : {})
    },
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
    include: {
      topics: {
        orderBy: [{ order: 'asc' }, { name: 'asc' }],
        include: { concepts: { orderBy: [{ order: 'asc' }, { name: 'asc' }] } }
      }
    }
  }).catch(() => []);
  if (!modules.length) return { mappings: [], count: 0 };

  const targets = buildTargets(modules);
  const matches = [];

  for (const heading of headings) {
    let best = null;
    for (const target of targets) {
      const score = scoreNameMatch(heading.title, target.name);
      if (!score) continue;
      // Slightly prefer more specific academic targets on comparable scores.
      const specificity = target.kind === 'concept' ? 0.02 : target.kind === 'topic' ? 0.01 : 0;
      const total = score.confidence + specificity;
      if (!best || total > best.total) best = { ...score, target, total };
    }
    if (!best) continue;
    matches.push({
      title: best.target.name,
      headingTitle: heading.title,
      pageNumber: heading.pageNumber,
      y: heading.y,
      moduleId: best.target.moduleId,
      topicId: best.target.topicId,
      conceptId: best.target.conceptId,
      confidence: Math.round(best.confidence * 100) / 100,
      provenance: best.provenance
    });
  }

  // Strong indexed text fallback for modules that have no matching heading.
  const matchedModuleIds = new Set(matches.map(match => match.moduleId));
  for (const module of modules) {
    if (matchedModuleIds.has(module.id)) continue;
    const textMatch = findPageTextMatch(pageTexts, module.name);
    if (!textMatch) continue;
    matches.push({
      title: module.name,
      headingTitle: module.name,
      pageNumber: textMatch.pageNumber,
      y: null,
      moduleId: module.id,
      topicId: null,
      conceptId: null,
      confidence: 0.68,
      provenance: 'indexed-text'
    });
    matchedModuleIds.add(module.id);
  }

  if (!matches.length) return { mappings: [], count: 0 };

  // Keep the best match per page and remove implausible low-signal snippets.
  const byPage = new Map();
  for (const match of matches) {
    if (!Number.isInteger(match.pageNumber) || match.pageNumber < 1 || match.pageNumber > pageCount) continue;
    const existing = byPage.get(match.pageNumber);
    if (!existing || match.confidence > existing.confidence) byPage.set(match.pageNumber, match);
  }
  const ordered = [...byPage.values()].sort((a, b) => a.pageNumber - b.pageNumber);
  const rows = ordered.map((match, index) => {
    const next = ordered[index + 1];
    const pageStart = match.pageNumber;
    const pageEnd = next ? Math.max(pageStart, next.pageNumber - 1) : pageCount;
    const reviewRequired = match.confidence < REVIEW_THRESHOLD;
    return {
      resourceType,
      resourceId,
      pageStart,
      pageEnd,
      title: match.title.slice(0, 200),
      moduleId: match.moduleId || null,
      topicId: match.topicId || null,
      conceptId: match.conceptId || null,
      source: 'AUTO',
      confidence: match.confidence,
      provenance: match.provenance,
      reviewRequired
    };
  });

  // Never overwrite manual corrections; replace only previous automatic rows.
  await client.pdfSectionMapping.deleteMany({
    where: { resourceType, resourceId, source: { not: 'MANUAL' } }
  });
  if (rows.length) {
    await client.pdfSectionMapping.createMany({ data: rows });
  }
  return { mappings: rows, count: rows.length };
}

export async function autoMapPdfSections(client, {
  resourceType,
  resourceId,
  volumeId,
  courseId,
  pageCount,
  document = null,
  navigation = null,
  pageTexts = []
}) {
  const headings = collectHeadingCandidates(document, navigation);
  return autoMapSectionCandidates(client, {
    resourceType,
    resourceId,
    volumeId,
    courseId,
    pageCount,
    headings,
    pageTexts
  });
}
