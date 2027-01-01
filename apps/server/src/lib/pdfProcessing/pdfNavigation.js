import fs from 'node:fs';

export const NAVIGATION_EXTRACTOR_VERSION = 2;

let pdfjsPromise = null;

function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(Number(value || 0) * 10000) / 10000;
}

function normalizeRect(rect, width, height) {
  if (!Array.isArray(rect) || rect.length < 4 || !width || !height) return null;
  const values = rect.map(Number);
  if (values.some(value => !Number.isFinite(value))) return null;
  const x1 = clamp(Math.min(values[0], values[2]), 0, width);
  const x2 = clamp(Math.max(values[0], values[2]), 0, width);
  const y1 = clamp(Math.min(values[1], values[3]), 0, height);
  const y2 = clamp(Math.max(values[1], values[3]), 0, height);
  if (x2 - x1 < 1 || y2 - y1 < 1) return null;
  return {
    x: round(x1 / width),
    y: round(y1 / height),
    w: round((x2 - x1) / width),
    h: round((y2 - y1) / height)
  };
}

export function sanitizeExternalUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, 2000);
  } catch {
    return null;
  }
}

async function resolveDestination(doc, destination, namedDestinations) {
  if (!destination) return null;
  let explicit = destination;
  if (typeof explicit === 'string') {
    explicit = namedDestinations.get(explicit) || await doc.getDestination(explicit).catch(() => null);
  }
  if (!Array.isArray(explicit) || !explicit.length) return null;
  const target = explicit[0];
  let pageIndex = null;
  if (target && typeof target === 'object' && Number.isInteger(target.num)) {
    pageIndex = await doc.getPageIndex(target).catch(() => null);
  } else if (Number.isInteger(target)) {
    pageIndex = target;
  } else if (typeof target === 'string') {
    const resolved = namedDestinations.get(target) || await doc.getDestination(target).catch(() => null);
    if (Array.isArray(resolved) && resolved.length) {
      const ref = resolved[0];
      if (ref && typeof ref === 'object' && Number.isInteger(ref.num)) {
        pageIndex = await doc.getPageIndex(ref).catch(() => null);
      } else if (Number.isInteger(ref)) {
        pageIndex = ref;
      }
    }
  }
  if (!Number.isInteger(pageIndex) || pageIndex < 0) return null;
  const mode = explicit[1];
  const modeName = mode && typeof mode === 'object' ? mode.name : mode;
  let top = null;
  if (modeName === 'XYZ' && Number.isFinite(Number(explicit[3]))) top = Number(explicit[3]);
  if (modeName === 'FitH' && Number.isFinite(Number(explicit[2]))) top = Number(explicit[2]);
  if (modeName === 'FitBH' && Number.isFinite(Number(explicit[2]))) top = Number(explicit[2]);
  if (modeName === 'FitR' && Number.isFinite(Number(explicit[5]))) top = Number(explicit[5]);
  return { pageNumber: pageIndex + 1, pdfTop: top };
}

function wordsToLines(words) {
  const sorted = [...words].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const lines = [];
  for (const word of sorted) {
    const line = lines.find(candidate => Math.abs(candidate.y - word.y) <= Math.max(candidate.h, word.h) * 0.6);
    if (line) {
      line.words.push(word);
      line.y = (line.y * (line.words.length - 1) + word.y) / line.words.length;
      line.h = Math.max(line.h, word.h);
    } else {
      lines.push({ y: word.y, h: word.h, words: [word] });
    }
  }
  lines.sort((a, b) => a.y - b.y);
  return lines.map((line, lineIndex) => {
    line.words.sort((a, b) => a.x - b.x);
    for (const word of line.words) word.line = lineIndex;
    return line;
  });
}

