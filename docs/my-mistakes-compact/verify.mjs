import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : fallback;
};
const base = argValue('--base', 'http://localhost:5173').replace(/\/$/, '');
const outDir = argValue('--out', 'C:/wamp64/www/mutingwende/docs/my-mistakes-compact/verification');
mkdirSync(outDir, { recursive: true });

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9362;
const profile = `C:/Users/fumma/AppData/Local/Temp/opencode/chrome-review-verify-${Date.now()}`;
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjbW56NDJjaHMwMTRyMjN3OHAwN2hiaml5Iiwicm9sZSI6IlNUVURFTlQiLCJsZXZlbCI6IkxFVkVMMyIsImZpcnN0TmFtZSI6IlRlc3QzIiwibGFzdE5hbWUiOiJUZXN0MyIsImlhdCI6MTc5NzM0NDQxOCwiZXhwIjoxNzk3OTQ5MjE4fQ.TiThrVO8ITVQpCLQZSXjxOPn4ZrLufxd97rc9QB4l7c';
const USER = { id: 'cmnz42chs014r23w8p07hbjiy', email: 'test3@gmail.com', role: 'STUDENT', level: 'LEVEL3', firstName: 'Test3', lastName: 'Test3' };

const prodResponse = await fetch('https://dev.milven.zbsburial.com/api/api/exams/mistakes/me', {
	headers: { Authorization: `Bearer ${TOKEN}` }
});
if (!prodResponse.ok) throw new Error(`Unable to load read-only production fixture: ${prodResponse.status}`);
const mistakesFixture = await prodResponse.json();
const revisionEntries = (mistakesFixture.mistakes || []).slice(0, 5).map((mistake, index) => ({
	id: `revision-fixture-${index}`,
	userId: mistake.userId,
	questionId: mistake.questionId,
	note: index === 1 ? 'Review the duration formula before the next attempt.' : null,
	priority: (index % 3) + 1,
	reviewed: index === 4,
	reviewedAt: index === 4 ? new Date().toISOString() : null,
	createdAt: mistake.createdAt,
	updatedAt: mistake.updatedAt,
	question: mistake.question
}));
const revisionFixture = {
	entries: revisionEntries,
	total: revisionEntries.length,
	unreviewedCount: revisionEntries.filter(entry => !entry.reviewed).length
};

