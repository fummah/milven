import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';
import { blockDuringActiveSecureExam } from '../middleware/examLockdown.js';
import { requireRole } from '../middleware/requireRole.js';
import { optionalAuth } from '../middleware/optionalAuth.js';
import { LATEX_SYSTEM_RULES, LATEX_PROMPT_SECTION, validateFormulaItems, autoRepairLatex } from '../lib/openai.js';
import { getAIApiKey, getActiveProvider, getActiveModel, getDefaultModel, chatCompletion, AI_PROVIDERS } from '../lib/aiProvider.js';
import { searchFormulaBookPdfs, serializeBook as serializeFormulaBookPdf } from '../lib/formulaBooks/search.js';
import { normalizeNoteSource, paginateResources, resourceCounts, sortResources } from '../lib/unifiedResources.js';
import { getAccessibleCourseIds } from '../lib/entitlements.js';
import { loadResourceNavigation } from '../lib/resourceNavigation.js';

/**
 * Build a formula-focused curriculum excerpt that prioritises formula sections
 * and LOS near selected topics, preserving [PAGE N] markers for page references.
 */
function buildFormulaCurriculumExcerpt(fullText, topicNames = [], maxChars = 15000) {
	if (!fullText) return '';
	if (fullText.length <= maxChars) return fullText;

	const keywords = topicNames
		.flatMap(n => n.split(/[\s,;:()\-\/]+/).filter(w => w.length > 3))
		.map(w => w.toLowerCase());

	if (keywords.length === 0) return fullText.substring(0, maxChars) + '\n... [truncated]';

	const FORMULA_RE = /(?:^|\n)([^\n]*(?:[\=][\s]*[^\n]*[\+\-\*\/\^]|(?:PV|FV|NPV|IRR|WACC|EPS|ROE|ROA|CAPM|YTM|HPR|DDM|FCF|FCFE|FCFF|EVA|σ|β|α|μ|Σ|√|∑|∏|∫|Δ)\s*[=])[^\n]*)/gim;

	const WINDOW = 2500, STEP = 500;
	const windows = [];
	for (let i = 0; i < fullText.length; i += STEP) {
		const chunk = fullText.substring(i, i + WINDOW);
		const lower = chunk.toLowerCase();
		let score = keywords.reduce((s, kw) => {
			let c = 0, idx = 0;
			while ((idx = lower.indexOf(kw, idx)) !== -1) { c++; idx += kw.length; }
			return s + c;
		}, 0);
		// Boost formula-containing windows
		FORMULA_RE.lastIndex = 0;
		const formulaMatches = chunk.match(FORMULA_RE);
		if (formulaMatches) score += formulaMatches.length * 5;
		// Boost topic headings
		for (const tn of topicNames) {
			if (lower.includes(tn.toLowerCase())) score += 8;
		}
		windows.push({ start: i, score });
	}

	windows.sort((a, b) => b.score - a.score);
	const ranges = [];
	let total = 0;
	for (const w of windows) {
		if (total >= maxChars || w.score === 0) break;
		const end = Math.min(w.start + WINDOW, fullText.length);
		const budget = Math.min(end - w.start, maxChars - total);
		ranges.push({ start: w.start, end: w.start + budget });
		total += budget;
	}

	ranges.sort((a, b) => a.start - b.start);
	const merged = [];
	for (const r of ranges) {
		if (merged.length > 0 && r.start <= merged[merged.length - 1].end + 300) {
			merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, r.end);
		} else {
			merged.push({ ...r });
		}
	}

	return merged.map((r, i) => {
		const text = fullText.substring(r.start, r.end).trim();
		const pageMatch = fullText.substring(0, r.start).match(/\[PAGE (\d+)\]/g);
		const page = pageMatch ? parseInt(pageMatch[pageMatch.length - 1].match(/\d+/)[0], 10) : null;
		const prefix = page ? `[... content from page ${page} ...]\n` : (r.start > 0 ? '[...]\n' : '');
		return prefix + text + (i < merged.length - 1 ? '\n[...]\n' : '');
	}).join('\n') + (merged[merged.length - 1]?.end < fullText.length ? '\n... [additional content omitted]' : '');
}

