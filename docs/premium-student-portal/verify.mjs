import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : fallback;
};
const base = argValue('--base', 'http://localhost:5173').replace(/\/$/, '');
const outDir = argValue('--out', 'C:/wamp64/www/mutingwende/docs/premium-student-portal/verification');
mkdirSync(outDir, { recursive: true });

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9356;
const profile = `C:/Users/fumma/AppData/Local/Temp/opencode/chrome-premium-verify-${Date.now()}`;
const USER = {
	token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjbW56NDJjaHMwMTRyMjN3OHAwN2hiaml5Iiwicm9sZSI6IlNUVURFTlQiLCJsZXZlbCI6IkxFVkVMMyIsImZpcnN0TmFtZSI6IlRlc3QzIiwibGFzdE5hbWUiOiJUZXN0MyIsImlhdCI6MTc5NzM0NDQxOCwiZXhwIjoxNzk3OTQ5MjE4fQ.TiThrVO8ITVQpCLQZSXjxOPn4ZrLufxd97rc9QB4l7c',
	currentUser: { id: 'cmnz42chs014r23w8p07hbjiy', email: 'test3@gmail.com', role: 'STUDENT', level: 'LEVEL3', firstName: 'Test3', lastName: 'Test3' }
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
	ws.addEventListener('message', event => {
		const message = JSON.parse(event.data);
		if (message.method === 'Runtime.exceptionThrown') {
			consoleErrors.push(message.params?.exceptionDetails?.text || 'runtime exception');
		}
		if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error') {
			consoleErrors.push(message.params.entry.text || 'console error');
		}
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
	const clickSubmenuKey = key => evaluate(`(() => {
		const element = document.querySelector('.student-sider .ant-menu-submenu-title[data-menu-id*="-${key}"]');
		if (!element) return false;
		element.click();
		return true;
	})()`);
	const clickText = async (selector, text) => evaluate(`(() => {
		const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => (node.innerText || '').trim().includes(${JSON.stringify(text)}));
		if (!element) return false;
		element.click();
		return true;
	})()`);
	const submenuReport = async () => evaluate(`(() => {
		const links = [...document.querySelectorAll('.student-sider .ant-menu-sub a')].map(link => ({
			text: link.innerText.trim(),
			href: link.getAttribute('href'),
			icon: link.closest('.ant-menu-item')?.querySelector('svg')?.getAttribute('class') || '',
			iconDisplay: link.closest('.ant-menu-item')?.querySelector('.nav-icon, .ant-menu-item-icon') ? getComputedStyle(link.closest('.ant-menu-item').querySelector('.nav-icon, .ant-menu-item-icon')).display : ''
		}));
		return links;
	})()`);

	const results = {
		capturedAt: new Date().toISOString(),
		desktop: {},
		mobile: {},
		consoleErrors
	};

	await send('Page.enable');
	await send('Runtime.enable');
	await send('Log.enable');
	await send('Page.addScriptToEvaluateOnNewDocument', {
		source: `try { localStorage.setItem('token', ${JSON.stringify(USER.token)}); localStorage.setItem('currentUser', ${JSON.stringify(JSON.stringify(USER.currentUser))}); } catch {}`
	});

	// Desktop verification
	await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await send('Page.navigate', { url: `${base}/student/courses` });
	await waitFor(`document.readyState === 'complete' && document.body.innerText.includes('Explore Other Courses')`);
	await waitFor(`!document.querySelector('.ant-spin-spinning') && document.body.innerText.includes('Modules: 40')`);
	await sleep(500);

	results.desktop.initial = await evaluate(`(() => ({
		pathname: location.pathname,
		sidebarWidth: Math.round(document.querySelector('.student-sider').getBoundingClientRect().width),
		contentPadding: getComputedStyle(document.querySelector('.student-portal-content')).padding,
		hero: (() => { const r = document.querySelector('.milven-page-hero').getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width) }; })(),
		identityText: document.querySelector('.milven-identity-card')?.innerText.replace(/\\s+/g, ' ').trim(),
		identityIconClass: document.querySelector('.milven-identity-card svg')?.getAttribute('class') || '',
		heroIconClass: document.querySelector('.milven-page-hero-icon svg')?.getAttribute('class') || '',
		featured: [...document.querySelectorAll('.milven-featured-course-card')].map(card => ({
			href: card.getAttribute('href'),
			text: card.innerText.replace(/\\s+/g, ' ').trim(),
			height: Math.round(card.getBoundingClientRect().height),
			coverRatio: Math.round((card.querySelector('.milven-featured-course-cover').getBoundingClientRect().width / card.getBoundingClientRect().width) * 100)
		})),
		catalogue: [...document.querySelectorAll('.milven-catalogue-card')].map(card => ({
			text: card.innerText.replace(/\\s+/g, ' ').trim(),
			height: Math.round(card.getBoundingClientRect().height)
		})),
		searchPlaceholder: document.querySelector('.student-courses-search input')?.getAttribute('placeholder'),
		searchRightAligned: (() => { const h=document.querySelector('.student-courses-section-head--explore').getBoundingClientRect(); const s=document.querySelector('.student-courses-search').getBoundingClientRect(); return Math.abs(h.right - s.right) < 2; })(),
		visibleButtons: [...document.querySelectorAll('.student-portal-content button')].filter(b => b.getBoundingClientRect().width > 0).map(b => b.innerText.trim()),
		continueLearning: /Continue Learning/i.test(document.body.innerText),
		graduationCap: Boolean(document.querySelector('.lucide-graduation-cap')),
		rawLevelLabels: /\\bLEVEL[123]\\b/.test(document.querySelector('.student-portal-content').innerText),
		progressBars: document.querySelectorAll('.student-portal-content .ant-progress').length
	}))()`);

	// Expanded submenus and icon visibility
	await clickText('.student-sider .ant-menu-submenu-title', 'Learning');
	await sleep(350);
	results.desktop.learningSubmenu = await submenuReport();
	await clickText('.student-sider .ant-menu-submenu-title', 'Exams & Practice');
	await sleep(350);
	results.desktop.examsSubmenu = await submenuReport();
	await clickText('.student-sider .ant-menu-submenu-title', 'Account & Billing');
	await sleep(350);
	results.desktop.accountSubmenu = await submenuReport();
	await screenshot('expanded-submenus-1440.png');

	// Search check
	const searchResult = await evaluate(`(async () => {
		const input = document.querySelector('.student-courses-search input');
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
		setter.call(input, 'Testinf');
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await new Promise(r => setTimeout(r, 100));
		document.querySelector('.student-courses-search').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		for (let i = 0; i < 80; i += 1) {
			await new Promise(r => setTimeout(r, 100));
			if (document.querySelectorAll('.milven-catalogue-card').length === 1) break;
		}
		const filtered = [...document.querySelectorAll('.milven-catalogue-card h3')].map(el => el.innerText.trim());
		const clear = document.querySelector('.student-courses-search-clear');
		clear?.click();
		for (let i = 0; i < 80; i += 1) {
			await new Promise(r => setTimeout(r, 100));
			if (document.querySelectorAll('.milven-catalogue-card').length === 2) break;
		}
		const restored = [...document.querySelectorAll('.milven-catalogue-card h3')].map(el => el.innerText.trim());
		return { filtered, restored, queryAfterClear: input.value };
	})()`);
	results.desktop.search = searchResult;

	// Collapse / expand check
	await evaluate(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);
	await sleep(450);
	results.desktop.collapsed = await evaluate(`(() => ({
		width: Math.round(document.querySelector('.student-sider').getBoundingClientRect().width),
		toggleLabel: document.querySelector('.milven-identity-toggle')?.getAttribute('aria-label'),
		markVisible: Boolean(document.querySelector('.milven-identity-mark')?.getBoundingClientRect().width),
		menuItemWidth: Math.round(document.querySelector('.student-sider .ant-menu-item').getBoundingClientRect().width)
	}))()`);
	await screenshot('collapsed-1440.png');

	// Floating submenu while collapsed
	await clickSubmenuKey('learning');
	await sleep(550);
	results.desktop.collapsedPopup = await evaluate(`(() => {
		const popup = document.querySelector('.student-submenu-popup');
		if (!popup) return null;
		const items = [...popup.querySelectorAll('.ant-menu-item')].map(item => ({
			text: item.innerText.trim(),
			icon: item.querySelector('svg')?.getAttribute('class') || '',
			iconDisplay: [...item.querySelectorAll('.ant-menu-item-icon, .nav-icon')].map(node => getComputedStyle(node).display).join(',')
		}));
		const rect = popup.getBoundingClientRect();
		const menu = popup.querySelector('.ant-menu') || popup;
		return { rect: { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) }, backgroundImage: getComputedStyle(menu).backgroundImage, items };
	})()`);
	await screenshot('collapsed-learning-popup-1440.png');

	await evaluate(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true; })()`);
	await sleep(300);
	await evaluate(`document.querySelector('[aria-label="Expand sidebar"]').click()`);
	await sleep(900);
	results.desktop.expandedWidth = await evaluate(`Math.round(document.querySelector('.student-sider').getBoundingClientRect().width)`);

	// Course card navigation
	results.desktop.coursesConsoleErrors = [...new Set(consoleErrors)];
	await evaluate(`document.querySelector('.milven-featured-course-card').click()`);
	await sleep(900);
	results.desktop.courseNavigation = await evaluate(`({ pathname: location.pathname, heading: document.querySelector('h1, h2')?.innerText?.trim() || '' })`);

	// Mobile verification
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
	await send('Page.navigate', { url: `${base}/student/courses` });
	await waitFor(`document.readyState === 'complete' && document.body.innerText.includes('Explore Other Courses')`);
	await waitFor(`!document.querySelector('.ant-spin-spinning') && document.body.innerText.includes('Modules: 40')`);
	await sleep(500);

	results.mobile.initial = await evaluate(`(() => ({
		pathname: location.pathname,
		sidebarVisible: Boolean(document.querySelector('.student-sider')),
		menuButton: [...document.querySelectorAll('button')].some(b => /^Menu$/.test((b.innerText || '').trim())),
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth,
		horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
		hero: (() => { const r = document.querySelector('.milven-page-hero').getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) }; })(),
		featured: [...document.querySelectorAll('.milven-featured-course-card')].map(card => ({ height: Math.round(card.getBoundingClientRect().height), display: getComputedStyle(card).flexDirection, text: card.innerText.replace(/\\s+/g, ' ').trim() })),
		metricsSideBySide: (() => { const ms=[...document.querySelectorAll('.milven-featured-course-card .milven-academic-metric')]; if(ms.length<2) return false; const a=ms[0].getBoundingClientRect(), b=ms[1].getBoundingClientRect(); return Math.abs(a.top-b.top) < 2 && b.left > a.left; })(),
		searchFullWidth: (() => { const s=document.querySelector('.student-courses-search').getBoundingClientRect(); const p=document.querySelector('.student-courses-section--explore').getBoundingClientRect(); return Math.abs(s.width - p.width) < 2; })(),
		gradientArtOpacity: getComputedStyle(document.querySelector('.milven-page-hero-art')).opacity
	}))()`);

	await clickText('.milven-mobile-menu-trigger', 'Menu');
	await waitFor(`Boolean(document.querySelector('.milven-student-drawer-root .ant-drawer-content'))`);
	await sleep(450);
	await clickText('.milven-student-drawer .ant-menu-submenu-title', 'Learning');
	await sleep(350);
	results.mobile.drawer = await evaluate(`(() => {
		const drawer = document.querySelector('.milven-student-drawer');
		const links = [...document.querySelectorAll('.milven-student-drawer .ant-menu-sub a')].map(link => ({
			text: link.innerText.trim(),
			href: link.getAttribute('href'),
			icon: link.closest('.ant-menu-item')?.querySelector('svg')?.getAttribute('class') || '',
			iconDisplay: link.closest('.ant-menu-item')?.querySelector('.ant-menu-item-icon, .nav-icon') ? getComputedStyle(link.closest('.ant-menu-item').querySelector('.ant-menu-item-icon, .nav-icon')).display : ''
		}));
		const close = document.querySelector('.milven-student-drawer-close')?.getBoundingClientRect();
		return {
			open: Boolean(drawer),
			drawerBackground: drawer ? getComputedStyle(drawer.closest('.ant-drawer-content') || drawer).backgroundImage : null,
			identityText: drawer?.querySelector('.milven-identity-card')?.innerText.replace(/\\s+/g, ' ').trim(),
			closeButton: close ? { width: Math.round(close.width), height: Math.round(close.height) } : null,
			links,
			overflow: document.documentElement.scrollWidth > window.innerWidth + 1
		};
	})()`);
	await screenshot('mobile-drawer-learning-390.png');
	await evaluate(`document.querySelector('.milven-student-drawer-close')?.click()`);
	await sleep(450);
	results.mobile.drawerClosed = await evaluate(`!document.querySelector('.milven-student-drawer-root .ant-drawer-content') || getComputedStyle(document.querySelector('.milven-student-drawer-root .ant-drawer-content')).display === 'none' || !document.querySelector('.milven-student-drawer-root .ant-drawer-open')`);

	results.consoleErrors = [...new Set(consoleErrors)];
	writeFileSync(join(outDir, 'verification.json'), JSON.stringify(results, null, 2));
	console.log(JSON.stringify({
		desktop: {
			sidebarWidth: results.desktop.initial.sidebarWidth,
			contentPadding: results.desktop.initial.contentPadding,
			hero: results.desktop.initial.hero,
			featured: results.desktop.initial.featured,
			learningIcons: results.desktop.learningSubmenu.map(x => `${x.text}:${x.iconDisplay}:${x.icon}`),
			examsIcons: results.desktop.examsSubmenu.map(x => `${x.text}:${x.iconDisplay}`),
			accountIcons: results.desktop.accountSubmenu.map(x => `${x.text}:${x.iconDisplay}:${x.href}`),
			search: results.desktop.search,
			collapsed: results.desktop.collapsed,
			popup: results.desktop.collapsedPopup,
			expandedWidth: results.desktop.expandedWidth,
			courseNavigation: results.desktop.courseNavigation,
			buttons: results.desktop.initial.visibleButtons
		},
		mobile: results.mobile,
		consoleErrors: results.consoleErrors
	}, null, 2));
} finally {
	chrome.kill();
	await sleep(600);
	try { rmSync(profile, { recursive: true, force: true }); } catch {}
	setTimeout(() => process.exit(0), 250);
}
