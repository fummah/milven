import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PAGE_EXTRACTION_STATUS } from './lifecycle.js';
import { readPdfInfo, resolvePopplerBinary, runPoppler } from './poppler.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

const PDF_EXTRACTION_TIMEOUT_MS = Math.max(30_000, Number(process.env.PDF_EXTRACTION_TIMEOUT_MS ?? 8 * 60 * 1000));
const PDF_OCR_MAX_PAGES = Math.max(0, Number(process.env.PDF_OCR_MAX_PAGES ?? 25));

export function looksLikePdfBuffer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function normalizePdfSearchText(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    .replace(/-\s*\n\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function textFromContent(content) {
  let text = '';
  let lastY = null;
  for (const item of content.items || []) {
    const y = item.transform?.[5];
    if (lastY !== null && Number.isFinite(y) && Math.abs(lastY - y) > 2) text += '\n';
    text += item.str || '';
    if (item.hasEOL) text += '\n';
    else text += ' ';
    lastY = y;
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function mapPdfError(err) {
  const message = String(err?.message || err || 'PDF processing failed.');
  if (/password|encrypt/i.test(message)) {
    return Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
  }
  if (err?.code === 'PDF_INVALID' || /invalid pdf/i.test(message)) {
    return Object.assign(new Error(message), { code: 'PDF_INVALID' });
  }
  return Object.assign(new Error(`Could not read this PDF: ${message}`), { code: 'PDF_PARSE_FAILED' });
}

function splitPdfTextPages(output, expectedPages = 0) {
  const chunks = String(output || '').split('\f');
  if (chunks.length > 0 && chunks[chunks.length - 1].trim() === '') chunks.pop();
  let pages = chunks;
  if (expectedPages > 0 && pages.length > expectedPages) pages = pages.slice(0, expectedPages);
  if (expectedPages > 0 && pages.length < expectedPages) {
    pages = [...pages, ...Array.from({ length: expectedPages - pages.length }, () => '')];
  }
  return pages;
}

function makePage(pageNumber, text, extractionStatus = null, extractionError = null) {
  // Some embedded-font encodings expose UTF-16-like NUL bytes through older
  // extractors. They are not searchable characters; remove them while keeping
  // the real symbols and layout text.
  const safeText = String(text || '').replace(/\u0000/g, '');
  const normalizedText = normalizePdfSearchText(safeText);
  const status = extractionStatus || (safeText.trim() ? PAGE_EXTRACTION_STATUS.INDEXED : PAGE_EXTRACTION_STATUS.NO_TEXT);
  return {
    pageNumber,
    text: safeText,
    normalizedText,
    extractionStatus: status,
    extractionError: extractionError || null
  };
}

async function extractWithPoppler(filePath, { expectedPageCount = 0 } = {}) {
  const pdftotext = resolvePopplerBinary('pdftotext');
  if (!pdftotext) return null;

  let info = null;
  let infoError = null;
  try {
    info = await readPdfInfo(filePath);
  } catch (err) {
    infoError = err;
  }
  if (info?.encrypted) {
    throw Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
  }
  if (infoError && /password|encrypt/i.test(String(infoError?.message || ''))) {
    throw Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
  }

  let pageCount = Number(info?.pageCount) || Number(expectedPageCount) || 0;
  let texts = null;
  let fullError = null;
  try {
    const { stdout } = await runPoppler(pdftotext, ['-layout', '-enc', 'UTF-8', filePath, '-'], {
      timeoutMs: PDF_EXTRACTION_TIMEOUT_MS,
      maxOutputBytes: 96 * 1024 * 1024
    });
    const chunks = String(stdout || '').split('\f');
    if (chunks.length > 0 && chunks[chunks.length - 1].trim() === '') chunks.pop();
    if (!pageCount) pageCount = chunks.length;
    texts = splitPdfTextPages(stdout, pageCount);
  } catch (err) {
    fullError = err;
    if (/password|encrypt/i.test(String(err?.message || ''))) {
      throw Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
    }
  }

  if (!texts) {
    if (pageCount < 1) {
      throw Object.assign(new Error(`Could not read this PDF: ${fullError?.message || 'No pages could be read.'}`), { code: 'PDF_PARSE_FAILED' });
    }
    // A single bad page must not fail the whole book. Extract page-by-page so
    // failures can be recorded against the affected pages only.
    texts = [];
    let succeeded = 0;
    let lastError = '';
    for (let page = 1; page <= pageCount; page += 1) {
      try {
        const { stdout } = await runPoppler(pdftotext, ['-f', String(page), '-l', String(page), '-layout', '-enc', 'UTF-8', filePath, '-'], {
          timeoutMs: Math.min(PDF_EXTRACTION_TIMEOUT_MS, 90_000),
          maxOutputBytes: 8 * 1024 * 1024
        });
        succeeded += 1;
        texts.push({ text: stdout.replace(/\f\s*$/, ''), failed: false, error: null });
      } catch (err) {
        const message = String(err?.message || err).slice(0, 500);
        if (/password|encrypt/i.test(message)) {
          throw Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
        }
        lastError = message;
        texts.push({ text: '', failed: true, error: message });
      }
    }
    if (succeeded === 0) {
      throw Object.assign(new Error(`Could not extract text from this PDF: ${lastError || fullError?.message || 'unknown error'}`), {
        code: 'PDF_TEXT_EXTRACTION_FAILED'
      });
    }
  }

  const pages = texts.map((entry, index) => {
    if (typeof entry === 'string') return makePage(index + 1, entry);
    if (entry.failed) return makePage(index + 1, '', PAGE_EXTRACTION_STATUS.FAILED, entry.error || 'Text extraction failed.');
    return makePage(index + 1, entry.text || '');
  });

  return {
    pages,
    pageCount: pages.length,
    engine: 'poppler',
    info: { title: info?.title || null, author: info?.author || null }
  };
}

async function extractWithLegacyParser(buffer) {
  if (!looksLikePdfBuffer(buffer)) {
    throw Object.assign(new Error('Invalid PDF file signature.'), { code: 'PDF_INVALID' });
  }
  const pages = [];
  let metadata = {};
  try {
    metadata = await pdfParse(buffer, {
      max: 0,
      pagerender: async (pageData) => {
        const pageNumber = pages.length + 1;
        try {
          const content = await pageData.getTextContent({
            normalizeWhitespace: true,
            disableCombineTextItems: false
          });
          const text = textFromContent(content);
          pages.push(makePage(pageNumber, text));
          return text;
        } catch (err) {
          const message = String(err?.message || err).slice(0, 500);
          pages.push(makePage(pageNumber, '', PAGE_EXTRACTION_STATUS.FAILED, message));
          return '';
        }
      }
    });
  } catch (err) {
    throw mapPdfError(err);
  }

  const pageCount = Math.max(Number(metadata?.numpages) || 0, pages.length);
  while (pages.length < pageCount) {
    pages.push(makePage(pages.length + 1, '', PAGE_EXTRACTION_STATUS.FAILED, 'Page was not processed by the PDF text extractor.'));
  }
  if (!pages.length) {
    throw Object.assign(new Error('No pages could be read from this PDF.'), { code: 'PDF_PARSE_FAILED' });
  }
  return {
    pages: pages.slice(0, pageCount),
    pageCount,
    engine: 'pdf-parse',
    info: { title: metadata?.info?.Title || null, author: metadata?.info?.Author || null }
  };
}

async function ocrPages(filePath, pages) {
  if (String(process.env.PDF_OCR_ENABLED || '1') === '0') return;
  const tesseract = resolvePopplerBinary('tesseract');
  const pdftoppm = resolvePopplerBinary('pdftoppm');
  if (!tesseract || !pdftoppm || PDF_OCR_MAX_PAGES < 1) return;
  const targets = pages.filter(page => [PAGE_EXTRACTION_STATUS.NO_TEXT, PAGE_EXTRACTION_STATUS.FAILED].includes(page.extractionStatus)).slice(0, PDF_OCR_MAX_PAGES);
  if (!targets.length) return;
  for (const page of targets) {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'milven-pdf-ocr-'));
    const prefix = path.join(tempDir, 'page');
    try {
      await runPoppler(pdftoppm, ['-f', String(page.pageNumber), '-l', String(page.pageNumber), '-singlefile', '-png', '-r', '150', filePath, prefix], {
        timeoutMs: 90_000
      });
      const imagePath = `${prefix}.png`;
      if (!fs.existsSync(imagePath)) continue;
      const { stdout } = await runPoppler(tesseract, [imagePath, 'stdout', '--psm', '6', '-l', 'eng'], {
        timeoutMs: 60_000,
        maxOutputBytes: 8 * 1024 * 1024
      });
      const text = String(stdout || '').replace(/\f/g, '\n').trim();
      if (text) {
        page.text = text;
        page.normalizedText = normalizePdfSearchText(text);
        page.extractionStatus = PAGE_EXTRACTION_STATUS.OCR;
        page.extractionError = null;
      }
    } catch {
      // OCR is a best-effort fallback; keep the original page outcome.
    } finally {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }
}

export async function inspectPdfSource({ filePath = null, buffer = null } = {}) {
  if (buffer && !looksLikePdfBuffer(buffer)) {
    throw Object.assign(new Error('Invalid PDF file signature.'), { code: 'PDF_INVALID' });
  }
  if (filePath) {
    let head = null;
    try {
      const handle = await fs.promises.open(filePath, 'r');
      try {
        head = Buffer.alloc(5);
        await handle.read(head, 0, 5, 0);
      } finally {
        await handle.close();
      }
    } catch (err) {
      throw Object.assign(new Error(`PDF file is missing or unreadable: ${err?.message || err}`), { code: 'PDF_MISSING' });
    }
    if (!looksLikePdfBuffer(head)) {
      throw Object.assign(new Error('Invalid PDF file signature.'), { code: 'PDF_INVALID' });
    }
    const info = await readPdfInfo(filePath).catch((err) => {
      if (/password|encrypt/i.test(String(err?.message || ''))) throw mapPdfError(err);
      return null;
    });
    if (info) {
      if (info.encrypted) {
        throw Object.assign(new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.'), { code: 'PDF_ENCRYPTED' });
      }
      if (info.pageCount > 0) {
        return { pageCount: info.pageCount, metadata: info, engine: 'poppler' };
      }
    }
  }
  const buf = buffer || (filePath ? await fs.promises.readFile(filePath) : null);
  if (!buf) throw Object.assign(new Error('PDF file is required.'), { code: 'PDF_MISSING' });
  const parsed = await extractWithLegacyParser(buf);
  return { pageCount: parsed.pageCount, metadata: parsed.info, engine: parsed.engine };
}

export async function extractPdfDocument({ filePath = null, buffer = null, expectedPageCount = 0, allowOcr = true, allowPoppler = true } = {}) {
  if (buffer && !looksLikePdfBuffer(buffer)) {
    throw Object.assign(new Error('Invalid PDF file signature.'), { code: 'PDF_INVALID' });
  }
  let parsed = null;
  if (allowPoppler && filePath && fs.existsSync(filePath)) {
    try {
      parsed = await extractWithPoppler(filePath, { expectedPageCount });
    } catch (err) {
      if (err?.code === 'PDF_ENCRYPTED' || err?.code === 'PDF_INVALID') throw err;
      // If Poppler exists but could not process the file, fall back to the
      // legacy parser before giving up.
      const buf = buffer || await fs.promises.readFile(filePath);
      parsed = await extractWithLegacyParser(buf);
    }
  }
  if (!parsed) {
    const buf = buffer || (filePath ? await fs.promises.readFile(filePath) : null);
    if (!buf) throw Object.assign(new Error('PDF file is missing.'), { code: 'PDF_MISSING' });
    parsed = await extractWithLegacyParser(buf);
  }

  if (!parsed?.pages?.length) {
    throw Object.assign(new Error('No pages could be read from this PDF.'), { code: 'PDF_PARSE_FAILED' });
  }
  if (allowOcr && filePath && fs.existsSync(filePath)) {
    await ocrPages(filePath, parsed.pages);
  }

  const pages = parsed.pages;
  const pageCount = pages.length;
  const textLength = pages.reduce((sum, page) => sum + (page.text?.length || 0), 0);
  const searchablePageCount = pages.filter(page => [PAGE_EXTRACTION_STATUS.INDEXED, PAGE_EXTRACTION_STATUS.OCR].includes(page.extractionStatus)).length;
  const noTextPages = pages.filter(page => page.extractionStatus === PAGE_EXTRACTION_STATUS.NO_TEXT).map(page => page.pageNumber);
  const failedPages = pages.filter(page => page.extractionStatus === PAGE_EXTRACTION_STATUS.FAILED).map(page => page.pageNumber);
  const ocrPagesList = pages.filter(page => page.extractionStatus === PAGE_EXTRACTION_STATUS.OCR).map(page => page.pageNumber);
  const scanned = pageCount > 0 && searchablePageCount === 0;

  return {
    pages,
    pageCount,
    textLength,
    searchablePageCount,
    noTextPages,
    failedPages,
    ocrPages: ocrPagesList,
    scanned,
    engine: parsed.engine,
    info: parsed.info || { title: null, author: null }
  };
}

/**
 * Backwards-compatible simple extractor used by existing callers/tests.
 */
export async function extractPdfPages(buffer) {
  const parsed = await extractPdfDocument({ buffer, allowOcr: false });
  return {
    pages: parsed.pages.map(page => ({
      pageNumber: page.pageNumber,
      text: page.text || '',
      normalizedText: page.normalizedText || ''
    })),
    pageCount: parsed.pageCount,
    textLength: parsed.textLength,
    scanned: parsed.scanned,
    warning: parsed.scanned
      ? 'Text extraction unavailable - document may be scanned. Viewing is available but full-text search may be limited.'
      : null,
    info: parsed.info
  };
}
