function normalizeTerm(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 180);
}

function occurrencesForWords(words, term) {
  if (!Array.isArray(words) || !words.length) return [];
  const needle = String(term || '').toLowerCase();
  if (needle.length < 2) return [];
  const lines = new Map();
  for (const word of words) {
    if (!word || typeof word.t !== 'string') continue;
    const line = Number.isInteger(word.line) ? word.line : 0;
    if (!lines.has(line)) lines.set(line, []);
    lines.get(line).push(word);
  }
  const matches = [];
  for (const line of [...lines.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1])) {
    line.sort((a, b) => a.x - b.x);
    let text = '';
    const spans = [];
    line.forEach((word, index) => {
      if (index > 0) text += ' ';
      const start = text.length;
      text += word.t;
      spans.push({ word, start, end: text.length });
    });
    const haystack = text.toLowerCase();
    let from = 0;
    while (matches.length < 24) {
      const index = haystack.indexOf(needle, from);
      if (index < 0) break;
      const end = index + needle.length;
      const matchedWords = spans.filter(span => span.end > index && span.start < end).map(span => span.word);
      if (matchedWords.length) {
        const x = Math.min(...matchedWords.map(word => word.x));
        const y = Math.min(...matchedWords.map(word => word.y));
        const right = Math.max(...matchedWords.map(word => word.x + word.w));
        const bottom = Math.max(...matchedWords.map(word => word.y + word.h));
        const localStart = Math.max(0, index - 80);
        const localEnd = Math.min(text.length, end + 80);
        matches.push({
          rects: [{
            x: Math.round(x * 10000) / 10000,
            y: Math.round(y * 10000) / 10000,
            w: Math.round((right - x) * 10000) / 10000,
            h: Math.round((bottom - y) * 10000) / 10000
          }],
          excerpt: `${localStart > 0 ? '...' : ''}${text.slice(localStart, localEnd)}${localEnd < text.length ? '...' : ''}`,
          offset: index
        });
      }
      from = Math.max(index + 1, from + 1);
    }
  }
  return matches;
}

/**
 * Enrich page-level text search results with exact highlight rectangles from
 * the persisted word boxes. When word boxes are unavailable for a page the
 * result still appears, but `rects` is null so the reader never draws an
 * approximate/inaccurate highlight.
 */
export async function enrichSearchResultsWithRects(prisma, { resourceType, resourceId, term, results = [], maxResults = 100 }) {
  const normalized = normalizeTerm(term);
  if (normalized.length < 2 || !Array.isArray(results) || !results.length) {
    return results.map(result => ({ ...result, rects: null, occurrence: 0, occurrencesOnPage: 1 }));
  }
  const pageNumbers = [...new Set(results.map(result => Number(result.pageNumber)).filter(Number.isInteger))];
  let navPages = [];
  if (prisma?.pdfNavigationPage?.findMany && pageNumbers.length) {
    navPages = await prisma.pdfNavigationPage.findMany({
      where: { resourceType, resourceId, pageNumber: { in: pageNumbers } },
      select: { pageNumber: true, words: true }
    }).catch(() => []);
  }
  const byPage = new Map(navPages.map(page => [page.pageNumber, page]));
  const enriched = [];
  for (const result of results) {
    const navPage = byPage.get(Number(result.pageNumber));
    const occurrences = occurrencesForWords(navPage?.words || [], normalized);
    if (!occurrences.length) {
      enriched.push({ ...result, id: `${result.pageNumber}-0`, rects: null, occurrence: 0, occurrencesOnPage: 1 });
      continue;
    }
    occurrences.forEach((occurrence, index) => {
      enriched.push({
        ...result,
        id: `${result.pageNumber}-${index}`,
        excerpt: occurrence.excerpt || result.excerpt,
        rects: occurrence.rects,
        occurrence: index,
        occurrencesOnPage: occurrences.length
      });
    });
    if (enriched.length >= maxResults) break;
  }
  return enriched.slice(0, maxResults);
}

export { occurrencesForWords };
