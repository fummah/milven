export function clamp(value, min, max) {
	return Math.min(max, Math.max(min, value));
}

export function safeInternalPath(value, fallback = '') {
	const raw = String(value || '').trim();
	if (!raw) return fallback;
	if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
	if (/[\u0000-\u001f]/.test(raw)) return fallback;
	try {
		const url = new URL(raw, window.location.origin);
		if (url.origin !== window.location.origin) return fallback;
		if (!url.pathname.startsWith('/learning/') && !url.pathname.startsWith('/student/') && !url.pathname.startsWith('/admin/')) return fallback;
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return fallback;
	}
}

export function isSafeHttpsUrl(value) {
	try {
		return new URL(String(value || '')).protocol === 'https:';
	} catch {
		return false;
	}
}

export function normalizeTitle(value) {
	return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function prefsKey(apiBase, id) {
	return `milven.reader.prefs.${apiBase}.${id}`;
}

export function positionKey(apiBase, id) {
	return `milven.reader.position.${apiBase}.${id}`;
}

export function readStoredJson(key, fallback) {
	try {
		const raw = localStorage.getItem(key);
		if (!raw) return fallback;
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === 'object' ? parsed : fallback;
	} catch {
		return fallback;
	}
}

export function writeStoredJson(key, value) {
	try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
}

export function flattenOutline(nodes, depth = 0, acc = []) {
	for (const node of nodes || []) {
		if (!node || !node.title) continue;
		acc.push({
			id: node.id || `outline-${acc.length + 1}`,
			title: node.title,
			page: Number(node.pageNumber || node.page) || null,
			y: Number.isFinite(Number(node.y)) ? Number(node.y) : null,
			depth,
			children: Array.isArray(node.children) ? node.children : []
		});
		flattenOutline(node.children || [], depth + 1, acc);
	}
	return acc;
}

export function resolveSectionTarget(navigation, section) {
	const wanted = String(section || '').trim();
	if (!wanted) return null;
	const wantedNorm = normalizeTitle(wanted);
	const outline = [
		...flattenOutline(navigation?.outline || []),
		...flattenOutline(navigation?.contents || [])
	];
	let match = outline.find(item => item.id === wanted);
	if (!match) match = outline.find(item => normalizeTitle(item.title) === wantedNorm);
	if (!match) match = outline.find(item => wantedNorm.length >= 4 && normalizeTitle(item.title).includes(wantedNorm));
	if (!match) {
		const sections = navigation?.sections || [];
		const sectionMatch = sections.find(item => item.id === wanted)
			|| sections.find(item => normalizeTitle(item.title) === wantedNorm)
			|| sections.find(item => wantedNorm.length >= 4 && normalizeTitle(item.title).includes(wantedNorm));
		if (sectionMatch) {
			match = {
				id: sectionMatch.id,
				title: sectionMatch.title,
				page: Number(sectionMatch.page || sectionMatch.pageStart) || null,
				y: Number.isFinite(Number(sectionMatch.y)) ? Number(sectionMatch.y) : null
			};
		}
	}
	if (!match?.page) return null;
	return { id: match.id, title: match.title, page: Number(match.page), y: match.y };
}

export function sectionForPage(navigation, page) {
	const sections = navigation?.sections || [];
	const found = sections.find(section => page >= Number(section.pageStart) && page <= Number(section.pageEnd || section.pageStart));
	return found || null;
}

export function pageGeometry(navigation, page) {
	const geometry = (navigation?.pages || []).find(item => Number(item.pageNumber) === Number(page));
	if (geometry?.width > 0 && geometry?.height > 0) return geometry;
	return { pageNumber: page, width: 595, height: 842, rotation: 0 };
}

export function buildOriginPath(location) {
	if (!location) return '/';
	return `${location.pathname || '/'}${location.search || ''}`;
}

export function appendFromToUrl(targetUrl, origin) {
	const safeOrigin = safeInternalPath(origin);
	try {
		const url = new URL(targetUrl, window.location.origin);
		if (safeOrigin) url.searchParams.set('from', safeOrigin);
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return targetUrl;
	}
}
