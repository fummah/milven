import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildSlidesViewerUrl,
  selectMilvenSlidesOptions,
  resolveMilvenSlidesForQuestion
} from '../src/lib/milvenSlides.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const viewer = read('../src/pages/student/SlideViewerPage.jsx');
const css = read('../src/components/viewers/document-viewer.css');
const slidesButton = read('../src/components/MilvenSlidesButton.jsx');
const adminSlides = read('../src/pages/admin/AdminSlides.jsx');
const adminSlidesCss = read('../src/pages/admin/admin-slides.css');
const examReview = read('../src/components/exam/ExamReviewList.jsx');
const examResult = read('../src/pages/ExamResult.jsx');
const mistakes = read('../src/pages/student/StudentMistakes.jsx');
const revision = read('../src/pages/student/StudentRevision.jsx');
const comparison = read('../src/pages/student/StudentComparison.jsx');

test('Milven Slides viewer preserves protected rendered assets and never exposes original files to students', () => {
  assert.match(viewer, /useProtectedImageUrl/);
  assert.match(viewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/slides\/\$\{activeSlide\.slideNumber\}\/preview/);
  assert.match(viewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/slides\/\$\{slide\.slideNumber\}\/thumbnail/);
  assert.match(viewer, /<DocumentWatermark watermark=\{presentation\?\.watermark\} compact \/>/);
  assert.match(viewer, /onContextMenu=\{event => \{ if \(!isAdmin\) event\.preventDefault\(\); \}\}/);
  assert.match(viewer, /\{isAdmin && \(/);
  assert.match(viewer, /Download original PowerPoint/);
  assert.doesNotMatch(viewer, /Download current slide|downloadCurrentSlide|<iframe/i);
});

test('Milven Slides uses Slides, Contents, Results order with Slides default and Smart Reader navigation', () => {
  const slidesIndex = viewer.indexOf("aria-selected={sidebarTab === 'slides'}");
  const contentsIndex = viewer.indexOf("aria-selected={sidebarTab === 'contents'}");
  const resultsIndex = viewer.indexOf("aria-selected={sidebarTab === 'results'}");
  assert.ok(slidesIndex > 0 && contentsIndex > slidesIndex && resultsIndex > contentsIndex, 'tab order must be Slides, Contents, Results');
  assert.match(viewer, /return 'slides';/);
  assert.match(viewer, /if \(initialQuery\.length >= 2\) return 'results';/);
  assert.match(viewer, /if \(searchParams\.get\('section'\)\) return 'contents';/);
  assert.match(viewer, /aria-label="Previous slide"/);
  assert.match(viewer, /aria-label="Next slide"/);
  assert.match(viewer, /aria-label="Slide number"/);
  assert.match(viewer, /Fit width/);
  assert.match(viewer, /Fit page/);
  assert.match(viewer, /Related learning/);
  assert.match(viewer, /Exact section/);
  assert.match(viewer, /Approximate/);
  assert.match(viewer, /IntersectionObserver/);
  assert.match(viewer, /sr-search-highlight/);
  assert.match(viewer, /sr-link-annotation/);
  assert.match(viewer, /highlightParts\(result\.excerpt/);
  assert.match(viewer, /Edit mappings/);
});

test('Milven Slides measures the stage content box and stays within available width when fitting', () => {
  assert.match(viewer, /new ResizeObserver\(entries => update\(entries\[0\]\?\.contentRect\)\)/);
  assert.match(viewer, /element\.clientWidth - paddingX/);
  assert.match(viewer, /Math\.floor\(containerSize\.width - 2\)/);
  assert.match(viewer, /fitBaseWidth = fitMode === 'width' \? availableWidth : Math\.min\(availableWidth, availableHeight \* slideAspect\)/);
  assert.match(css, /\.sr-single-page-wrap\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
  assert.match(css, /\.slide-thumbs-grid\s*\{[^}]*grid-template-columns:\s*1fr;/s);
});

test('Milven Slides search is debounced, cancellable, keeps context and never draws inaccurate highlights', () => {
  assert.match(viewer, /setTimeout\(\(\) => setSearchTerm\(searchInput\.trim\(\)\), 280\)/);
  assert.match(viewer, /new AbortController\(\)/);
  assert.match(viewer, /signal: controller\.signal/);
  assert.match(viewer, /setSidebarTab\('results'\)/);
  assert.match(viewer, /Exact highlight position is unavailable for this match/);
  assert.match(viewer, /Exact highlight coordinates are not available for this slide/);
  assert.match(viewer, /result\.rects === null/);
  assert.match(viewer, /result\.title/);
});

test('Milven Slides navigation metadata, related learning and search load independently with retry states', () => {
  assert.match(viewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/navigation/);
  assert.match(viewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/navigation\/slides\/\$\{slideNumber\}/);
  assert.match(viewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/related/);
  assert.ok(viewer.indexOf('/api/slides/presentations/${encodeURIComponent(presentationId)}`') < viewer.indexOf('/navigation`'));
  assert.doesNotMatch(viewer, /Promise\.allSettled\(\[\s*api\.get\(`\/api\/slides\/presentations/);
  assert.match(viewer, /setNavigationReloadKey/);
  assert.match(viewer, /setRelatedReloadKey/);
  assert.match(viewer, /setSearchReloadKey/);
  assert.match(viewer, /setLinksErrors/);
  assert.match(viewer, /retrySlideLinks/);
  assert.match(viewer, /linksCacheRef/);
  assert.match(viewer, /prefetch: true/);
});

test('Milven Slides handles internal slidelinks, special actions and confirmed HTTPS external links safely', () => {
  assert.match(viewer, /link\.destinationType === 'external'/);
  assert.match(viewer, /isSafeHttpsUrl\(link\.url\)/);
  assert.match(viewer, /Open external link\?/);
  assert.match(viewer, /window\.open\(link\.url, '_blank', 'noopener,noreferrer'\)/);
  for (const action of ['first-slide', 'last-slide', 'next-slide', 'previous-slide', 'last-viewed']) {
    assert.ok(viewer.includes(`'${action}'`), `${action} action handled`);
  }
  assert.match(viewer, /lastViewedSlideRef/);
  assert.match(viewer, /setActiveResultIndex/);
  assert.match(viewer, /setSearchParamsRef\.current/);
  assert.match(viewer, /params\.set\('slide', String\(target\)\)/);
  assert.match(viewer, /safeInternalPath\(searchParams\.get\('from'\), ''\)/);
  assert.match(viewer, /fromParam \|\| backPath/);
});

test('Milven Slides exposes admin recovery and indexing actions and progressive high-resolution rendering', () => {
  for (const label of ['Rebuild navigation', 'Extract hyperlinks', 'Auto-map content', 'Re-index presentation', 'Edit mappings']) {
    assert.ok(viewer.includes(label), `${label} action`);
  }
  for (const endpoint of ['rebuild-navigation', 'extract-hyperlinks', 'auto-map', 'reindex']) {
    assert.ok(viewer.includes(`'${endpoint}'`), `${endpoint} endpoint`);
  }
  assert.match(viewer, /priority: true/);
  assert.match(viewer, /keepPrevious: true/);
  assert.match(viewer, /setTimeout\(\(\) => setStableRenderWidth\(desiredRenderWidth\), 320\)/);
  assert.match(viewer, /`\$\{protectedPreviewUrl\}\?width=\$\{stableRenderWidth\}`/);
  assert.match(viewer, /dynamicPreviewImage\.url \|\| storedPreviewImage\.url/);
  assert.match(slidesButton, /resolveMilvenSlidesForQuestion/);
  assert.match(slidesButton, /from: typeof window !== 'undefined'/);
  assert.match(slidesButton, /getExamPortalContainer/);
});

test('View Slides actions on results, mistakes, revision, explanations and performance resolve with safe origin', () => {
  assert.match(examReview, /MilvenSlidesButton/);
  assert.match(examResult, /MilvenSlidesButton/);
  assert.match(mistakes, /MilvenSlidesButton/);
  assert.match(revision, /MilvenSlidesButton/);
  assert.match(comparison, /MilvenSlidesButton/);
  assert.match(comparison, /\/student\/slides\?/);
  assert.match(examReview, /hasMilvenNotesAcademicContext\(a\?\.question\)/);
  assert.match(mistakes, /question=\{q\}/);
  assert.match(revision, /question=\{q\}/);
  assert.match(examResult, /label="View Slides"/);
  assert.match(comparison, /courseId: module\.courseId/);
});

test('Milven Slides admin library provides re-index and navigation actions for selected and all presentations', () => {
  for (const label of ['Re-index Presentation', 'Rebuild Slide Navigation', 'Extract Hyperlinks', 'Auto-map Learning Content', 'Re-index Selected', 'Re-index All']) {
    assert.ok(adminSlides.includes(label), `${label} action`);
  }
  assert.match(adminSlides, /\/api\/slides\/admin\/reindex-presentations/);
  assert.match(adminSlides, /rowSelection=/);
  assert.match(adminSlides, /selectedRowKeys/);
  assert.match(adminSlides, /navigationStatus/);
});

test('Milven Slides admin table uses a clean responsive layout with sticky headers and compact soft badges', () => {
  assert.match(adminSlides, /import '\.\/admin-slides\.css';/);
  assert.match(adminSlides, /className="slides-admin-page"/);
  assert.match(adminSlides, /MilvenPageHeader/);
  assert.match(adminSlides, /MilvenStatusBadge/);
  assert.match(adminSlides, /MilvenIconButton/);
  assert.match(adminSlides, /sticky=\{!isMobile \? \{ offsetHeader: 64 \} : undefined\}/);
  assert.match(adminSlides, /responsive: \['xl'\]/);
  assert.match(adminSlides, /tableLayout="fixed"/);
  assert.match(adminSlides, /columnWidth: 44/);
  assert.doesNotMatch(adminSlides, /scroll=\{\{ x: 1200 \}\}/);
  assert.doesNotMatch(adminSlides, /fixed: 'right'/);
  assert.match(adminSlidesCss, /\.slides-admin-table \.ant-table-tbody > tr > td\s*\{[^}]*padding:\s*13px 14px !important;/s);
  assert.match(adminSlidesCss, /\.slides-admin-table \.ant-table-thead > tr > th\s*\{[^}]*background:\s*#f8fafc !important;/s);
  assert.match(adminSlidesCss, /\.slides-admin-stats\s*\{[^}]*grid-template-columns:\s*repeat\(6, minmax\(0, 1fr\)\);/s);
  assert.match(adminSlidesCss, /\.slides-admin-toolbar-card[\s\S]*?border-radius:\s*12px;/);
  assert.match(adminSlidesCss, /@media \(max-width: 767px\)/);
});

test('question slide URL builder and resolver preserve validated origin paths and slide numbers', async () => {
  assert.equal(
    buildSlidesViewerUrl('p/1', 3, { from: '/student/mistakes?page=2' }),
    '/learning/slides/p%2F1?slide=3&from=%2Fstudent%2Fmistakes%3Fpage%3D2'
  );
  assert.equal(buildSlidesViewerUrl('p1', 0, { from: 'https://evil.example/x' }), '/learning/slides/p1');
  assert.equal(buildSlidesViewerUrl('p1', 1, { from: '//evil.example' }), '/learning/slides/p1?slide=1');
  const options = selectMilvenSlidesOptions([
    { presentationId: 'p1', slideNumber: 4, title: 'Deck', matchType: 'exact' },
    { presentationId: null, slideNumber: 1 }
  ], { from: '/student/revision' });
  assert.equal(options.length, 1);
  assert.equal(options[0].url, '/learning/slides/p1?slide=4&from=%2Fstudent%2Frevision');
  const calls = [];
  const apiClient = {
    get: async (url, config) => {
      calls.push([url, config]);
      if (url === '/api/slides/resolve') {
        return { data: { results: [{ presentationId: 'p1', slideNumber: 3, title: 'Deck', matchType: 'exact', reason: 'module' }] } };
      }
      if (url.startsWith('/api/learning/')) return { data: { volumes: [], modules: [], topics: [] } };
      return { data: {} };
    }
  };
  const resolved = await resolveMilvenSlidesForQuestion({
    id: 'q1', courseId: 'c1', volumeId: 'v1', moduleId: 'm1', topicId: 't1', topic: { name: 'Bond Valuation' }, traceSection: 'Bond Pricing'
  }, { apiClient, from: '/student/mistakes?page=2' });
  assert.equal(resolved.status, 'ready');
  assert.match(resolved.document.url, /^\/learning\/slides\/p1\?slide=3&from=%2Fstudent%2Fmistakes%3Fpage%3D2$/);
  const resolveCall = calls.find(call => call[0] === '/api/slides/resolve');
  assert.ok(resolveCall);
  assert.equal(resolveCall[1].params.courseId, 'c1');
  assert.equal(resolveCall[1].params.moduleId, 'm1');
  assert.equal(resolveCall[1].params.section, 'Bond Pricing');
});