function lineText(line) {
  return (line?.words || []).map(word => word.t).join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeMatchText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headingNumberingDepth(title) {
  const match = String(title || '').trim().match(/^(\d+(?:\.\d+){0,4})\b/);
  if (!match) return 0;
  return Math.min(4, match[1].split('.').length);
}

function isExcludedHeadingText(text, y, pageCount, repeatedPages) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length < 3 || clean.length > 180) return true;
  if (/^(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(clean)) return true;
  if (/^[\d\s.,;:()\-]+$/.test(clean)) return true;
  if (/^(?:copyright|\u00a9|all rights reserved|confidential|for personal use|printed from|downloaded from)/i.test(clean)) return true;
  if (/\u00a9|all rights reserved|unauthorized duplication|for personal use only/i.test(clean) && clean.length < 160) return true;
  if (/^(?:https?:\/\/|www\.)/i.test(clean)) return true;
  const normalized = normalizeMatchText(clean);
  const repeats = repeatedPages.get(normalized) || 0;
  if (repeats >= Math.max(3, Math.ceil(pageCount * 0.2)) && (y <= 0.15 || y >= 0.85)) return true;
  return false;
}

function findHeadingYOnPage(linesByPage, pageNumber, title) {
  const wantedRaw = normalizeMatchText(title);
  const wanted = wantedRaw.replace(/^\d+(?:\.\d+)*\s+/, '');
  if (!wanted) return null;
  const lines = linesByPage.get(pageNumber) || [];
  let best = null;
  for (const line of lines) {
    const lineNorm = normalizeMatchText(lineText(line));
    const lineWithoutNumber = lineNorm.replace(/^\d+(?:\.\d+)*\s+/, '');
    if (!lineNorm) continue;
    if (lineNorm === wantedRaw || lineWithoutNumber === wanted || (wanted.length >= 8 && lineWithoutNumber.includes(wanted))) {
      const y = line.words?.[0]?.y;
      if (Number.isFinite(y)) {
        if (!best || y < best) best = y;
      }
    }
  }
  return best;
}

/**
 * Detects a printed table of contents (dotted leaders or title + page number
 * lines), then resolves each printed page reference to the real PDF page by
 * matching section titles on candidate pages and voting on the front-matter
 * offset.
 */
