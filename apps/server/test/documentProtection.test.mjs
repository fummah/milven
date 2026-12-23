import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { summarySheetsRouter } from '../src/routes/summarySheets.js';
import { formulaBookPdfsRouter } from '../src/routes/formulaBookPdfs.js';
import { moduleNotePdfsRouter } from '../src/routes/moduleNotePdfs.js';
import { slidesRouter } from '../src/routes/slides.js';
import { pdfMappingRouter } from '../src/routes/pdfMapping.js';
import {
	buildDocumentWatermark,
	DOCUMENT_WATERMARK_SETTING_KEY,
	getDocumentWatermarkConfig,
	maskStudentIdentifier,
	mergeDocumentWatermarkConfig,
	setProtectedPreviewHeaders
} from '../src/lib/documentWatermark.js';
import { redactSensitiveUrl } from '../src/lib/redact.js';
import {
	legacyCurriculumDocumentPath,
	privateCurriculumDocumentPath,
	removeCurriculumDocumentFile,
	resolveCurriculumDocumentPath,
	safeCurriculumFilename,
	saveCurriculumDocumentBuffer
} from '../src/lib/curriculumDocuments.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev_secret';

function token(role = 'STUDENT', sub = role === 'ADMIN' ? 'admin1' : 'student1') {
	return jwt.sign({ sub, role, level: 'LEVEL1' }, JWT_SECRET);
}

