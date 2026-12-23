import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	MILVEN_NOTES_UNAVAILABLE_MESSAGE,
	buildMilvenNotesViewerUrl,
	clearMilvenNotesHierarchyCache,
	extractQuestionAcademicContext,
	hasMilvenNotesAcademicContext,
	resolveMilvenNotesForQuestion,
	resolveQuestionAcademicContext,
	selectMatchingMilvenNotePdfs,
	selectMilvenNotesPage
} from '../src/lib/milvenNotes.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const button = read('../src/components/MilvenNotesButton.jsx');
const lib = read('../src/lib/milvenNotes.js');
const examResult = read('../src/pages/ExamResult.jsx');
const examTake = read('../src/pages/ExamTake.jsx');
const revision = read('../src/pages/student/StudentRevision.jsx');
const mistakes = read('../src/pages/student/StudentMistakes.jsx');
const viewer = read('../src/pages/student/ModuleNotePdfViewer.jsx');
const protectedPdfViewer = read('../src/components/viewers/ProtectedPdfViewer.jsx');
const app = read('../src/App.jsx');

const ACTUAL_QUESTION = {
	id: 'cmqgivl9g074bn3rqtai9zykj',
	type: 'CONSTRUCTED_RESPONSE',
	level: 'LEVEL3',
	courseId: 'cmlth7223008hm6r9w6zgytyg',
	volumeId: 'cmn4silvp0017jpbyhtgd0llv',
	moduleId: 'cmn4t0u2c009jjpbyy5ilhprk',
	topicId: 'cmn4t58ti01upjpby64dw57au',
	tracePage: 'p. 19',
	traceSection: 'Investment Objectives of Protective Puts',
	parentId: 'cmqgivl9c0749n3rqu3warml1',
	topic: {
		id: 'cmn4t58ti01upjpby64dw57au',
		name: 'Covered Calls and Protective Puts',
		courseId: 'cmlth7223008hm6r9w6zgytyg',
		moduleId: 'cmn4t0u2c009jjpbyy5ilhprk'
	},
	parent: {
		id: 'cmqgivl9c0749n3rqu3warml1',
		courseId: 'cmlth7223008hm6r9w6zgytyg',
		volumeId: 'cmn4silvp0017jpbyhtgd0llv',
		moduleId: 'cmn4t0u2c009jjpbyy5ilhprk',
		topicId: 'cmn4t58ti01upjpby64dw57au',
		topic: { id: 'cmn4t58ti01upjpby64dw57au', name: 'Covered Calls and Protective Puts' }
	},
	concepts: []
};

const ACTUAL_BOOK = {
	id: '3fe00fb8-c37d-43b0-98d9-c9ccb5b19380',
	title: 'Derivatives and Risk Management',
	courseId: 'cmlth7223008hm6r9w6zgytyg',
	volumeId: 'cmn4silvp0017jpbyhtgd0llv',
	year: 2027,
	pageCount: 87,
	publicationStatus: 'PUBLISHED',
	processingStatus: 'READY',
	volume: { id: 'cmn4silvp0017jpbyhtgd0llv', name: 'Derivatives and Risk Management' },
	course: { id: 'cmlth7223008hm6r9w6zgytyg', name: 'CFA Level III', level: 'LEVEL3' },
	pageMaps: []
};

function makeApi({ books = [ACTUAL_BOOK], volumes = [{ id: 'cmn4silvp0017jpbyhtgd0llv', name: 'Derivatives and Risk Management' }], modules = [{ id: 'cmn4t0u2c009jjpbyy5ilhprk', courseId: 'cmlth7223008hm6r9w6zgytyg', volumeId: 'cmn4silvp0017jpbyhtgd0llv' }], topics = [{ id: 'cmn4t58ti01upjpby64dw57au', name: 'Covered Calls and Protective Puts', courseId: 'cmlth7223008hm6r9w6zgytyg', moduleId: 'cmn4t0u2c009jjpbyy5ilhprk' }] } = {}) {
	const calls = [];
	const apiClient = {
		get: async (url, config = {}) => {
			calls.push({ url, params: config.params || {} });
			if (url === '/api/learning/volumes/public') return { data: { volumes } };
			if (url === '/api/learning/modules/public') return { data: { modules } };
			if (url === '/api/learning/topics/public') return { data: { topics } };
			if (url === '/api/module-note-pdfs') return { data: { books } };
			throw new Error(`Unexpected API call ${url}`);
		}
	};
	return { apiClient, calls };
}

