import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	acquireProtectedImageSlot,
	getProtectedImageQueueState,
	MAX_CONCURRENT_PROTECTED_IMAGES,
	releaseProtectedImageSlot
} from '../src/components/viewers/protectedImageQueue.js';
import {
	appendFromToUrl,
	buildOriginPath,
	clamp,
	flattenOutline,
	isSafeHttpsUrl,
	normalizeTitle,
	readStoredJson,
	resolveSectionTarget,
	safeInternalPath,
	sectionForPage,
	writeStoredJson
} from '../src/components/viewers/smartReaderUtils.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const viewer = read('../src/components/viewers/ProtectedPdfViewer.jsx');
const css = read('../src/components/viewers/document-viewer.css');
const mappingModal = read('../src/components/viewers/SmartReaderMappingModal.jsx');
const protectedImage = read('../src/components/viewers/ProtectedImage.jsx');
const protectedImageQueue = read('../src/components/viewers/protectedImageQueue.js');
const milvenNotes = read('../src/lib/milvenNotes.js');
const notesButton = read('../src/components/MilvenNotesButton.jsx');
const slideViewer = read('../src/pages/student/SlideViewerPage.jsx');

test('Smart Reader preserves protected page images and never exposes raw PDFs or iframes', () => {
	assert.match(viewer, /pdf-access/);
	assert.match(viewer, /\/pages\/\$\{page\}\?width=\$\{requestWidth\}/);
	assert.match(viewer, /navigation\/pages\/\$\{pageNumber\}/);
	assert.match(viewer, /useProtectedImageUrl/);
	assert.match(viewer, /DocumentWatermark watermark=\{watermark\}/);
	assert.match(viewer, /if \(!isAdmin \|\| !meta\?\.canDownload\) return;/);
	assert.match(viewer, /Admin Preview/);
	assert.match(viewer, /View Only/);
	assert.doesNotMatch(viewer, /pdfUrl/);
	assert.doesNotMatch(viewer, /<iframe/i);
	assert.doesNotMatch(viewer, /dangerouslySetInnerHTML/);
});

