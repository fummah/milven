import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : fallback;
};
const base = argValue('--base', 'https://dev.milven.zbsburial.com').replace(/\/$/, '');
const mode = argValue('--mode', 'after');
const pageKey = argValue('--page', 'mistakes');
const outDir = argValue('--out', `C:/wamp64/www/mutingwende/docs/my-mistakes-compact/${mode}`);
mkdirSync(outDir, { recursive: true });

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9361;
const profile = `C:/Users/fumma/AppData/Local/Temp/opencode/chrome-mistakes-${Date.now()}`;
const USER = {
	token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjbW56NDJjaHMwMTRyMjN3OHAwN2hiaml5Iiwicm9sZSI6IlNUVURFTlQiLCJsZXZlbCI6IkxFVkVMMyIsImZpcnN0TmFtZSI6IlRlc3QzIiwibGFzdE5hbWUiOiJUZXN0MyIsImlhdCI6MTc5NzM0NDQxOCwiZXhwIjoxNzk3OTQ5MjE4fQ.TiThrVO8ITVQpCLQZSXjxOPn4ZrLufxd97rc9QB4l7c',
	currentUser: { id: 'cmnz42chs014r23w8p07hbjiy', email: 'test3@gmail.com', role: 'STUDENT', level: 'LEVEL3', firstName: 'Test3', lastName: 'Test3' }
};

