import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdfNavigation, sanitizeExternalUrl } from '../src/lib/pdfProcessing/pdfNavigation.js';
import { buildSections, flattenOutline } from '../src/lib/pdfProcessing/pdfNavigationStore.js';
import { autoMapPdfSections } from '../src/lib/pdfProcessing/pdfAcademicMapping.js';
import { buildNavigationPayload } from '../src/lib/pdfReader/routes.js';
import { enrichSearchResultsWithRects, occurrencesForWords } from '../src/lib/pdfReader/search.js';
import { loadRelatedLearning } from '../src/lib/pdfReader/related.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const linksFixture = path.join(here, 'fixtures', 'smart-reader-links.pdf');
const externalFixture = path.join(here, 'fixtures', 'smart-reader-external.pdf');
const tocFixture = path.join(here, 'fixtures', 'smart-reader-toc-content.pdf');

test('Smart Reader extraction reads outlines, destinations, geometry, word boxes and safe link annotations', async () => {
  const nav = await extractPdfNavigation({ filePath: linksFixture });
  assert.equal(nav.pageCount, 3);
  assert.equal(nav.outline.length, 3);
  assert.deepEqual(nav.outline.map(item => item.title), ['Cover', 'Private Wealth Management', 'Investment Planning']);
  assert.equal(nav.outline[2].pageNumber, 3);
  const page = nav.pages[0];
  assert.equal(page.pageNumber, 1);
  assert.ok(page.width > 500 && page.height > 700);
  assert.equal(page.rotation, 0);
  assert.ok(page.words.length >= 5);
  const word = page.words.find(item => item.t === 'Investment');
  assert.ok(word.x >= 0 && word.x <= 1 && word.y >= 0 && word.y <= 1 && word.w > 0 && word.h > 0);
  const internal = page.links.find(link => link.type === 'internal');
  assert.equal(internal?.pageNumber, 3);
  assert.ok(internal.rect.w > 0 && internal.rect.h > 0);
  assert.equal(flattenOutline(nav.outline).length, 3);
});

test('external PDF links are restricted to validated HTTPS URLs', async () => {
  const nav = await extractPdfNavigation({ filePath: externalFixture });
  const external = nav.pages[0].links.find(link => link.type === 'external');
  assert.match(external.url, /^https:\/\/www\.cfainstitute\.org\/?$/);
  assert.equal(sanitizeExternalUrl('http://example.com'), null);
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('file:///etc/passwd'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeExternalUrl('mailto:test@example.com'), null);
  assert.equal(sanitizeExternalUrl('https://milven.example/path?q=1'), 'https://milven.example/path?q=1');
});

test('search enrichment returns exact word-box rectangles and never approximates missing coordinates', async () => {
  const words = [
    { t: 'Formula', x: 0.1, y: 0.2, w: 0.12, h: 0.02, line: 0 },
    { t: 'R', x: 0.23, y: 0.2, w: 0.02, h: 0.02, line: 0 },
    { t: '=', x: 0.26, y: 0.2, w: 0.02, h: 0.02, line: 0 },
    { t: 'rf', x: 0.29, y: 0.2, w: 0.03, h: 0.02, line: 0 }
  ];
  assert.equal(occurrencesForWords(words, 'Formula').length, 1);
  const prisma = {
    pdfNavigationPage: {
      findMany: async () => [{ pageNumber: 1, words }]
    }
  };
  const enriched = await enrichSearchResultsWithRects(prisma, {
    resourceType: 'FORMULA_BOOK',
    resourceId: 'book-1',
    term: 'Formula',
    results: [{ pageNumber: 1, excerpt: 'Formula: R = rf' }, { pageNumber: 2, excerpt: 'Formula elsewhere' }]
  });
  assert.equal(enriched[0].rects[0].x, 0.1);
  assert.equal(enriched[0].rects[0].y, 0.2);
  assert.equal(enriched[1].rects, null);
});