test('Smart Reader includes header toolbar, contents, thumbnails, search matches, related learning and layouts', () => {
	assert.match(viewer, /Fit width/);
	assert.match(viewer, /Fit page/);
	assert.match(viewer, /Single page/);
	assert.match(viewer, /Continuous/);
	assert.match(viewer, /Contents/);
	assert.match(viewer, /Results/);
	assert.match(viewer, /Related learning/);
	assert.match(viewer, /Exact section/);
	assert.match(viewer, /Approximate/);
	assert.match(viewer, /sr-search-highlight/);
	assert.match(viewer, /sr-link-annotation/);
	assert.match(viewer, /highlightParts\(result\.excerpt/);
	assert.match(viewer, /IntersectionObserver/);
	assert.match(viewer, /aria-label="Previous page"/);
	assert.match(viewer, /aria-label="Next page"/);
	assert.match(viewer, /aria-label="Page number"/);
	assert.match(viewer, /edit mappings|Edit mappings/i);
});

test('Smart Reader search is debounced and cancellable and refuses inaccurate highlight fallback', () => {
	assert.match(viewer, /setTimeout\(\(\) => setSearchTerm\(searchInput\.trim\(\)\), 280\)/);
	assert.match(viewer, /new AbortController\(\)/);
	assert.match(viewer, /signal: controller\.signal/);
	assert.match(viewer, /Exact highlight position is unavailable for this match/);
	assert.match(viewer, /exact highlight coordinates are not available/);
});

test('Smart Reader loads document access independently from optional navigation metadata', () => {
	const accessIndex = viewer.indexOf('/pdf-access');
	const navIndex = viewer.indexOf('/navigation');
	assert.ok(accessIndex > 0 && navIndex > 0);
	assert.doesNotMatch(viewer, /Promise\.allSettled\(\[\s*api\.get\(`\$\{apiBase\}\/\$\{encodeURIComponent\(id\)\}\/pdf-access/);
	assert.match(viewer, /api\.get\(`\$\{apiBase\}\/\$\{encodeURIComponent\(id\)\}\/pdf-access`, \{ signal: controller\.signal \}\)/);
	assert.match(viewer, /api\.get\(`\$\{apiBase\}\/\$\{encodeURIComponent\(id\)\}\/navigation`, \{ signal: controller\.signal \}\)/);
	assert.match(viewer, /setNavigationLoading\(false\)/);
	assert.match(viewer, /Loading contents\.\.\./);
});

test('Smart Reader supports deep links, local history, origin preservation and local preferences', () => {
	assert.match(viewer, /resolveSectionTarget\(navigation, sectionParam\)/);
	assert.match(viewer, /safeInternalPath\(searchParams\.get\('from'\), ''\)/);
	assert.match(viewer, /pendingScrollRef/);
	assert.match(viewer, /goToHistory/);
	assert.match(viewer, /writeStoredJson\(prefKey/);
	assert.match(viewer, /readStoredJson\(posKey/);
	assert.match(viewer, /appendFromToUrl/);
	assert.match(viewer, /fromParam \|\| backPath/);
	assert.match(viewer, /setSearchParamsRef\.current/);
});

test('Smart Reader link handling only permits internal destinations and confirmed HTTPS external links', () => {
	assert.match(viewer, /isSafeHttpsUrl\(link\.url\)/);
	assert.match(viewer, /Open external link\?/);
	assert.match(viewer, /noopener,noreferrer/);
	assert.match(viewer, /link\.type === 'internal'/);
	assert.match(mappingModal, /section-mappings/);
});

test('Smart Reader responsive CSS covers mobile, tablet and desktop breakpoints and fixed header overflow', () => {
	assert.match(css, /\.sr-viewer\s*\{/);
	assert.match(css, /\.sr-header\s*\{[^}]*background:\s*linear-gradient\(180deg, #102540/);
	assert.match(css, /\.sr-toolbar\s*\{/);
	assert.match(css, /\.sr-sidebar-left/);
	assert.match(css, /\.sr-sidebar-right/);
	assert.match(css, /@media \(max-width: 1024px\)/);
	assert.match(css, /@media \(max-width: 767px\)/);
	assert.match(css, /@media \(max-width: 390px\)/);
	assert.match(css, /\.sr-stage\s*\{[^}]*overflow:\s*auto;/s);
	assert.match(css, /@media print[\s\S]*\.protected-document-viewer\s*\{\s*display:\s*none !important;/);
});

test('Protected images share a bounded request queue to avoid bursts on long documents', () => {
	assert.match(protectedImageQueue, /MAX_CONCURRENT_PROTECTED_IMAGES/);
	assert.match(protectedImageQueue, /protectedImageQueue/);
	assert.match(protectedImageQueue, /acquireProtectedImageSlot/);
	assert.match(protectedImageQueue, /entry\.resolve\(true\)/);
	assert.match(protectedImage, /acquireProtectedImageSlot/);
	assert.match(protectedImage, /responseType: 'blob'/);
});

test('Protected image queue grants slots with a true result, enforces concurrency and honours abort', async () => {
	// Regression: resolving the queue without a value made every protected
	// image (PDF pages, thumbnails, slides) silently skip its request.
	const first = await acquireProtectedImageSlot(new AbortController().signal);
	assert.equal(first, true);
	releaseProtectedImageSlot();
	assert.deepEqual(getProtectedImageQueueState(), { active: 0, queued: 0, priorityQueued: 0 });

	const controllers = Array.from({ length: MAX_CONCURRENT_PROTECTED_IMAGES + 1 }, () => new AbortController());
	const granted = [];
	for (let index = 0; index < MAX_CONCURRENT_PROTECTED_IMAGES; index += 1) {
		const result = await acquireProtectedImageSlot(controllers[index].signal);
		assert.equal(result, true);
		granted.push(index);
	}
	assert.equal(getProtectedImageQueueState().active, MAX_CONCURRENT_PROTECTED_IMAGES);
	assert.equal(getProtectedImageQueueState().queued, 0);

	const pending = acquireProtectedImageSlot(controllers[MAX_CONCURRENT_PROTECTED_IMAGES].signal);
	assert.equal(getProtectedImageQueueState().queued, 1);
	controllers[MAX_CONCURRENT_PROTECTED_IMAGES].abort();
	assert.equal(await pending, false);
	assert.equal(getProtectedImageQueueState().queued, 0);

	while (granted.length) {
		granted.pop();
		releaseProtectedImageSlot();
	}
	const afterAbort = await acquireProtectedImageSlot(new AbortController().signal);
	assert.equal(afterAbort, true);
	releaseProtectedImageSlot();
	assert.deepEqual(getProtectedImageQueueState(), { active: 0, queued: 0, priorityQueued: 0 });
});

test('exam result, mistakes and revision Notes links pass a safe origin and slides preserve it', () => {
	assert.match(notesButton, /resolveMilvenNotesForQuestion\(question, \{ apiClient: api, from:/);
	assert.match(milvenNotes, /params\.set\('from', origin\)/);
	assert.match(slideViewer, /safeInternalPath\(searchParams\.get\('from'\), ''\)/);
	assert.match(slideViewer, /fromParam \|\| backPath/);
});

test('Smart Reader utilities resolve sections, safe origins, HTTPS links and preferences safely', () => {
	assert.equal(clamp(15, 1, 10), 10);
	assert.equal(normalizeTitle('  Investment   Planning! '), 'investment planning');
	assert.equal(isSafeHttpsUrl('https://example.com/a'), true);
	assert.equal(isSafeHttpsUrl('http://example.com'), false);
	assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);

	globalThis.window = { location: { origin: 'https://app.milven.test' } };
	assert.equal(safeInternalPath('/student/exams/result/123?tab=review'), '/student/exams/result/123?tab=review');
	assert.equal(safeInternalPath('https://evil.example/phish', '/student'), '/student');
	assert.equal(safeInternalPath('//evil.example/phish', '/student'), '/student');
	assert.equal(safeInternalPath('javascript:alert(1)', '/student'), '/student');
	assert.equal(buildOriginPath({ pathname: '/student/mistakes', search: '?page=2' }), '/student/mistakes?page=2');
	assert.equal(
		appendFromToUrl('/learning/formula-books/doc?page=4', '/student/exams/result/1'),
		'/learning/formula-books/doc?page=4&from=%2Fstudent%2Fexams%2Fresult%2F1'
	);

	const navigation = {
		outline: [
			{ id: 'outline-1', title: 'Ethics', pageNumber: 2, children: [{ id: 'outline-2', title: 'Standards', pageNumber: 4, y: 0.25 }] }
		],
		sections: [{ id: 'section-1', title: 'Quantitative Methods', pageStart: 10, pageEnd: 14, page: 10 }]
	};
	assert.equal(flattenOutline(navigation.outline).length, 2);
	assert.deepEqual(resolveSectionTarget(navigation, 'outline-2'), { id: 'outline-2', title: 'Standards', page: 4, y: 0.25 });
	assert.equal(resolveSectionTarget(navigation, 'Quantitative Methods')?.page, 10);
	assert.equal(resolveSectionTarget(navigation, 'missing'), null);
	assert.deepEqual(resolveSectionTarget({ contents: [{ id: 'heading-9', title: 'Extracted Heading', pageNumber: 7, y: 0.2 }] }, 'heading-9'), { id: 'heading-9', title: 'Extracted Heading', page: 7, y: 0.2 });
	assert.equal(sectionForPage(navigation, 12)?.id, 'section-1');

	const store = new Map();
	globalThis.localStorage = {
		getItem: key => store.get(key) ?? null,
		setItem: (key, value) => store.set(key, value)
	};
	writeStoredJson('reader-prefs', { page: 3, layout: 'continuous' });
	assert.deepEqual(readStoredJson('reader-prefs', {}), { page: 3, layout: 'continuous' });
	assert.deepEqual(readStoredJson('invalid', { fallback: true }), { fallback: true });
});

test('Smart Reader renders a fast preview then a high-resolution page and debounces zoom upgrades', () => {
	assert.match(viewer, /previewRequestWidth = clamp\(Math\.round\(\(baseWidthPx \* Math\.min\(dpr, 1\.5\)\) \/ 100\) \* 100, 600, 1200\)/);
	assert.match(viewer, /Math\.max\(2400, widthPx \* dpr \* 2\)/);
	assert.match(viewer, /setTimeout\(\(\) => setStableHighWidth\(highResolutionTarget\), 320\)/);
	assert.match(viewer, /const displayUrl = highResolutionImage\.url \|\| previewImage\.url/);
	assert.match(viewer, /keepPrevious: true/);
	assert.match(viewer, /data-render-quality=\{displayIsPreview \? 'preview' : 'high'\}/);
	assert.match(viewer, /priority: true/);
	assert.match(protectedImage, /keepPrevious/);
	assert.match(protectedImage, /priority = false/);
});

test('Smart Reader uses Pages, Contents, Results tab order with smart defaults and metadata actions', () => {
	const pagesIndex = viewer.indexOf("aria-selected={sidebarTab === 'pages'}");
	const contentsIndex = viewer.indexOf("aria-selected={sidebarTab === 'contents'}");
	const resultsIndex = viewer.indexOf("aria-selected={sidebarTab === 'results'}");
	assert.ok(pagesIndex > 0 && contentsIndex > pagesIndex && resultsIndex > contentsIndex, 'tab order must be Pages, Contents, Results');
	assert.match(viewer, /if \(initialQuery\.length >= 2\) return 'results';/);
	assert.match(viewer, /return 'pages';/);
	assert.match(viewer, /if \(searchParams\.get\('section'\)\) return 'contents';/);
	assert.match(viewer, /setSidebarTab\('contents'\)/);
	assert.match(viewer, /rebuild-navigation/);
	assert.match(viewer, /auto-map/);
	assert.match(viewer, /Rebuild contents/);
	assert.match(viewer, /Auto-map modules/);
	assert.match(viewer, /navigation\.contents/);
});

test('Smart Reader Fit Width measures the real stage content box and does not overflow horizontally', () => {
	assert.match(viewer, /new ResizeObserver\(entries => update\(entries\[0\]\?\.contentRect\)\)/);
	assert.match(viewer, /element\.clientWidth - paddingX/);
	assert.match(viewer, /Math\.floor\(containerSize\.width - 2\)/);
	assert.doesNotMatch(viewer, /containerSize\.width - \(isMobile \? 20 : 36\)/);
	assert.match(css, /\.sr-single-page-wrap\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
});

test('Smart Reader groups related resources and distinguishes exact, approximate and volume resources', () => {
	assert.match(viewer, /sr-related-group/);
	assert.match(viewer, /Volume resource/);
	assert.match(viewer, /Approximate/);
	assert.match(viewer, /Exact section/);
	assert.match(css, /\.sr-related-group-label\s*\{/);
	assert.match(css, /\.sr-related-match\.is-volume/);
});
