import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import jwt from 'jsonwebtoken';
import {
  extractPptxNavigation,
  sanitizeSlideLinks,
  buildPresentationNavigationPayload,
  resolvePresentationForQuestion,
  rebuildPresentationNavigationMetadata,
  reindexPresentationMetadata
} from '../src/lib/slides/navigation.js';
import { loadRelatedLearning } from '../src/lib/pdfReader/related.js';
import { searchWithinPresentation } from '../src/lib/slides/search.js';
import { slidesRouter } from '../src/routes/slides.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, 'fixtures', 'slides-hyperlinks.pptx');
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev_secret';

function token(role = 'STUDENT', sub = role === 'ADMIN' ? 'admin1' : 'student1') {
  return jwt.sign({ sub, role, level: 'LEVEL1' }, JWT_SECRET);
}

function authHeaders(role = 'STUDENT', sub) {
  return { Authorization: `Bearer ${token(role, sub)}` };
}

async function withServer(fn, prismaOverrides = {}) {
  const app = express();
  app.use(express.json());
  app.use('/api/slides', slidesRouter(prismaOverrides));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(base, prismaOverrides);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

test('PowerPoint navigation extraction reads real slide order, sections, hidden slides, run/shape/group/image links and actions', async () => {
  const nav = await extractPptxNavigation({ filePath: fixture, renderedSlideCount: 4 });
  assert.equal(nav.slideCount, 4);
  assert.equal(nav.engine, 'pptx-xml');
  assert.equal(nav.metadata.extractorVersion >= 1, true);
  assert.equal(nav.metadata.contentsSource, 'ppt-sections');
  assert.deepEqual(nav.metadata.hiddenSlides, [3]);
  assert.equal(nav.metadata.originalSlideCount, 5);
  assert.deepEqual(nav.sections.map(section => section.title), ['Foundations', 'Valuation']);
  assert.equal(nav.sections[0].pageStart, 1);
  assert.equal(nav.sections[1].pageStart, 3);
  assert.deepEqual(nav.slides.map(slide => slide.title), ['Milven Slide Hyperlink Fixture', 'Contents', 'Bond Pricing', 'Risk Metrics']);
  assert.ok(nav.contents.some(node => node.title === 'Foundations' && node.children?.some(child => child.title === 'Milven Slide Hyperlink Fixture')));
  assert.ok(nav.contents.some(node => node.title === 'Valuation' && node.children?.some(child => child.pageNumber === 3 && child.title === 'Bond Pricing')));
  assert.equal(nav.contents.some(node => /Hidden Appendix/.test(node.title)), false);

  const coverLinks = nav.slides[0].links;
  assert.equal(coverLinks.length, 1);
  assert.equal(coverLinks[0].label, 'Start Contents');
  assert.equal(coverLinks[0].destinationType, 'slide');
  assert.equal(coverLinks[0].destinationSlide, 2);
  assert.equal(coverLinks[0].sourceElement, 'shape');
  assert.ok(coverLinks[0].rect.w > 0.1 && coverLinks[0].rect.w < 0.4);

  const contentsLinks = nav.slides[1].links;
  const byLabel = label => contentsLinks.find(link => link.label === label);
  assert.equal(byLabel('Bond Pricing')?.destinationSlide, 3);
  assert.equal(byLabel('Bond Pricing')?.sourceElement, 'text-run');
  assert.equal(byLabel('Risk Metrics')?.destinationSlide, 4);
  assert.equal(byLabel('External CFA Institute')?.destinationType, 'external');
  assert.equal(byLabel('External CFA Institute')?.url, 'https://www.cfainstitute.org/');
  assert.equal(byLabel('Next action')?.destinationType, 'next-slide');
  assert.equal(byLabel('Next action')?.destinationSlide, 3);
  assert.equal(byLabel('Last action')?.destinationType, 'last-slide');
  assert.equal(byLabel('Last action')?.destinationSlide, 4);
  assert.equal(byLabel('Previous action')?.destinationType, 'previous-slide');
  assert.equal(byLabel('Previous action')?.destinationSlide, 1);
  assert.equal(byLabel('First action')?.destinationType, 'first-slide');
  assert.equal(byLabel('First action')?.destinationSlide, 1);

  const pricingLinks = nav.slides[2].links;
  assert.equal(pricingLinks.find(link => link.label === 'Go to Risk Metrics')?.destinationSlide, 4);
  const groupLink = pricingLinks.find(link => link.label === 'Grouped risk button');
  assert.equal(groupLink?.destinationSlide, 4);
  assert.equal(groupLink?.sourceElement, 'shape');
  assert.ok(groupLink?.rect.w > 0.15 && groupLink?.rect.h > 0.15);
  assert.equal(pricingLinks.find(link => link.label === 'Hyperlinked image')?.sourceElement, 'image');
  assert.equal(pricingLinks.find(link => link.label === 'Hyperlinked image')?.destinationSlide, 2);

  const riskLinks = nav.slides[3].links;
  const lastViewed = riskLinks.find(link => link.destinationType === 'last-viewed');
  assert.ok(lastViewed);
  assert.equal(lastViewed.destinationSlide, null);
  assert.equal(riskLinks.find(link => /return to contents/i.test(link.label))?.destinationSlide, 2);
  assert.deepEqual(nav.metadata.unsupportedActions, {});
  assert.equal(nav.metadata.linkCount > 0, true);
});

test('slide link sanitisation blocks unsafe protocols and invalid destinations and clamps rectangles', () => {
  const links = sanitizeSlideLinks([
    { destinationType: 'external', url: 'javascript:alert(1)', rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
    { destinationType: 'external', url: 'http://example.com', rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
    { destinationType: 'external', url: 'https://milven.example/path', rect: { x: -0.2, y: 0.8, w: 0.4, h: 0.4 } },
    { destinationType: 'slide', destinationSlide: 9, rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
    { destinationType: 'slide', destinationSlide: 2, rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
    { destinationType: 'last-viewed', rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.1 } },
    { destinationType: 'unsupported', rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
    { destinationType: 'slide', destinationSlide: 1, rect: { x: 0.1, y: 0.1, w: 0, h: 0 } }
  ], 4);
  assert.equal(links.length, 3);
  assert.equal(links[0].url, 'https://milven.example/path');
  assert.deepEqual(links[0].rect, { x: 0, y: 0.8, w: 0.2, h: 0.2 });
  assert.equal(links[1].destinationSlide, 2);
  assert.equal(links[2].destinationType, 'last-viewed');
});

test('presentation navigation payload applies manual override, academic fallback and never exposes storage keys', () => {
  const document = {
    engine: 'pptx-xml',
    slideCount: 3,
    contents: [{ id: 'slide-title-1', title: 'Deck title', pageNumber: 1, children: [] }],
    sections: [{ id: 's1', title: 'Section one', pageStart: 1, pageEnd: 3, page: 1 }],
    metadata: { extractorVersion: 1, linkCount: 4, contentsSource: 'slide-titles', hiddenSlides: [] }
  };
  const extracted = buildPresentationNavigationPayload({
    document,
    slides: [{ slideNumber: 1, width: 960, height: 540 }],
    mappings: [],
    slideCount: 3,
    presentationId: 'p1'
  });
  assert.equal(extracted.hasMetadata, true);
  assert.equal(extracted.linkCount, 4);
  assert.equal(extracted.contents[0].title, 'Deck title');
  assert.equal(extracted.sections[0].title, 'Section one');
  assert.equal(extracted.pages.length, 3);
  assert.equal(JSON.stringify(extracted).includes('fileStorageKey'), false);

  const manual = buildPresentationNavigationPayload({
    document,
    slides: [],
    mappings: [{ id: 'm1', title: 'Corrected', pageStart: 2, pageEnd: 3, source: 'MANUAL', moduleId: 'mod1' }],
    slideCount: 3,
    presentationId: 'p1'
  });
  assert.equal(manual.contents[0].title, 'Corrected');
  assert.equal(manual.contents[0].pageNumber, 2);
  assert.equal(manual.sections[0].source, 'manual');
  assert.equal(manual.manualMappings.length, 1);

  const academic = buildPresentationNavigationPayload({
    document: { engine: 'pptx-xml', slideCount: 3, contents: [], sections: [], metadata: {} },
    slides: [],
    mappings: [{ id: 'a1', title: 'Academic module', pageStart: 1, pageEnd: 3, source: 'AUTO', moduleId: 'mod1', confidence: 0.9, reviewRequired: true }],
    slideCount: 3,
    presentationId: 'p1'
  });
  assert.equal(academic.contents[0].title, 'Academic module');
  assert.equal(academic.contents[0].source, 'academic-mapping');
  assert.equal(academic.autoMappings[0].reviewRequired, true);
});

test('presentation search returns exact word-box highlight rectangles only when coordinates exist', async () => {
  const prisma = {
    $queryRaw: async () => [
      { slideNumber: 2, text: 'Bond Pricing and Risk Metrics', rank: 0.9 },
      { slideNumber: 3, text: 'No coordinates on this slide', rank: 0.4 }
    ],
    presentationNavigation: {
      findUnique: async () => ({ contents: [{ id: 's', title: 'Contents', pageNumber: 2, children: [] }] })
    },
    presentationSlideNavigation: {
      findMany: async () => [
        {
          slideNumber: 2,
          words: [
            { t: 'Bond', x: 0.1, y: 0.2, w: 0.05, h: 0.04, line: 1 },
            { t: 'Pricing', x: 0.16, y: 0.2, w: 0.08, h: 0.04, line: 1 },
            { t: 'Risk', x: 0.3, y: 0.2, w: 0.05, h: 0.04, line: 1 },
            { t: 'Metrics', x: 0.36, y: 0.2, w: 0.08, h: 0.04, line: 1 }
          ]
        }
      ]
    }
  };
  const results = await searchWithinPresentation(prisma, 'p1', 'Bond Pricing', 20);
  assert.equal(results.length >= 1, true);
  assert.equal(results[0].slideNumber, 2);
  assert.equal(results[0].title, 'Contents');
  assert.ok(Array.isArray(results[0].rects));
  assert.ok(Math.abs(results[0].rects[0].x - 0.1) < 0.001);
  assert.ok(results[0].rects[0].w > 0.1);
  const noCoordinates = results.find(result => result.slideNumber === 3);
  assert.equal(noCoordinates?.rects, null);
});

test('question slide resolution prioritises module/topic mappings and resolves a relevant slide', async () => {
  const prisma = {
    enrollment: { findMany: async () => [{ courseId: 'c1' }] },
    presentation: {
      findMany: async () => [
        {
          id: 'p-module',
          title: 'Bond Valuation Presentation',
          courseId: 'c1',
          volumeId: 'v1',
          moduleId: 'm1',
          scope: 'LEARNING_MODULE',
          slideCount: 4,
          module: { id: 'm1', name: 'Bond Valuation' },
          topicLinks: [{ topicId: 't1' }],
          conceptLinks: [],
          navigation: {
            contents: [
              { id: 's', title: 'Risk and Return', pageNumber: 3, children: [{ id: 'risk', title: 'Risk Metrics', pageNumber: 4, children: [] }] }
            ],
            sections: []
          }
        },
        {
          id: 'p-other',
          title: 'Other Volume Deck',
          courseId: 'c1',
          volumeId: 'v1',
          moduleId: 'm2',
          scope: 'WHOLE_VOLUME',
          slideCount: 2,
          module: { id: 'm2', name: 'Ethics' },
          topicLinks: [],
          conceptLinks: [],
          navigation: { contents: [], sections: [] }
        }
      ]
    },
    pdfSectionMapping: {
      findMany: async () => [{ resourceId: 'p-module', pageStart: 2, pageEnd: 2, title: 'Bond Valuation', moduleId: 'm1', topicId: 't1', conceptId: null, source: 'AUTO' }]
    },
    presentationSlide: { findFirst: async () => null }
  };
  const results = await resolvePresentationForQuestion(prisma, { id: 'student1', role: 'STUDENT' }, {
    courseId: 'c1', volumeId: 'v1', moduleId: 'm1', topicId: 't1', section: 'Bond Valuation', q: 'Bond Valuation'
  });
  assert.ok(results.length >= 1);
  assert.equal(results[0].presentationId, 'p-module');
  assert.equal(results[0].slideNumber, 2);
  assert.equal(results[0].matchType, 'exact');
  assert.match(results[0].url, /^\/learning\/slides\/p-module\?slide=2$/);

  const fromContents = await resolvePresentationForQuestion({
    ...prisma,
    pdfSectionMapping: { findMany: async () => [] },
    presentationSlide: { findFirst: async () => null }
  }, { id: 'student1', role: 'STUDENT' }, {
    courseId: 'c1', volumeId: 'v1', moduleId: 'm1', section: 'Risk Metrics'
  });
  assert.equal(fromContents[0].slideNumber, 4);

  const blockedPrisma = { ...prisma, enrollment: { findMany: async () => [] } };
  const blocked = await resolvePresentationForQuestion(blockedPrisma, { id: 'outsider', role: 'STUDENT' }, { courseId: 'c1' });
  assert.deepEqual(blocked, []);
});

test('rebuilding navigation uses the original PPTX without touching slide previews and preserves mappings when auto-map is disabled', async () => {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milven-slide-nav-'));
  const previousStorage = process.env.SLIDES_STORAGE_DIR;
  process.env.SLIDES_STORAGE_DIR = storageDir;
  fs.mkdirSync(path.join(storageDir, 'presentations', 'p1'), { recursive: true });
  fs.copyFileSync(fixture, path.join(storageDir, 'presentations', 'p1', 'original.pptx'));
  const calls = [];
  const tx = {
    presentationNavigation: {
      upsert: async args => { calls.push(['nav.upsert', args]); return {}; }
    },
    presentationSlideNavigation: {
      deleteMany: async () => ({}),
      createMany: async args => { calls.push(['slideNav.createMany', args.data.length]); return {}; }
    }
  };
  const prisma = {
    presentation: {
      findUnique: async () => ({
        id: 'p1',
        deletedAt: null,
        courseId: 'c1',
        volumeId: 'v1',
        fileStorageKey: 'presentations/p1/original.pptx',
        pdfKey: null,
        renderVersion: 'r1',
        slideCount: 4
      })
    },
    presentationSlide: {
      findMany: async () => [
        { slideNumber: 1, text: 'One' },
        { slideNumber: 2, text: 'Two' },
        { slideNumber: 3, text: 'Three' },
        { slideNumber: 4, text: 'Four' }
      ]
    },
    pdfSectionMapping: {
      count: async () => 1,
      findMany: async () => []
    },
    $transaction: async callback => callback(tx)
  };
  const result = await rebuildPresentationNavigationMetadata(prisma, 'p1', {
    autoMap: false,
    extractNavigation: async args => {
      assert.equal(args.filePath.endsWith('original.pptx'), true);
      assert.equal(args.renderedSlideCount, 4);
      return extractPptxNavigation({ filePath: fixture, renderedSlideCount: 4 });
    }
  });
  assert.equal(result.slideCount, 4);
  assert.equal(result.linkCount > 0, true);
  assert.equal(result.contentsCount > 0, true);
  assert.equal(calls.some(call => call[0] === 'nav.upsert'), true);
  assert.equal(calls.some(call => call[0] === 'slideNav.createMany' && call[1] === 4), true);
  assert.equal(calls.some(call => call[0] === 'pdfSectionMapping.deleteMany'), false);
  if (previousStorage === undefined) delete process.env.SLIDES_STORAGE_DIR;
  else process.env.SLIDES_STORAGE_DIR = previousStorage;
  fs.rmSync(storageDir, { recursive: true, force: true });
});

function navigationPrisma({ activeExam = false, enrolled = true, status = 'PUBLISHED' } = {}) {
  const navigationDocument = {
    id: 'n1',
    presentationId: 'p1',
    renderVersion: 'r1',
    slideCount: 4,
    engine: 'pptx-xml',
    contents: [{ id: 's1', title: 'Foundations', pageNumber: 1, children: [{ id: 't1', title: 'Contents', pageNumber: 2, children: [] }] }],
    sections: [{ id: 'sec1', title: 'Foundations', pageStart: 1, pageEnd: 4, page: 1, source: 'presentation-section' }],
    metadata: { extractorVersion: 1, linkCount: 5, contentsSource: 'ppt-sections', hiddenSlides: [3], originalSlideCount: 5 },
    extractedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    presentation: {
      id: 'p1', title: 'Deck', courseId: 'c1', volumeId: 'v1', moduleId: 'm1',
      fileStorageKey: 'presentations/p1/original.pptx', pdfKey: null, renderVersion: 'r1', slideCount: 4
    }
  };
  return {
    examAttempt: { findFirst: async ({ where }) => (activeExam && where.userId === 'student1' ? { id: 'a1' } : null) },
    mockExam: { findFirst: async () => null },
    systemSetting: { findUnique: async () => null },
    user: { findUnique: async () => ({ id: 'student1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }) },
    enrollment: {
      findUnique: async ({ where }) => (
        enrolled && where.userId_courseId?.userId === 'student1' && where.userId_courseId?.courseId === 'c1'
          ? { id: 'e1', status: 'ACTIVE', course: { active: true } }
          : null
      ),
      findMany: async () => (enrolled ? [{ courseId: 'c1' }] : [])
    },
    presentation: {
      findMany: async () => [],
      findUnique: async ({ where }) => ({
        id: where.id,
        title: 'Deck',
        courseId: 'c1',
        volumeId: 'v1',
        moduleId: 'm1',
        status,
        processingStatus: 'READY',
        deletedAt: null,
        slideCount: 4,
        renderVersion: 'r1',
        topicLinks: [],
        conceptLinks: []
      })
    },
    presentationNavigation: { findUnique: async () => navigationDocument },
    presentationSlideNavigation: {
      findMany: async () => [
        { slideNumber: 1, width: 960, height: 540 },
        { slideNumber: 2, width: 960, height: 540 },
        { slideNumber: 3, width: 960, height: 540 },
        { slideNumber: 4, width: 960, height: 540 }
      ],
      findUnique: async ({ where }) => ({
        slideNumber: where.presentationId_slideNumber.slideNumber,
        width: 960,
        height: 540,
        links: [
          { id: 'l1', destinationType: 'slide', destinationSlide: 3, sourceElement: 'shape', label: 'Bond Pricing', rect: { x: 0.1, y: 0.2, w: 0.2, h: 0.08 } },
          { id: 'l2', destinationType: 'external', url: 'javascript:alert(1)', label: 'Bad', rect: { x: 0.1, y: 0.2, w: 0.2, h: 0.08 } }
        ]
      })
    },
    pdfSectionMapping: { findMany: async () => [] },
    formulaBookPdf: { findMany: async () => [] },
    moduleNotePdf: { findMany: async () => [] },
    summarySheet: { findMany: async () => [] },
    presentationSlide: { findFirst: async () => null }
  };
}

test('navigation endpoints enforce authentication, enrolment, publication, exam lockdown and sanitise slide links', async () => {
  await withServer(async base => {
    const noAuth = await fetch(`${base}/api/slides/presentations/p1/navigation`);
    assert.equal(noAuth.status, 401);

    const nav = await fetch(`${base}/api/slides/presentations/p1/navigation`, { headers: authHeaders() });
    assert.equal(nav.status, 200);
    const navBody = await nav.json();
    assert.equal(navBody.navigation.hasMetadata, true);
    assert.equal(navBody.navigation.contents[0].title, 'Foundations');
    assert.equal(navBody.navigation.linkCount, 5);
    assert.equal(JSON.stringify(navBody).includes('fileStorageKey'), false);

    const links = await fetch(`${base}/api/slides/presentations/p1/navigation/slides/2`, { headers: authHeaders() });
    assert.equal(links.status, 200);
    const linksBody = await links.json();
    assert.equal(linksBody.slide.links.length, 1);
    assert.equal(linksBody.slide.links[0].destinationSlide, 3);
    assert.equal(JSON.stringify(linksBody).includes('javascript:'), false);

    const invalidSlide = await fetch(`${base}/api/slides/presentations/p1/navigation/slides/99`, { headers: authHeaders() });
    assert.equal(invalidSlide.status, 400);

    const related = await fetch(`${base}/api/slides/presentations/p1/related?slide=2`, { headers: authHeaders() });
    assert.equal(related.status, 200);
    assert.deepEqual((await related.json()).related, []);
  }, navigationPrisma());

  await withServer(async base => {
    const blocked = await fetch(`${base}/api/slides/presentations/p1/navigation`, { headers: authHeaders() });
    assert.equal(blocked.status, 403);
  }, navigationPrisma({ enrolled: false }));

  await withServer(async base => {
    const hidden = await fetch(`${base}/api/slides/presentations/p1/navigation`, { headers: authHeaders() });
    assert.equal(hidden.status, 404);
  }, navigationPrisma({ status: 'DRAFT' }));

  await withServer(async base => {
    const locked = await fetch(`${base}/api/slides/presentations/p1/navigation/slides/1`, { headers: authHeaders() });
    assert.equal(locked.status, 423);
    assert.equal((await locked.json()).code, 'EXAM_LOCKDOWN');
  }, navigationPrisma({ activeExam: true }));
});

test('admin presentation navigation actions and mappings are administrator-only and validate slide ranges', async () => {
  const mappingCalls = [];
  const prisma = {
    ...navigationPrisma(),
    module: { findUnique: async () => ({ id: 'm1', volumeId: 'v1', courseId: 'c1' }), findMany: async () => [{ id: 'm1', name: 'Bond Valuation', topics: [] }] },
    topic: { findUnique: async () => ({ id: 't1', module: { volumeId: 'v1' } }) },
    concept: { findUnique: async () => ({ id: 'cp1', topic: { module: { volumeId: 'v1' } } }) },
    pdfSectionMapping: {
      findMany: async () => mappingCalls.filter(item => item.type === 'mapping'),
      deleteMany: async args => { mappingCalls.push({ type: 'delete', args }); return { count: 0 }; },
      createMany: async args => { mappingCalls.push({ type: 'create', args }); return { count: args.data.length }; }
    },
    $transaction: async ops => Promise.all(ops)
  };
  await withServer(async base => {
    const studentGet = await fetch(`${base}/api/slides/admin/presentations/p1/section-mappings`, { headers: authHeaders() });
    assert.equal(studentGet.status, 403);
    const studentAction = await fetch(`${base}/api/slides/admin/presentations/p1/reindex`, { method: 'POST', headers: authHeaders() });
    assert.equal(studentAction.status, 403);

    const saved = await fetch(`${base}/api/slides/admin/presentations/p1/section-mappings`, {
      method: 'PUT',
      headers: { ...authHeaders('ADMIN', 'admin1'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings: [{ title: 'Manual section', pageStart: 1, pageEnd: 2, moduleId: 'm1' }] })
    });
    assert.equal(saved.status, 200);
    assert.equal(mappingCalls.some(call => call.type === 'create' && call.args.data[0].source === 'MANUAL'), true);

    const badRange = await fetch(`${base}/api/slides/admin/presentations/p1/section-mappings`, {
      method: 'PUT',
      headers: { ...authHeaders('ADMIN', 'admin1'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings: [{ title: 'Too far', pageStart: 2, pageEnd: 9 }] })
    });
    assert.equal(badRange.status, 400);

    const noSelection = await fetch(`${base}/api/slides/admin/reindex-presentations`, {
      method: 'POST',
      headers: { ...authHeaders('ADMIN', 'admin1'), 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(noSelection.status, 400);
  }, prisma);
});

test('re-indexing maps visible slide text back to original PPTX slides when a hidden slide was omitted', async () => {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milven-slide-reindex-'));
  const previousStorage = process.env.SLIDES_STORAGE_DIR;
  process.env.SLIDES_STORAGE_DIR = storageDir;
  fs.mkdirSync(path.join(storageDir, 'presentations', 'p1'), { recursive: true });
  fs.copyFileSync(fixture, path.join(storageDir, 'presentations', 'p1', 'original.pptx'));
  const updates = [];
  const tx = {
    presentationSlide: { update: async args => { updates.push(args); return {}; } },
    presentationNavigation: { upsert: async () => ({}) },
    presentationSlideNavigation: { deleteMany: async () => ({}), createMany: async () => ({}) }
  };
  const prisma = {
    presentation: {
      findUnique: async () => ({
        id: 'p1', deletedAt: null, courseId: 'c1', volumeId: 'v1',
        fileStorageKey: 'presentations/p1/original.pptx', pdfKey: null, renderVersion: 'r1', slideCount: 4
      })
    },
    presentationSlide: {
      findMany: async () => [
        { id: 's1', slideNumber: 1, text: 'old one', notes: '' },
        { id: 's2', slideNumber: 2, text: 'old two', notes: '' },
        { id: 's3', slideNumber: 3, text: 'Hidden Appendix wrong', notes: '' },
        { id: 's4', slideNumber: 4, text: 'Bond Pricing wrong', notes: '' }
      ]
    },
    $transaction: async callback => callback(tx)
  };
  const result = await reindexPresentationMetadata(prisma, 'p1', { autoMap: false });
  assert.equal(result.updatedTextCount, 4);
  const byId = Object.fromEntries(updates.map(update => [update.where.id, update.data]));
  assert.match(byId.s3.text, /^Bond Pricing/);
  assert.match(byId.s4.text, /^Risk Metrics/);
  assert.equal(Object.values(byId).some(data => /Hidden Appendix/.test(data.text || '')), false);
  if (previousStorage === undefined) delete process.env.SLIDES_STORAGE_DIR;
  else process.env.SLIDES_STORAGE_DIR = previousStorage;
  fs.rmSync(storageDir, { recursive: true, force: true });
});

test('related learning for a presentation excludes the current presentation and keeps same-volume resources', async () => {
  const prisma = {
    enrollment: { findMany: async () => [{ courseId: 'c1' }] },
    pdfSectionMapping: { findMany: async () => [] },
    formulaBookPdf: { findMany: async () => [] },
    moduleNotePdf: { findMany: async () => [] },
    summarySheet: { findMany: async () => [] },
    presentation: {
      findMany: async () => [
        { id: 'current', title: 'Current deck', courseId: 'c1', volumeId: 'v1', moduleId: 'm1', module: { id: 'm1', name: 'Bond Valuation' }, topicLinks: [], conceptLinks: [] },
        { id: 'other', title: 'Other deck', courseId: 'c1', volumeId: 'v1', moduleId: 'm1', module: { id: 'm1', name: 'Bond Valuation' }, topicLinks: [], conceptLinks: [] }
      ]
    },
    presentationSlide: { findFirst: async () => null }
  };
  const related = await loadRelatedLearning(prisma, { id: 'student1', role: 'STUDENT' }, {
    resourceType: 'PRESENTATION',
    resourceId: 'current',
    resource: { id: 'current', courseId: 'c1', volumeId: 'v1', moduleId: 'm1' },
    page: 1,
    section: null,
    sourcePageMaps: []
  });
  assert.equal(related.some(item => item.id === 'PRESENTATION:current'), false);
  assert.equal(related.some(item => item.id === 'PRESENTATION:other'), true);
});