test('sections follow manual override, extracted TOC, detected headings and academic mapping priority', () => {
  const document = {
    detectedHeadings: [{ title: 'Detected heading', pageNumber: 2, y: 0.1 }],
    metadata: { tocEntries: [{ title: 'TOC chapter', pageNumber: 3 }] }
  };
  const manual = buildSections({
    document,
    mappings: [{ id: 'm1', title: 'Admin corrected', pageStart: 1, pageEnd: 2, source: 'MANUAL' }],
    pageMaps: [{ moduleId: 'mod1', pageStart: 2, pageEnd: 3 }]
  });
  assert.equal(manual[0].source, 'manual');
  assert.equal(manual[0].title, 'Admin corrected');

  const toc = buildSections({
    document: { metadata: { tocEntries: [{ title: 'TOC chapter', pageNumber: 3 }], detectedHeadings: document.detectedHeadings } },
    mappings: [],
    pageMaps: [{ moduleId: 'mod1', pageStart: 2, pageEnd: 3 }]
  });
  assert.equal(toc[0].source, 'extracted-toc');
  assert.equal(toc[0].title, 'TOC chapter');

  const detected = buildSections({
    document: { detectedHeadings: document.detectedHeadings },
    mappings: [],
    pageMaps: [{ moduleId: 'mod1', pageStart: 2, pageEnd: 3, module: { name: 'Economics' } }]
  });
  assert.equal(detected[0].source, 'detected-heading');

  const academic = buildSections({
    document: {},
    mappings: [],
    pageMaps: [{ moduleId: 'mod1', pageStart: 2, pageEnd: 3, module: { name: 'Economics' } }]
  });
  assert.equal(academic[0].source, 'academic-mapping');
  assert.equal(academic[0].title, 'Economics');

  const auto = buildSections({
    document: {},
    mappings: [{ id: 'auto1', title: 'Automatic Economics', pageStart: 2, pageEnd: 4, source: 'AUTO', moduleId: 'mod1' }],
    pageMaps: []
  });
  assert.equal(auto[0].title, 'Automatic Economics');
  assert.equal(auto[0].provenance, 'academic-map');
});

test('printed table of contents resolves front-matter offsets and detected headings are hierarchical', async () => {
  const nav = await extractPdfNavigation({ filePath: tocFixture });
  assert.equal(nav.pageCount, 5);
  assert.equal(nav.extractorVersion >= 2, true);
  assert.ok(Array.isArray(nav.tocEntries));
  const ethics = nav.tocEntries.find(entry => /Ethics and Professional Standards/i.test(entry.title));
  const portfolio = nav.tocEntries.find(entry => /Portfolio Construction/i.test(entry.title));
  assert.ok(ethics, 'printed contents should find the Ethics entry');
  assert.ok(portfolio, 'printed contents should find the Portfolio entry');
  assert.equal(ethics.printedPageNumber, 1);
  assert.equal(ethics.pageNumber, 4, 'cover and TOC pages should shift printed page 1 to actual page 4');
  assert.equal(portfolio.pageNumber, 5);
  assert.ok(nav.detectedHeadings.length >= 2, 'larger headings should be detected without bookmark outlines');
  assert.ok(nav.detectedHeadings.some(item => /Ethics and Professional Standards/i.test(item.title) && item.level >= 0));
  assert.ok(nav.detectedHeadings.every(item => item.title.length <= 180 && item.pageNumber >= 1));
});