function extractTocEntries(linesByPage, pageCount) {
  const pageTexts = new Map();
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    pageTexts.set(pageNumber, normalizeMatchText((linesByPage.get(pageNumber) || []).map(lineText).join(' ')));
  }
  const scanned = Math.min(pageCount, 32);
  const raw = [];
  for (let pageNumber = 1; pageNumber <= scanned; pageNumber += 1) {
    const lines = linesByPage.get(pageNumber) || [];
    for (const line of lines) {
      const text = lineText(line);
      if (text.length < 5 || text.length > 220) continue;
      const match = text.match(/^(.{4,190}?)(?:\s*[.\u00b7\u2022_\u2026\-]{2,}\s*|\s+)(\d{1,4})$/);
      if (!match) continue;
      const printedPage = Number(match[2]);
      if (!Number.isInteger(printedPage) || printedPage < 1 || printedPage > pageCount + 40) continue;
      const title = match[1].replace(/[.\u00b7\u2022_\u2026\-]{2,}\s*$/, '').trim();
      if (title.length < 4 || title.length > 180) continue;
      if (/^(?:page|contents|table of contents)\b/i.test(title)) continue;
      if (/\b(?:copyright|all rights reserved)\b/i.test(title)) continue;
      raw.push({
        title: title.slice(0, 200),
        printedPage,
        sourcePage: pageNumber,
        y: line.words?.[0]?.y ?? null
      });
    }
  }
  const perSourceCount = new Map();
  for (const entry of raw) perSourceCount.set(entry.sourcePage, (perSourceCount.get(entry.sourcePage) || 0) + 1);
  const tocHeadingPages = new Set();
  for (let pageNumber = 1; pageNumber <= scanned; pageNumber += 1) {
    const text = pageTexts.get(pageNumber) || '';
    if (text.includes('table of contents') || text.startsWith('contents ') || text === 'contents') tocHeadingPages.add(pageNumber);
  }
  const filteredRaw = raw.filter(entry => (perSourceCount.get(entry.sourcePage) || 0) >= 2 || tocHeadingPages.has(entry.sourcePage));
  if (filteredRaw.length < 3) return [];
  raw.length = 0;
  raw.push(...filteredRaw);
  const sourcePages = new Set(raw.map(entry => entry.sourcePage));

  const matchesByEntry = raw.map(entry => {
    const wanted = normalizeMatchText(entry.title);
    const matches = [];
    if (wanted.length >= 4) {
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        if (sourcePages.has(pageNumber)) continue;
        const pageText = pageTexts.get(pageNumber) || '';
        if (!pageText) continue;
        if (pageText.includes(wanted) || (` ${pageText} `).includes(` ${wanted} `)) {
          matches.push(pageNumber);
        }
      }
    }
    return matches;
  });

  const offsetVotes = new Map();
  matchesByEntry.forEach((matches, index) => {
    const printed = raw[index].printedPage;
    for (const pageNumber of matches) {
      const offset = pageNumber - printed;
      if (offset < -6 || offset > 45) continue;
      offsetVotes.set(offset, (offsetVotes.get(offset) || 0) + 1);
    }
  });
  let bestOffset = 0;
  let bestVotes = 0;
  for (const [offset, votes] of offsetVotes.entries()) {
    if (votes > bestVotes || (votes === bestVotes && Math.abs(offset) < Math.abs(bestOffset))) {
      bestOffset = offset;
      bestVotes = votes;
    }
  }

  const entries = [];
  raw.forEach((entry, index) => {
    const matches = matchesByEntry[index] || [];
    let actualPage = null;
    if (matches.length) {
      actualPage = matches.find(pageNumber => pageNumber === entry.printedPage + bestOffset) || matches[0];
    } else {
      const candidate = entry.printedPage + bestOffset;
      if (candidate >= 1 && candidate <= pageCount) actualPage = candidate;
    }
    if (!Number.isInteger(actualPage) || actualPage < 1 || actualPage > pageCount) return;
    if (sourcePages.has(actualPage) && actualPage === entry.sourcePage) return;
    const y = findHeadingYOnPage(linesByPage, actualPage, entry.title);
    entries.push({
      title: entry.title,
      pageNumber: actualPage,
      printedPageNumber: entry.printedPage,
      sourcePage: entry.sourcePage,
      y,
      pageOffset: actualPage - entry.printedPage,
      confidence: matches.length ? 0.95 : 0.7,
      source: 'printed-toc'
    });
  });

  const unique = [];
  const seen = new Set();
  for (const entry of entries) {
    const key = `${normalizeMatchText(entry.title)}|${entry.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique.length >= 3 ? unique.slice(0, 200) : [];
}

/**
 * Derives logical contents entries from internal link annotations when a PDF
 * has clickable contents/links but no embedded outline.
 */
function extractLinkTocEntries(pages, pageCount) {
  const entries = [];
  for (const page of pages) {
    const internalLinks = (page.links || []).filter(link => link.type === 'internal' && Number.isInteger(link.pageNumber));
    if (internalLinks.length < 2) continue;
    const pageWords = page.words || [];
    let pageEntries = 0;
    for (const link of internalLinks) {
      if (link.pageNumber < 1 || link.pageNumber > pageCount) continue;
      const rect = link.rect;
      if (!rect) continue;
      const hitWords = pageWords.filter(word => {
        const cx = word.x + word.w / 2;
        const cy = word.y + word.h / 2;
        return cx >= rect.x - 0.008 && cx <= rect.x + rect.w + 0.008 && cy >= rect.y - 0.008 && cy <= rect.y + rect.h + 0.008;
      }).sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.x - b.x);
      const title = hitWords.map(word => word.t).join(' ').replace(/\s+/g, ' ').trim();
      if (title.length < 3 || title.length > 200) continue;
      if (/^(?:page\s*)?\d{1,4}$/i.test(title)) continue;
      entries.push({
        title: title.slice(0, 200),
        pageNumber: link.pageNumber,
        sourcePage: page.pageNumber,
        y: link.y ?? null,
        confidence: 0.92,
        source: 'internal-link'
      });
      pageEntries += 1;
    }
    if (pageEntries === 0) continue;
  }
  const unique = [];
  const seen = new Set();
  for (const entry of entries) {
    const key = `${normalizeMatchText(entry.title)}|${entry.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique.length >= 3 ? unique.slice(0, 200) : [];
}

/**
 * Detects headings from layout/font-size information while excluding repeated
 * headers, footers, copyright lines, page numbers and decorative text. Heading
 * levels are derived from relative font sizes and numbered section depth.
 */
function extractDetectedHeadings(linesByPage, pageCount) {
  const allLines = [];
  const repeatedPages = new Map();
  for (const [pageNumber, lines] of linesByPage.entries()) {
    for (const line of lines) {
      const text = lineText(line);
      if (!text) continue;
      const normalized = normalizeMatchText(text);
      if (normalized) {
        if (!repeatedPages.has(normalized)) repeatedPages.set(normalized, new Set());
        repeatedPages.get(normalized).add(pageNumber);
      }
      if (!(line.words || []).length) continue;
      const y = line.words[0].y;
      allLines.push({ pageNumber, text, normalized, h: line.h || 0, y });
    }
  }
  if (!allLines.length) return [];
  const repeatedCounts = new Map();
  for (const [normalized, pagesSet] of repeatedPages.entries()) repeatedCounts.set(normalized, pagesSet.size);

  const heights = allLines.map(line => line.h).filter(value => value > 0).sort((a, b) => a - b);
  if (!heights.length) return [];
  const median = heights[Math.floor(heights.length * 0.5)] || 0.01;
  const candidates = [];
  for (const line of allLines) {
    if (isExcludedHeadingText(line.text, line.y, pageCount, repeatedCounts)) continue;
    const numbered = /^(?:module|topic|chapter|section|part|appendix|reading)?\s*\d+(?:\.\d+){0,4}[\.:\s)\-]+[A-Za-z]/i.test(line.text);
    const muchLarger = line.h >= median * 1.18;
    const slightlyLarger = line.h >= median * 1.06;
    const wordCount = line.text.split(/\s+/).length;
    if (!muchLarger && !(numbered && slightlyLarger && wordCount <= 18) && !(numbered && line.h >= median && wordCount <= 10)) continue;
    if (!muchLarger && line.text.length > 120) continue;
    if (wordCount > 24) continue;
    candidates.push({
      title: line.text,
      pageNumber: line.pageNumber,
      y: round(line.y),
      fontHeight: round(line.h),
      numbered
    });
  }
  if (!candidates.length) return [];

  const distinctHeights = [...new Set(candidates.map(item => Math.round(item.fontHeight * 1000)))].sort((a, b) => b - a);
  const sizeRank = height => distinctHeights.findIndex(value => value === Math.round(height * 1000));
  const headings = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const key = `${candidate.pageNumber}|${normalizeMatchText(candidate.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const numberDepth = headingNumberingDepth(candidate.title);
    const rank = Math.max(0, sizeRank(candidate.fontHeight));
    const level = Math.max(0, Math.min(4, numberDepth > 0 ? Math.min(rank, numberDepth - 1) : rank));
    headings.push({
      title: candidate.title.slice(0, 180),
      pageNumber: candidate.pageNumber,
      y: candidate.y,
      level,
      fontHeight: candidate.fontHeight,
      confidence: candidate.fontHeight >= median * 1.3 ? 0.9 : 0.72,
      source: 'detected-heading'
    });
  }
  headings.sort((a, b) => a.pageNumber - b.pageNumber || (a.y ?? 0) - (b.y ?? 0));
  return headings.slice(0, 250);
}

/**
 * Extracts Smart Reader navigation metadata from the original PDF using
 * pdfjs-dist in a worker-free, script-disabled configuration. Nothing from the
 * PDF is executed; only outlines, destinations, safe link annotations, page
 * geometry and text boxes are returned for server-side persistence.
 */
export async function extractPdfNavigation({ filePath, pageCount = 0, timeoutMs = 120000, includeNavigation = true } = {}) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { engine: 'missing', error: 'PDF file is missing from storage.', pages: [], outline: [], destinations: [] };
  }
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await fs.promises.readFile(filePath));
  const loadingTask = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
    isEvalSupported: false,
    disableWorker: true,
    verbosity: 0,
    stopAtErrors: false
  });
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { loadingTask.destroy(); } catch {}
      reject(Object.assign(new Error('PDF navigation extraction timed out.'), { code: 'PDF_NAV_TIMEOUT' }));
    }, Math.max(15000, timeoutMs));
  });
  try {
    const doc = await Promise.race([loadingTask.promise, timeout]);
    const totalPages = Math.max(0, Number(doc.numPages) || Number(pageCount) || 0);
    const namedDestinations = new Map();
    try {
      const rawDests = await doc.getDestinations();
      for (const [name, value] of Object.entries(rawDests || {})) {
        if (Array.isArray(value)) namedDestinations.set(name, value);
      }
    } catch { /* optional */ }

    const pages = [];
    const linesByPage = new Map();
    const pageGeometry = new Map();

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const width = viewport.width || 0;
      const height = viewport.height || 0;
      const rotation = ((page.rotate % 360) + 360) % 360;
      pageGeometry.set(pageNumber, { width, height, rotation });

      const links = [];
      try {
        const annotations = await page.getAnnotations({ intent: 'display' });
        for (const annotation of annotations || []) {
          if (annotation.subtype !== 'Link') continue;
          const rect = normalizeRect(viewport.convertToViewportRectangle(annotation.rect || []), width, height);
          if (!rect) continue;
          if (annotation.url || annotation.unsafeUrl) {
            const url = sanitizeExternalUrl(annotation.url || annotation.unsafeUrl);
            if (url) links.push({ type: 'external', url, rect });
            continue;
          }
          const dest = annotation.dest ?? annotation.action?.dest ?? null;
          if (dest) {
            const resolved = await resolveDestination(doc, dest, namedDestinations).catch(() => null);
            if (resolved?.pageNumber >= 1 && resolved.pageNumber <= totalPages) {
              let y = null;
              if (Number.isFinite(resolved.pdfTop)) {
                const targetGeometry = pageGeometry.get(resolved.pageNumber);
                const targetHeight = targetGeometry?.height || height;
                y = round(clamp(1 - (resolved.pdfTop / targetHeight), 0, 1));
              }
              links.push({ type: 'internal', pageNumber: resolved.pageNumber, y, rect });
            }
          }
          // All other actions (JavaScript, Launch, file, remote GoTo) are ignored.
        }
      } catch { /* links remain empty for this page */ }

      const words = [];
      try {
        const textContent = await page.getTextContent({ disableNormalization: false });
        for (const item of textContent.items || []) {
          if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
          const tx = pdfjs.Util.transform(viewport.transform, item.transform || [1, 0, 0, 1, 0, 0]);
          const fontHeight = Math.max(1, Math.hypot(tx[2], tx[3]));
          const itemWidth = Math.max(1, Number(item.width) || (item.str.length * fontHeight * 0.5));
          const x = tx[4];
          const y = tx[5] - fontHeight;
          const rawTokens = item.str.trim().split(/\s+/).filter(Boolean);
          if (!rawTokens.length) continue;
          // Some PDF generators emit NUL-interleaved or letter-spaced glyphs;
          // pdf.js surfaces those as single-character tokens. Recombine them
          // so word search and highlight coordinates still match normal terms.
          const tokens = rawTokens.length >= 2 && rawTokens.every(token => Array.from(token).length === 1)
            ? [rawTokens.join('')]
            : rawTokens;
          // Approximate per-token boxes inside the text item so highlights stay
          // within the rendered page even when text items contain several words.
          const totalChars = tokens.reduce((sum, token) => sum + token.length, 0);
          const charWidth = itemWidth / Math.max(1, totalChars + tokens.length - 1);
          let cursor = x;
          for (const token of tokens) {
            const tokenWidth = Math.max(charWidth * token.length, 1);
            const rect = normalizeRect([cursor, y, cursor + tokenWidth, y + fontHeight], width, height);
            if (rect) words.push({ t: token, ...rect });
            cursor += tokenWidth + charWidth;
          }
        }
      } catch { /* words remain empty for this page */ }

      const lines = wordsToLines(words);
      linesByPage.set(pageNumber, lines);
      pages.push({
        pageNumber,
        width: round(width),
        height: round(height),
        rotation,
        links,
        words: words.map(word => ({ t: word.t, x: word.x, y: word.y, w: word.w, h: word.h, line: word.line }))
      });
      page.cleanup?.();
    }

    let destinations = [];
    let outline = [];
    let linkTocEntries = [];
    let tocEntries = [];
    let detectedHeadings = [];
    if (includeNavigation) {
    for (const [name, value] of namedDestinations.entries()) {
      const resolved = await resolveDestination(doc, value, namedDestinations).catch(() => null);
      if (resolved?.pageNumber) destinations.push({ name, pageNumber: resolved.pageNumber });
      if (destinations.length >= 500) break;
    }

    let outlineIndex = 0;
    const walkOutline = async (items, depth = 0, parentId = '') => {
      const nodes = [];
      for (const item of items || []) {
        if (outlineIndex >= 500 || depth > 6) break;
        const title = String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (!title) continue;
        outlineIndex += 1;
        const id = `${parentId ? `${parentId}.` : ''}${outlineIndex}`;
        const children = await walkOutline(item.items || [], depth + 1, id);
        let target = null;
        if (item.dest) target = await resolveDestination(doc, item.dest, namedDestinations).catch(() => null);
        else if (item.action?.dest) target = await resolveDestination(doc, item.action.dest, namedDestinations).catch(() => null);
        const pageNumber = target?.pageNumber || children.find(child => child.pageNumber)?.pageNumber || null;
        let y = null;
        if (Number.isFinite(target?.pdfTop) && pageNumber && pageGeometry.has(pageNumber)) {
          y = round(clamp(1 - (target.pdfTop / pageGeometry.get(pageNumber).height), 0, 1));
        }
        nodes.push({
          id: `outline-${id}`,
          title,
          pageNumber: pageNumber && pageNumber >= 1 && pageNumber <= totalPages ? pageNumber : null,
          y,
          children
        });
      }
      return nodes;
    };

    let rawOutline = [];
    try { rawOutline = await doc.getOutline(); } catch { rawOutline = []; }
    if (Array.isArray(rawOutline) && rawOutline.length) {
      outline.push(...await walkOutline(rawOutline));
    }

    linkTocEntries = extractLinkTocEntries(pages, totalPages);
    tocEntries = extractTocEntries(linesByPage, totalPages);
    detectedHeadings = extractDetectedHeadings(linesByPage, totalPages);
    }

    try { await doc.cleanup(); } catch {}
    try { await loadingTask.destroy(); } catch {}

    return {
      engine: 'pdfjs-dist',
      pageCount: totalPages,
      outline,
      destinations,
      linkTocEntries,
      tocEntries,
      detectedHeadings,
      extractorVersion: NAVIGATION_EXTRACTOR_VERSION,
      pages
    };
  } catch (err) {
    if (timer) clearTimeout(timer);
    try { await loadingTask.destroy(); } catch {}
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
