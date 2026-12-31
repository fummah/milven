import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { formulaBookPdfsRouter } from '../src/routes/formulaBookPdfs.js';
import { moduleNotePdfsRouter } from '../src/routes/moduleNotePdfs.js';
import { summarySheetsRouter } from '../src/routes/summarySheets.js';
import {
  initFormulaBookPdfWorker,
  reconcileFormulaBookPdfs,
  enqueueFormulaBookPdf,
  isFormulaBookPdfProcessing
} from '../src/lib/formulaBooks/worker.js';
import { initModuleNotePdfWorker } from '../src/lib/moduleNotePdfs/worker.js';
import { initSummarySheetWorker } from '../src/lib/summarySheets/worker.js';
import { formulaBookDir, formulaBookKey } from '../src/lib/formulaBooks/storage.js';

const enabled = Boolean(process.env.DATABASE_URL);
const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(here, 'fixtures', 'formula-sample.pdf');

function token(user) {
  return jwt.sign({ sub: user.id, role: user.role, level: user.level }, process.env.JWT_SECRET ?? 'dev_secret');
}

function auth(user) {
  return { Authorization: `Bearer ${token(user)}` };
}

async function uploadPdf(base, url, file, fields, user) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)], { type: 'application/pdf' }), 'formula-sample.pdf');
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value ?? ''));
  return fetch(`${base}${url}`, { method: 'POST', headers: auth(user), body: form });
}