test('automatic academic mapping matches real module/topic names, preserves manual mappings and flags low confidence', async () => {
  const modules = [
    {
      id: 'mod-ethics', name: 'Ethics and Professional Standards', courseId: 'course-1', volumeId: 'vol-1', order: 1,
      topics: [{ id: 'topic-code', name: 'Code of Ethics', moduleId: 'mod-ethics', order: 1, concepts: [{ id: 'concept-code', name: 'Professional Standards', topicId: 'topic-code', order: 1 }] }]
    },
    {
      id: 'mod-portfolio', name: 'Portfolio Construction', courseId: 'course-1', volumeId: 'vol-1', order: 2,
      topics: [{ id: 'topic-risk', name: 'Portfolio Risk and Return', moduleId: 'mod-portfolio', order: 1, concepts: [] }]
    }
  ];
  const client = {
    module: { findMany: async () => modules },
    pdfSectionMapping: {
      count: async () => 0,
      deleteMany: async () => ({ count: 0 }),
      createMany: async () => ({ count: 0 })
    }
  };
  const result = await autoMapPdfSections(client, {
    resourceType: 'FORMULA_BOOK', resourceId: 'book-1', courseId: 'course-1', volumeId: 'vol-1', pageCount: 6,
    navigation: {
      tocEntries: [
        { title: '1. Ethics and Professional Standards', pageNumber: 2 },
        { title: 'Portfolio Construction', pageNumber: 4 }
      ],
      detectedHeadings: [], linkTocEntries: []
    },
    pageTexts: [{ pageNumber: 1, text: 'Cover' }]
  });
  assert.equal(result.count, 2);
  assert.equal(result.mappings[0].moduleId, 'mod-ethics');
  assert.equal(result.mappings[0].provenance, 'heading-exact');
  assert.equal(result.mappings[0].pageStart, 2);
  assert.equal(result.mappings[0].pageEnd, 3);
  assert.equal(result.mappings[1].moduleId, 'mod-portfolio');
  assert.equal(result.mappings[1].pageStart, 4);
  assert.equal(result.mappings[1].pageEnd, 6);
  assert.equal(result.mappings.every(row => row.source === 'AUTO'), true);
  assert.equal(result.mappings.some(row => row.reviewRequired), false);

  let deleted = false;
  const manualClient = {
    module: { findMany: async () => modules },
    pdfSectionMapping: { count: async () => 1, deleteMany: async () => { deleted = true; } }
  };
  const manualResult = await autoMapPdfSections(manualClient, {
    resourceType: 'FORMULA_BOOK', resourceId: 'book-1', courseId: 'course-1', volumeId: 'vol-1',
    pageCount: 6, navigation: { tocEntries: [{ title: 'Portfolio Construction', pageNumber: 2 }] }, pageTexts: []
  });
  assert.equal(manualResult.skippedForManualMappings, true);
  assert.equal(deleted, false);
});

test('navigation payload exposes page geometry and merged manual sections without storage secrets', () => {
  const payload = buildNavigationPayload({
    document: { engine: 'pdfjs-dist', pageCount: 3, outline: [{ id: 'outline-1', title: 'Cover', pageNumber: 1, children: [] }], metadata: { error: null } },
    pages: [{ pageNumber: 1, width: 595, height: 842, rotation: 0 }],
    mappings: [{ id: 'map-1', title: 'Corrected', pageStart: 1, pageEnd: 1 }],
    resourceType: 'FORMULA_BOOK',
    resourceId: 'book-1',
    pageMaps: [],
    pageCount: 3
  });
  assert.equal(payload.pages.length, 3);
  assert.equal(payload.pages[0].width, 595);
  assert.equal(payload.pages[3], undefined);
  assert.equal(payload.sections[0].title, 'Corrected');
  assert.equal(payload.hasMetadata, true);
  assert.equal(JSON.stringify(payload).includes('storageKey'), false);
});

