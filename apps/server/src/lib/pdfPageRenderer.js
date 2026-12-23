import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { resolvePdftoppmBinary } from './slides/renderer.js';

const inflight = new Map();

function existsFile(file) {
	try { return fs.statSync(file).isFile(); } catch { return false; }
}

function runProcess(command, args, { timeoutMs = 120000 } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
		let stderr = '';
		let done = false;
		const timer = setTimeout(() => {
			if (done) return;
			done = true;
			try { child.kill('SIGKILL'); } catch {}
			reject(new Error('PDF page rendering timed out.'));
		}, timeoutMs);

		child.stderr.on('data', chunk => { if (stderr.length < 4000) stderr += chunk.toString(); });
		child.on('error', err => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			reject(err);
		});
		child.on('close', code => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			if (code === 0) resolve();
			else reject(new Error(stderr.trim() || `pdftoppm exited with code ${code}`));
		});
	});
}

/**
 * Renders one protected PDF page to a PNG image on private server storage.
 * The original PDF is never exposed to student viewers; only these cached
 * rendered page images are served through authenticated endpoints.
 */
export async function renderPdfPage(pdfPath, outputPath, { page, width = 1800, timeoutMs = 120000 } = {}) {
	const pageNumber = Number(page);
	if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error('A valid page number is required.');
	if (existsFile(outputPath)) return outputPath;
	if (!existsFile(pdfPath)) {
		throw Object.assign(new Error('PDF file is missing.'), { code: 'PDF_MISSING' });
	}
	if (inflight.has(outputPath)) return inflight.get(outputPath);

	const safeWidth = Math.max(160, Math.min(3200, Math.round(Number(width) || 1800)));
	const task = (async () => {
		const pdftoppm = resolvePdftoppmBinary();
		if (!pdftoppm) {
			throw Object.assign(
				new Error('Poppler pdftoppm is not installed. Set PDFTOPPM_PATH to enable protected PDF previews.'),
				{ code: 'RENDERER_MISSING', status: 503 }
			);
		}
		fs.mkdirSync(path.dirname(outputPath), { recursive: true });
		const tempPrefix = path.join(
			path.dirname(outputPath),
			`.page-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`
		);
		const tempFile = `${tempPrefix}.png`;
		try {
			await runProcess(pdftoppm, [
				'-f', String(pageNumber),
				'-l', String(pageNumber),
				'-singlefile',
				'-png',
				'-scale-to', String(safeWidth),
				pdfPath,
				tempPrefix
			], { timeoutMs });
			if (!existsFile(tempFile)) throw new Error('PDF page renderer produced no image.');
			fs.copyFileSync(tempFile, outputPath);
			return outputPath;
		} finally {
			try { fs.rmSync(tempFile, { force: true }); } catch {}
		}
	})();

	inflight.set(outputPath, task);
	try {
		return await task;
	} finally {
		inflight.delete(outputPath);
	}
}
