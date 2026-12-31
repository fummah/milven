import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { requireAuth } from '../middleware/requireAuth.js';
import { blockDuringActiveSecureExam } from '../middleware/examLockdown.js';
import { hasActiveSecureExamAttempt } from '../lib/examIntegrity.js';
import { requireRole } from '../middleware/requireRole.js';
import { inspectPdfSource } from '../lib/formulaBooks/pdf.js';
import { searchFormulaBookPdfs, searchWithinFormulaBook, serializeBook } from '../lib/formulaBooks/search.js';
import { enrichSearchResultsWithRects } from '../lib/pdfReader/search.js';
import { createReaderRouteHandlers } from '../lib/pdfReader/routes.js';
import { PDF_RESOURCE_TYPES, deletePdfNavigation } from '../lib/pdfProcessing/pdfNavigationStore.js';
import { enqueueFormulaBookPdf, isFormulaBookPdfProcessing } from '../lib/formulaBooks/worker.js';
import {
  PROCESSING_STATUS,
  PUBLICATION_STATUS,
  SEARCH_INDEX_STATUS,
  getPublicationBlockReason,
  normalizePublicationStatus
} from '../lib/pdfProcessing/lifecycle.js';
import { generatePdfThumbnail } from '../lib/pdfThumbnails.js';
import { renderPdfPage } from '../lib/pdfPageRenderer.js';
import { buildDocumentWatermark, setProtectedPreviewHeaders } from '../lib/documentWatermark.js';
import { canAccessCourse, hasActiveCourseAccess } from '../lib/entitlements.js';
import {
  formulaBookDir,
  formulaBookKey,
  safeSegment,
  safeFilename,
  moveFile,
  hashFile,
  signedFormulaBookPdfUrl,
  signedFormulaBookThumbnailUrl,
  formulaBookThumbnailKey,
  resolveFormulaBookThumbnailKey,
  verifyFormulaBookPdfToken,
  resolveFormulaBookKey,
  removeFormulaBookStorage
} from '../lib/formulaBooks/storage.js';

const MAX_PDF_BYTES = Number(process.env.FORMULA_BOOK_PDF_MAX_BYTES ?? 250 * 1024 * 1024);
const tempDir = path.join(os.tmpdir(), 'milven-formula-book-uploads');
fs.mkdirSync(tempDir, { recursive: true });

const upload = multer({
  dest: tempDir,
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!/\.pdf$/i.test(file.originalname || '')) return cb(new Error('Only PDF files are accepted.'));
    cb(null, true);
  }
});

const BOOK_INCLUDE = {
  course: { select: { id: true, name: true, level: true } },
  volume: { select: { id: true, name: true } },
  pageMaps: {
    include: {
      module: { select: { id: true, name: true } },
      topic: { select: { id: true, name: true } },
      concept: { select: { id: true, name: true } }
    }
  }
};

function stripBook(book) {
  if (!book) return book;
  const { storageKey, pendingStorageKey, fileHash, pendingFileHash, ...rest } = book;
  return { ...rest, hasPdf: Boolean(storageKey) };
}

function parseArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch { return String(value).split(',').map(v => v.trim()).filter(Boolean); }
}

async function validateCourseVolume(prisma, courseId, volumeId) {
  const errors = [];
  if (!courseId) errors.push('Course is required.');
  if (!volumeId) errors.push('Volume is required.');
  const [course, volume] = await Promise.all([
    courseId ? prisma.course.findUnique({ where: { id: courseId }, select: { id: true, level: true } }) : null,
    volumeId ? prisma.volume.findUnique({ where: { id: volumeId }, select: { id: true } }) : null
  ]);
  if (courseId && !course) errors.push('Course not found.');
  if (volumeId && !volume) errors.push('Volume not found.');
  if (course && volume) {
    const link = await prisma.courseVolume.findUnique({
      where: { courseId_volumeId: { courseId, volumeId } },
      select: { courseId: true }
    });
    if (!link) errors.push('The selected Volume is not linked to this Course.');
  }
  return { errors, course };
}