export function formulasRouter(prisma, deps = {}) {
	const router = Router();

	// Injectable AI dependencies (defaults preserve production behaviour; tests can override).
	const ai = {
		getAIApiKey: deps.getAIApiKey || getAIApiKey,
		getActiveProvider: deps.getActiveProvider || getActiveProvider,
		getActiveModel: deps.getActiveModel || getActiveModel,
		getDefaultModel: deps.getDefaultModel || getDefaultModel,
		chatCompletion: deps.chatCompletion || chatCompletion,
	};

	// Resolve the provider/model for a generation request:
	// requested (valid) provider → active provider; requested model → active model → provider default.
	async function resolveAiSelection(requestedProvider, requestedModel) {
		const activeProvider = await ai.getActiveProvider(prisma);
		const provider = (requestedProvider && AI_PROVIDERS[requestedProvider]) ? requestedProvider : activeProvider;
		const model = requestedModel || await ai.getActiveModel(prisma) || ai.getDefaultModel(provider);
		return { provider, model };
	}

	// ─── Validation ────────────────────────────────────────────
	const formulaSchema = z.object({
		name: z.string().min(1),
		formula: z.string().min(1),
		variables: z.string().min(1),
		interpretation: z.string().min(1),
		whenToUse: z.string().min(1),
		watchOut: z.string().min(1),
		calculatorCue: z.string().optional().nullable(),
		losTag: z.string().optional().nullable(),
		workedExample: z.any().optional().nullable(),
		level: z.enum(['LEVEL1', 'LEVEL2', 'LEVEL3']),
		courseId: z.string().optional().nullable(),
		volumeId: z.string().optional().nullable(),
		moduleId: z.string().optional().nullable(),
		topicId: z.string().optional().nullable(),
		order: z.number().int().optional().default(0),
		highYield: z.boolean().optional().default(false),
		year: z.number().int().optional().default(2026),
	});

	const defaultInclude = {
		course: { select: { id: true, name: true, level: true } },
		volume: { select: { id: true, name: true } },
		module: { select: { id: true, name: true } },
		topic: { select: { id: true, name: true } },
	};

	// ─── LIST (public - no auth required for student/public formula book) ──
	router.get('/', optionalAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const { courseId, volumeId, moduleId, topicId, level, highYield, year, search, page, limit } = req.query;
			const where = {};
			if (courseId) where.courseId = courseId;
			if (volumeId) where.volumeId = volumeId;
			if (moduleId) where.moduleId = moduleId;
			if (topicId) where.topicId = topicId;
			if (level) where.level = level;
			if (highYield === 'true') where.highYield = true;
			if (year) where.year = Number(year);
			if (search) {
				where.OR = [
					{ name: { contains: search, mode: 'insensitive' } },
					{ formula: { contains: search, mode: 'insensitive' } },
					{ variables: { contains: search, mode: 'insensitive' } },
					{ losTag: { contains: search, mode: 'insensitive' } },
				];
			}

			const pageNum = Math.max(1, Number(page) || 1);
			const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));
			const skip = (pageNum - 1) * pageSize;

			const [formulas, total] = await Promise.all([
				prisma.formula.findMany({
					where,
					include: defaultInclude,
					orderBy: [{ order: 'asc' }, { name: 'asc' }],
					skip,
					take: pageSize,
				}),
				prisma.formula.count({ where }),
			]);

			return res.json({ formulas, total, page: pageNum, limit: pageSize });
		} catch (err) {
			console.error('[formulas.list]', err);
			return res.status(500).json({ error: 'Failed to list formulas' });
		}
	});

	// ─── GROUPED (for formula book view) ───────────────────────
	// Returns formulas grouped by volume → module → topic
	// NOTE: Must be before /:id to prevent 'book' matching as an id
	// Unified Formula Cards + PDF Formula Books listing.
	router.get('/unified', optionalAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const { courseId, volumeId, moduleId, topicId, conceptId, level, year, highYield, search, source, status, sort, page, limit } = req.query;
			const isAdmin = req.user?.role === 'ADMIN';
			const allowedIds = isAdmin || !req.user ? null : await getAccessibleCourseIds(prisma, req.user);
			const term = String(search || '').trim();
			const sourceFilter = String(source || '').toUpperCase();
			const scopedCourseId = courseId && allowedIds ? (allowedIds.includes(courseId) ? courseId : '__none__') : courseId;
			const wantsFormulas = !['UPLOAD', 'UPLOADED_PDF'].includes(sourceFilter);
			const wantsPdfs = Boolean(req.user) && !['AI', 'AI_GENERATED', 'MANUAL'].includes(sourceFilter);
			const resources = [];

			if (wantsFormulas && (!status || status === 'PUBLISHED')) {
				if (!allowedIds || allowedIds.length) {
					const formulaWhere = {};
					if (scopedCourseId) formulaWhere.courseId = scopedCourseId;
					if (volumeId) formulaWhere.volumeId = volumeId;
					if (moduleId) formulaWhere.moduleId = moduleId;
					if (topicId) formulaWhere.topicId = topicId;
					if (level) formulaWhere.level = level;
					if (year) formulaWhere.year = Number(year);
					if (highYield === 'true') formulaWhere.highYield = true;
					if (sourceFilter === 'AI' || sourceFilter === 'AI_GENERATED') formulaWhere.sourceType = 'AI_GENERATED';
					if (sourceFilter === 'MANUAL') formulaWhere.sourceType = 'MANUAL';
					if (allowedIds) formulaWhere.courseId = scopedCourseId || { in: allowedIds };
					const rows = await prisma.formula.findMany({
						where: formulaWhere,
						include: defaultInclude,
						orderBy: [{ createdAt: 'desc' }, { order: 'asc' }],
						take: 2000
					});
					const needle = term.toLowerCase();
					for (const row of rows) {
						if (needle && !JSON.stringify(row).toLowerCase().includes(needle)) continue;
						resources.push({
							...row,
							id: row.id,
							resourceId: row.id,
							resourceKey: `formula:${row.id}`,
							resourceId: row.id,
							type: 'FORMULA',
							source: normalizeNoteSource(row.sourceType),
							title: row.name,
							status: 'PUBLISHED',
							thumbnailUrl: null,
							pageCount: null,
							matchPage: null
						});
					}
				}
			}

			if (wantsPdfs) {
				const pdfBaseWhere = {
					...(scopedCourseId ? { courseId: scopedCourseId } : {}),
					...(volumeId ? { volumeId } : {}),
					...(year ? { year: Number(year) } : {}),
					...(status ? { publicationStatus: status } : isAdmin ? {} : { publicationStatus: 'PUBLISHED' }),
					...(allowedIds ? { courseId: scopedCourseId || { in: allowedIds } } : {}),
					...(moduleId ? { pageMaps: { some: { moduleId } } } : {}),
					...(topicId ? { pageMaps: { some: { topicId } } } : {}),
					...(conceptId ? { pageMaps: { some: { conceptId } } } : {})
				};
				if (!allowedIds || allowedIds.length) {
					const pdfs = new Map();
					if (term.length >= 2) {
						const found = await searchFormulaBookPdfs(prisma, {
							q: term,
							user: req.user,
							courseId: scopedCourseId || null,
							volumeId: volumeId || null,
							moduleId: moduleId || null,
							topicId: topicId || null,
							conceptId: conceptId || null,
							year: year ? Number(year) : null,
							includeDrafts: isAdmin,
							limit: 2000
						});
						for (const result of found.results) {
							const current = pdfs.get(result.formulaBookPdfId);
							if (!current || (current.matchType === 'BOOK' && result.matchType === 'PAGE')) {
								pdfs.set(result.formulaBookPdfId, { book: result.book, matchPage: result.pageNumber, matchType: result.matchType, academic: result.academic?.[0] || null });
							}
						}
					} else {
						const rows = await prisma.formulaBookPdf.findMany({
							where: pdfBaseWhere,
							include: {
								course: { select: { id: true, name: true, level: true } },
								volume: { select: { id: true, name: true } },
								pageMaps: { select: { pageStart: true, pageEnd: true, module: { select: { id: true, name: true } }, topic: { select: { id: true, name: true } }, concept: { select: { id: true, name: true } } } }
							},
							orderBy: { createdAt: 'desc' },
							take: 2000
						});
						for (const row of rows) {
							const first = row.pageMaps?.[0] || null;
							pdfs.set(row.id, { book: serializeFormulaBookPdf(row, req.user), matchPage: 1, matchType: 'BOOK', academic: first ? { module: first.module, topic: first.topic, concept: first.concept } : null });
						}
					}

					for (const entry of pdfs.values()) {
						const book = entry.book;
						if (!book) continue;
						if (level && book.course?.level !== level) continue;
						if (status && book.publicationStatus !== status) continue;
						if (sourceFilter === 'UPLOAD' || sourceFilter === 'UPLOADED_PDF') { /* PDF only */ }
						resources.push({
							...book,
							id: book.id,
							resourceId: book.id,
							resourceKey: `pdf:${book.id}`,
							resourceId: book.id,
							type: 'PDF',
							source: 'UPLOAD',
							title: book.title,
							status: book.publicationStatus,
							level: book.course?.level || '',
							learningModuleId: entry.academic?.module?.id || null,
							module: entry.academic?.module || null,
							topic: entry.academic?.topic || null,
							matchPage: entry.matchPage || 1,
							pageMaps: undefined
						});
					}
				}
			}

			const sorted = sortResources(resources, sort);
			const paged = paginateResources(sorted, { page, limit });
			return res.json({ ...paged, counts: resourceCounts(sorted) });
		} catch (err) {
			console.error('[formulas.unified]', err);
			return res.status(500).json({ error: 'Failed to list formula resources' });
		}
	});

	router.get('/navigation', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const navigation = await loadResourceNavigation(prisma, req.user, {
				kind: 'FORMULAS',
				courseId: req.query.courseId
			});
			return res.json(navigation);
		} catch (err) {
			if (err?.status === 403) return res.status(403).json({ error: err.message });
			console.error('[formulas.navigation]', err);
			return res.status(500).json({ error: 'Failed to load formula navigation' });
		}
	});

	router.get('/book/grouped', optionalAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const { courseId, level, year } = req.query;
			const where = {};
			if (courseId) where.courseId = courseId;
			if (level) where.level = level;
			if (year) where.year = Number(year);

			const formulas = await prisma.formula.findMany({
				where,
				include: defaultInclude,
				orderBy: [{ order: 'asc' }, { name: 'asc' }],
			});

			// Group: volume → module → topic → formulas
			const grouped = {};
			for (const f of formulas) {
				const vKey = f.volumeId || '_none';
				const vName = f.volume?.name || 'Unassigned Volume';
				const mKey = f.moduleId || '_none';
				const mName = f.module?.name || 'Unassigned Module';
				const tKey = f.topicId || '_none';
				const tName = f.topic?.name || 'Unassigned Topic';

				if (!grouped[vKey]) grouped[vKey] = { id: vKey, name: vName, modules: {} };
				if (!grouped[vKey].modules[mKey]) grouped[vKey].modules[mKey] = { id: mKey, name: mName, topics: {} };
				if (!grouped[vKey].modules[mKey].topics[tKey]) grouped[vKey].modules[mKey].topics[tKey] = { id: tKey, name: tName, formulas: [] };
				grouped[vKey].modules[mKey].topics[tKey].formulas.push(f);
			}

			// Convert to array structure
			const book = Object.values(grouped).map(vol => ({
				...vol,
				modules: Object.values(vol.modules).map(mod => ({
					...mod,
					topics: Object.values(mod.topics),
				})),
			}));

			return res.json({ book, total: formulas.length });
		} catch (err) {
			console.error('[formulas.grouped]', err);
			return res.status(500).json({ error: 'Failed to fetch formula book' });
		}
	});

	// ─── STATS ─────────────────────────────────────────────────
	router.get('/book/stats', optionalAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const { courseId, level } = req.query;
			const where = {};
			if (courseId) where.courseId = courseId;
			if (level) where.level = level;

			const [total, highYieldCount, byLevel] = await Promise.all([
				prisma.formula.count({ where }),
				prisma.formula.count({ where: { ...where, highYield: true } }),
				prisma.formula.groupBy({
					by: ['level'],
					_count: { id: true },
					where,
				}),
			]);

			return res.json({
				total,
				highYield: highYieldCount,
				byLevel: byLevel.map(b => ({ level: b.level, count: b._count.id })),
			});
		} catch (err) {
			console.error('[formulas.stats]', err);
			return res.status(500).json({ error: 'Failed to fetch formula stats' });
		}
	});

	// ─── BULK CREATE (Admin only) ──────────────────────────────
	// NOTE: Must be before /:id routes
	router.post('/bulk', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			const { formulas: items } = req.body;
			if (!Array.isArray(items) || items.length === 0) {
				return res.status(400).json({ error: 'formulas array required' });
			}
			const validated = items.map(item => ({ ...formulaSchema.parse(item), sourceType: 'MANUAL' }));
			const count = await prisma.formula.createMany({ data: validated });
			return res.status(201).json({ created: count.count });
		} catch (err) {
			if (err?.name === 'ZodError') {
				return res.status(400).json({ error: 'Validation failed', details: err.errors });
			}
			console.error('[formulas.bulk]', err);
			return res.status(500).json({ error: 'Failed to bulk create formulas' });
		}
	});

	// ─── REORDER (Admin only) ──────────────────────────────────
	// NOTE: Must be before /:id routes
	router.put('/reorder/batch', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			const { items } = req.body; // [{ id, order }]
			if (!Array.isArray(items)) return res.status(400).json({ error: 'items array required' });
			await prisma.$transaction(
				items.map(({ id, order }) =>
					prisma.formula.update({ where: { id }, data: { order } })
				)
			);
			return res.json({ success: true });
		} catch (err) {
			console.error('[formulas.reorder]', err);
			return res.status(500).json({ error: 'Failed to reorder formulas' });
		}
	});

	// ─── AI GENERATE PREVIEW (Admin only) ────────────────────
	// Returns generated formulas WITHOUT saving — for admin review
	// Uses SSE (Server-Sent Events) to prevent 504 gateway timeouts
	router.post('/generate-ai/preview', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			courseId: z.string(),
			volumeId: z.string().optional().nullable(),
			moduleId: z.string().optional().nullable(),
			topicId: z.string().optional().nullable(),
			level: z.enum(['LEVEL1', 'LEVEL2', 'LEVEL3']),
			year: z.coerce.number().int().optional().default(2026),
			count: z.coerce.number().int().min(1).max(100).optional().nullable(),
			provider: z.string().optional().nullable(),
			model: z.string().optional().nullable(),
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: 'Validation failed', details: parse.error.flatten() });

		const { courseId, volumeId, moduleId, topicId, level, year } = parse.data;
		let count = parse.data.count || null;

		const { provider, model } = parse.data;
		const { provider: aiProvider, model: aiModel } = await resolveAiSelection(provider, model);
		const apiKey = await ai.getAIApiKey(prisma, aiProvider);
		if (!apiKey) return res.status(400).json({ error: `AI API key not configured for ${aiProvider}. Set it in .env or in Admin Settings.` });

		// ── Set up SSE to keep connection alive ──
		res.setHeader('Content-Type', 'text/event-stream');
		res.setHeader('Cache-Control', 'no-cache');
		res.setHeader('Connection', 'keep-alive');
		res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering
		res.flushHeaders();

		const sendEvent = (event, data) => {
			res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
		};

		// Send keepalive pings every 10s to prevent proxy timeout
		const keepAlive = setInterval(() => {
			res.write(`: keepalive\n\n`);
		}, 10_000);

		const cleanup = () => { clearInterval(keepAlive); };

		// Handle client disconnect
		req.on('close', () => { cleanup(); });

		try {
			sendEvent('progress', { step: 'init', message: 'Preparing generation...' });

			const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, level: true } });
			if (!course) { cleanup(); sendEvent('error', { error: 'Course not found' }); res.end(); return; }

			let volumeName = null, moduleName = null, topicName = null;
			let topicNames = [];
			let resolvedTopics = [];

			if (volumeId) {
				const vol = await prisma.volume.findUnique({ where: { id: volumeId }, select: { name: true } });
				if (vol) volumeName = vol.name;
			}
			if (moduleId) {
				const mod = await prisma.module.findUnique({ where: { id: moduleId }, select: { name: true } });
				if (mod) moduleName = mod.name;
			}
			if (topicId) {
				const t = await prisma.topic.findUnique({ where: { id: topicId }, select: { id: true, name: true } });
				if (t) { topicName = t.name; resolvedTopics = [t]; }
				topicNames = [topicName];
			} else {
				const topicWhere = { courseId };
				if (moduleId) topicWhere.moduleId = moduleId;
				else if (volumeId) topicWhere.module = { volumeId };
				resolvedTopics = await prisma.topic.findMany({ where: topicWhere, select: { id: true, name: true }, orderBy: { order: 'asc' }, take: 50 });
				topicNames = resolvedTopics.map(t => t.name);
			}

			// Auto-detect count if not provided — maximize formulas for the selected scope
			let autoDetected = false;
			if (!count) {
				autoDetected = true;
				if (topicId) {
					count = 10;
				} else if (moduleId) {
					count = Math.min(30, Math.max(10, resolvedTopics.length * 4));
				} else if (resolvedTopics.length > 0) {
					count = Math.min(25, Math.max(10, resolvedTopics.length * 3));
				} else {
					count = 15;
				}
			}

			let curriculumExcerpt = '';
			const effectiveVolumeId = volumeId || null;
			if (effectiveVolumeId) {
				const currDoc = await prisma.curriculumDocument.findUnique({
					where: { courseId_volumeId: { courseId, volumeId: effectiveVolumeId } },
					select: { extractedText: true }
				});
				if (currDoc?.extractedText) {
					const maxChars = topicId ? 4000 : (moduleId ? 6000 : 8000);
					curriculumExcerpt = buildFormulaCurriculumExcerpt(currDoc.extractedText, topicNames, maxChars);
				}
			}

			const levelLabel = level.replace('LEVEL', 'Level ');
			const hierarchyContext = [
				`Course: ${course.name}`,
				`CFA Level: ${levelLabel}`,
				volumeName ? `Volume: ${volumeName}` : null,
				moduleName ? `Learning Module: ${moduleName}` : null,
				topicName ? `Topic: ${topicName}` : (topicNames.length > 0 ? `Topics: ${topicNames.join(', ')}` : null),
			].filter(Boolean).join('\n');

			const curriculumSection = curriculumExcerpt
				? `\n\nCURRICULUM REFERENCE MATERIAL (THIS IS YOUR PRIMARY SOURCE — formulas MUST be grounded in this document):\n---\n${curriculumExcerpt}\n---\n`
				: '';

			const isComprehensive = autoDetected && !topicId && count >= 20;
			const prompt = `You are a senior CFA curriculum expert and formula book author at Milven Finance School. Generate ${isComprehensive ? 'ALL' : count} professional, exam-quality formula cards in JSON format.

Each formula card is used in a premium CFA Formula Book. Every field must be populated with accurate, useful content. Draw from actual CFA curriculum material, financial theory, and exam patterns.
${isComprehensive ? `\nCOMPREHENSIVE MODE: You MUST generate EVERY formula that appears in this module/topic area of the CFA curriculum. Do NOT skip or omit any formula — include foundational definitions, intermediate results, and advanced formulas. Aim for completeness. If the curriculum document is provided, extract EVERY mathematical formula or equation from it. Generate at least ${count} formulas.\n` : ''}
${hierarchyContext}
Year: ${year}
${curriculumSection}
IMPORTANT RULES:
${curriculumExcerpt ? `- CRITICAL: A curriculum document has been provided. You MUST extract formulas EXACTLY as they appear in the document — preserve all notation, subscripts, superscripts, Greek letters, and variable names PRECISELY as written. Do NOT rewrite, simplify, or paraphrase formulas from the document.${isComprehensive ? ' Extract EVERY formula from every page of the provided document for this module.' : ''}
- Match the EXACT subscript and superscript patterns from the curriculum. For example, if the curriculum writes "R_s" do NOT change it to "R_stock" or "r_s".
- The "losTag" MUST be the EXACT Learning Outcome Statement from the document (starts with verbs like "describe", "explain", "calculate").
- Page references in the document appear as [PAGE N] markers — use these for accurate "losTag" references.
` : ''}- Each formula must be a REAL, commonly tested formula for this topic area in the CFA curriculum
- The "formula" field must be the EXACT mathematical equation using VALID LaTeX notation:
  * Subscripts: P_{0}, r_{d}, CF_{t}, R_{nominal}, w_{equity}
  * Superscripts: (1+r)^{n}, e^{-rT}, \sigma^{2}, (1+r)^{-n}
  * Fractions: \frac{P_1 - P_0 + D_1}{P_0}, \frac{D_1}{r - g}
  * Greek letters: \sigma, \beta, \alpha, \mu, \rho, \delta, \lambda, \pi, \theta, \epsilon, \tau, \gamma, \phi
  * Summation: \sum_{t=1}^{T} \frac{CF_t}{(1+r)^{t}}
  * Roots: \sqrt{\frac{\sum_{i=1}^{n}(R_i - \bar{R})^{2}}{n-1}}
  * Inline formulas: wrap in \( ... \)
  * Block formulas: wrap in \[ ... \]
  * Multiply: use \cdot instead of *
  * ALWAYS use curly braces for multi-character sub/superscripts: R_{equity} not R_equity, \sigma^{2}_{p} not sigma^2_p
- NEVER flatten subscripts or superscripts into plain text — E(R_p) not "Expected return of portfolio"
- NEVER omit subscripts/superscripts that exist in the curriculum
- ALL LaTeX must be valid, render-ready for KaTeX/MathJax, with balanced braces
- "variables" must define EVERY symbol in the formula clearly. Format: one variable per line, "symbol: description". Example: "E(R_i): expected return of asset i\nR_f: risk-free rate\n\\beta_i: beta of asset i\nE(R_m): expected return of the market". CRITICAL: descriptions MUST be plain readable English with SPACES between every word — NEVER merge words (WRONG: expectedreturnofasseti, CORRECT: expected return of asset i). Do NOT wrap descriptions in \text{}.
- "interpretation" must explain what the formula measures or means in plain English
- "whenToUse" must describe the specific exam scenario where this formula applies
- "watchOut" must highlight a common mistake or trap that students fall into
- "calculatorCue" MUST be plain readable English sentences with SPACES between every word. Example: "Calculate expected market return and beta, then apply the formula." NEVER merge words (WRONG: Calculateexpectedmarketreturnandβ, CORRECT: Calculate expected market return and beta). Greek letters may use Unicode (β, σ, α) but all prose must have proper word spacing.
- "losTag" should reference the specific CFA Learning Outcome Statement
- "highYield" should be true if this formula is very frequently tested on CFA exams
- "workedExample" must be a JSON object with a FULL, COMPLETE worked example from START to END — not just substitutions. It must walk through EVERY calculation step as if teaching a student who has never seen the formula before.
  CRITICAL: The worked example must include:
  (a) A realistic scenario with context (e.g. "An analyst is evaluating Company XYZ...")
  (b) All given values clearly stated
  (c) The formula written out with variable names
  (d) Substitution of values into the formula
  (e) EVERY intermediate arithmetic step shown (e.g. compute numerator, compute denominator, compute each term separately)
  (f) The final numeric answer with units/percentage
  (g) Interpretation of what the answer means in practice
  Do NOT skip steps or jump from substitution to final answer. Show ALL intermediate calculations.
- Do NOT duplicate formulas — each must be unique and cover a different concept within the topic area
- Order formulas logically (foundational concepts first, then build complexity)
- Use ONLY the latest ${year} CFA curriculum formulas. Do NOT use outdated or deprecated formula versions. If the curriculum document is provided, match its exact formulations.

Return a JSON object:
{
  "formulas": [
    {
      "name": "string",
      "formula": "string",
      "variables": "string",
      "interpretation": "string",
      "whenToUse": "string",
      "watchOut": "string",
      "calculatorCue": "string or null",
      "losTag": "string",
      "highYield": boolean,
      "order": number,
      "topicName": "string (the exact topic name from the list above that this formula belongs to, or null if no match)",
      "workedExample": {
        "given": "string (realistic scenario context + all given values, e.g. 'An analyst is evaluating Bond X. Face value = $1,000, coupon rate = 5%, market yield = 6%, maturity = 10 years.')",
        "formula": "string (the formula with variable names shown)",
        "steps": ["string (Step 1: Identify what we need to find — e.g. the present value of the bond)", "string (Step 2: Write out the formula with substituted values)", "string (Step 3: Calculate the first component — e.g. PV of coupons = 50 × [1 - (1.06)^{-10}] / 0.06 = 50 × 7.3601 = 368.00)", "string (Step 4: Calculate the second component — e.g. PV of face value = 1000 / (1.06)^{10} = 1000 / 1.7908 = 558.39)", "string (Step 5: Sum all components — 368.00 + 558.39 = 926.39)"],
        "answer": "string (final answer with units, e.g. 'The bond price is $926.39')",
        "interpretation": "string (what the answer means, e.g. 'The bond trades at a discount because the coupon rate (5%) is below the market yield (6%).')"
      }
    }
  ]
}

Generate ${isComprehensive ? `at least ${count}` : `exactly ${count}`} formula cards. Return ONLY valid JSON.`;

			sendEvent('progress', { step: 'generating', message: `Generating ${count} formulas via AI...` });

			const maxTokens = Math.min(16384, Math.max(4096, count * 700));
			const systemMsg = { role: 'system', content: `You are an expert CFA curriculum author. Return valid JSON only. Use the LATEST CFA curriculum formulas only.\n\n${LATEX_SYSTEM_RULES}` };
			const userMsg = { role: 'user', content: prompt };

			console.log('[formulas.generate-ai.preview] request', {
				courseId, volumeId, moduleId, topicId, level, year, count,
				provider: aiProvider, model: aiModel,
			});
			console.log('[formulas.generate-ai.preview] AI request start', { provider: aiProvider, model: aiModel, maxTokens });

			const aiResult = await ai.chatCompletion({
				apiKey, provider: aiProvider, model: aiModel,
				messages: [systemMsg, userMsg],
				temperature: 0.7,
				maxTokens,
				jsonMode: true,
				timeout: 180_000,
			});

			// One normalized accessor: the shared helper returns `{ text, content, model, provider }`.
			const raw = (aiResult?.text ?? aiResult?.content ?? '') || '';
			console.log('[formulas.generate-ai.preview] raw AI response', { provider: aiProvider, model: aiModel, length: raw.length, preview: raw.slice(0, 500) });

			if (!raw.trim()) {
				cleanup();
				sendEvent('error', {
					error: 'AI_GENERATION_EMPTY',
					message: 'AI provider returned an empty response.',
					provider: aiProvider,
					model: aiModel,
				});
				res.end();
				return;
			}

			let items = [];
			try {
				const parsed = JSON.parse(raw);
				items = Array.isArray(parsed.formulas) ? parsed.formulas : (Array.isArray(parsed.items) ? parsed.items : (Array.isArray(parsed) ? parsed : []));
			} catch (parseErr) {
				console.error('[formulas.generate-ai.preview] JSON parse failed:', parseErr?.message);
				cleanup();
				sendEvent('error', {
					error: 'AI_RESPONSE_PARSE_FAILED',
					message: 'AI provider returned a response that could not be parsed as JSON.',
					provider: aiProvider,
					model: aiModel,
					rawPreview: raw.slice(0, 500),
				});
				res.end();
				return;
			}

			console.log('[formulas.generate-ai.preview] parsed formulas', { count: items.length });

			if (!items.length) {
				cleanup();
				sendEvent('error', {
					error: 'AI_GENERATION_EMPTY',
					message: 'AI provider returned a valid response but it contained no formulas.',
					provider: aiProvider,
					model: aiModel,
					rawPreview: raw.slice(0, 500),
				});
				res.end();
				return;
			}

			sendEvent('progress', { step: 'validating', message: `Validating ${items.length} formulas...` });

			// ── LaTeX validation pass: regenerate any malformed formulas ────────
			let invalid = validateFormulaItems(items);
			if (invalid.length > 0) {
				console.warn(`[formulas.generate-ai.preview] ${invalid.length}/${items.length} formula(s) failed LaTeX validation, requesting regeneration`);
				sendEvent('progress', { step: 'fixing', message: `Fixing ${invalid.length} invalid formulas...` });
				const invalidList = invalid.slice(0, 15).map(v => `- index ${v.index} ("${v.name || 'unnamed'}"): ${v.reason}`).join('\n');
				const fixPrompt = `Some formulas you returned had INVALID LaTeX and would fail to render in KaTeX. Regenerate ONLY these items with VALID, KaTeX-compileable LaTeX, returning the SAME JSON shape { "formulas": [...] } with ONLY the fixed entries (preserve the original "order" field so I can match them back):\n\n${invalidList}\n\nFor each fix, ensure:\n- Every \\frac has TWO brace groups: \\frac{...}{...}\n- All { } pairs balance\n- All \\left have matching \\right\n- Multi-char superscripts/subscripts use braces: x^{2}, R_{equity}\n- No malformed escapes inside sub/superscripts\n- No empty math delimiters\n\nReturn ONLY valid JSON containing the corrected formulas array.`;

				try {
					const fixResult = await ai.chatCompletion({
						apiKey, provider: aiProvider, model: aiModel,
						messages: [systemMsg, userMsg, { role: 'assistant', content: raw }, { role: 'user', content: fixPrompt }],
						temperature: 0.3,
						maxTokens: Math.min(8192, Math.max(2048, invalid.length * 600)),
						jsonMode: true,
						timeout: 180_000,
					});
					const fixRaw = (fixResult?.text ?? fixResult?.content ?? '') || '{}';
					const fixParsed = JSON.parse(fixRaw);
					const fixes = Array.isArray(fixParsed.formulas) ? fixParsed.formulas : (Array.isArray(fixParsed.items) ? fixParsed.items : []);
					for (let i = 0; i < fixes.length; i++) {
						const fix = fixes[i];
						const target = invalid[i];
						if (!target) break;
						let replaceIdx = target.index;
						if (typeof fix.order === 'number') {
							const byOrder = items.findIndex(it => it.order === fix.order);
							if (byOrder !== -1) replaceIdx = byOrder;
						}
						items[replaceIdx] = { ...items[replaceIdx], ...fix };
					}
					invalid = validateFormulaItems(items);
				} catch (fixErr) {
					console.warn('[formulas.generate-ai.preview] Regeneration pass failed:', fixErr?.message);
				}

				// Drop any still-invalid formulas — never return broken LaTeX
				if (invalid.length > 0) {
					const dropSet = new Set(invalid.map(v => v.index));
					items = items.filter((_, i) => !dropSet.has(i));
					console.warn(`[formulas.generate-ai.preview] Dropped ${dropSet.size} formula(s) that remained invalid after regeneration`);
				}
			}

			if (!items.length) { cleanup(); sendEvent('error', { error: 'AI returned no valid formulas (all failed LaTeX validation)' }); res.end(); return; }

			// Build topic lookup for matching AI topicName to DB topic IDs
			const topicLookup = new Map();
			for (const t of resolvedTopics) {
				topicLookup.set(t.name.toLowerCase().trim(), t.id);
			}
			const matchTopicId = (aiTopicName) => {
				if (topicId) return topicId;
				if (!aiTopicName) return null;
				const key = aiTopicName.toLowerCase().trim();
				if (topicLookup.has(key)) return topicLookup.get(key);
				for (const [name, id] of topicLookup) {
					if (key.includes(name) || name.includes(key)) return id;
				}
				return null;
			};

			// Return formulas for preview — do NOT save yet
			const previewItems = items.map((item, i) => ({
				name: String(item.name || `Formula ${i + 1}`).slice(0, 255),
				formula: autoRepairLatex(String(item.formula || '')),
				variables: autoRepairLatex(String(item.variables || '')),
				interpretation: String(item.interpretation || ''),
				whenToUse: String(item.whenToUse || ''),
				watchOut: String(item.watchOut || ''),
				calculatorCue: item.calculatorCue ? autoRepairLatex(String(item.calculatorCue)) : null,
				losTag: item.losTag || null,
				highYield: !!item.highYield,
				order: item.order || (i + 1),
				topicName: item.topicName || null,
				matchedTopicId: matchTopicId(item.topicName),
				workedExample: item.workedExample || null,
			}));

			cleanup();
			sendEvent('result', {
				generated: { items: previewItems },
				meta: { courseId, volumeId, moduleId, topicId, level, year, provider: aiProvider, model: aiModel }
			});
			res.end();
		} catch (err) {
			cleanup();
			const msg = err?.error?.message || err?.message || 'AI request failed';
			console.error('[formulas.generate-ai.preview] caught exception:', msg);
			sendEvent('error', {
				error: 'AI_GENERATION_FAILED',
				message: msg,
				provider: aiProvider,
				model: aiModel,
			});
			res.end();
		}
	});

	// ─── AI GENERATE ACCEPT (Admin only) ────────────────────────
	// Saves selected formulas from a preview
	router.post('/generate-ai/accept', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			const { generated, meta, selectedIndices } = req.body;
			if (!generated?.items || !Array.isArray(generated.items)) {
				return res.status(400).json({ error: 'Missing generated items' });
			}
			if (!Array.isArray(selectedIndices) || selectedIndices.length === 0) {
				return res.status(400).json({ error: 'No formulas selected' });
			}
			const { courseId, volumeId, moduleId, topicId, level, year } = meta || {};
			if (!courseId || !level) {
				return res.status(400).json({ error: 'Missing meta (courseId, level)' });
			}

			// Verify hierarchy references exist (prevents orphaned rows / FK errors).
			const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
			if (!course) return res.status(400).json({ error: 'Course not found' });
			if (volumeId) {
				const v = await prisma.volume.findUnique({ where: { id: volumeId }, select: { id: true } });
				if (!v) return res.status(400).json({ error: 'Volume not found' });
			}
			if (moduleId) {
				const m = await prisma.module.findUnique({ where: { id: moduleId }, select: { id: true } });
				if (!m) return res.status(400).json({ error: 'Module not found' });
			}
			if (topicId) {
				const t = await prisma.topic.findUnique({ where: { id: topicId }, select: { id: true } });
				if (!t) return res.status(400).json({ error: 'Topic not found' });
			}

			// Resolve + validate the selected items BEFORE inserting.
			const selected = selectedIndices.map(i => generated.items[i]).filter(Boolean);
			if (selected.length === 0) return res.status(400).json({ error: 'No valid formulas selected' });
			const invalid = [];
			selected.forEach((item, i) => {
				if (!String(item?.name || '').trim()) invalid.push({ index: i, reason: 'Missing name' });
				if (!String(item?.formula || '').trim()) invalid.push({ index: i, reason: 'Missing formula' });
			});
			if (invalid.length) {
				return res.status(400).json({ error: 'AI_VALIDATION_FAILED', message: 'Some formulas are missing required fields.', details: invalid });
			}

			// Insert atomically — a single interactive transaction prevents partial inserts.
			let created;
			try {
				created = await prisma.$transaction(async (tx) => {
					const rows = [];
					for (let i = 0; i < selected.length; i++) {
						const item = selected[i];
						rows.push(await tx.formula.create({
							data: {
								name: String(item.name || `Formula ${i + 1}`).slice(0, 255),
								sourceType: 'AI_GENERATED',
								formula: autoRepairLatex(String(item.formula || '')),
								variables: autoRepairLatex(String(item.variables || '')),
								interpretation: String(item.interpretation || ''),
								whenToUse: String(item.whenToUse || ''),
								watchOut: String(item.watchOut || ''),
								calculatorCue: item.calculatorCue ? autoRepairLatex(String(item.calculatorCue)) : null,
								losTag: item.losTag || null,
								workedExample: item.workedExample || undefined,
								level,
								courseId,
								volumeId: volumeId || null,
								moduleId: moduleId || null,
								topicId: item.matchedTopicId || topicId || null,
								order: item.order || (i + 1),
								highYield: !!item.highYield,
								year: year || 2026,
							},
							include: defaultInclude,
						}));
					}
					return rows;
				});
			} catch (txErr) {
				console.error('[formulas.generate-ai.accept] transaction failed (rolled back):', txErr?.message);
				return res.status(500).json({ error: 'DB_INSERT_FAILED', message: txErr?.message || 'Failed to save formulas' });
			}

			console.log('[formulas.generate-ai.accept] inserted', created.length, 'formula(s):', created.map(c => c.id));
			return res.status(201).json({ created: created.length, ids: created.map(c => c.id), formulas: created });
		} catch (err) {
			console.error('[formulas.generate-ai.accept]', err);
			return res.status(500).json({ error: 'Failed to accept formulas' });
		}
	});

	// ─── AI GENERATE (Admin only) — legacy direct-save ─────────
	// NOTE: Must be before /:id routes
	router.post('/generate-ai', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			courseId: z.string(),
			volumeId: z.string().optional().nullable(),
			moduleId: z.string().optional().nullable(),
			topicId: z.string().optional().nullable(),
			level: z.enum(['LEVEL1', 'LEVEL2', 'LEVEL3']),
			year: z.coerce.number().int().optional().default(2026),
			count: z.coerce.number().int().min(1).max(100).optional().nullable(),
			provider: z.string().optional().nullable(),
			model: z.string().optional().nullable(),
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: 'Validation failed', details: parse.error.flatten() });

		const { courseId, volumeId, moduleId, topicId, level, year } = parse.data;
		let count = parse.data.count || null;

		const { provider, model } = parse.data;
		const { provider: aiProvider2, model: aiModel2 } = await resolveAiSelection(provider, model);
		const apiKey = await ai.getAIApiKey(prisma, aiProvider2);
		if (!apiKey) return res.status(400).json({ error: `AI API key not configured for ${aiProvider2}. Set it in .env or in Admin Settings.` });

		try {
			// Resolve hierarchy names for prompt context
			const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, level: true } });
			if (!course) return res.status(400).json({ error: 'Course not found' });

			let volumeName = null, moduleName = null, topicName = null;
			let topicNames = [];
			let resolvedTopics = []; // {id, name} — used for topic matching on save

			if (volumeId) {
				const vol = await prisma.volume.findUnique({ where: { id: volumeId }, select: { name: true } });
				if (vol) volumeName = vol.name;
			}
			if (moduleId) {
				const mod = await prisma.module.findUnique({ where: { id: moduleId }, select: { name: true } });
				if (mod) moduleName = mod.name;
			}
			if (topicId) {
				const t = await prisma.topic.findUnique({ where: { id: topicId }, select: { id: true, name: true } });
				if (t) { topicName = t.name; resolvedTopics = [t]; }
				topicNames = [topicName];
			} else {
				// Auto-resolve topics within the selected hierarchy
				const topicWhere = { courseId };
				if (moduleId) topicWhere.moduleId = moduleId;
				else if (volumeId) topicWhere.module = { volumeId };
				resolvedTopics = await prisma.topic.findMany({ where: topicWhere, select: { id: true, name: true }, orderBy: { order: 'asc' }, take: 50 });
				topicNames = resolvedTopics.map(t => t.name);
			}

			// Auto-detect count: if no count provided, generate ~3 formulas per topic in the module (min 5, max 50)
			if (!count) {
				count = resolvedTopics.length > 0 ? Math.min(50, Math.max(5, resolvedTopics.length * 3)) : 10;
				console.log(`[formulas.generate-ai] Auto count = ${count} (${resolvedTopics.length} topics)`);
			}

			// Load curriculum document for richer context
			let curriculumExcerpt = '';
			const effectiveVolumeId = volumeId || null;
			if (effectiveVolumeId) {
				const currDoc = await prisma.curriculumDocument.findUnique({
					where: { courseId_volumeId: { courseId, volumeId: effectiveVolumeId } },
					select: { extractedText: true }
				});
				if (currDoc?.extractedText) {
					curriculumExcerpt = buildFormulaCurriculumExcerpt(currDoc.extractedText, topicNames, 15000);
				}
			}

			const levelLabel = level.replace('LEVEL', 'Level ');
			const hierarchyContext = [
				`Course: ${course.name}`,
				`CFA Level: ${levelLabel}`,
				volumeName ? `Volume: ${volumeName}` : null,
				moduleName ? `Learning Module: ${moduleName}` : null,
				topicName ? `Topic: ${topicName}` : (topicNames.length > 0 ? `Topics: ${topicNames.join(', ')}` : null),
			].filter(Boolean).join('\n');

			const curriculumSection = curriculumExcerpt
				? `\n\nCURRICULUM REFERENCE MATERIAL (THIS IS YOUR PRIMARY SOURCE — formulas MUST be grounded in this document):\n---\n${curriculumExcerpt}\n---\n`
				: '';

			const prompt = `You are a senior CFA curriculum expert and formula book author at Milven Finance School. Generate ${count} professional, exam-quality formula cards in JSON format.

Each formula card is used in a premium CFA Formula Book. Every field must be populated with accurate, useful content. Draw from actual CFA curriculum material, financial theory, and exam patterns.

${hierarchyContext}
Year: ${year}
${curriculumSection}
IMPORTANT RULES:
${curriculumExcerpt ? `- CRITICAL: A curriculum document has been provided. You MUST extract formulas EXACTLY as they appear in the document — preserve all notation, subscripts, superscripts, Greek letters, and variable names. Do NOT rewrite or simplify formulas from the document.
- The "losTag" MUST be the EXACT Learning Outcome Statement from the document (starts with verbs like "describe", "explain", "calculate").
- Page references in the document appear as [PAGE N] markers — use these for accurate "losTag" references.
` : ''}- Each formula must be a REAL, commonly tested formula for this topic area in the CFA curriculum
- The "formula" field must be the exact mathematical equation using VALID LaTeX notation:
  * Subscripts: P_{0}, r_{d}, w_{equity}, CF_{t}
  * Superscripts: (1+r)^{n}, x^{2}, e^{-rT}
  * Fractions: \frac{P_1 - P_0 + D_1}{P_0}
  * Greek letters: \sigma, \beta, \alpha, \mu, \rho, \delta, \lambda, \pi, \theta, \epsilon, \tau
  * Roots: \sqrt{x}
  * Multiply: \cdot
  * Inline formulas: wrap in \( ... \)
  * Block formulas: wrap in \[ ... \]
  * Example: \( WACC = w_{d} \cdot r_{d} \cdot (1 - t) + w_{e} \cdot r_{e} \)
  * Example: \( PV = \frac{CF_1}{(1+r)^{1}} + \frac{CF_2}{(1+r)^{2}} \)
  * Example: \( \sigma_{p} = \sqrt{w_1^{2} \sigma_1^{2} + w_2^{2} \sigma_2^{2} + 2 w_1 w_2 \rho_{12} \sigma_1 \sigma_2} \)
  * ALL LaTeX must be render-ready for KaTeX/MathJax with balanced braces
- "variables" must define EVERY symbol in the formula clearly. Format: one per line "symbol: description". CRITICAL: descriptions MUST have SPACES between every word (WRONG: expectedreturnofasseti, CORRECT: expected return of asset i). Never merge words.
- "interpretation" must explain what the formula measures or means in plain English
- "whenToUse" must describe the specific exam scenario where this formula applies
- "watchOut" must highlight a common mistake or trap that students fall into
- "calculatorCue" MUST be plain readable English with SPACES between every word (WRONG: Calculateexpectedmarketreturnandβ, CORRECT: Calculate expected market return and beta). Greek letters may use Unicode (β, σ).
- "losTag" should reference the specific CFA Learning Outcome Statement (e.g. "Calculate and interpret holding period return")
- "highYield" should be true if this formula is very frequently tested on CFA exams
- "workedExample" must be a JSON object with a FULL, COMPLETE worked example from START to END — not just substitutions. It must walk through EVERY calculation step as if teaching a student who has never seen the formula before.
  CRITICAL: The worked example must include:
  (a) A realistic scenario with context (e.g. "An analyst is evaluating Company XYZ...")
  (b) All given values clearly stated
  (c) The formula written out with variable names
  (d) Substitution of values into the formula
  (e) EVERY intermediate arithmetic step shown (e.g. compute numerator, compute denominator, compute each term separately)
  (f) The final numeric answer with units/percentage
  (g) Interpretation of what the answer means in practice
  Do NOT skip steps or jump from substitution to final answer. Show ALL intermediate calculations.
- Do NOT duplicate formulas — each must be unique and cover a different concept within the topic area
- Order formulas logically (foundational concepts first, then build complexity)

Return a JSON object:
{
  "formulas": [
    {
      "name": "string (descriptive name, e.g. 'Holding Period Return')",
      "formula": "string (exact equation)",
      "variables": "string (define every symbol)",
      "interpretation": "string (plain English meaning)",
      "whenToUse": "string (exam context)",
      "watchOut": "string (common trap)",
      "calculatorCue": "string or null",
      "losTag": "string (CFA LOS reference)",
      "highYield": boolean,
      "order": number (starting from 1),
      "topicName": "string (the exact topic name from the list above that this formula belongs to, or null if no match)",
      "workedExample": {
        "given": "string (realistic scenario context + all given values)",
        "formula": "string (the formula with variable names shown)",
        "steps": ["string (Step 1: ...)", "string (Step 2: ...)", "string (Step 3: ...)"],
        "answer": "string (final answer with units)",
        "interpretation": "string (what the answer means in context)"
      }
    }
  ]
}

Generate exactly ${count} formula cards. Return ONLY valid JSON.`;

			const aiResult2 = await ai.chatCompletion({
				apiKey, provider: aiProvider2, model: aiModel2,
				messages: [
					{ role: 'system', content: `You are an expert CFA curriculum author. Always return valid JSON only.\n\n${LATEX_SYSTEM_RULES}` },
					{ role: 'user', content: prompt }
				],
				temperature: 0.7,
				jsonMode: true,
			});

			const raw = (aiResult2?.text ?? aiResult2?.content ?? '') || '{}';
			let items = [];
			try {
				const parsed = JSON.parse(raw);
				items = Array.isArray(parsed.formulas) ? parsed.formulas : (Array.isArray(parsed.items) ? parsed.items : (Array.isArray(parsed) ? parsed : []));
			} catch {
				return res.status(502).json({ error: 'AI returned invalid JSON' });
			}

			if (!items.length) return res.status(502).json({ error: 'AI returned no formulas' });

			// Build a topic name -> id lookup for fuzzy matching AI-returned topicName
			const topicLookup = new Map();
			for (const t of resolvedTopics) {
				topicLookup.set(t.name.toLowerCase().trim(), t.id);
			}
			const matchTopicId = (aiTopicName) => {
				if (topicId) return topicId; // explicit topic always wins
				if (!aiTopicName) return null;
				const key = aiTopicName.toLowerCase().trim();
				if (topicLookup.has(key)) return topicLookup.get(key);
				// Partial match: find first topic whose name is contained in AI's topicName or vice versa
				for (const [name, id] of topicLookup) {
					if (key.includes(name) || name.includes(key)) return id;
				}
				return null;
			};

			// Save each formula to the database
			const created = [];
			for (let i = 0; i < items.length; i++) {
				const item = items[i];
				try {
					const matchedTopicId = matchTopicId(item.topicName);
					const formula = await prisma.formula.create({
						data: {
							name: String(item.name || `Formula ${i + 1}`).slice(0, 255),
							sourceType: 'AI_GENERATED',
							formula: autoRepairLatex(String(item.formula || '')),
							variables: autoRepairLatex(String(item.variables || '')),
							interpretation: String(item.interpretation || ''),
							whenToUse: String(item.whenToUse || ''),
							watchOut: String(item.watchOut || ''),
							calculatorCue: item.calculatorCue ? autoRepairLatex(String(item.calculatorCue)) : null,
							losTag: item.losTag || null,
							workedExample: item.workedExample || undefined,
							level,
							courseId,
							volumeId: volumeId || null,
							moduleId: moduleId || null,
							topicId: matchedTopicId,
							order: item.order || (i + 1),
							highYield: !!item.highYield,
							year,
						},
						include: defaultInclude,
					});
					created.push(formula);
				} catch (saveErr) {
					console.error(`[formulas.generate-ai] Failed to save formula ${i}:`, saveErr?.message);
				}
			}

			return res.status(201).json({ created: created.length, formulas: created });
		} catch (err) {
			const msg = err?.error?.message || err?.message || 'OpenAI request failed';
			console.error('[formulas.generate-ai]', msg);
			return res.status(502).json({ error: msg });
		}
	});

	// ─── CREATE (Admin only) ───────────────────────────────────
	router.post('/', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			const data = { ...formulaSchema.parse(req.body), sourceType: 'MANUAL' };
			const formula = await prisma.formula.create({
				data,
				include: defaultInclude,
			});
			return res.status(201).json({ formula });
		} catch (err) {
			if (err?.name === 'ZodError') {
				return res.status(400).json({ error: 'Validation failed', details: err.errors });
			}
			console.error('[formulas.create]', err);
			return res.status(500).json({ error: 'Failed to create formula' });
		}
	});

	// ─── GET ONE ───────────────────────────────────────────────
	router.get('/:id', optionalAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const formula = await prisma.formula.findUnique({
				where: { id: req.params.id },
				include: defaultInclude,
			});
			if (!formula) return res.status(404).json({ error: 'Formula not found' });
			return res.json({ formula });
		} catch (err) {
			console.error('[formulas.get]', err);
			return res.status(500).json({ error: 'Failed to fetch formula' });
		}
	});

	// ─── UPDATE (Admin only) ───────────────────────────────────
	router.put('/:id', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			const data = formulaSchema.partial().parse(req.body);
			const formula = await prisma.formula.update({
				where: { id: req.params.id },
				data,
				include: defaultInclude,
			});
			return res.json({ formula });
		} catch (err) {
			if (err?.name === 'ZodError') {
				return res.status(400).json({ error: 'Validation failed', details: err.errors });
			}
			if (err?.code === 'P2025') {
				return res.status(404).json({ error: 'Formula not found' });
			}
			console.error('[formulas.update]', err);
			return res.status(500).json({ error: 'Failed to update formula' });
		}
	});

	// ─── DELETE (Admin only) ───────────────────────────────────
	router.delete('/:id', requireAuth(), blockDuringActiveSecureExam(prisma), requireRole('ADMIN'), async (req, res) => {
		try {
			await prisma.formula.delete({ where: { id: req.params.id } });
			return res.json({ success: true });
		} catch (err) {
			if (err?.code === 'P2025') {
				return res.status(404).json({ error: 'Formula not found' });
			}
			console.error('[formulas.delete]', err);
			return res.status(500).json({ error: 'Failed to delete formula' });
		}
	});

	return router;
}