test('academic context uses actual question and vignette-parent IDs, concepts and curriculum reference', () => {
	const context = extractQuestionAcademicContext({
		...ACTUAL_QUESTION,
		concepts: [{ id: 'concept-1' }, { id: 'concept-2' }]
	});
	assert.equal(context.courseId, 'cmlth7223008hm6r9w6zgytyg');
	assert.equal(context.volumeId, 'cmn4silvp0017jpbyhtgd0llv');
	assert.equal(context.moduleId, 'cmn4t0u2c009jjpbyy5ilhprk');
	assert.equal(context.topicId, 'cmn4t58ti01upjpby64dw57au');
	assert.deepEqual(context.conceptIds, ['concept-1', 'concept-2']);
	assert.equal(context.curriculumReference, 'p. 19');
	assert.equal(context.topicName, 'Covered Calls and Protective Puts');

	const vignetteOnly = extractQuestionAcademicContext({
		id: 'child-1',
		topic: { id: 'topic-child', name: 'Child Topic' },
		parent: {
			courseId: 'course-parent',
			volumeId: 'volume-parent',
			moduleId: 'module-parent',
			concepts: ['concept-parent']
		}
	});
	assert.equal(vignetteOnly.courseId, 'course-parent');
	assert.equal(vignetteOnly.volumeId, 'volume-parent');
	assert.equal(vignetteOnly.moduleId, 'module-parent');
	assert.equal(vignetteOnly.topicId, 'topic-child');
	assert.deepEqual(vignetteOnly.conceptIds, ['concept-parent']);

	const moduleFallback = extractQuestionAcademicContext({
		id: 'legacy-1',
		parent: { topic: { module: { volume: { id: 'volume-from-parent-module', name: 'Parent Volume' } } } }
	});
	assert.equal(moduleFallback.volumeId, 'volume-from-parent-module');
	assert.equal(moduleFallback.volumeName, 'Parent Volume');
	assert.equal(hasMilvenNotesAcademicContext({ topicId: 'topic-only' }), true);
	assert.equal(hasMilvenNotesAcademicContext({}), false);
	assert.equal(hasMilvenNotesAcademicContext(null), false);
});

test('academic resolution restores volume and volume name from existing public hierarchy endpoints and caches lookups', async () => {
	clearMilvenNotesHierarchyCache();
	const { apiClient, calls } = makeApi();
	const question = { id: 'legacy-legacy', courseId: 'cmlth7223008hm6r9w6zgytyg', topicId: 'cmn4t58ti01upjpby64dw57au' };
	const first = await resolveQuestionAcademicContext(question, { apiClient });
	const second = await resolveQuestionAcademicContext(question, { apiClient });
	assert.equal(first.moduleId, 'cmn4t0u2c009jjpbyy5ilhprk');
	assert.equal(first.volumeId, 'cmn4silvp0017jpbyhtgd0llv');
	assert.equal(first.volumeName, 'Derivatives and Risk Management');
	assert.equal(first.topicName, 'Covered Calls and Protective Puts');
	assert.equal(second.volumeId, first.volumeId);
	assert.equal(calls.filter(call => call.url === '/api/learning/volumes/public').length, 1);
	assert.equal(calls.filter(call => call.url === '/api/learning/modules/public').length, 1);
	assert.equal(calls.filter(call => call.url === '/api/learning/topics/public').length, 1);
	clearMilvenNotesHierarchyCache();
});

test('published notes selection verifies course, volume and publication status by IDs', () => {
	const context = extractQuestionAcademicContext(ACTUAL_QUESTION);
	const books = [
		{ ...ACTUAL_BOOK, id: 'older', year: 2026, pageMaps: [] },
		{ ...ACTUAL_BOOK, id: 'newer', year: 2027, pageMaps: [] },
		{ ...ACTUAL_BOOK, id: 'draft', publicationStatus: 'DRAFT', year: 2028 },
		{ ...ACTUAL_BOOK, id: 'wrong-course', courseId: 'other-course', year: 2028 },
		{ ...ACTUAL_BOOK, id: 'wrong-volume', volumeId: 'other-volume', year: 2028 }
	];
	const matched = selectMatchingMilvenNotePdfs(books, context);
	assert.deepEqual(matched.map(book => book.id), ['newer', 'older']);
});

