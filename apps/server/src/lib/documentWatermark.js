import { DOCUMENT_WATERMARK_SETTING_KEY } from './documentWatermarkConfig.js';

export { DOCUMENT_WATERMARK_SETTING_KEY };

const DEFAULT_WATERMARK_CONFIG = {
	enabled: true,
	includeSchool: true,
	includeStudentName: true,
	includeStudentId: true,
	includePersonalUse: true
};

const BOOLEAN_KEYS = Object.keys(DEFAULT_WATERMARK_CONFIG);

export function mergeDocumentWatermarkConfig(saved) {
	const input = saved && typeof saved === 'object' ? saved : {};
	const merged = { ...DEFAULT_WATERMARK_CONFIG };
	for (const key of BOOLEAN_KEYS) {
		if (typeof input[key] === 'boolean') merged[key] = input[key];
	}
	return merged;
}

export async function getDocumentWatermarkConfig(prisma) {
	try {
		const row = await prisma.systemSetting.findUnique({ where: { key: DOCUMENT_WATERMARK_SETTING_KEY } });
		return mergeDocumentWatermarkConfig(row?.value);
	} catch {
		return mergeDocumentWatermarkConfig(null);
	}
}

export function maskStudentIdentifier(value) {
	const raw = String(value || '').trim();
	if (!raw) return null;
	const at = raw.indexOf('@');
	if (at > 0) {
		const local = raw.slice(0, at);
		const domain = raw.slice(at);
		const tail = local.length > 2 ? local.slice(-1) : '';
		return `${local[0]}***${tail}${domain}`;
	}
	if (raw.length <= 4) return `***${raw}`;
	return `***${raw.slice(-4)}`;
}

/**
 * Builds the subtle, student-specific watermark lines used by protected
 * page-by-page document viewers. Administrators and disabled watermark
 * configurations receive no watermark.
 */
export async function buildDocumentWatermark(prisma, user) {
	if (!user || user.role === 'ADMIN') return null;
	const config = await getDocumentWatermarkConfig(prisma);
	if (!config.enabled) return null;

	let studentName = '';
	let studentIdentifier = user.id || '';
	if (config.includeStudentName || config.includeStudentId) {
		try {
			const record = prisma.user?.findUnique
				? await prisma.user.findUnique({
					where: { id: user.id },
					select: { id: true, email: true, firstName: true, lastName: true }
				})
				: null;
			if (record) {
				studentName = [record.firstName, record.lastName].filter(Boolean).join(' ').trim();
				studentIdentifier = record.id || record.email || studentIdentifier;
			}
		} catch { /* watermark falls back to the authenticated user id */ }
	}

	const lines = [];
	if (config.includeSchool) lines.push('Milven Finance School');
	if (config.includeStudentName && studentName) lines.push(studentName);
	if (config.includeStudentId && studentIdentifier) lines.push(`Student ID: ${maskStudentIdentifier(studentIdentifier)}`);
	if (config.includePersonalUse) lines.push('Personal use only');
	return lines.length ? { lines } : null;
}

export function setProtectedPreviewHeaders(res, contentType = 'image/png') {
	res.setHeader('Content-Type', contentType);
	res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
	res.setHeader('Pragma', 'no-cache');
	res.setHeader('X-Content-Type-Options', 'nosniff');
	res.setHeader('Referrer-Policy', 'no-referrer');
	res.setHeader('Content-Disposition', 'inline');
}
