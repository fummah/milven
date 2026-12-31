import fs from 'node:fs';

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

function extractTocEntries(linesByPage, pageCount) {
  const entries = [];
  const scanned = Math.min(pageCount, 18);
  for (let pageNumber = 1; pageNumber <= scanned; pageNumber += 1) {
    const lines = linesByPage.get(pageNumber) || [];
    const pageEntries = [];
    for (const line of lines) {
      const text = line.words.map(word => word.t).join(' ').replace(/\s+/g, ' ').trim();
      if (text.length < 4 || text.length > 220) continue;
      const match = text.match(/^(.{3,180}?)(?:\s*[.·•_\-]{2,}\s*|\s+)(\d{1,4})$/);
      if (!match) continue;
      const targetPage = Number(match[2]);
      if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > pageCount) continue;
      // Ignore footer-like lines ("Page 2") and obvious year/number tails.
      const title = match[1].replace(/[.·•_\-]{2,}\s*$/, '').trim();
      if (title.length < 3 || /^(page|chapter|contents)\b/i.test(title) && title.length < 8) continue;
      pageEntries.push({ title: title.slice(0, 200), pageNumber: targetPage, sourcePage: pageNumber });
    }
    if (pageEntries.length >= 2) entries.push(...pageEntries);
  }
  const unique = [];
  const seen = new Set();
  for (const entry of entries) {
    const key = `${entry.title.toLowerCase()}|${entry.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  if (unique.length > 160) return unique.slice(0, 160);
  return unique.length >= 3 ? unique : [];
}

function extractDetectedHeadings(linesByPage) {
  const allHeights = [];
  for (const lines of linesByPage.values()) {
    for (const line of lines) {
      if ((line.words || []).length) allHeights.push(line.h);
    }
  }
  if (!allHeights.length) return [];
  allHeights.sort((a, b) => a - b);
  const median = allHeights[Math.floor(allHeights.length / 2)];
  const minHeight = Math.max(median * 1.22, 10);
  const headings = [];
  for (const [pageNumber, lines] of linesByPage.entries()) {
    for (const line of lines) {
      if (line.h < minHeight) continue;
      const title = line.words.map(word => word.t).join(' ').replace(/\s+/g, ' ').trim();
      if (title.length < 3 || title.length > 180) continue;
      headings.push({
        title,
        pageNumber,
        y: line.words.length ? round(line.words[0].y) : null
      });
    }
  }
  return headings.slice(0, 120);
}

/**
 * Extracts Smart Reader navigation metadata from the original PDF using
 * pdfjs-dist in a worker-free, script-disabled configuration. Nothing from the
 * PDF is executed; only outlines, destinations, safe link annotations, page
 * geometry and text boxes are returned for server-side persistence.
 */
export async function extractPdfNavigation({ filePath, pageCount = 0, timeoutMs = 120000 } = {}) {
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

    const destinations = [];
    for (const [name, value] of namedDestinations.entries()) {
      const resolved = await resolveDestination(doc, value, namedDestinations).catch(() => null);
      if (resolved?.pageNumber) destinations.push({ name, pageNumber: resolved.pageNumber });
      if (destinations.length >= 500) break;
    }

    const outline = [];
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

    const tocEntries = extractTocEntries(linesByPage, totalPages);
    const detectedHeadings = extractDetectedHeadings(linesByPage);

    try { await doc.cleanup(); } catch {}
    try { await loadingTask.destroy(); } catch {}

    return {
      engine: 'pdfjs-dist',
      pageCount: totalPages,
      outline,
      destinations,
      tocEntries,
      detectedHeadings,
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