test('verified Milven Notes page maps use concept, topic then module IDs and never the raw curriculum page number', () => {
	const context = extractQuestionAcademicContext({
		...ACTUAL_QUESTION,
		tracePage: 'Pages 318–321',
		concepts: ['concept-2']
	});
	const book = {
		...ACTUAL_BOOK,
		pageMaps: [
			{ pageStart: 2, pageEnd: 5, moduleId: 'cmn4t0u2c009jjpbyy5ilhprk' },
			{ pageStart: 6, pageEnd: 13, topicId: 'cmn4t58ti01upjpby64dw57au' },
			{ pageStart: 14, pageEnd: 20, concept: { id: 'concept-2' } },
			{ pageStart: 318, pageEnd: 321, topicId: 'invalid-topic' }
		]
	};
	const concept = selectMilvenNotesPage(book, context);
	assert.equal(concept.page, 14);
	assert.equal(concept.matchedBy, 'concept');

	const topic = selectMilvenNotesPage(book, { ...context, conceptIds: [] });
	assert.equal(topic.page, 6);
	assert.equal(topic.matchedBy, 'topic');

	const moduleOnly = selectMilvenNotesPage(book, { ...context, conceptIds: [], topicId: null });
	assert.equal(moduleOnly.page, 2);
	assert.equal(moduleOnly.matchedBy, 'module');

	const invalidOnly = selectMilvenNotesPage({ ...book, pageMaps: [{ pageStart: 318, pageEnd: 321, topicId: context.topicId }] }, context);
	assert.equal(invalidOnly, null, 'out-of-range page maps must not produce page 318');
	assert.equal(selectMilvenNotesPage({ ...book, pageMaps: [] }, context), null);
});

test('viewer URL navigates to verified mapped page or falls back to topic search without fabricating a page', () => {
	assert.equal(
		buildMilvenNotesViewerUrl(ACTUAL_BOOK.id, { page: 14 }),
		`/learning/module-notes-pdf/${ACTUAL_BOOK.id}?page=14`
	);
	assert.equal(
		buildMilvenNotesViewerUrl(ACTUAL_BOOK.id, { searchQuery: 'Covered Calls and Protective Puts' }),
		`/learning/module-notes-pdf/${ACTUAL_BOOK.id}?q=Covered+Calls+and+Protective+Puts`
	);
	assert.equal(
		buildMilvenNotesViewerUrl(ACTUAL_BOOK.id, { page: 0, searchQuery: 'x' }),
		`/learning/module-notes-pdf/${ACTUAL_BOOK.id}`
	);
});

test('resolver matches the actual CFA III question to the published Derivatives and Risk Management document', async () => {
	clearMilvenNotesHierarchyCache();
	const { apiClient, calls } = makeApi({ books: [ACTUAL_BOOK] });
	const result = await resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient });
	assert.equal(result.status, 'ready');
	assert.equal(result.context.courseId, 'cmlth7223008hm6r9w6zgytyg');
	assert.equal(result.context.volumeId, 'cmn4silvp0017jpbyhtgd0llv');
	assert.equal(result.context.volumeName, 'Derivatives and Risk Management');
	assert.equal(result.document.book.id, '3fe00fb8-c37d-43b0-98d9-c9ccb5b19380');
	assert.equal(result.document.pageMapping, null);
	assert.equal(
		result.document.url,
		'/learning/module-notes-pdf/3fe00fb8-c37d-43b0-98d9-c9ccb5b19380?q=Covered+Calls+and+Protective+Puts'
	);
	const listCall = calls.find(call => call.url === '/api/module-note-pdfs');
	assert.equal(listCall.params.courseId, 'cmlth7223008hm6r9w6zgytyg');
	assert.equal(listCall.params.volumeId, 'cmn4silvp0017jpbyhtgd0llv');
	clearMilvenNotesHierarchyCache();
});

test('resolver opens the first verified mapped page when a page map exists', async () => {
	clearMilvenNotesHierarchyCache();
	const mappedBook = {
		...ACTUAL_BOOK,
		pageMaps: [{ pageStart: 14, pageEnd: 20, topicId: 'cmn4t58ti01upjpby64dw57au' }]
	};
	const { apiClient } = makeApi({ books: [mappedBook] });
	const result = await resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient });
	assert.equal(result.status, 'ready');
	assert.equal(result.document.pageMapping.page, 14);
	assert.equal(result.document.pageMapping.matchedBy, 'topic');
	assert.equal(
		result.document.url,
		'/learning/module-notes-pdf/3fe00fb8-c37d-43b0-98d9-c9ccb5b19380?page=14'
	);
	clearMilvenNotesHierarchyCache();
});