test('related learning only queries published authorised resources, ranks exact matches and excludes current document', async () => {
  const calls = [];
  const prisma = {
    enrollment: {
      findMany: async () => [{ courseId: 'course-1' }]
    },
    pdfSectionMapping: { findMany: async () => [] },
    formulaBookPdf: {
      findMany: async args => {
        calls.push(['formula', args.where]);
        return [
          { id: 'current', title: 'Current', courseId: 'course-1', volumeId: 'vol-1', pageMaps: [{ pageStart: 1, pageEnd: 2, moduleId: 'mod-1' }] },
          { id: 'exact', title: 'Formula exact', courseId: 'course-1', volumeId: 'vol-1', pageMaps: [{ pageStart: 4, pageEnd: 5, moduleId: 'mod-1' }] }
        ];
      }
    },
    moduleNotePdf: {
      findMany: async args => {
        calls.push(['notes', args.where]);
        return [{ id: 'notes-1', title: 'Notes same volume', courseId: 'course-1', volumeId: 'vol-1', pageMaps: [{ pageStart: 10, pageEnd: 12, moduleId: 'mod-2' }] }];
      }
    },
    summarySheet: { findMany: async () => [] },
    presentation: { findMany: async () => [] },
    presentationSlide: { findFirst: async () => null }
  };
  const resource = { id: 'current', courseId: 'course-1', volumeId: 'vol-1', moduleId: null };
  const related = await loadRelatedLearning(prisma, { id: 'student-1', role: 'STUDENT' }, {
    resourceType: 'FORMULA_BOOK',
    resourceId: 'current',
    resource,
    page: 4,
    section: null,
    sourcePageMaps: [{ pageStart: 4, pageEnd: 5, moduleId: 'mod-1' }]
  });
  assert.equal(calls[0][1].publicationStatus, 'PUBLISHED');
  assert.equal(calls[0][1].processingStatus, 'READY');
  assert.equal(related.some(item => item.id === 'FORMULA_BOOK:current'), false);
  assert.equal(related[0].id, 'FORMULA_BOOK:exact');
  assert.equal(related[0].matchType, 'exact');
  assert.match(related[0].url, /page=4/);
  const approximate = related.find(item => item.id === 'MODULE_NOTES:notes-1');
  assert.equal(approximate.matchType, 'approximate');
  assert.match(approximate.url, /page=1/);

  // A student without course access receives no related links at all.
  prisma.enrollment.findMany = async () => [];
  const blocked = await loadRelatedLearning(prisma, { id: 'outsider', role: 'STUDENT' }, {
    resourceType: 'FORMULA_BOOK',
    resourceId: 'current',
    resource,
    page: 4,
    section: null,
    sourcePageMaps: [{ pageStart: 4, pageEnd: 5, moduleId: 'mod-1' }]
  });
  assert.deepEqual(blocked, []);
});

test('related learning falls back to same-volume resources on an unmapped cover page', async () => {
  const calls = [];
  const prisma = {
    enrollment: { findMany: async () => [{ courseId: 'course-1' }] },
    pdfSectionMapping: { findMany: async () => [] },
    formulaBookPdf: { findMany: async args => { calls.push(args.where); return []; } },
    moduleNotePdf: { findMany: async () => [{ id: 'notes-vol', title: 'Volume Notes', courseId: 'course-1', volumeId: 'vol-1', pageMaps: [] }] },
    summarySheet: { findMany: async () => [{ id: 'sheet-mod', title: 'Module Summary', courseId: 'course-1', volumeId: 'vol-1', moduleId: 'mod-1', module: { id: 'mod-1', name: 'Portfolio Construction' }, topicLinks: [], conceptLinks: [] }] },
    presentation: { findMany: async () => [{ id: 'slides-mod', title: 'Module Slides', courseId: 'course-1', volumeId: 'vol-1', moduleId: 'mod-1', module: { id: 'mod-1', name: 'Portfolio Construction' }, topicLinks: [], conceptLinks: [] }] },
    presentationSlide: { findFirst: async () => null }
  };
  const resource = { id: 'current-book', courseId: 'course-1', volumeId: 'vol-1', moduleId: null };
  const related = await loadRelatedLearning(prisma, { id: 'student-1', role: 'STUDENT' }, {
    resourceType: 'FORMULA_BOOK', resourceId: 'current-book', resource, page: 1, section: null, sourcePageMaps: []
  });
  assert.equal(calls[0].volumeId, 'vol-1');
  assert.equal(calls[0].courseId, 'course-1');
  assert.ok(related.some(item => item.id === 'MODULE_NOTES:notes-vol' && item.matchType === 'volume'));
  assert.ok(related.some(item => item.id === 'SUMMARY_SHEET:sheet-mod' && item.group === 'Portfolio Construction'));
  assert.ok(related.some(item => item.id === 'PRESENTATION:slides-mod'));
  assert.equal(related.every(item => item.matchType === 'volume'), true);
});