async function withServer(router, mount, fn, prismaOverrides = {}) {
	const prisma = prismaOverrides;
	const app = express();
	app.use(express.json());
	app.use(mount, router(prisma));
	const server = app.listen(0);
	await new Promise(resolve => server.once('listening', resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	try {
		return await fn(base);
	} finally {
		server.closeAllConnections?.();
		await new Promise(resolve => server.close(resolve));
	}
}

function authHeaders(role = 'STUDENT', sub) {
	return { Authorization: `Bearer ${token(role, sub)}` };
}

test('document watermark configuration is sanitised and never exposes full identifiers', () => {
	const merged = mergeDocumentWatermarkConfig({ enabled: true, includeStudentName: false, includePersonalUse: 'nope' });
	assert.equal(merged.enabled, true);
	assert.equal(merged.includeStudentName, false);
	assert.equal(merged.includePersonalUse, true);
	assert.equal(merged.includeSchool, true);
	assert.equal(maskStudentIdentifier('student-123456'), '***3456');
	assert.equal(maskStudentIdentifier('ada@example.com'), 'a***a@example.com');
	assert.equal(maskStudentIdentifier(''), null);
});

test('watermark builder personalises student documents and skips admins or disabled settings', async () => {
	const prisma = {
		systemSetting: { findUnique: async () => null },
		user: {
			findUnique: async ({ where }) => ({
				id: where.id,
				firstName: 'Ada',
				lastName: 'Lovelace',
				email: 'ada@example.com'
			})
		}
	};
	assert.equal(DOCUMENT_WATERMARK_SETTING_KEY, 'documents.watermark');
	const config = await getDocumentWatermarkConfig(prisma);
	assert.equal(config.enabled, true);
	const studentWatermark = await buildDocumentWatermark(prisma, { id: 'student1', role: 'STUDENT' });
	assert.deepEqual(studentWatermark.lines, [
		'Milven Finance School',
		'Ada Lovelace',
		'Student ID: ***ent1',
		'Personal use only'
	]);
	assert.equal(await buildDocumentWatermark(prisma, { id: 'admin1', role: 'ADMIN' }), null);
	const disabledPrisma = {
		systemSetting: { findUnique: async () => ({ value: { enabled: false } }) },
		user: prisma.user
	};
	assert.equal(await buildDocumentWatermark(disabledPrisma, { id: 'student1', role: 'STUDENT' }), null);
});

test('sensitive access tokens are redacted from logged URLs', () => {
	const redacted = redactSensitiveUrl('/api/summary-sheets/assets/s1/pdf?token=secret.jwt.value&v=pdf-1&access_token=abc');
	assert.equal(redacted, '/api/summary-sheets/assets/s1/pdf?token=[REDACTED]&v=pdf-1&access_token=[REDACTED]');
	assert.equal(redactSensitiveUrl('/api/slides/library/presentations?courseId=c1'), '/api/slides/library/presentations?courseId=c1');
});

test('protected preview responses disable shared caching', () => {
	const headers = new Map();
	const res = { setHeader: (key, value) => headers.set(key.toLowerCase(), value) };
	setProtectedPreviewHeaders(res, 'image/png');
	assert.equal(headers.get('content-type'), 'image/png');
	assert.match(headers.get('cache-control'), /private/);
	assert.match(headers.get('cache-control'), /no-store/);
	assert.equal(headers.get('x-content-type-options'), 'nosniff');
});

test('curriculum documents use private storage and block path traversal', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'milven-curriculum-'));
	const previous = process.env.CURRICULUM_DOCUMENT_STORAGE_DIR;
	process.env.CURRICULUM_DOCUMENT_STORAGE_DIR = dir;
	try {
		assert.equal(safeCurriculumFilename('../../secret curriculum.pdf'), 'secret_curriculum.pdf');
		const saved = saveCurriculumDocumentBuffer('../../private-test.pdf', Buffer.from('%PDF-1.7\n'));
		assert.equal(saved.startsWith(dir), true);
		assert.equal(resolveCurriculumDocumentPath('private-test.pdf'), saved);
		assert.equal(privateCurriculumDocumentPath('private-test.pdf').startsWith(dir), true);
		assert.equal(legacyCurriculumDocumentPath('../escape.pdf'), null);
		removeCurriculumDocumentFile('private-test.pdf');
		assert.equal(resolveCurriculumDocumentPath('private-test.pdf'), null);
	} finally {
		if (previous === undefined) delete process.env.CURRICULUM_DOCUMENT_STORAGE_DIR;
		else process.env.CURRICULUM_DOCUMENT_STORAGE_DIR = previous;
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

function summaryPrisma({ activeExam = false, enrolled = true, resourceCourseId = 'c1' } = {}) {
	return {
		examAttempt: { findFirst: async ({ where }) => (activeExam && where.userId === 'student1' ? { id: 'a1', examId: 'e1' } : null) },
		mockExam: { findFirst: async () => null },
		systemSetting: { findUnique: async () => null },
		user: { findUnique: async () => ({ id: 'student1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) },
		enrollment: {
			findUnique: async ({ where }) => (
				enrolled && where.userId_courseId?.userId === 'student1' && where.userId_courseId?.courseId === 'c1'
					? { id: 'en1', status: 'ACTIVE', course: { active: true } }
					: null
			)
		},
		summarySheet: {
			findUnique: async ({ where }) => ({
				id: where.id,
				title: 'Rates and Returns',
				status: 'PUBLISHED',
				sourceType: 'UPLOADED_PDF',
				courseId: resourceCourseId,
				pdfStorageKey: 'sheets/s1/versions/v1/original.pdf',
				originalFilename: 'rates.pdf',
				pdfVersion: 'v1',
				pdfPageCount: 3,
				processingStatus: 'READY',
				searchIndexStatus: 'READY',
				course: { id: 'c1', name: 'CFA I', level: 'LEVEL1' },
				volume: null,
				module: null,
				topic: null,
				topicLinks: [],
				conceptLinks: []
			})
		}
	};
}

test('summary PDF access gives students rendered pages and watermarks while admins keep original downloads', async () => {
	await withServer(summarySheetsRouter, '/api/summary-sheets', async base => {
		const noAuth = await fetch(`${base}/api/summary-sheets/s1/pdf-access`);
		assert.equal(noAuth.status, 401);

		const student = await fetch(`${base}/api/summary-sheets/s1/pdf-access`, { headers: authHeaders() });
		assert.equal(student.status, 200);
		const studentBody = await student.json();
		assert.equal(studentBody.pdfUrl, null);
		assert.equal(studentBody.canDownload, false);
		assert.equal(studentBody.viewerMode, 'protected-pages');
		assert.equal(studentBody.pageBaseUrl, '/api/summary-sheets/s1/pages');
		assert.deepEqual(studentBody.watermark.lines, [
			'Milven Finance School',
			'Ada Lovelace',
			'Student ID: ***ent1',
			'Personal use only'
		]);

		const admin = await fetch(`${base}/api/summary-sheets/s1/pdf-access`, { headers: authHeaders('ADMIN', 'admin1') });
		assert.equal(admin.status, 200);
		const adminBody = await admin.json();
		assert.match(adminBody.pdfUrl, /\/api\/summary-sheets\/assets\/s1\/pdf\?token=/);
		assert.equal(adminBody.canDownload, true);
		assert.equal(adminBody.watermark, null);

		const studentDownload = await fetch(`${base}/api/summary-sheets/s1/download`, { headers: authHeaders() });
		assert.equal(studentDownload.status, 403);

		const assetWithoutAuth = await fetch(`${base}/api/summary-sheets/assets/s1/pdf?token=invalid`);
		assert.equal(assetWithoutAuth.status, 401);

		const invalidPage = await fetch(`${base}/api/summary-sheets/s1/pages/99`, { headers: authHeaders() });
		assert.equal(invalidPage.status, 400);
	}, summaryPrisma());

	const unenrolled = await withServer(summarySheetsRouter, '/api/summary-sheets', async base => {
		return fetch(`${base}/api/summary-sheets/s1/pdf-access`, { headers: authHeaders() });
	}, summaryPrisma({ enrolled: false }));
	assert.equal(unenrolled.status, 403);

	const wrongLevel = await withServer(summarySheetsRouter, '/api/summary-sheets', async base => {
		return fetch(`${base}/api/summary-sheets/s1/pdf-access`, { headers: authHeaders() });
	}, summaryPrisma({ resourceCourseId: 'c2' }));
	assert.equal(wrongLevel.status, 403);

	const lockedDown = await withServer(summarySheetsRouter, '/api/summary-sheets', async base => {
		return fetch(`${base}/api/summary-sheets/s1/pages/1`, { headers: authHeaders() });
	}, summaryPrisma({ activeExam: true }));
	assert.equal(lockedDown.status, 423);
	assert.equal((await lockedDown.json()).code, 'EXAM_LOCKDOWN');
});

test('formula book routes expose only protected page previews to students', async () => {
	const prisma = {
		examAttempt: { findFirst: async () => null },
		mockExam: { findFirst: async () => null },
		systemSetting: { findUnique: async () => null },
		user: { findUnique: async () => ({ id: 'student1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) },
		enrollment: {
			findUnique: async ({ where }) => (
				where.userId_courseId?.userId === 'student1' && where.userId_courseId?.courseId === 'c1'
					? { id: 'en1', status: 'ACTIVE', course: { active: true } }
					: null
			)
		},
		formulaBookPdf: {
			findUnique: async ({ where }) => ({
				id: where.id,
				title: 'Milven Formula Book',
				courseId: 'c1',
				publicationStatus: 'PUBLISHED',
				storageKey: 'books/f1/versions/v1/original.pdf',
				originalFilename: 'formula.pdf',
				pdfVersion: 'v1',
				pageCount: 2,
				processingStatus: 'READY',
				searchIndexStatus: 'READY',
				course: { id: 'c1', name: 'CFA I', level: 'LEVEL1' },
				volume: { id: 'v1', name: 'Fixed Income' },
				pageMaps: []
			})
		}
	};
	await withServer(formulaBookPdfsRouter, '/api/formula-books', async base => {
		const access = await fetch(`${base}/api/formula-books/f1/pdf-access`, { headers: authHeaders() });
		assert.equal(access.status, 200);
		const body = await access.json();
		assert.equal(body.pdfUrl, null);
		assert.equal(body.canDownload, false);
		assert.equal(body.pageBaseUrl, '/api/formula-books/f1/pages');
		assert.equal(body.watermark.lines[0], 'Milven Finance School');

		const download = await fetch(`${base}/api/formula-books/f1/download`, { headers: authHeaders() });
		assert.equal(download.status, 403);

		const badPage = await fetch(`${base}/api/formula-books/f1/pages/0`, { headers: authHeaders() });
		assert.equal(badPage.status, 400);
	}, prisma);
});

function slidesPrisma() {
	const presentation = {
		id: 'p1',
		title: 'Bond Valuation',
		courseId: 'c1',
		volumeId: 'v1',
		moduleId: 'm1',
		scope: 'LEARNING_MODULE',
		status: 'PUBLISHED',
		processingStatus: 'READY',
		slideCount: 2,
		renderVersion: 'r1',
		deletedAt: null,
		pdfKey: null,
		thumbnailKey: 'presentations/p1/thumbs/thumb-0001.jpg',
		course: { id: 'c1', name: 'CFA I', level: 'LEVEL1' },
		volume: { id: 'v1', name: 'Fixed Income' },
		module: { id: 'm1', name: 'Bond Valuation' },
		topicLinks: [],
		conceptLinks: [],
		slides: [
			{ id: 's1', slideNumber: 1, text: 'Duration', notes: '', previewKey: 'presentations/p1/preview/slide-0001.jpg', thumbnailKey: 'presentations/p1/thumbs/thumb-0001.jpg' },
			{ id: 's2', slideNumber: 2, text: 'Convexity', notes: '', previewKey: 'presentations/p1/preview/slide-0002.jpg', thumbnailKey: 'presentations/p1/thumbs/thumb-0002.jpg' }
		]
	};
	return {
		examAttempt: { findFirst: async () => null },
		mockExam: { findFirst: async () => null },
		systemSetting: { findUnique: async () => null },
		user: { findUnique: async () => ({ id: 'student1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) },
		enrollment: {
			findUnique: async ({ where }) => (
				where.userId_courseId?.userId === 'student1' && where.userId_courseId?.courseId === 'c1'
					? { id: 'en1', status: 'ACTIVE', course: { active: true } }
					: null
			),
			findFirst: async ({ where }) => (
				where.userId === 'student1' && where.courseId === 'c1' ? { id: 'en1' } : null
			),
			findMany: async () => [{ courseId: 'c1' }]
		},
		presentation: {
			findUnique: async ({ where }) => (where.id === 'p1' ? presentation : null)
		},
		presentationSlide: {
			findUnique: async ({ where }) => presentation.slides.find(slide => (
				slide.slideNumber === where.presentationId_slideNumber?.slideNumber
				&& where.presentationId_slideNumber?.presentationId === 'p1'
			)) || null
		}
	};
}

test('module note PDF access uses protected rendered pages and hides original files from students', async () => {
	const prisma = {
		examAttempt: { findFirst: async () => null },
		mockExam: { findFirst: async () => null },
		systemSetting: { findUnique: async () => null },
		user: { findUnique: async () => ({ id: 'student1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) },
		enrollment: {
			findUnique: async ({ where }) => (
				where.userId_courseId?.userId === 'student1' && where.userId_courseId?.courseId === 'c1'
					? { id: 'en1', status: 'ACTIVE', course: { active: true } }
					: null
			)
		},
		moduleNotePdf: {
			findUnique: async ({ where }) => ({
				id: where.id,
				title: 'Milven Notes: Fixed Income',
				courseId: 'c1',
				publicationStatus: 'PUBLISHED',
				storageKey: 'books/n1/versions/v1/original.pdf',
				originalFilename: 'notes.pdf',
				pdfVersion: 'v1',
				pageCount: 4,
				processingStatus: 'READY',
				searchIndexStatus: 'READY',
				course: { id: 'c1', name: 'CFA I', level: 'LEVEL1' },
				volume: { id: 'v1', name: 'Fixed Income' },
				pageMaps: []
			})
		}
	};
	await withServer(moduleNotePdfsRouter, '/api/module-note-pdfs', async base => {
		const access = await fetch(`${base}/api/module-note-pdfs/n1/pdf-access`, { headers: authHeaders() });
		assert.equal(access.status, 200);
		const body = await access.json();
		assert.equal(body.pdfUrl, null);
		assert.equal(body.canDownload, false);
		assert.equal(body.pageBaseUrl, '/api/module-note-pdfs/n1/pages');
		assert.deepEqual(body.watermark.lines, [
			'Milven Finance School',
			'Ada Lovelace',
			'Student ID: ***ent1',
			'Personal use only'
		]);

		const download = await fetch(`${base}/api/module-note-pdfs/n1/download`, { headers: authHeaders() });
		assert.equal(download.status, 403);
		const badPage = await fetch(`${base}/api/module-note-pdfs/n1/pages/5`, { headers: authHeaders() });
		assert.equal(badPage.status, 400);
	}, prisma);
});

test('slide previews require authentication, ownership and course access, and include student watermarks', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'milven-slides-test-'));
	const previous = process.env.SLIDES_STORAGE_DIR;
	process.env.SLIDES_STORAGE_DIR = dir;
	fs.mkdirSync(path.join(dir, 'presentations/p1/preview'), { recursive: true });
	fs.writeFileSync(path.join(dir, 'presentations/p1/preview/slide-0001.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
	try {
		await withServer(slidesRouter, '/api/slides', async base => {
			const detail = await fetch(`${base}/api/slides/presentations/p1`, { headers: authHeaders() });
			assert.equal(detail.status, 200);
			const detailBody = await detail.json();
			assert.ok(detailBody.presentation.slides[0].previewUrl);
			assert.deepEqual(detailBody.presentation.watermark.lines, [
				'Milven Finance School',
				'Ada Lovelace',
				'Student ID: ***ent1',
				'Personal use only'
			]);
			const signedPreview = detailBody.presentation.slides[0].previewUrl;

			const noAuthAsset = await fetch(`${base}${signedPreview}`);
			assert.equal(noAuthAsset.status, 401);
			const otherUserAsset = await fetch(`${base}${signedPreview}`, { headers: authHeaders('STUDENT', 'student2') });
			assert.equal(otherUserAsset.status, 403);
			const expiredPreview = jwt.sign(
				{ aud: 'milven-slide-asset', pid: 'p1', kind: 'preview', n: 1, uid: 'student1', adm: false },
				JWT_SECRET,
				{ expiresIn: -10 }
			);
			const expiredAsset = await fetch(`${base}/api/slides/assets/p1/preview/1?token=${expiredPreview}`, { headers: authHeaders() });
			assert.equal(expiredAsset.status, 401);

			const validAsset = await fetch(`${base}${signedPreview}`, { headers: authHeaders() });
			assert.equal(validAsset.status, 200);
			assert.match(validAsset.headers.get('cache-control') || '', /no-store/);
			await validAsset.arrayBuffer();

			const protectedNoAuth = await fetch(`${base}/api/slides/presentations/p1/slides/1/preview`);
			assert.equal(protectedNoAuth.status, 401);
			const protectedOther = await fetch(`${base}/api/slides/presentations/p1/slides/1/preview`, { headers: authHeaders('STUDENT', 'student2') });
			assert.equal(protectedOther.status, 403);
			const protectedStudent = await fetch(`${base}/api/slides/presentations/p1/slides/1/preview`, { headers: authHeaders() });
			assert.equal(protectedStudent.status, 200);
			assert.equal(protectedStudent.headers.get('content-type'), 'image/jpeg');
			assert.match(protectedStudent.headers.get('cache-control') || '', /no-store/);
			await protectedStudent.arrayBuffer();
		}, slidesPrisma());
	} finally {
		if (previous === undefined) delete process.env.SLIDES_STORAGE_DIR;
		else process.env.SLIDES_STORAGE_DIR = previous;
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('curriculum document mapping endpoints are administrator-only', async () => {
	const app = express();
	app.use('/api/pdf-mapping', pdfMappingRouter({ curriculumDocument: { findUnique: async () => null } }));
	const server = app.listen(0);
	await new Promise(resolve => server.once('listening', resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	try {
		const noAuth = await fetch(`${base}/api/pdf-mapping/file/test.pdf`);
		assert.equal(noAuth.status, 401);
		await noAuth.arrayBuffer();
		const student = await fetch(`${base}/api/pdf-mapping/file/test.pdf`, { headers: authHeaders() });
		assert.equal(student.status, 403);
		await student.arrayBuffer();
	} finally {
		server.closeAllConnections?.();
		await new Promise(resolve => server.close(resolve));
	}
});