const chrome = spawn(CHROME, [
	`--remote-debugging-port=${PORT}`,
	`--user-data-dir=${profile}`,
	'--headless=new',
	'--disable-gpu',
	'--no-first-run',
	'--no-default-browser-check',
	'--hide-scrollbars',
	'--window-size=1440,900',
	'about:blank'
], { stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitForDebugger() {
	for (let i = 0; i < 80; i += 1) {
		try {
			const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
			if (response.ok) return;
		} catch {}
		await sleep(250);
	}
	throw new Error('Chrome debugger did not start');
}

const measureScript = `(() => {
	const round = value => Math.round(value * 10) / 10;
	const rect = element => {
		if (!element) return null;
		const box = element.getBoundingClientRect();
		return { x: round(box.left), y: round(box.top + window.scrollY), top: round(box.top), bottom: round(box.bottom), width: round(box.width), height: round(box.height) };
	};
	const text = element => (element?.innerText || '').replace(/\\s+/g, ' ').trim();
	const root = document.querySelector('.compact-review-page');
	const header = document.querySelector('.compact-review-header');
	const heading = document.querySelector('.compact-review-title');
	const description = document.querySelector('.compact-review-description');
	const stats = document.querySelector('.compact-review-stats');
	const tabs = document.querySelector('.compact-review-tabs');
	const groups = [...document.querySelectorAll('.compact-review-group')];
	const blocks = [...document.querySelectorAll('.compact-review-question-block')];
	const caseStudies = [...document.querySelectorAll('.compact-review-case-study')];
	const firstCase = caseStudies[0] || null;
	const firstCard = groups[0] || null;
	const firstHeader = document.querySelector('.compact-question-header');
	const firstBody = document.querySelector('.compact-question-body');
	const firstStem = document.querySelector('.compact-question-stem');
	const firstTab = document.querySelector('.compact-review-tabs .ant-tabs-tab');
	const firstHeaderTag = firstHeader?.querySelector('.compact-question-tag');
	const deleteButton = firstHeader?.querySelector('.compact-review-delete');
	const vignetteTexts = caseStudies.map(node => text(node));
	const headerButtons = [...document.querySelectorAll('.compact-review-header-actions button')].map(button => ({ text: text(button), rect: rect(button), height: getComputedStyle(button).height }));
	return {
		viewport: { width: window.innerWidth, height: window.innerHeight },
		scrollHeight: document.documentElement.scrollHeight,
		scrollWidth: document.documentElement.scrollWidth,
		horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
		contentPadding: getComputedStyle(document.querySelector('.student-portal-content')).padding,
		root: root ? { rect: rect(root), gap: getComputedStyle(root).gap } : null,
		header: header ? { rect: rect(header), height: round(header.getBoundingClientRect().height) } : null,
		heading: heading ? { rect: rect(heading), text: text(heading), margin: getComputedStyle(heading).margin } : null,
		description: description ? { rect: rect(description), text: text(description), marginTop: getComputedStyle(description).marginTop } : null,
		headerButtons,
		stats: stats ? { rect: rect(stats), height: round(stats.getBoundingClientRect().height), grid: getComputedStyle(stats).gridTemplateColumns, borderRadius: getComputedStyle(stats).borderRadius, padding: getComputedStyle(stats).padding, boxShadow: getComputedStyle(stats).boxShadow } : null,
		statSections: stats ? [...stats.children].map(section => ({ rect: rect(section), text: text(section), icon: rect(section.querySelector('.compact-review-stat-icon')), value: getComputedStyle(section.querySelector('.compact-review-stat-value')).fontSize, label: getComputedStyle(section.querySelector('.compact-review-stat-label')).fontSize })) : [],
		tabs: tabs ? { rect: rect(tabs), height: round(tabs.getBoundingClientRect().height), margin: getComputedStyle(tabs).margin } : null,
		firstTab: firstTab ? { rect: rect(firstTab), height: round(firstTab.getBoundingClientRect().height), fontSize: getComputedStyle(firstTab).fontSize } : null,
		groupCount: groups.length,
		questionCount: blocks.length,
		caseStudyCount: caseStudies.length,
		duplicateCaseStudies: vignetteTexts.length - new Set(vignetteTexts.filter(Boolean)).size,
		totalVignetteTextLen: vignetteTexts.reduce((sum, value) => sum + value.length, 0),
		firstCard: firstCard ? { rect: rect(firstCard), borderRadius: getComputedStyle(firstCard).borderRadius, background: getComputedStyle(firstCard).backgroundColor, boxShadow: getComputedStyle(firstCard).boxShadow } : null,
		firstCase: firstCase ? { rect: rect(firstCase), padding: getComputedStyle(firstCase).padding, height: round(firstCase.getBoundingClientRect().height), background: getComputedStyle(firstCase).backgroundColor, borderBottom: getComputedStyle(firstCase).borderBottom } : null,
		firstHeader: firstHeader ? { rect: rect(firstHeader), height: round(firstHeader.getBoundingClientRect().height), padding: getComputedStyle(firstHeader).padding, background: getComputedStyle(firstHeader).backgroundImage } : null,
		firstHeaderTag: firstHeaderTag ? { rect: rect(firstHeaderTag), fontSize: getComputedStyle(firstHeaderTag).fontSize } : null,
		academicLabel: document.querySelector('.compact-question-academic') ? { rect: rect(document.querySelector('.compact-question-academic')), fontSize: getComputedStyle(document.querySelector('.compact-question-academic')).fontSize, text: text(document.querySelector('.compact-question-academic')) } : null,
		firstBody: firstBody ? { rect: rect(firstBody), padding: getComputedStyle(firstBody).padding } : null,
		firstStem: firstStem ? { rect: rect(firstStem), fontSize: getComputedStyle(firstStem).fontSize, lineHeight: getComputedStyle(firstStem).lineHeight, marginBottom: getComputedStyle(firstStem).marginBottom } : null,
		deleteButton: deleteButton ? { rect: rect(deleteButton), ariaLabel: deleteButton.getAttribute('aria-label') } : null,
		caseStudyParagraphStyle: firstCase?.querySelector('.compact-review-case-content p') ? {
			fontSize: getComputedStyle(firstCase.querySelector('.compact-review-case-content p')).fontSize,
			lineHeight: getComputedStyle(firstCase.querySelector('.compact-review-case-content p')).lineHeight,
			marginBottom: getComputedStyle(firstCase.querySelector('.compact-review-case-content p')).marginBottom
		} : null,
		visibleButtons: [...document.querySelectorAll('.student-portal-content button')].filter(button => {
			const box = button.getBoundingClientRect();
			return box.width > 0 && box.height > 0 && getComputedStyle(button).display !== 'none';
		}).map(button => ({ text: text(button) || button.getAttribute('aria-label') || '', rect: rect(button), height: round(button.getBoundingClientRect().height) })),
		tabLabels: [...document.querySelectorAll('.compact-review-tabs .ant-tabs-tab')].map(tab => text(tab)),
		cardTextsStart: blocks.map(block => text(block).slice(0, 150)),
		spacing: {
			headerTop: header ? round(header.getBoundingClientRect().top) : null,
			headingToDescription: heading && description ? round(description.getBoundingClientRect().top - heading.getBoundingClientRect().bottom) : null,
			headerToStats: header && stats ? round(stats.getBoundingClientRect().top - header.getBoundingClientRect().bottom) : null,
			statsToTabs: stats && tabs ? round(tabs.getBoundingClientRect().top - stats.getBoundingClientRect().bottom) : null,
			tabsToFirstCard: tabs && firstCard ? round(firstCard.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom) : null,
			headerTopToFirstCaseStudyTop: header && firstCase ? round(firstCase.getBoundingClientRect().top - header.getBoundingClientRect().top) : null,
			headerTopToFirstStemTop: header && firstStem ? round(firstStem.getBoundingClientRect().top - header.getBoundingClientRect().top) : null,
			betweenGroups: groups.length > 1 ? round(groups[1].getBoundingClientRect().top - groups[0].getBoundingClientRect().bottom) : null,
			caseStudyHeight: firstCase ? round(firstCase.getBoundingClientRect().height) : null,
			statsHeight: stats ? round(stats.getBoundingClientRect().height) : null,
			firstCardHeight: firstCard ? round(firstCard.getBoundingClientRect().height) : null,
			firstCardHeaderHeight: firstHeader ? round(firstHeader.getBoundingClientRect().height) : null,
			firstBodyPadding: firstBody ? getComputedStyle(firstBody).padding : null
		}
	};
})()`;

try {
	await waitForDebugger();
	const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
	const ws = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((resolve, reject) => {
		ws.addEventListener('open', resolve);
		ws.addEventListener('error', reject);
	});
	let nextId = 0;
	const pending = new Map();
	const consoleErrors = [];
	let interceptMistakes = true;
	let interceptRevision = true;

	const send = (method, params = {}) => new Promise((resolve, reject) => {
		const id = ++nextId;
		pending.set(id, { resolve, reject });
		ws.send(JSON.stringify({ id, method, params }));
	});
	const fulfillJson = (requestId, payload) => send('Fetch.fulfillRequest', {
		requestId,
		responseCode: 200,
		responseHeaders: [
			{ name: 'Content-Type', value: 'application/json; charset=utf-8' },
			{ name: 'Access-Control-Allow-Origin', value: '*' }
		],
		body: Buffer.from(JSON.stringify(payload)).toString('base64')
	});
	ws.addEventListener('message', async event => {
		const message = JSON.parse(event.data);
		if (message.method === 'Runtime.exceptionThrown') consoleErrors.push(message.params?.exceptionDetails?.text || 'runtime exception');
		if (message.method === 'Fetch.requestPaused') {
			const { requestId, request } = message.params;
			const url = request.url;
			const method = request.method;
			try {
				if (url.includes('/api/exams/mistakes/me') && method === 'GET' && interceptMistakes) {
					await fulfillJson(requestId, mistakesFixture);
					return;
				}
				if (url.includes('/api/exams/revision/me') && method === 'GET' && interceptRevision) {
					await fulfillJson(requestId, revisionFixture);
					return;
				}
				if (url.includes('/api/exams/mistakes/') && method === 'DELETE') {
					await fulfillJson(requestId, { ok: true });
					return;
				}
				if (url.includes('/api/exams/mistakes/') && method === 'PUT' && url.includes('/retest')) {
					await fulfillJson(requestId, { mistake: { retested: true } });
					return;
				}
				if (url.includes('/api/exams/revision/') && method === 'PUT') {
					await fulfillJson(requestId, { ok: true });
					return;
				}
				if (url.includes('/api/exams/revision/') && method === 'DELETE') {
					await fulfillJson(requestId, { ok: true });
					return;
				}
				await send('Fetch.continueRequest', { requestId });
			} catch (error) {
				console.error('intercept failed', url, error?.message || error);
				await send('Fetch.continueRequest', { requestId }).catch(() => {});
			}
			return;
		}
		if (message.id && pending.has(message.id)) {
			const { resolve, reject } = pending.get(message.id);
			pending.delete(message.id);
			if (message.error) reject(new Error(message.error.message));
			else resolve(message.result);
		}
	});

	const evaluate = async expression => {
		const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluation failure');
		return result.result?.value;
	};
	const waitFor = async (expression, tries = 120) => {
		for (let i = 0; i < tries; i += 1) {
			try {
				if (await evaluate(expression)) return true;
			} catch {}
			await sleep(150);
		}
		return false;
	};
	const screenshot = async name => {
		const shot = await send('Page.captureScreenshot', { format: 'png' });
		writeFileSync(join(outDir, name), Buffer.from(shot.data, 'base64'));
	};
	const captureFull = async name => {
		const layout = await send('Page.getLayoutMetrics');
		const size = layout.cssContentSize || layout.contentSize;
		const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
		writeFileSync(join(outDir, name), Buffer.from(shot.data, 'base64'));
	};

	await send('Page.enable');
	await send('Runtime.enable');
	await send('Fetch.enable', { patterns: [
		{ urlPattern: '*api/exams/mistakes*', requestStage: 'Request' },
		{ urlPattern: '*api/exams/revision*', requestStage: 'Request' }
	] });
	await send('Page.addScriptToEvaluateOnNewDocument', {
		source: `try { localStorage.setItem('token', ${JSON.stringify(TOKEN)}); localStorage.setItem('currentUser', ${JSON.stringify(JSON.stringify(USER))}); } catch {}`
	});

	const results = {
		capturedAt: new Date().toISOString(),
		base,
		fixture: {
			mistakesTotal: mistakesFixture.total,
			mistakesUnreviewed: mistakesFixture.unreviewedCount,
			revisionTotal: revisionFixture.total,
			revisionUnreviewed: revisionFixture.unreviewedCount
		},
		viewports: {},
		interactions: {},
		consoleErrors
	};

	const viewports = [
		{ key: '1440x900', width: 1440, height: 900, full: true },
		{ key: '1024x768', width: 1024, height: 768, full: false },
		{ key: '768x1024', width: 768, height: 1024, full: false },
		{ key: '390x844', width: 390, height: 844, full: true },
		{ key: '360x800', width: 360, height: 800, full: false }
	];

	// My Mistakes viewport checks
	for (const viewport of viewports) {
		await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 640 });
		await send('Page.navigate', { url: `${base}/student/mistakes` });
		await waitFor(`document.readyState === 'complete' && document.body.innerText.includes('My Mistakes') && document.querySelectorAll('.compact-review-question-block').length > 0 && !document.querySelector('.ant-spin-spinning')`);
		await sleep(500);
		await evaluate('window.scrollTo(0, 0); true');
		await sleep(150);
		const metrics = await evaluate(measureScript);
		results.viewports[`mistakes-${viewport.key}`] = metrics;
		await screenshot(`after-mistakes-${viewport.key}.png`);
		if (viewport.full) await captureFull(`after-mistakes-full-${viewport.key}.png`);
		console.log(`verified mistakes ${viewport.key}: cards=${metrics.groupCount} questions=${metrics.questionCount} cases=${metrics.caseStudyCount} dup=${metrics.duplicateCaseStudies} header=${metrics.header?.height} stats=${metrics.stats?.height} tabs=${metrics.firstTab?.height} firstCard=${metrics.firstCard?.rect?.height} headerToFirstCase=${metrics.spacing.headerTopToFirstCaseStudyTop} overflow=${metrics.horizontalOverflow}`);
	}

	// Desktop interactions
	await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await send('Page.navigate', { url: `${base}/student/mistakes` });
	await waitFor(`document.readyState === 'complete' && document.querySelectorAll('.compact-review-question-block').length > 0 && !document.querySelector('.ant-spin-spinning')`);
	await sleep(400);
	const beforeDelete = await evaluate(`({ groups: document.querySelectorAll('.compact-review-group').length, questions: document.querySelectorAll('.compact-review-question-block').length, texts: [...document.querySelectorAll('.compact-review-question-block')].map(n => n.innerText.slice(0, 80)) })`);
	const deleteTarget = await evaluate(`(() => { const btn = document.querySelectorAll('.compact-review-delete')[1] || document.querySelector('.compact-review-delete'); if (!btn) return null; const block = btn.closest('.compact-review-question-block'); const header = block?.querySelector('.compact-question-header')?.innerText || ''; btn.click(); return { header, ariaLabel: btn.getAttribute('aria-label') }; })()`);
	await sleep(600);
	const afterDelete = await evaluate(`({ groups: document.querySelectorAll('.compact-review-group').length, questions: document.querySelectorAll('.compact-review-question-block').length })`);

	const quickPracticeOpen = await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find(b => /Quick Practice/.test(b.innerText || '')); if (!btn) return false; btn.click(); return true; })()`);
	await sleep(500);
	const quickPracticeModal = await evaluate(`({ open: Boolean(document.querySelector('.ant-modal-wrap:not([style*="display: none"]) .ant-modal')), hasAnswerGroup: Boolean(document.querySelector('.ant-modal fieldset')), text: (document.querySelector('.ant-modal')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 220) })`);
	await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
	await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
	await sleep(500);

	const retestModal = await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find(b => /Start Retest \\(/i.test(b.innerText || '')); if (!btn) return null; btn.click(); return { text: btn.innerText.trim(), height: getComputedStyle(btn).height, background: getComputedStyle(btn).backgroundImage }; })()`);
	await sleep(450);
	const retestModalState = await evaluate(`({ open: Boolean(document.querySelector('.ant-modal-wrap:not([style*="display: none"]) .ant-modal')), title: (document.querySelector('.ant-modal')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200) })`);
	await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
	await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
	await sleep(500);

	const reviewedTab = await evaluate(`(() => { const tab = [...document.querySelectorAll('.compact-review-tabs .ant-tabs-tab')].find(t => /Reviewed/.test(t.innerText || '')); if (!tab) return false; tab.click(); return true; })()`);
	await sleep(450);
	const reviewedEmpty = await evaluate(`({ tabLabels: [...document.querySelectorAll('.compact-review-tabs .ant-tabs-tab')].map(t => t.innerText.trim()), emptyText: (document.querySelector('.compact-review-empty')?.innerText || '').replace(/\\s+/g, ' ').trim(), caseStudies: document.querySelectorAll('.compact-review-case-study').length })`);
	const allTab = await evaluate(`(() => { const tab = [...document.querySelectorAll('.compact-review-tabs .ant-tabs-tab')].find(t => /^All/.test(t.innerText || '')); tab?.click(); return true; })()`);
	await sleep(450);

	// Page 2 and grouping consistency
	const paginationNext = await evaluate(`(() => { const next = document.querySelector('.ant-pagination-next button, .ant-pagination-next'); if (!next) return false; next.click(); return true; })()`);
	await sleep(500);
	const page2 = await evaluate(`({ current: document.querySelector('.ant-pagination-item-active')?.innerText?.trim(), groups: document.querySelectorAll('.compact-review-group').length, questions: document.querySelectorAll('.compact-review-question-block').length, cases: document.querySelectorAll('.compact-review-case-study').length })`);

	results.interactions.mistakes = { beforeDelete, deleteTarget, afterDelete, quickPracticeOpen, quickPracticeModal, retestModal, retestModalState, reviewedTab, reviewedEmpty, allTab, paginationNext, page2 };

	// Revision List viewport checks with the shared fixture
	for (const viewport of viewports.slice(0, 1).concat(viewports.slice(3))) {
		await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 640 });
		await send('Page.navigate', { url: `${base}/student/revision` });
		await waitFor(`document.readyState === 'complete' && document.body.innerText.includes('Revision List') && document.querySelectorAll('.compact-review-question-block').length > 0 && !document.querySelector('.ant-spin-spinning')`);
		await sleep(500);
		await evaluate('window.scrollTo(0, 0); true');
		await sleep(150);
		const metrics = await evaluate(measureScript);
		results.viewports[`revision-${viewport.key}`] = metrics;
		await screenshot(`after-revision-${viewport.key}.png`);
		if (viewport.full) await captureFull(`after-revision-full-${viewport.key}.png`);
		console.log(`verified revision ${viewport.key}: cards=${metrics.groupCount} questions=${metrics.questionCount} cases=${metrics.caseStudyCount} dup=${metrics.duplicateCaseStudies} stats=${metrics.stats?.height} firstCard=${metrics.firstCard?.rect?.height} overflow=${metrics.horizontalOverflow}`);
	}

	// Revision interactions on desktop
	await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await send('Page.navigate', { url: `${base}/student/revision` });
	await waitFor(`document.readyState === 'complete' && document.querySelectorAll('.compact-review-question-block').length > 0 && !document.querySelector('.ant-spin-spinning')`);
	await sleep(400);
	const revisionBefore = await evaluate(`({ groups: document.querySelectorAll('.compact-review-group').length, questions: document.querySelectorAll('.compact-review-question-block').length, noteText: document.querySelector('.compact-review-note')?.innerText.trim(), detailsOpen: document.querySelectorAll('.compact-review-collapse .ant-collapse-item-active').length })`);
	const revisionCollapseOpen = await evaluate(`(() => { const header = document.querySelector('.compact-review-collapse .ant-collapse-header'); if (!header) return false; header.click(); return true; })()`);
	await sleep(450);
	const revisionDetails = await evaluate(`(() => { const active = document.querySelector('.compact-review-collapse .ant-collapse-item-active'); if (!active) return null; const content = active.querySelector('.ant-collapse-content'); return { open: true, text: (content?.innerText || '').replace(/\\s+/g, ' ').slice(0, 300), infoBlocks: active.querySelectorAll('.compact-review-info-block').length, answerRows: active.querySelectorAll('fieldset label, fieldset > div').length, notesButton: /View Milven Notes/.test(content?.innerText || ''), aiButton: /AI Help/.test(content?.innerText || '') }; })()`);
	const revisionReviewedBefore = await evaluate(`document.querySelectorAll('.compact-review-question-block').length`);
	const revisionMarkButton = await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find(b => /Mark as Reviewed/.test(b.innerText || '')); if (!btn) return false; btn.click(); return true; })()`);
	await sleep(450);
	const revisionAfterReview = await evaluate(`({ mutedBlocks: document.querySelectorAll('.compact-review-question-block.is-muted').length, reviewedCount: [...document.querySelectorAll('.compact-review-tabs .ant-tabs-tab')].find(t => /Reviewed/.test(t.innerText || ''))?.innerText?.trim() })`);
	results.interactions.revision = { revisionBefore, revisionCollapseOpen, revisionDetails, revisionReviewedBefore, revisionMarkButton, revisionAfterReview };

	results.consoleErrors = [...new Set(consoleErrors)];
	writeFileSync(join(outDir, 'verification.json'), JSON.stringify(results, null, 2));
	console.log(JSON.stringify({ interactions: results.interactions, consoleErrors: results.consoleErrors }, null, 2));
} finally {
	chrome.kill();
	await sleep(600);
	try { rmSync(profile, { recursive: true, force: true }); } catch {}
	setTimeout(() => process.exit(0), 250);
}
