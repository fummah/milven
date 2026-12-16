import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : fallback;
};
const base = argValue('--base', 'http://localhost:5173').replace(/\/$/, '');
const mode = argValue('--mode', 'after');
const outDir = argValue('--out', `C:/wamp64/www/mutingwende/docs/premium-student-portal/${mode}`);
mkdirSync(outDir, { recursive: true });

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9355;
const profile = `C:/Users/fumma/AppData/Local/Temp/opencode/chrome-premium-student-${Date.now()}`;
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
	const sider = document.querySelector('.student-sider');
	const surface = document.querySelector('.milven-student-sider') || sider;
	const identity = document.querySelector('.milven-identity-card');
	const hero = document.querySelector('.milven-page-hero') || document.querySelector('.student-courses-header');
	const featured = [...document.querySelectorAll('.milven-featured-course-card, .student-course-card--learning')];
	const catalogueCards = [...document.querySelectorAll('.milven-catalogue-card, .student-course-card--explore')];
	const metrics = [...document.querySelectorAll('.milven-academic-metric')];
	const search = document.querySelector('.student-courses-search, .milven-catalogue-search');
	const content = document.querySelector('.student-portal-content');
	const navLinks = [...document.querySelectorAll('.milven-student-surface .ant-menu-item a')].map(link => ({
		text: text(link),
		href: link.getAttribute('href')
	}));
	const submenuIcons = [...document.querySelectorAll('.milven-student-surface .ant-menu-sub .nav-icon svg')].map(icon => ({
		class: icon.getAttribute('class') || '',
		visible: getComputedStyle(icon.parentElement).display !== 'none'
	}));
	const visibleButtons = [...document.querySelectorAll('.student-portal-content button')]
		.filter(button => {
			const style = getComputedStyle(button);
			const box = button.getBoundingClientRect();
			return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
		})
		.map(button => text(button) || button.getAttribute('aria-label') || '');
	return {
		viewport: { width: window.innerWidth, height: window.innerHeight },
		scrollHeight: document.documentElement.scrollHeight,
		scrollWidth: document.documentElement.scrollWidth,
		horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
		sidebar: sider ? {
			rect: rect(sider),
			background: getComputedStyle(sider).backgroundImage,
			backgroundColor: getComputedStyle(sider).backgroundColor
		} : null,
		surfaceBackground: surface ? getComputedStyle(surface).backgroundImage : null,
		identityCard: identity ? { rect: rect(identity), text: text(identity), background: getComputedStyle(identity).backgroundImage } : null,
		content: content ? { rect: rect(content), padding: getComputedStyle(content).padding } : null,
		hero: hero ? {
			rect: rect(hero),
			padding: getComputedStyle(hero).padding,
			borderRadius: getComputedStyle(hero).borderRadius,
			text: text(hero),
			background: getComputedStyle(hero).backgroundImage
		} : null,
		featuredCards: featured.map(card => ({
			rect: rect(card),
			href: card.getAttribute('href') || card.querySelector('a')?.getAttribute('href') || null,
			title: text(card.querySelector('h2, h3')),
			description: text(card.querySelector('p')),
			text: text(card).slice(0, 500),
			display: getComputedStyle(card).display,
			background: getComputedStyle(card).backgroundColor,
			borderRadius: getComputedStyle(card).borderRadius
		})),
		catalogueCards: catalogueCards.map(card => ({
			rect: rect(card),
			title: text(card.querySelector('h2, h3')),
			text: text(card).slice(0, 400),
			borderRadius: getComputedStyle(card).borderRadius
		})),
		catalogueColumns: catalogueCards.length && catalogueCards[0].parentElement
			? getComputedStyle(catalogueCards[0].parentElement).gridTemplateColumns
			: null,
		metrics: metrics.map(metric => ({ rect: rect(metric), text: text(metric) })),
		search: search ? { rect: rect(search), text: text(search), placeholder: search.querySelector('input')?.getAttribute('placeholder') || null } : null,
		navLinks,
		submenuIcons,
		visibleButtons,
		hasContinueLearning: /Continue Learning/i.test(text(document.querySelector('.ant-layout-header'))) || Boolean(document.querySelector('.milven-continue-learning')),
		hasOpenButton: [...document.querySelectorAll('button, a')].some(el => /^Open$/i.test(text(el))),
		hasCertificateButton: [...document.querySelectorAll('button, a')].some(el => /Certificate/i.test(text(el)) && !/Claim Your Certificates/i.test(text(el))),
		hasProgressBar: Boolean(document.querySelector('.student-portal-content .ant-progress')),
		hasGraduationCap: Boolean(document.querySelector('.lucide-graduation-cap')),
		hasRawLevelLabel: /\\bLEVEL[123]\\b/.test(text(document.querySelector('.student-portal-content'))),
		bodyBackground: getComputedStyle(document.body).backgroundImage,
		bodyBeforeBackground: getComputedStyle(document.body, '::before').backgroundImage,
		fonts: {
			body: getComputedStyle(document.body).fontFamily,
			heading: getComputedStyle(hero?.querySelector('h1') || document.querySelector('.student-courses-title') || document.body).fontFamily
		},
		drawerOpen: Boolean(document.querySelector('.milven-student-drawer .ant-drawer-content')),
		drawerText: text(document.querySelector('.milven-student-drawer'))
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

	const results = {
		mode,
		base,
		capturedAt: new Date().toISOString(),
		viewports: {}
	};

	for (const viewport of viewports) {
		const { key, width, height, full } = viewport;
		await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
		await send('Page.navigate', { url: `${base}/student/courses` });
		for (let i = 0; i < 200; i += 1) {
			try {
				const state = await evaluate(`({ ready: document.readyState, hasTitle: document.body.innerText.includes('My Courses'), hasExplore: document.body.innerText.includes('Explore Other Courses'), spinning: Boolean(document.querySelector('.ant-spin-spinning')) })`);
				if (state.ready === 'complete' && state.hasTitle && state.hasExplore && !state.spinning) break;
			} catch {}
			await sleep(150);
		}
		await sleep(1300);
		for (let i = 0; i < 60; i += 1) {
			try {
				const metricsReady = await evaluate(`[...document.querySelectorAll('.milven-academic-metric-value')].every(node => !/[\\u2026]/.test(node.textContent || ''))`);
				if (metricsReady) break;
			} catch {}
			await sleep(150);
		}
		await evaluate('window.scrollTo(0, 0); true');
		await sleep(200);
		const metrics = await evaluate(measureScript);
		const topShot = await send('Page.captureScreenshot', { format: 'png' });
		writeFileSync(join(outDir, `${mode}-${key}.png`), Buffer.from(topShot.data, 'base64'));
		if (full) {
			const layout = await send('Page.getLayoutMetrics');
			const size = layout.cssContentSize || layout.contentSize;
			const fullShot = await send('Page.captureScreenshot', {
				format: 'png',
				captureBeyondViewport: true,
				clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 }
			});
			writeFileSync(join(outDir, `${mode}-full-${key}.png`), Buffer.from(fullShot.data, 'base64'));
		}
		if (key === '390x844' || key === '1440x900') {
			const menuButton = await evaluate(`(() => {
				const button = [...document.querySelectorAll('button')].find(el => /^Menu$/.test((el.innerText || '').trim()));
				if (button) { button.click(); return true; }
				return false;
			})()`);
			if (menuButton) {
				await sleep(600);
				metrics.drawerAfterMenuClick = await evaluate(measureScript);
				const drawerShot = await send('Page.captureScreenshot', { format: 'png' });
				writeFileSync(join(outDir, `${mode}-drawer-${key}.png`), Buffer.from(drawerShot.data, 'base64'));
			}
		}
		results.viewports[key] = metrics;
		console.log(`captured ${key}: sidebar=${metrics.sidebar?.rect?.width} hero=${metrics.hero?.rect?.height} featured=${metrics.featuredCards.length} catalogue=${metrics.catalogueCards.length} metrics=${metrics.metrics.map(m => m.text).join('|')} overflow=${metrics.horizontalOverflow}`);
	}
	writeFileSync(join(outDir, `${mode}-metrics.json`), JSON.stringify(results, null, 2));
} finally {
	chrome.kill();
	await sleep(600);
	try { rmSync(profile, { recursive: true, force: true }); } catch {}
	setTimeout(() => process.exit(0), 250);
}