async function waitForStatus(prisma, delegateName, id, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const row = await prisma[delegateName].findUnique({ where: { id } });
    if (row?.processingStatus === 'READY') return row;
    if (row?.processingStatus === 'FAILED') throw new Error(`Processing failed for ${id}: ${row.processingError}`);
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${delegateName} ${id} to become READY`);
}

test('uploaded PDFs complete the full lifecycle, publish without refresh, and stay protected for students', { skip: !enabled }, async () => {
  const tempRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'milven-pdf-lifecycle-'));
  process.env.FORMULA_BOOK_STORAGE_DIR = path.join(tempRoot, 'formula-books');
  process.env.MODULE_NOTE_PDF_STORAGE_DIR = path.join(tempRoot, 'module-note-pdfs');
  process.env.SUMMARY_SHEET_STORAGE_DIR = path.join(tempRoot, 'summary-sheets');
  process.env.PDF_OCR_ENABLED = '0';

  const prisma = new PrismaClient();
  const ids = { formulaBookIds: [], moduleNoteIds: [], summarySheetIds: [], courseIds: [], volumeIds: [], moduleIds: [], userIds: [] };
  let server;
  try {
    initFormulaBookPdfWorker(prisma);
    initModuleNotePdfWorker(prisma);
    initSummarySheetWorker(prisma);

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const admin = await prisma.user.create({
      data: { email: `pdf-admin-${stamp}@example.test`, passwordHash: 'not-a-real-password', role: 'ADMIN', level: 'LEVEL2' }
    });
    const student = await prisma.user.create({
      data: { email: `pdf-student-${stamp}@example.test`, passwordHash: 'not-a-real-password', role: 'STUDENT', level: 'LEVEL2' }
    });
    const outsider = await prisma.user.create({
      data: { email: `pdf-outsider-${stamp}@example.test`, passwordHash: 'not-a-real-password', role: 'STUDENT', level: 'LEVEL2' }
    });
    ids.userIds.push(admin.id, student.id, outsider.id);

    const course = await prisma.course.create({ data: { name: `PDF Lifecycle ${stamp}`, level: 'LEVEL2', active: true } });
    const otherCourse = await prisma.course.create({ data: { name: `PDF Other ${stamp}`, level: 'LEVEL2', active: true } });
    ids.courseIds.push(course.id, otherCourse.id);
    const volume = await prisma.volume.create({ data: { name: `PDF Volume ${stamp}` } });
    ids.volumeIds.push(volume.id);
    await prisma.courseVolume.create({ data: { courseId: course.id, volumeId: volume.id, order: 1 } });
    const learningModule = await prisma.module.create({ data: { name: `PDF Module ${stamp}`, level: 'LEVEL2', courseId: course.id, volumeId: volume.id, order: 1 } });
    ids.moduleIds.push(learningModule.id);
    await prisma.enrollment.create({ data: { userId: student.id, courseId: course.id } });

    const app = express();
    app.use(express.json());
    app.use('/api/formula-books', formulaBookPdfsRouter(prisma));
    app.use('/api/module-note-pdfs', moduleNotePdfsRouter(prisma));
    app.use('/api/summary-sheets', summarySheetsRouter(prisma));
    server = await new Promise(resolve => {
      const listening = app.listen(0, () => resolve(listening));
    });
    const base = `http://127.0.0.1:${server.address().port}`;

    const upload = await uploadPdf(base, '/api/formula-books/upload', fixturePath, {
      courseId: course.id,
      volumeId: volume.id,
      title: `Formula Book ${stamp}`,
      year: 2027
    }, admin);
    const uploaded = await upload.json();
    assert.equal(upload.status, 201, JSON.stringify(uploaded));
    const bookId = uploaded.book.id;
    ids.formulaBookIds.push(bookId);
    assert.equal(uploaded.book.processingStatus, 'UPLOADED');
    assert.equal(uploaded.book.processingAttempts, 0);
    assert.equal(uploaded.book.publicationStatus, 'DRAFT');

    const ready = await waitForStatus(prisma, 'formulaBookPdf', bookId);
    assert.equal(ready.searchIndexStatus, 'READY');
    assert.equal(ready.pageCount, 4);
    assert.equal(ready.indexedPageCount, 4);
    assert.equal(ready.searchablePageCount, 2);
    assert.match(ready.processingWarning, /No extractable text found on 2 pages \(2, 3\)/);
    const storedPages = await prisma.formulaBookPdfPage.findMany({ where: { formulaBookPdfId: bookId }, orderBy: { pageNumber: 'asc' } });
    assert.equal(storedPages.length, 4);
    assert.deepEqual(storedPages.map(page => page.extractionStatus), ['INDEXED', 'NO_TEXT', 'NO_TEXT', 'INDEXED']);
    assert.match(storedPages[0].text, /Formula:/);
    assert.match(storedPages[3].text, /Search term present/);

    // READY and DRAFT are independent; students still cannot see the draft.
    const draftAccess = await fetch(`${base}/api/formula-books/${bookId}/pdf-access`, { headers: auth(student) });
    assert.equal(draftAccess.status, 403);
    const draftList = await (await fetch(`${base}/api/formula-books`, { headers: auth(student) })).json();
    assert.equal(draftList.books.some(book => book.id === bookId), false);

    const publish = await fetch(`${base}/api/formula-books/${bookId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicationStatus: 'PUBLISHED' })
    });
    assert.equal(publish.status, 200, await publish.text());

    const studentAccess = await fetch(`${base}/api/formula-books/${bookId}/pdf-access`, { headers: auth(student) });
    assert.equal(studentAccess.status, 200);
    const accessBody = await studentAccess.json();
    assert.equal(accessBody.pdfUrl, null);
    assert.equal(accessBody.canDownload, false);
    assert.equal(accessBody.processingStatus, 'READY');
    const studentDownload = await fetch(`${base}/api/formula-books/${bookId}/download`, { headers: auth(student) });
    assert.equal(studentDownload.status, 403);
    const outsiderAccess = await fetch(`${base}/api/formula-books/${bookId}/pdf-access`, { headers: auth(outsider) });
    assert.equal(outsiderAccess.status, 403);
    const search = await (await fetch(`${base}/api/formula-books/${bookId}/search?q=Formula`, { headers: auth(student) })).json();
    assert.equal(search.results[0]?.pageNumber, 1);
    assert.ok(Array.isArray(search.results[0]?.rects), 'indexed word boxes provide exact search highlight rectangles');
    const navResponse = await fetch(`${base}/api/formula-books/${bookId}/navigation`, { headers: auth(student) });
    assert.equal(navResponse.status, 200);
    const navigation = await navResponse.json();
    assert.equal(navigation.navigation.pageCount, 4);
    assert.equal(navigation.navigation.pages.length, 4);
    assert.equal(navigation.navigation.hasMetadata, true);
    assert.ok(navigation.navigation.pages[0].width > 0);
    const pageMetaResponse = await fetch(`${base}/api/formula-books/${bookId}/navigation/pages/1`, { headers: auth(student) });
    assert.equal(pageMetaResponse.status, 200);
    const pageMeta = await pageMetaResponse.json();
    assert.ok(Array.isArray(pageMeta.page.links));
    const relatedResponse = await fetch(`${base}/api/formula-books/${bookId}/related?page=1`, { headers: auth(student) });
    assert.equal(relatedResponse.status, 200);
    assert.ok(Array.isArray((await relatedResponse.json()).related));
    const outsiderNav = await fetch(`${base}/api/formula-books/${bookId}/navigation`, { headers: auth(outsider) });
    assert.equal(outsiderNav.status, 403);
    const outsiderRelated = await fetch(`${base}/api/formula-books/${bookId}/related?page=1`, { headers: auth(outsider) });
    assert.equal(outsiderRelated.status, 403);
    const studentMappingWrite = await fetch(`${base}/api/formula-books/${bookId}/section-mappings`, {
      method: 'PUT',
      headers: { ...auth(student), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings: [] })
    });
    assert.equal(studentMappingWrite.status, 403);
    const adminMappingSave = await fetch(`${base}/api/formula-books/${bookId}/section-mappings`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings: [{ title: 'Formula Basics', pageStart: 1, pageEnd: 1 }] })
    });
    assert.equal(adminMappingSave.status, 200, await adminMappingSave.text());
    const mappedNavigation = await (await fetch(`${base}/api/formula-books/${bookId}/navigation`, { headers: auth(student) })).json();
    assert.equal(mappedNavigation.navigation.sections[0].title, 'Formula Basics');
    assert.equal(mappedNavigation.navigation.sections[0].source, 'manual');
    await prisma.pdfSectionMapping.deleteMany({ where: { resourceId: bookId } });
    const listed = await (await fetch(`${base}/api/formula-books`, { headers: auth(student) })).json();
    assert.equal(listed.books.some(book => book.id === bookId), true);

    // A failed document explains why publication is blocked and can be re-indexed
    // from the stored original without re-uploading or losing pages/publication.
    const failedUpload = await uploadPdf(base, '/api/formula-books/upload', fixturePath, {
      courseId: course.id,
      volumeId: volume.id,
      title: `Failed Formula Book ${stamp}`,
      year: 2027
    }, admin);
    const failedBody = await failedUpload.json();
    assert.equal(failedUpload.status, 201, JSON.stringify(failedBody));
    const failedId = failedBody.book.id;
    ids.formulaBookIds.push(failedId);
    await waitForStatus(prisma, 'formulaBookPdf', failedId);
    await prisma.formulaBookPdf.update({
      where: { id: failedId },
      data: { processingStatus: 'INDEXING', searchIndexStatus: 'INDEXING', indexedPageCount: 2 }
    });
    const indexingBlocked = await fetch(`${base}/api/formula-books/${failedId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicationStatus: 'PUBLISHED' })
    });
    assert.equal(indexingBlocked.status, 400);
    assert.equal((await indexingBlocked.json()).error, 'Search indexing is still in progress: 2 of 4 pages.');
    await prisma.formulaBookPdf.update({
      where: { id: failedId },
      data: { processingStatus: 'FAILED', searchIndexStatus: 'FAILED', processingError: 'Simulated extractor failure', indexedPageCount: 0 }
    });
    const blocked = await fetch(`${base}/api/formula-books/${failedId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicationStatus: 'PUBLISHED' })
    });
    assert.equal(blocked.status, 400);
    assert.equal((await blocked.json()).error, 'PDF indexing failed. Retry processing to continue.');
    const reindex = await fetch(`${base}/api/formula-books/${failedId}/reindex`, { method: 'POST', headers: auth(admin) });
    assert.equal(reindex.status, 200, await reindex.text());
    const reindexed = await waitForStatus(prisma, 'formulaBookPdf', failedId);
    assert.equal(reindexed.publicationStatus, 'DRAFT');
    assert.equal(reindexed.pageCount, 4);
    assert.equal(await prisma.formulaBookPdfPage.count({ where: { formulaBookPdfId: failedId } }), 4);
    const publishRetry = await fetch(`${base}/api/formula-books/${failedId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicationStatus: 'PUBLISHED' })
    });
    assert.equal(publishRetry.status, 200, await publishRetry.text());

    // Interrupted container job: partial pages + INDEXING with the original PDF
    // present resumes automatically and de-duplicates repeated queue requests.
    const interruptedId = `interrupted-${stamp}`;
    const interruptedKey = formulaBookKey('books', interruptedId, 'versions', 'v-interrupted', 'original.pdf');
    const interruptedPath = path.join(formulaBookDir(interruptedId), 'versions', 'v-interrupted', 'original.pdf');
    await fs.promises.mkdir(path.dirname(interruptedPath), { recursive: true });
    await fs.promises.copyFile(fixturePath, interruptedPath);
    await prisma.formulaBookPdf.create({
      data: {
        id: interruptedId,
        title: `Interrupted Formula Book ${stamp}`,
        level: 'LEVEL2',
        courseId: course.id,
        volumeId: volume.id,
        year: 2027,
        originalFilename: 'formula-sample.pdf',
        storageKey: interruptedKey,
        fileHash: 'fixture-hash',
        fileSize: 4226,
        pageCount: 4,
        pdfVersion: 'v-interrupted',
        processingStatus: 'INDEXING',
        searchIndexStatus: 'INDEXING',
        publicationStatus: 'DRAFT',
        processingAttempts: 1
      }
    });
    ids.formulaBookIds.push(interruptedId);
    await prisma.formulaBookPdfPage.create({
      data: { formulaBookPdfId: interruptedId, pageNumber: 1, text: 'Partial previous attempt', normalizedText: 'Partial previous attempt' }
    });
    const interruptedRecovery = await reconcileFormulaBookPdfs(prisma);
    assert.ok(interruptedRecovery.enqueued >= 1);
    assert.equal(isFormulaBookPdfProcessing(interruptedId), true);
    assert.equal(enqueueFormulaBookPdf(interruptedId), false, 'duplicate queue requests must be ignored');
    const recovered = await waitForStatus(prisma, 'formulaBookPdf', interruptedId);
    assert.equal(recovered.pageCount, 4);
    assert.equal(recovered.indexedPageCount, 4);
    assert.equal(recovered.searchablePageCount, 2);
    assert.equal(await prisma.formulaBookPdfPage.count({ where: { formulaBookPdfId: interruptedId } }), 4);

    // Stuck document whose pages were actually fully persisted is verified and
    // corrected to READY without blindly changing incomplete documents.
    const verifiedId = `verified-${stamp}`;
    const verifiedKey = formulaBookKey('books', verifiedId, 'versions', 'v-verified', 'original.pdf');
    const verifiedPath = path.join(formulaBookDir(verifiedId), 'versions', 'v-verified', 'original.pdf');
    await fs.promises.mkdir(path.dirname(verifiedPath), { recursive: true });
    await fs.promises.copyFile(fixturePath, verifiedPath);
    await prisma.formulaBookPdf.create({
      data: {
        id: verifiedId,
        title: `Verified Formula Book ${stamp}`,
        level: 'LEVEL2',
        courseId: course.id,
        volumeId: volume.id,
        year: 2027,
        originalFilename: 'formula-sample.pdf',
        storageKey: verifiedKey,
        fileHash: 'fixture-hash',
        fileSize: 4226,
        pageCount: 4,
        indexedPageCount: 0,
        pdfVersion: 'v-verified',
        processingStatus: 'FAILED',
        searchIndexStatus: 'FAILED',
        processingError: 'Legacy indexing status mismatch',
        publicationStatus: 'DRAFT'
      }
    });
    ids.formulaBookIds.push(verifiedId);
    await prisma.formulaBookPdfPage.createMany({
      data: [
        { formulaBookPdfId: verifiedId, pageNumber: 1, text: 'Formula: R = rf', normalizedText: 'Formula: R = rf' },
        { formulaBookPdfId: verifiedId, pageNumber: 2, text: null, normalizedText: null },
        { formulaBookPdfId: verifiedId, pageNumber: 3, text: null, normalizedText: null },
        { formulaBookPdfId: verifiedId, pageNumber: 4, text: 'Search term', normalizedText: 'Search term' }
      ]
    });
    const reconcileResult = await reconcileFormulaBookPdfs(prisma);
    assert.ok(reconcileResult.verified >= 1);
    const verified = await prisma.formulaBookPdf.findUnique({ where: { id: verifiedId } });
    assert.equal(verified.processingStatus, 'READY');
    assert.equal(verified.searchIndexStatus, 'READY');
    assert.equal(verified.indexedPageCount, 4);
    assert.equal(verified.searchablePageCount, 2);
    assert.equal(verified.publicationStatus, 'DRAFT', 'verification must not change publication status');
    assert.equal(await prisma.formulaBookPdfPage.count({ where: { formulaBookPdfId: verifiedId } }), 4);

    // Large PDF upload/processing keeps real progress and completes READY.
    const largeFixture = path.join(here, 'fixtures', 'formula-large.pdf');
    const largeUpload = await uploadPdf(base, '/api/formula-books/upload', largeFixture, {
      courseId: course.id,
      volumeId: volume.id,
      title: `Large Formula Book ${stamp}`,
      year: 2027
    }, admin);
    const largeBody = await largeUpload.json();
    assert.equal(largeUpload.status, 201, JSON.stringify(largeBody));
    const largeId = largeBody.book.id;
    ids.formulaBookIds.push(largeId);
    assert.equal(largeBody.book.pageCount, 120);
    const largeReady = await waitForStatus(prisma, 'formulaBookPdf', largeId, 60_000);
    assert.equal(largeReady.pageCount, 120);
    assert.equal(largeReady.indexedPageCount, 120);
    assert.equal(largeReady.searchablePageCount, 12);
    assert.match(largeReady.processingWarning, /No extractable text found on 108 pages/);
    assert.equal(await prisma.formulaBookPdfPage.count({ where: { formulaBookPdfId: largeId } }), 120);

    // Shared lifecycle for Module Notes PDFs
    const moduleUpload = await uploadPdf(base, '/api/module-note-pdfs/upload', fixturePath, {
      courseId: course.id,
      volumeId: volume.id,
      title: `Module Notes PDF ${stamp}`,
      year: 2027
    }, admin);
    const moduleBody = await moduleUpload.json();
    assert.equal(moduleUpload.status, 201, JSON.stringify(moduleBody));
    const moduleId = moduleBody.book.id;
    ids.moduleNoteIds.push(moduleId);
    const moduleReady = await waitForStatus(prisma, 'moduleNotePdf', moduleId);
    assert.equal(moduleReady.pageCount, 4);
    assert.equal(moduleReady.searchablePageCount, 2);
    const modulePublish = await fetch(`${base}/api/module-note-pdfs/${moduleId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicationStatus: 'PUBLISHED' })
    });
    assert.equal(modulePublish.status, 200, await modulePublish.text());
    const moduleAccess = await fetch(`${base}/api/module-note-pdfs/${moduleId}/pdf-access`, { headers: auth(student) });
    assert.equal(moduleAccess.status, 200);

    // Shared lifecycle for Summary Sheet PDFs (Learning Module level)
    const summaryUpload = await uploadPdf(base, '/api/summary-sheets/upload-pdf', fixturePath, {
      courseId: course.id,
      volumeId: volume.id,
      moduleId: learningModule.id,
      title: `Summary PDF ${stamp}`,
      year: 2027
    }, admin);
    const summaryBody = await summaryUpload.json();
    assert.equal(summaryUpload.status, 201, JSON.stringify(summaryBody));
    const summaryId = summaryBody.sheet.id;
    ids.summarySheetIds.push(summaryId);
    const summaryReady = await waitForStatus(prisma, 'summarySheet', summaryId);
    assert.equal(summaryReady.pdfPageCount, 4);
    assert.equal(summaryReady.searchablePageCount, 2);
    const summaryPublish = await fetch(`${base}/api/summary-sheets/${summaryId}`, {
      method: 'PUT',
      headers: { ...auth(admin), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PUBLISHED' })
    });
    assert.equal(summaryPublish.status, 200, await summaryPublish.text());
    const summaryAccess = await fetch(`${base}/api/summary-sheets/${summaryId}/pdf-access`, { headers: auth(student) });
    assert.equal(summaryAccess.status, 200);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (ids.summarySheetIds.length) await prisma.summarySheet.deleteMany({ where: { id: { in: ids.summarySheetIds } } }).catch(() => {});
    if (ids.moduleNoteIds.length) await prisma.moduleNotePdf.deleteMany({ where: { id: { in: ids.moduleNoteIds } } }).catch(() => {});
    if (ids.formulaBookIds.length) {
      await prisma.pdfSectionMapping.deleteMany({ where: { resourceId: { in: ids.formulaBookIds } } }).catch(() => {});
      await prisma.pdfNavigationPage.deleteMany({ where: { resourceId: { in: ids.formulaBookIds } } }).catch(() => {});
      await prisma.pdfNavigationDocument.deleteMany({ where: { resourceId: { in: ids.formulaBookIds } } }).catch(() => {});
      await prisma.formulaBookPdf.deleteMany({ where: { id: { in: ids.formulaBookIds } } }).catch(() => {});
    }
    if (ids.userIds.length) await prisma.enrollment.deleteMany({ where: { userId: { in: ids.userIds } } }).catch(() => {});
    if (ids.moduleIds.length) await prisma.module.deleteMany({ where: { id: { in: ids.moduleIds } } }).catch(() => {});
    if (ids.courseIds.length) await prisma.courseVolume.deleteMany({ where: { courseId: { in: ids.courseIds } } }).catch(() => {});
    if (ids.volumeIds.length) await prisma.volume.deleteMany({ where: { id: { in: ids.volumeIds } } }).catch(() => {});
    if (ids.courseIds.length) await prisma.course.deleteMany({ where: { id: { in: ids.courseIds } } }).catch(() => {});
    if (ids.userIds.length) await prisma.user.deleteMany({ where: { id: { in: ids.userIds } } }).catch(() => {});
    await prisma.$disconnect();
    await fs.promises.rm(tempRoot, { recursive: true, force: true });
  }
});