test('resolver supports selecting between multiple published documents for the same volume', async () => {
	clearMilvenNotesHierarchyCache();
	const duplicateBook = { ...ACTUAL_BOOK, id: 'second-doc', title: 'Derivatives and Risk Management 2026', year: 2026 };
	const { apiClient } = makeApi({ books: [ACTUAL_BOOK, duplicateBook] });
	const result = await resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient });
	assert.equal(result.status, 'choose');
	assert.equal(result.documents.length, 2);
	assert.deepEqual(result.documents.map(option => option.book.id), [ACTUAL_BOOK.id, 'second-doc']);
	clearMilvenNotesHierarchyCache();
});

test('resolver distinguishes unavailable volume documents from missing context and request errors', async () => {
	clearMilvenNotesHierarchyCache();
	const empty = makeApi({ books: [] });
	const unavailable = await resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient: empty.apiClient });
	assert.equal(unavailable.status, 'unavailable');
	assert.equal(MILVEN_NOTES_UNAVAILABLE_MESSAGE, 'Milven Notes are not yet available for this volume.');

	const wrongCourse = makeApi({ books: [{ ...ACTUAL_BOOK, courseId: 'another-course' }] });
	assert.equal((await resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient: wrongCourse.apiClient })).status, 'unavailable');

	const noContext = await resolveMilvenNotesForQuestion({}, { apiClient: makeApi({ volumes: [], modules: [], topics: [] }).apiClient });
	assert.equal(noContext.status, 'no-academic-context');

	const failingApi = {
		get: async url => {
			if (url === '/api/module-note-pdfs') throw new Error('Network down');
			if (url.startsWith('/api/learning/')) return { data: { volumes: [], modules: [], topics: [] } };
			throw new Error('Unexpected');
		}
	};
	await assert.rejects(() => resolveMilvenNotesForQuestion(ACTUAL_QUESTION, { apiClient: failingApi }), /Network down/);
	clearMilvenNotesHierarchyCache();
});

test('shared Milven Notes button supports loading, duplicate prevention, tooltip, chooser, new tabs, retry and unavailable message', () => {
	assert.match(button, /from 'lucide-react'/);
	assert.match(button, /<FileText size=\{15\}/);
	assert.match(button, /loading=\{resolving\}/);
	assert.match(button, /disabled=\{disabled \|\| resolving\}/);
	assert.match(button, /if \(resolvingRef\.current \|\| disabled\) return;/);
	assert.match(button, /const preopenedTab = preopenTab\(\);/);
	assert.match(button, /const preopenedTab = preopenTab\(\);/);
	assert.match(button, /window\.open\('', '_blank'\)/);
	assert.match(button, /tab\.opener = null/);
	assert.match(button, /tooltipTitle = volumeName \? `Open Milven Notes for \$\{volumeName\}`/);
	assert.match(button, /message\.warning\(MILVEN_NOTES_UNAVAILABLE_MESSAGE\)/);
	assert.match(button, /title="Select Milven Notes"/);
	assert.match(button, /title="Unable to load Milven Notes"/);
	assert.match(button, />\s*Retry\s*</);
	assert.match(lib, /\/api\/module-note-pdfs/);
	assert.match(lib, /\/learning\/module-notes-pdf\//);
	assert.doesNotMatch(button + lib, /\beval\s*\(/);
});

test('all student View Milven Notes entry points use the shared resolver and preserve restricted exam rules', () => {
	for (const source of [examResult, examTake, revision, mistakes]) {
		assert.match(source, /MilvenNotesButton/);
		assert.match(source, /hasMilvenNotesAcademicContext/);
		assert.doesNotMatch(source, /ModuleNotesDrawer/);
		assert.doesNotMatch(source, /openNotesDrawer/);
		assert.doesNotMatch(source, /SnippetsOutlined/);
	}
	assert.match(examResult, /label="View Milven Notes & Summary"/);
	assert.match(mistakes, /<MilvenNotesButton[\s\S]*question=\{q\}/);
	assert.match(examTake, /if \(!visible \|\| mode === 'exam' \|\| !answer\?\.selectedOptionId\) return null;/);
	assert.match(examTake, /hasMilvenNotesAcademicContext\(question\) && \(/);
	assert.match(viewer, /<ProtectedPdfViewer/);
	assert.match(protectedPdfViewer, /useState\(\(\) => searchParams\.get\('q'\) \|\| ''\)/);
	assert.match(protectedPdfViewer, /useState\('width'\)/);
	assert.match(protectedPdfViewer, /setFitMode\('width'\)/);
	assert.match(app, /path="\/learning\/module-notes-pdf\/:id" element=\{<RequireAuth><ModuleNotePdfViewer \/><\/RequireAuth>\}/);
});