const viewports = [
	{ key: '1920x1080', width: 1920, height: 1080, full: false },
	{ key: '1440x900', width: 1440, height: 900, full: true },
	{ key: '1366x768', width: 1366, height: 768, full: false },
	{ key: '1024x768', width: 1024, height: 768, full: false },
	{ key: '768x1024', width: 768, height: 1024, full: false },
	{ key: '390x844', width: 390, height: 844, full: true },
	{ key: '360x800', width: 360, height: 800, full: false }
];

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
		return {
			x: round(box.left),
			y: round(box.top + window.scrollY),
			top: round(box.top),
			bottom: round(box.bottom),
			width: round(box.width),
			height: round(box.height)
		};
	};
	const text = element => (element?.innerText || '').replace(/\\s+/g, ' ').trim();
	const content = document.querySelector('.student-portal-content');
	const root = document.querySelector('.compact-review-page, .student-portal-content .space-y-6');
	const header = document.querySelector('.compact-review-header, .milven-review-header') || root?.firstElementChild || null;
	const heading = root?.querySelector('h2, .ant-typography h2, h2.ant-typography') || header?.querySelector('h2, .ant-typography') || null;
	const description = header?.querySelector('.compact-review-description, .ant-typography-secondary') || header?.querySelectorAll('.ant-typography')[1] || null;
	const statsStrip = document.querySelector('.compact-review-stats') || (root ? root.querySelector(':scope > .grid') : null);
	const statCards = statsStrip ? [...statsStrip.children] : [];
	const tabs = document.querySelector('.compact-review-tabs') || root?.querySelector('.ant-tabs') || null;
	const cards = [...document.querySelectorAll('.compact-review-group, .mistakes-card, .revision-card')];
	const fallbackCards = cards.length ? cards : [...(root?.querySelectorAll('.ant-card') || [])].filter(card => !card.closest('.grid') && !card.closest('.ant-modal'));
	const firstCard = fallbackCards[0] || null;
	const firstHeader = firstCard?.querySelector('.exam-question-card-header, .compact-question-header') || firstCard?.firstElementChild || null;
	const firstBody = firstCard?.querySelector('.compact-question-body, .ant-card-body') || null;
	const caseStudies = [...document.querySelectorAll('.compact-review-case-study, .ant-card .mb-3.rounded-xl.bg-slate-50')];
	const caseStudy = caseStudies[0] || null;
	const firstStem = firstCard ? [...firstCard.querySelectorAll('.compact-question-stem, .exam-stem-text, .exam-rich-text')].find(el => !el.closest('.compact-review-case-study, .mb-3.rounded-xl, .ant-collapse')) || null : null;
	const firstQuestionBlock = document.querySelector('.mistakes-question-block') || firstStem?.closest('.exam-review-question, .ant-card-body, .ant-card') || null;
	const allCaseStudies = caseStudies;
	const vignetteTexts = allCaseStudies.map(node => text(node));
	const maxVignetteLen = vignetteTexts.reduce((max, value) => Math.max(max, value.length), 0);
	const firstVignetteLen = vignetteTexts[0]?.length || 0;
	const cardTexts = fallbackCards.map(card => text(card));
	const headerButtons = header ? [...header.querySelectorAll('button')].map(button => ({ text: text(button), rect: rect(button) })) : [];
	const pagination = document.querySelector('.ant-pagination');
	const filterTabs = tabs ? [...tabs.querySelectorAll('[role="tab"], .ant-tabs-tab')].map(tab => ({ text: text(tab), rect: rect(tab) })) : [];
	return {
		viewport: { width: window.innerWidth, height: window.innerHeight },
		scrollHeight: document.documentElement.scrollHeight,
		scrollWidth: document.documentElement.scrollWidth,
		horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
		bodyTextStart: text(document.querySelector('.ant-layout-content'))?.slice(0, 400),
		content: content ? { rect: rect(content), padding: getComputedStyle(content).padding } : null,
		root: root ? { rect: rect(root), className: root.className, gap: getComputedStyle(root).gap, padding: getComputedStyle(root).padding } : null,
		header: header ? { rect: rect(header), className: header.className, marginBottom: getComputedStyle(header).marginBottom, padding: getComputedStyle(header).padding } : null,
		heading: heading ? { rect: rect(heading), text: text(heading), fontSize: getComputedStyle(heading).fontSize, lineHeight: getComputedStyle(heading).lineHeight, margin: getComputedStyle(heading).margin } : null,
		description: description ? { rect: rect(description), text: text(description), fontSize: getComputedStyle(description).fontSize, margin: getComputedStyle(description).margin } : null,
		headerButtons,
		statsStrip: statsStrip ? { rect: rect(statsStrip), className: statsStrip.className, display: getComputedStyle(statsStrip).display, gridColumns: getComputedStyle(statsStrip).gridTemplateColumns, gap: getComputedStyle(statsStrip).gap } : null,
		statCards: statCards.map(card => ({
			rect: rect(card),
			text: text(card),
			background: getComputedStyle(card).backgroundColor,
			borderRadius: getComputedStyle(card).borderRadius,
			padding: getComputedStyle(card).padding,
			boxShadow: getComputedStyle(card).boxShadow
		})),
		tabs: tabs ? { rect: rect(tabs), className: tabs.className, height: getComputedStyle(tabs).height, margin: getComputedStyle(tabs).margin } : null,
		filterTabs,
		firstCard: firstCard ? { rect: rect(firstCard), className: firstCard.className, borderRadius: getComputedStyle(firstCard).borderRadius, text: text(firstCard).slice(0, 260) } : null,
		firstCardHeader: firstHeader ? { rect: rect(firstHeader), className: firstHeader.className, padding: getComputedStyle(firstHeader).padding, height: getComputedStyle(firstHeader).height, background: getComputedStyle(firstHeader).backgroundImage } : null,
		firstCardBody: firstBody ? { rect: rect(firstBody), className: firstBody.className, padding: getComputedStyle(firstBody).padding } : null,
		caseStudy: caseStudy ? { rect: rect(caseStudy), padding: getComputedStyle(caseStudy).padding, background: getComputedStyle(caseStudy).backgroundColor, border: getComputedStyle(caseStudy).border, margin: getComputedStyle(caseStudy).margin } : null,
		firstStem: firstStem ? { rect: rect(firstStem), fontSize: getComputedStyle(firstStem).fontSize, lineHeight: getComputedStyle(firstStem).lineHeight, margin: getComputedStyle(firstStem).margin, text: text(firstStem).slice(0, 160) } : null,
		firstQuestionBlock: firstQuestionBlock ? { rect: rect(firstQuestionBlock), padding: getComputedStyle(firstQuestionBlock).padding } : null,
		cardCount: fallbackCards.length,
		caseStudyCount: allCaseStudies.length,
		firstVignetteLen,
		maxVignetteLen,
		totalVignetteTextLen: vignetteTexts.reduce((sum, value) => sum + value.length, 0),
		duplicateVignettes: vignetteTexts.length - new Set(vignetteTexts.filter(Boolean)).size,
		cardTextsStart: cardTexts.map(value => value.slice(0, 120)),
		pagination: pagination ? { rect: rect(pagination) } : null,
		visibleButtons: [...document.querySelectorAll('.student-portal-content button')].filter(button => {
			const box = button.getBoundingClientRect();
			return box.width > 0 && box.height > 0 && getComputedStyle(button).display !== 'none';
		}).map(button => ({ text: text(button) || button.getAttribute('aria-label') || '', rect: rect(button), height: getComputedStyle(button).height })),
		spacing: {
			contentTopToHeaderTop: content && header ? round(header.getBoundingClientRect().top - content.getBoundingClientRect().top) : null,
			headerTop: header ? round(header.getBoundingClientRect().top) : null,
			headingToDescription: heading && description ? round(description.getBoundingClientRect().top - heading.getBoundingClientRect().bottom) : null,
			headerToStats: header && statsStrip ? round(statsStrip.getBoundingClientRect().top - header.getBoundingClientRect().bottom) : null,
			statsToTabs: statsStrip && tabs ? round(tabs.getBoundingClientRect().top - statsStrip.getBoundingClientRect().bottom) : null,
			tabsToFirstCard: tabs && firstCard ? round(firstCard.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom) : null,
			headerTopToFirstCardTop: header && firstCard ? round(firstCard.getBoundingClientRect().top - header.getBoundingClientRect().top) : null,
			headerTopToFirstCaseStudyTop: header && caseStudy ? round(caseStudy.getBoundingClientRect().top - header.getBoundingClientRect().top) : null,
			headerTopToFirstStemTop: header && firstStem ? round(firstStem.getBoundingClientRect().top - header.getBoundingClientRect().top) : null,
			pageTopToFirstCaseStudyTop: caseStudy ? round(caseStudy.getBoundingClientRect().top) : null,
			caseStudyHeight: caseStudy ? round(caseStudy.getBoundingClientRect().height) : null,
			statsStripHeight: statsStrip ? round(statsStrip.getBoundingClientRect().height) : null,
			firstCardHeight: firstCard ? round(firstCard.getBoundingClientRect().height) : null,
			firstCardHeaderHeight: firstHeader ? round(firstHeader.getBoundingClientRect().height) : null,
			betweenFirstSecondCards: fallbackCards.length > 1 ? round(fallbackCards[1].getBoundingClientRect().top - fallbackCards[0].getBoundingClientRect().bottom) : null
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
	ws.addEventListener('message', event => {
		const message = JSON.parse(event.data);
		if (message.id && pending.has(message.id)) {
			const { resolve, reject } = pending.get(message.id);
			pending.delete(message.id);
			if (message.error) reject(new Error(message.error.message));
			else resolve(message.result);
		}
	});
	const send = (method, params = {}) => new Promise((resolve, reject) => {
		const id = ++nextId;
		pending.set(id, { resolve, reject });
		ws.send(JSON.stringify({ id, method, params }));
	});
	const evaluate = async expression => {
		const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluation failure');
		return result.result?.value;
	};

	await send('Page.enable');
	await send('Runtime.enable');
	await send('Page.addScriptToEvaluateOnNewDocument', {
		source: `try { localStorage.setItem('token', ${JSON.stringify(USER.token)}); localStorage.setItem('currentUser', ${JSON.stringify(JSON.stringify(USER.currentUser))}); } catch {}`
	});

	const path = pageKey === 'revision' ? '/student/revision' : '/student/mistakes';
	const expectedHeading = pageKey === 'revision' ? 'Revision List' : 'My Mistakes';
	const results = {
		mode,
		page: pageKey,
		base,
		capturedAt: new Date().toISOString(),
		viewports: {}
	};

	for (const viewport of viewports) {
		const { key, width, height, full } = viewport;
		await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
		await send('Page.navigate', { url: `${base}${path}` });
		for (let i = 0; i < 200; i += 1) {
			try {
				const state = await evaluate(`({ ready: document.readyState, heading: document.body.innerText.includes(${JSON.stringify(expectedHeading)}), spinning: Boolean(document.querySelector('.ant-spin-spinning')), hasCards: document.querySelectorAll('.mistakes-card, .revision-card, .ant-card').length > 0 || document.body.innerText.includes('No mistakes yet') || document.body.innerText.includes('No items in revision list') || document.body.innerText.includes('No items match') })`);
				if (state.ready === 'complete' && state.heading && !state.spinning && state.hasCards) break;
			} catch {}
			await sleep(200);
		}
		await sleep(1000);
		await evaluate('window.scrollTo(0, 0); true');
		await sleep(200);
		const metrics = await evaluate(measureScript);
		const topShot = await send('Page.captureScreenshot', { format: 'png' });
		writeFileSync(join(outDir, `${mode}-${pageKey}-${key}.png`), Buffer.from(topShot.data, 'base64'));
		if (full) {
			const layout = await send('Page.getLayoutMetrics');
			const size = layout.cssContentSize || layout.contentSize;
			const fullShot = await send('Page.captureScreenshot', {
				format: 'png',
				captureBeyondViewport: true,
				clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 }
			});
			writeFileSync(join(outDir, `${mode}-${pageKey}-full-${key}.png`), Buffer.from(fullShot.data, 'base64'));
		}
		results.viewports[key] = metrics;
		console.log(`captured ${pageKey} ${viewports.indexOf(viewport) + 1}/${viewports.length} ${key}: scroll=${metrics.scrollHeight} cards=${metrics.cardCount} caseStudies=${metrics.caseStudyCount} dup=${metrics.duplicateVignettes} headerToFirstCase=${metrics.spacing.headerTopToFirstCaseStudyTop} overflow=${metrics.horizontalOverflow}`);
	}
	writeFileSync(join(outDir, `${mode}-${pageKey}-metrics.json`), JSON.stringify(results, null, 2));
} finally {
	chrome.kill();
	await sleep(600);
	try { rmSync(profile, { recursive: true, force: true }); } catch {}
	setTimeout(() => process.exit(0), 250);
}
