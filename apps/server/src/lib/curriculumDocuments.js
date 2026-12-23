import fs from 'node:fs';
import path from 'node:path';

export function curriculumDocumentStorageRoot() {
	const configured = process.env.CURRICULUM_DOCUMENT_STORAGE_DIR;
	if (configured) return path.resolve(configured);
	return path.resolve(process.cwd(), 'storage', 'curriculum-documents');
}

export function safeCurriculumFilename(name, fallback = 'curriculum.pdf') {
	const base = path.basename(String(name || ''))
		.replace(/[^a-zA-Z0-9._\-\s]/g, '')
		.replace(/\s+/g, '_')
		.replace(/_{2,}/g, '_')
		.trim();
	const withExt = base || fallback;
	return /\.pdf$/i.test(withExt) ? withExt : `${withExt}.pdf`;
}

export function privateCurriculumDocumentPath(filename) {
	const safe = safeCurriculumFilename(filename);
	return path.join(curriculumDocumentStorageRoot(), safe);
}

export function legacyCurriculumDocumentPath(filename) {
	const safe = path.basename(String(filename || ''));
	if (!safe || safe !== String(filename || '')) return null;
	return path.join(process.cwd(), 'uploads', 'curriculum-pdfs', safe);
}

export function resolveCurriculumDocumentPath(filename) {
	if (!filename) return null;
	const privatePath = privateCurriculumDocumentPath(filename);
	if (fs.existsSync(privatePath)) return privatePath;
	const legacyPath = legacyCurriculumDocumentPath(filename);
	if (legacyPath && fs.existsSync(legacyPath)) return legacyPath;
	return null;
}

export function saveCurriculumDocumentBuffer(filename, buffer) {
	const target = privateCurriculumDocumentPath(filename);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, buffer);
	return target;
}

export function removeCurriculumDocumentFile(filename) {
	if (!filename) return;
	try { fs.rmSync(privateCurriculumDocumentPath(filename), { force: true }); } catch {}
	try {
		const legacy = legacyCurriculumDocumentPath(filename);
		if (legacy) fs.rmSync(legacy, { force: true });
	} catch {}
}