async function canAccess(prisma, user, book) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (book.publicationStatus !== 'PUBLISHED') return false;
  return canAccessCourse(prisma, user, book.courseId);
}

function cleanupTemp(file) {
  if (file?.path) { try { fs.rmSync(file.path, { force: true }); } catch {} }
}

export function formulaBookPdfsRouter(prisma) {
  const router = Router();

  const reader = createReaderRouteHandlers({
    prisma,
    resourceType: PDF_RESOURCE_TYPES.FORMULA_BOOK,
    resolveResource: async (req) => {
      const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, include: BOOK_INCLUDE });
      if (!book) return {};
      return { resource: book, allowed: await canAccess(prisma, req.user, book) };
    },
    getPageMaps: async (resource) => resource.pageMaps || [],
    getPageTexts: async (resource) => prisma.formulaBookPdfPage.findMany({ where: { formulaBookPdfId: resource.id }, select: { pageNumber: true, text: true }, orderBy: { pageNumber: 'asc' } }).catch(() => []),
    resolveStoragePath: (resource) => resolveFormulaBookKey(resource.storageKey),
    pageCountOf: (resource) => Number(resource.pageCount) || 0,
    notFoundMessage: 'Formula Book not found.',
    forbiddenMessage: 'You do not have access to this Formula Book.'
  });

  router.get('/assets/:id/pdf', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const payload = verifyFormulaBookPdfToken(String(req.query.token || ''));
    if (!payload || payload.sid !== req.params.id) return res.status(401).json({ error: 'Invalid or expired PDF link' });
    if (!payload.adm) return res.status(403).json({ error: 'Original documents are available to administrators only.' });
    const book = await prisma.formulaBookPdf.findUnique({
      where: { id: req.params.id },
      select: { id: true, courseId: true, publicationStatus: true, storageKey: true, originalFilename: true }
    });
    if (!book || !book.storageKey) return res.status(404).json({ error: 'PDF not found' });
    try {
      const absolute = resolveFormulaBookKey(book.storageKey);
      if (!fs.existsSync(absolute)) return res.status(404).json({ error: 'PDF file is missing.' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename(book.originalFilename || 'formula-book.pdf')}"`);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(absolute);
    } catch {
      return res.status(400).json({ error: 'Invalid PDF storage path' });
    }
  });

  router.get('/assets/:id/thumbnail', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const payload = verifyFormulaBookPdfToken(String(req.query.token || ''));
    if (!payload || payload.sid !== req.params.id) return res.status(401).json({ error: 'Invalid or expired thumbnail link' });
    if (!payload.adm) return res.status(403).json({ error: 'Original documents are available to administrators only.' });
    const book = await prisma.formulaBookPdf.findUnique({
      where: { id: req.params.id },
      select: { id: true, courseId: true, publicationStatus: true, storageKey: true, pdfVersion: true }
    });
    if (!book || !book.storageKey) return res.status(404).json({ error: 'PDF not found' });
    try {
      const pdfPath = resolveFormulaBookKey(book.storageKey);
      if (!fs.existsSync(pdfPath)) return res.status(404).json({ error: 'PDF file is missing.' });
      const thumbnailKey = formulaBookThumbnailKey(book.id, book.pdfVersion || 'v1');
      const thumbnailPath = resolveFormulaBookThumbnailKey(thumbnailKey);
      await generatePdfThumbnail(pdfPath, thumbnailPath);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
      return res.sendFile(thumbnailPath);
    } catch (err) {
      console.error('[formula-books.thumbnail]', { id: req.params.id, message: err?.message });
      return res.status(404).json({ error: 'PDF thumbnail is not available' });
    }
  });

  router.get('/search', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ q, results: [], total: 0 });
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
    const page = Math.max(1, Number(req.query.page) || 1);
    const data = await searchFormulaBookPdfs(prisma, {
      q,
      user: req.user,
      courseId: req.query.courseId || null,
      volumeId: req.query.volumeId || null,
      moduleId: req.query.moduleId || null,
      topicId: req.query.topicId || null,
      conceptId: req.query.conceptId || null,
      year: req.query.year ? Number(req.query.year) : null,
      includeDrafts: req.user.role === 'ADMIN',
      limit,
      offset: (page - 1) * limit
    });
    return res.json({ q, page, limit, ...data });
  });

  router.get('/', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const allowed = req.user.role === 'ADMIN'
      ? null
      : (await prisma.enrollment.findMany({ where: { userId: req.user.id }, select: { courseId: true } })).map(row => row.courseId);
    const where = {
      ...(req.user.role === 'ADMIN' ? {} : { publicationStatus: 'PUBLISHED' }),
      ...(allowed ? { courseId: { in: allowed } } : {}),
      ...(req.query.courseId ? { courseId: req.query.courseId } : {}),
      ...(req.query.volumeId ? { volumeId: req.query.volumeId } : {}),
      ...(req.query.year ? { year: Number(req.query.year) } : {}),
      ...(req.query.q ? { OR: [{ title: { contains: String(req.query.q), mode: 'insensitive' } }, { description: { contains: String(req.query.q), mode: 'insensitive' } }] } : {})
    };
    const mapFilters = [];
    if (req.query.moduleId) mapFilters.push({ moduleId: req.query.moduleId });
    if (req.query.topicId) mapFilters.push({ topicId: req.query.topicId });
    if (req.query.conceptId) mapFilters.push({ conceptId: req.query.conceptId });
    if (mapFilters.length) where.AND = mapFilters.map(filter => ({ pageMaps: { some: filter } }));
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 24));
    const [total, books] = await Promise.all([
      prisma.formulaBookPdf.count({ where }),
      prisma.formulaBookPdf.findMany({ where, include: BOOK_INCLUDE, orderBy: { year: 'desc' }, skip: (page - 1) * limit, take: limit })
    ]);
    return res.json({ books: books.map(stripBook), total, page, limit });
  });

  router.get('/admin', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const q = String(req.query.q || '').trim();
    const where = {
      ...(req.query.courseId ? { courseId: req.query.courseId } : {}),
      ...(req.query.volumeId ? { volumeId: req.query.volumeId } : {}),
      ...(req.query.year ? { year: Number(req.query.year) } : {}),
      ...(req.query.status ? { publicationStatus: req.query.status } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }, { keywords: { has: q } }] } : {})
    };
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const [total, books] = await Promise.all([
      prisma.formulaBookPdf.count({ where }),
      prisma.formulaBookPdf.findMany({ where, include: BOOK_INCLUDE, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit })
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ books: books.map(stripBook), total, page, limit });
  });

  router.post('/admin/reindex-pdfs', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean).slice(0, 100) : null;
    const rows = await prisma.formulaBookPdf.findMany({
      where: ids && ids.length ? { id: { in: ids } } : {},
      select: { id: true, storageKey: true, pendingStorageKey: true }
    });
    const results = [];
    let queued = 0;
    let missingFiles = 0;
    for (const row of rows) {
      if (isFormulaBookPdfProcessing(row.id)) { results.push({ id: row.id, status: 'ALREADY_PROCESSING' }); continue; }
      const key = row.pendingStorageKey || row.storageKey;
      let exists = false;
      try { exists = Boolean(key && fs.existsSync(resolveFormulaBookKey(key))); } catch { exists = false; }
      if (!exists) { missingFiles += 1; results.push({ id: row.id, status: 'MISSING_FILE', error: 'Original PDF file is missing from storage.' }); continue; }
      await prisma.formulaBookPdf.update({
        where: { id: row.id },
        data: { processingStatus: PROCESSING_STATUS.UPLOADED, searchIndexStatus: SEARCH_INDEX_STATUS.PENDING, processingError: null, processingWarning: null, processingAttempts: 0, indexedPageCount: 0, searchablePageCount: 0 }
      });
      enqueueFormulaBookPdf(row.id);
      queued += 1;
      results.push({ id: row.id, status: 'QUEUED' });
    }
    return res.json({ ok: true, total: rows.length, queued, missingFiles, results });
  });

  router.post('/upload', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), upload.single('file'), async (req, res) => {
    const file = req.file;
    try {
      if (!file) return res.status(400).json({ error: 'A PDF file is required.' });
      const courseId = String(req.body.courseId || '').trim();
      const volumeId = String(req.body.volumeId || '').trim();
      const validation = await validateCourseVolume(prisma, courseId, volumeId);
      if (validation.errors.length) return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
      let parsed;
      try { parsed = await inspectPdfSource({ filePath: file.path }); } catch (err) { return res.status(400).json({ error: err?.message || 'Could not read this PDF.' }); }
      if (!parsed.pageCount || parsed.pageCount < 1) return res.status(400).json({ error: 'No pages could be read from this PDF.' });

      const id = crypto.randomUUID();
      const version = `pdf-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const destination = path.join(formulaBookDir(id), 'versions', version, 'original.pdf');
      await moveFile(file.path, destination);
      const hash = await hashFile(destination);
      const stat = await fs.promises.stat(destination);
      const title = String(req.body.title || '').trim() || path.basename(file.originalname, path.extname(file.originalname)) || 'Formula Book';
      const book = await prisma.formulaBookPdf.create({
        data: {
          id,
          title: title.slice(0, 300),
          description: String(req.body.description || '').trim().slice(0, 10000) || null,
          level: validation.course.level,
          courseId,
          volumeId,
          year: Number(req.body.year) || 2026,
          keywords: parseArray(req.body.keywords).map(v => String(v).trim()).filter(Boolean).slice(0, 40),
          originalFilename: safeFilename(file.originalname),
          storageKey: formulaBookKey('books', id, 'versions', version, 'original.pdf'),
          fileHash: hash,
          fileSize: stat.size,
          pageCount: parsed.pageCount,
          indexedPageCount: 0,
          searchablePageCount: 0,
          pdfVersion: version,
          processingStatus: PROCESSING_STATUS.UPLOADED,
          searchIndexStatus: SEARCH_INDEX_STATUS.PENDING,
          publicationStatus: PUBLICATION_STATUS.DRAFT,
          createdById: req.user.id
        },
        include: BOOK_INCLUDE
      });
      enqueueFormulaBookPdf(id);
      return res.status(201).json({ book: stripBook(book), message: 'Formula Book PDF uploaded. Processing and search indexing have started.' });
    } catch (err) {
      console.error('[formula-books.upload]', err);
      return res.status(500).json({ error: err?.message || 'Failed to upload formula book PDF' });
    } finally { cleanupTemp(file); }
  });

  router.get('/:id/pdf-access', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, include: BOOK_INCLUDE });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    if (!(await canAccess(prisma, req.user, book))) return res.status(403).json({ error: 'You do not have access to this Formula Book.' });
    if (!book.storageKey) return res.status(404).json({ error: 'PDF not found' });
    const isAdmin = req.user.role === 'ADMIN';
    return res.json({
      book: stripBook(book),
      ...(isAdmin
        ? { pdfUrl: signedFormulaBookPdfUrl({ id: book.id, userId: req.user.id, admin: true, version: book.pdfVersion }), canDownload: true }
        : { pdfUrl: null, canDownload: false }),
      viewerMode: 'protected-pages',
      pageBaseUrl: `/api/formula-books/${encodeURIComponent(book.id)}/pages`,
      watermark: isAdmin ? null : await buildDocumentWatermark(prisma, req.user),
      pageCount: book.pageCount,
      processingStatus: book.processingStatus,
      searchIndexStatus: book.searchIndexStatus
    });
  });

  router.get('/:id/pages/:page', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({
      where: { id: req.params.id },
      select: { id: true, courseId: true, publicationStatus: true, storageKey: true, pdfVersion: true, pageCount: true }
    });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    if (!(await canAccess(prisma, req.user, book))) return res.status(403).json({ error: 'You do not have access to this Formula Book.' });
    if (!book.storageKey) return res.status(404).json({ error: 'PDF not found' });
    const page = Number(req.params.page);
    if (!Number.isInteger(page) || page < 1 || (book.pageCount && page > book.pageCount)) {
      return res.status(400).json({ error: 'Invalid page number.' });
    }
    const width = Math.max(160, Math.min(3200, Math.round(Number(req.query.width) || 1800)));
    try {
      const absolute = resolveFormulaBookKey(book.storageKey);
      const cachePath = resolveFormulaBookKey(formulaBookKey('books', safeSegment(book.id), 'versions', safeSegment(book.pdfVersion || 'v1'), 'pages', `page-${page}-${width}.png`));
      const rendered = await renderPdfPage(absolute, cachePath, { page, width });
      setProtectedPreviewHeaders(res, 'image/png');
      return res.sendFile(rendered);
    } catch (err) {
      if (err?.code === 'RENDERER_MISSING') return res.status(503).json({ error: 'Protected preview rendering is unavailable.' });
      if (err?.code === 'PDF_MISSING') return res.status(404).json({ error: 'PDF file is missing.' });
      console.error('[formula-books.page]', { id: req.params.id, page, message: err?.message });
      return res.status(500).json({ error: 'Could not render this page.' });
    }
  });

  router.get('/:id/search', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, select: { id: true, courseId: true, publicationStatus: true } });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    if (!(await canAccess(prisma, req.user, book))) return res.status(403).json({ error: 'You do not have access to this Formula Book.' });
    const q = String(req.query.q || '').trim();
    const baseResults = await searchWithinFormulaBook(prisma, book.id, q);
    const results = await enrichSearchResultsWithRects(prisma, { resourceType: PDF_RESOURCE_TYPES.FORMULA_BOOK, resourceId: book.id, term: q, results: baseResults });
    return res.json({ q, results, total: results.length });
  });

  router.get('/:id/navigation', requireAuth(), blockDuringActiveSecureExam(prisma), reader.navigation);
  router.get('/:id/navigation/pages/:page', requireAuth(), blockDuringActiveSecureExam(prisma), reader.pageMetadata);
  router.get('/:id/related', requireAuth(), blockDuringActiveSecureExam(prisma), reader.related);
  router.get('/:id/section-mappings', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), reader.getSectionMappings);
  router.put('/:id/section-mappings', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), reader.putSectionMappings);
  router.post('/:id/rebuild-navigation', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), reader.rebuildNavigation);
  router.post('/:id/auto-map', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), reader.autoMapSections);

  router.get('/:id/page-maps', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const maps = await prisma.formulaBookPdfPageMap.findMany({
      where: { formulaBookPdfId: req.params.id },
      include: { module: true, topic: true, concept: true },
      orderBy: { pageStart: 'asc' }
    });
    return res.json({ mappings: maps });
  });

  router.put('/:id/page-maps', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, select: { id: true, volumeId: true, pageCount: true } });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    const mappings = Array.isArray(req.body.mappings) ? req.body.mappings : [];
    const normalized = [];
    for (const raw of mappings) {
      const pageStart = Number(raw.pageStart);
      const pageEnd = Number(raw.pageEnd ?? raw.pageStart);
      if (!Number.isInteger(pageStart) || !Number.isInteger(pageEnd) || pageStart < 1 || pageEnd < pageStart || pageEnd > book.pageCount) {
        return res.status(400).json({ error: `Invalid page range: ${raw.pageStart}-${raw.pageEnd}` });
      }
      if (raw.moduleId) {
        const moduleRecord = await prisma.module.findUnique({ where: { id: raw.moduleId }, select: { id: true, volumeId: true } });
        if (!moduleRecord || moduleRecord.volumeId !== book.volumeId) return res.status(400).json({ error: 'Mapped module does not belong to this Formula Book Volume.' });
      }
      if (raw.topicId) {
        const topic = await prisma.topic.findUnique({ where: { id: raw.topicId }, select: { id: true, module: { select: { volumeId: true } } } });
        if (!topic || topic.module?.volumeId !== book.volumeId) return res.status(400).json({ error: 'Mapped topic does not belong to this Formula Book Volume.' });
      }
      if (raw.conceptId) {
        const concept = await prisma.concept.findUnique({ where: { id: raw.conceptId }, select: { id: true, topic: { select: { module: { select: { volumeId: true } } } } } });
        if (!concept || concept.topic?.module?.volumeId !== book.volumeId) return res.status(400).json({ error: 'Mapped concept does not belong to this Formula Book Volume.' });
      }
      normalized.push({ formulaBookPdfId: book.id, pageStart, pageEnd, moduleId: raw.moduleId || null, topicId: raw.topicId || null, conceptId: raw.conceptId || null });
    }
    await prisma.$transaction([
      prisma.formulaBookPdfPageMap.deleteMany({ where: { formulaBookPdfId: book.id } }),
      ...(normalized.length ? [prisma.formulaBookPdfPageMap.createMany({ data: normalized })] : [])
    ]);
    return res.json({ ok: true, count: normalized.length });
  });

  router.post('/:id/replace', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), upload.single('file'), async (req, res) => {
    const file = req.file;
    try {
      const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id } });
      if (!book) return res.status(404).json({ error: 'Formula Book not found' });
      if (!file) return res.status(400).json({ error: 'A PDF file is required.' });
      let parsed;
      try { parsed = await inspectPdfSource({ filePath: file.path }); } catch (err) { return res.status(400).json({ error: err?.message || 'Could not read this PDF.' }); }
      if (!parsed.pageCount || parsed.pageCount < 1) return res.status(400).json({ error: 'No pages could be read from this PDF.' });
      const version = `pdf-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const destination = path.join(formulaBookDir(book.id), 'versions', version, 'original.pdf');
      await moveFile(file.path, destination);
      const updated = await prisma.formulaBookPdf.update({
        where: { id: book.id },
        data: {
          pendingStorageKey: formulaBookKey('books', book.id, 'versions', version, 'original.pdf'),
          pendingFileHash: await hashFile(destination),
          pendingFileSize: (await fs.promises.stat(destination)).size,
          pendingPdfVersion: version,
          pendingFilename: safeFilename(file.originalname),
          pendingPageCount: parsed.pageCount,
          processingStatus: PROCESSING_STATUS.UPLOADED,
          searchIndexStatus: SEARCH_INDEX_STATUS.PENDING,
          processingError: null,
          processingWarning: null,
          processingAttempts: 0,
          indexedPageCount: 0,
          searchablePageCount: 0
        },
        include: BOOK_INCLUDE
      });
      enqueueFormulaBookPdf(book.id);
      return res.json({ book: stripBook(updated), message: 'Replacement PDF uploaded. The current PDF stays available until indexing succeeds.' });
    } catch (err) {
      console.error('[formula-books.replace]', err);
      return res.status(500).json({ error: err?.message || 'Failed to replace PDF' });
    } finally { cleanupTemp(file); }
  });

  router.put('/:id', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id } });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    const courseId = String(req.body.courseId || book.courseId);
    const volumeId = String(req.body.volumeId || book.volumeId);
    const validation = await validateCourseVolume(prisma, courseId, volumeId);
    if (validation.errors.length) return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
    const requestedPublication = req.body.publicationStatus;
    if (requestedPublication && !['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(String(requestedPublication).toUpperCase())) {
      return res.status(400).json({ error: 'Invalid publication status.' });
    }
    const nextStatus = requestedPublication
      ? normalizePublicationStatus(requestedPublication, book.publicationStatus)
      : book.publicationStatus;
    if (nextStatus === PUBLICATION_STATUS.PUBLISHED && book.publicationStatus !== PUBLICATION_STATUS.PUBLISHED) {
      const blockReason = getPublicationBlockReason(book, { subject: 'Formula Book PDF' });
      if (blockReason) return res.status(400).json({ error: blockReason });
    }
    const updated = await prisma.formulaBookPdf.update({
      where: { id: book.id },
      data: {
        ...(req.body.title ? { title: String(req.body.title).trim().slice(0, 300) } : {}),
        ...(typeof req.body.description !== 'undefined' ? { description: String(req.body.description || '').trim().slice(0, 10000) || null } : {}),
        ...(typeof req.body.keywords !== 'undefined' ? { keywords: parseArray(req.body.keywords) } : {}),
        ...(req.body.year ? { year: Number(req.body.year) } : {}),
        courseId, volumeId, level: validation.course.level,
        publicationStatus: nextStatus
      },
      include: BOOK_INCLUDE
    });
    return res.json({ book: stripBook(updated) });
  });

  router.post('/:id/reindex', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id } });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    if (isFormulaBookPdfProcessing(book.id)) {
      return res.status(409).json({ error: 'This Formula Book PDF is already being processed.' });
    }
    const sourceKey = book.pendingStorageKey || book.storageKey;
    if (!sourceKey) return res.status(400).json({ error: 'Original PDF file is missing from storage.' });
    try {
      if (!fs.existsSync(resolveFormulaBookKey(sourceKey))) {
        return res.status(400).json({ error: 'Original PDF file is missing from storage. Upload a replacement PDF before retrying.' });
      }
    } catch {
      return res.status(400).json({ error: 'Original PDF storage path is invalid.' });
    }
    await prisma.formulaBookPdf.update({
      where: { id: book.id },
      data: {
        processingStatus: PROCESSING_STATUS.UPLOADED,
        searchIndexStatus: SEARCH_INDEX_STATUS.PENDING,
        processingError: null,
        processingWarning: null,
        processingAttempts: 0,
        indexedPageCount: 0,
        searchablePageCount: 0
      }
    });
    enqueueFormulaBookPdf(book.id);
    return res.json({ ok: true, message: 'Formula Book PDF re-indexing queued. Existing pages and publication status are preserved until processing completes.' });
  });

  router.get('/:id/download', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, select: { id: true, courseId: true, publicationStatus: true, storageKey: true, originalFilename: true } });
    if (!book || !book.storageKey) return res.status(404).json({ error: 'PDF not found' });
    try { return res.download(resolveFormulaBookKey(book.storageKey), book.originalFilename || 'formula-book.pdf'); }
    catch { return res.status(400).json({ error: 'Invalid PDF storage path' }); }
  });

  router.get('/:id', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, include: BOOK_INCLUDE });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    if (!(await canAccess(prisma, req.user, book))) return res.status(403).json({ error: 'You do not have access to this Formula Book.' });
    return res.json({ book: stripBook(book) });
  });

  router.delete('/:id', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
    const book = await prisma.formulaBookPdf.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!book) return res.status(404).json({ error: 'Formula Book not found' });
    await prisma.formulaBookPdf.delete({ where: { id: book.id } });
    removeFormulaBookStorage(book.id);
    await deletePdfNavigation(prisma, PDF_RESOURCE_TYPES.FORMULA_BOOK, book.id);
    return res.json({ ok: true });
  });

  return router;
}
