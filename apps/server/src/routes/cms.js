import { Router } from 'express';
import Stripe from 'stripe';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { z } from 'zod';
import * as XLSX from 'xlsx';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { LATEX_SYSTEM_RULES, LATEX_PROMPT_SECTION, autoRepairLatex } from '../lib/openai.js';
import { getAIApiKey, getActiveProvider, getActiveModel, getDefaultModel, chatCompletion } from '../lib/aiProvider.js';
import { sanitizeDbData } from '../lib/dbText.js';
import { resolveCurriculumDocumentPath, removeCurriculumDocumentFile, saveCurriculumDocumentBuffer, safeCurriculumFilename } from '../lib/curriculumDocuments.js';
import { persistLegacyGeneratedItem } from '../lib/questions/questionPersistence.js';
import { auditQuestionFormulas } from '../lib/questions/formulaAudit.js';
import { normalizeOptionRationale, normalizeOptionText } from '../lib/questions/optionText.js';
import { applyOptionTextRepairs, scanOptionTextRepairs } from '../lib/questions/optionRepair.js';
import { applyDifficultyRepairs, scanDifficultyRepairs } from '../lib/questions/difficultyRepair.js';
import {
	DIFFICULTY_LEVELS,
	DIFFICULTY_RUBRICS,
	normalizeDifficultyValue,
	buildTargetPlan,
	buildDifficultyMandatoryBlock,
	buildDifficultyAuditorPrompt,
	buildDifficultyRepairPrompt,
	enforceDifficulty,
} from '../lib/questionDifficulty.js';

// ── Compact generated HTML ───────────────────────────────────────────────────
// Removes blank paragraphs, <p>&nbsp;</p>, and stacked <br> tags the AI may emit
// between blocks/exhibits so previews do not render large vertical gaps.
function compactGeneratedHtml(text) {
	if (!text || typeof text !== 'string') return text;
	return text
		.replace(/<p[^>]*>\s*(?:&nbsp;|<br\s*\/?>)\s*<\/p>/gi, '')
		.replace(/<p[^>]*>\s*<\/p>/gi, '')
		.replace(/(<br\s*\/?>\s*){3,}/gi, '<br/>')
		.replace(/\n{2,}/g, '\n')
		.trim();
}

// ── Clean AI-generated question HTML ──────────────────────────────────────────
// Collapses stacked <br>, strips empty paragraphs and trailing breaks so stored
// question previews never show the large vertical gaps the AI emits. Applied both
// at preview time and before persisting to the database.
function cleanQuestionHtml(html) {
	if (!html) return html;
	let out = html;
	// Collapse any run of 3+ stacked <br> into a single one; runs of 1-2 are left as-is
	out = out.replace(/(<br\s*\/?>\s*){3,}/gi, '<br>');
	// Collapse a run of 3+ <br> that sits between a closing and opening block (block padding already provides the break)
	out = out.replace(/<\/(p|div|h[1-6]|li)><br(?:\s*<br\s*\/?>\s*){2,}/gi, '</$1>');
	// Collapse <br> runs of 3+ immediately preceding an exhibit/table down to a single break
	out = out.replace(/(?:<br\s*\/?>\s*){3,}<table/gi, '<br><table');
	// Remove empty paragraphs
	out = out.replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, '');
	// Remove trailing breaks
	out = out.replace(/(<br\s*\/?>|<br\s*\/?>\s*)+$/gi, '');
	return out.replace(/\n{3,}/g, '\n').trim();
}

// Clean every HTML-bearing field of a question object (and its options) in place.
function cleanQuestionFields(q) {
	if (!q || typeof q !== 'object') return q;
	const fieldNames = ['stem', 'vignetteText', 'keyFormulas', 'workedSolution', 'explanation', 'conclusion', 'questionGuidelines', 'output', 'correctAnswerExplanation', 'incorrectOptionsExplanation', 'commonMistake', 'conceptsTested', 'sourceConcept', 'caseStudyTitle'];
	for (const f of fieldNames) {
		if (typeof q[f] === 'string' && q[f]) q[f] = cleanQuestionHtml(q[f]);
	}
	if (Array.isArray(q.options)) {
		q.options = q.options.map(o => (o && typeof o === 'object' ? { ...o, text: cleanQuestionHtml(o.text) } : o));
	}
	return q;
}

// ── Robust option normalization ─────────────────────────────────────────────
// Handles options as an array of objects ({text,isCorrect}), an array of plain
// strings (["A","B","C"]), or a string-keyed object ({A: "...", B: "...", C: "..."}).
// Always returns an array of { text, isCorrect }.
function normalizeOptions(raw) {
	let list = [];
	const strip = (o) => {
		if (typeof o === 'string') return { text: o, isCorrect: false };
		if (o && typeof o === 'object') return {
			text: o.text || o.label || o.answer || o.content || o.value || o.statement || o.optionText || '',
			isCorrect: o.isCorrect === true || o.correct === true || o.is_correct === true || o.isAnswer === true || o.is_answer === true
		};
		return null;
	};
	if (Array.isArray(raw)) {
		list = raw.map(strip).filter(Boolean);
	} else if (raw && typeof raw === 'object') {
		for (const [key, val] of Object.entries(raw)) {
			const isCorrect = /^(correct|answer|right|isCorrect)$/i.test(key) || (val && typeof val === 'object' && (val.isCorrect === true || val.correct === true));
			if (typeof val === 'string') { if (val.trim()) list.push({ text: val, isCorrect }); }
			else if (val && typeof val === 'object') { const n = strip(val); if (n && n.text.trim()) { n.isCorrect = n.isCorrect || isCorrect; list.push(n); } }
		}
	}
	// ignore options that are really just labels of the correct answer
	return list.filter(o => o && o.text && typeof o.text === 'string' && o.text.trim());
}

// Normalize a VIGNETTE_MCQ item: pick the sub-question array, fix each sub-question's
// stem + options, drop unusable sub-questions. Returns true if the item is savable.
function normalizeVignetteSubQuestions(item) {
	if (!item || typeof item !== 'object') return false;
	const subqs = [item.questions, item.sub_questions, item.subQuestions, item.items]
		.find(Array.isArray) || [];
	item.questions = subqs.map(sq => {
		if (!sq || typeof sq !== 'object') return null;
		const stem = (sq.stem || sq.question || sq.text || sq.question_text || sq.questionText || sq.prompt || '').trim();
		const opts = normalizeOptions(sq.options || sq.choices || sq.answers || sq.choices_options || sq.answer_options);
		if (stem.length < 5 || opts.filter(o => o.text.trim()).length < 2) return null;
		return { ...sq, stem, options: opts, sub_questions: undefined, subQuestions: undefined, items: undefined };
	}).filter(Boolean);
	return !!((item.vignetteText || item.vignette || '').trim()) && item.questions.length > 0;
}

// Map a course level (e.g. "LEVEL2", "Level 2", "III") to CFA Roman numeral ("I"|"II"|"III").
function cfaLevelRoman(level) {
	const lv = String(level || 'LEVEL1').toUpperCase();
	if (/III|3/.test(lv)) return 'III';
	if (/II|2/.test(lv)) return 'II';
	return 'I';
}

// ── Volume-specific vignette MCQ prompt builder ──────────────────────────────
// Returns { roles, exhibits, questionDesign, distractors } tailored to the volume.
function getVolumeVignettePrompt(volumeName, levelRoman = 'II') {
	const vn = (volumeName || '').toLowerCase();

	// Volume 1: Ethics, Quantitative Methods, and Economics
	if (/volume\s*1|ethics.*quantitative|quantitative.*economics/i.test(vn) || /ethics/i.test(vn) || /quantitative/i.test(vn)) {
		
		return {
			roles: 'a professional analyst or portfolio manager applying quantitative or economic analysis in a realistic investment setting',
			exhibits: `Include at least one of the following exhibits where appropriate:
- Regression output (coefficients, t-statistics, R-squared, adjusted R-squared, standard errors, p-values, F-statistic)
- Correlation/covariance matrices
- Time-series model output (AR, MA, ARCH/GARCH diagnostics)
- Machine-learning model comparison or model-risk notes
- Currency parity data (spot rates, forward rates, interest differentials)
- Inflation, interest rate, or macroeconomic forecasts
- Analyst statements requiring evaluation for correctness
- Ethical scenarios involving performance presentation, model disclosure, suitability, confidentiality, or reasonable basis`,
			questionDesign: `Question design requirements:
- One question MUST require a calculation from an exhibit (e.g. computing a predicted value from regression, testing significance, or currency arbitrage)
- One question MUST test interpretation of statistical or economic results (e.g. significance of a coefficient, model validity, economic forecast implication)
- One question MUST test whether a specific statement or action is correct or incorrect (e.g. analyst statement evaluation, model assumption check)
- One question may test ethics, model limitations, market expectations, currency parity, or policy interpretation`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Treating correlation as causation
- Ignoring non-stationarity or serial correlation
- Using sample R-squared instead of adjusted R-squared
- Confusing one-tailed and two-tailed tests
- Misinterpreting p-values or critical values
- Using the wrong bid/ask side in currency calculations
- Confusing uncovered interest parity, covered interest parity, purchasing power parity, and the international Fisher effect
- Failing to distinguish fact from opinion in investment communications
- Misapplying the duties under the Standards of Professional Conduct`
		};
	}

	// Volume 2: Financial Statement Analysis
	if (/volume\s*2|financial\s*statement/i.test(vn)) {
		
		return {
			roles: 'an equity analyst, credit analyst, or portfolio manager reviewing financial statements, forecasts, or accounting policy choices',
			exhibits: `Include at least one exhibit with:
- Financial statement extracts (income statement, balance sheet, cash flow statement)
- Accounting assumptions or policy notes
- Reconciliation data (e.g. pension, lease, investment adjustments)
- Segment or geographic data
- Ratio computations or comparative financial data
Acceptable themes: pension accounting, multinational operations and translation, intercorporate investments, business combinations, revenue recognition, quality of earnings, cash flow classification, inventory and long-lived assets, financial statement adjustments for valuation`,
			questionDesign: `Question design requirements:
- At least TWO questions MUST require calculations (e.g. adjusting ratios, computing pension cost components, translating financial statements, consolidation entries)
- At least one question MUST test IFRS vs US GAAP treatment or accounting classification differences
- At least one question MUST test analytical interpretation — impact on ratios, earnings quality, leverage, cash flow, or comparability`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Using actual return on plan assets instead of interest income/expected return
- Confusing OCI and profit/loss treatment
- Using current rate method instead of temporal method (or vice versa)
- Failing to eliminate intercompany transactions in consolidation
- Confusing fair value method and equity method
- Classifying cash flows incorrectly (operating vs investing vs financing)
- Calculating ratios before making necessary adjustments
- Misidentifying the remeasurement vs translation approach`
		};
	}

	// Volume 3: Corporate Issuers
	if (/volume\s*3|corporate\s*issuer/i.test(vn)) {
		
		return {
			roles: 'a CFO, corporate finance consultant, board committee member, or analyst evaluating capital structure, payout policy, corporate governance, project financing, capital budgeting, cost of capital, ESG risk, or restructuring',
			exhibits: `Include at least one exhibit with:
- Capital structure assumptions (debt/equity weights, costs, tax rates)
- Debt terms and covenant details
- Project cash flows and NPV/IRR data
- Dividend history, repurchase data, or payout assumptions
- Governance observations, board composition, or ESG metrics
- Marginal cost of capital schedule`,
			questionDesign: `Question design requirements:
- One question MUST calculate cost of equity, WACC, residual dividend, value impact, project NPV, or share repurchase effect
- One question MUST test a capital structure or payout interpretation (e.g. optimal structure, MM propositions, signalling)
- One question MUST test governance, stakeholder, ESG, or agency-risk implications
- One question MUST require selecting the best recommendation based on the data`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Using book-value weights instead of market-value weights for WACC
- Ignoring tax shields on debt
- Assuming EPS accretion equals value creation
- Confusing residual dividend policy with stable dividend policy
- Ignoring flotation costs or marginal cost of capital
- Treating governance compliance as value creation without considering substance
- Confusing static tradeoff theory with pecking order theory`
		};
	}

	// Volume 4: Equity Valuation
	if (/volume\s*4|equity\s*valuation/i.test(vn)) {
		
		return {
			roles: 'an equity analyst valuing a listed company, private company, industry peer group, or cross-border equity',
			exhibits: `Include at least one exhibit with:
- Forecast financials (revenue, EBITDA, net income, free cash flow projections)
- Peer company multiples (P/E, EV/EBITDA, P/B, P/S)
- Required return inputs (CAPM, build-up, bond yield plus risk premium)
- Dividend/FCFE/FCFF assumptions and discount rates
- Residual income model data
- Industry or sector data for relative valuation`,
			questionDesign: `Question design requirements:
- At least TWO questions MUST involve valuation calculations (e.g. DDM, FCFE, FCFF, residual income, justified multiple)
- One question MUST test model selection: DDM vs FCFE vs FCFF vs residual income vs market multiples vs asset-based vs private-company valuation
- One question MUST test interpretation of valuation assumptions, sensitivity, control premium, marketability discount, or country risk
- One question should ask for the conclusion most supported by the data`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Using FCFF discount rate (WACC) for FCFE model (or vice versa)
- Using trailing instead of forward multiples
- Double-counting debt in enterprise-to-equity conversion
- Confusing enterprise value and equity value
- Ignoring non-operating assets or excess cash
- Using book value when market value is required
- Applying a justified multiple with the wrong growth or payout variable
- Mixing up one-stage and multi-stage model terminal values`
		};

	}

	// Volume 5: Fixed Income and Derivatives
	if (/volume\s*5|fixed\s*income|derivatives/i.test(vn)) {
		
		return {
			roles: 'a credit analyst, bond portfolio manager, derivatives strategist, risk manager, or trader',
			exhibits: `Include exhibits with:
- Yield curves (par, spot, forward rates)
- Bond prices, coupon data, and call/put features
- Credit spread data, CDS assumptions, transition matrices
- Duration/convexity scenarios
- Forward/futures prices and cost-of-carry data
- Options data (Greeks, payoff tables, binomial trees)
- Swap terms, notional amounts, and valuation dates
- Hedging details and strategy descriptions`,
			questionDesign: `Question design requirements:
- At least TWO questions MUST require calculations
- One fixed income question should test valuation, yield spread, duration, convexity, credit risk, or embedded options
- One derivatives question should test no-arbitrage pricing, valuation, hedging, payoff, swap valuation, or option strategy
- One question MUST test interpretation of a risk-management recommendation`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Using par value instead of market price in duration calculations
- Ignoring convexity adjustment for large yield changes
- Confusing effective duration and modified duration
- Using yield spread where OAS is required (or vice versa)
- Confusing price and value of a forward contract
- Using the wrong sign for a long/short derivative position
- Applying European option rules to American options without checking early exercise logic
- Confusing receive-fixed and pay-fixed swap positions
- Misapplying put-call parity`
		};
	}

	// Volume 6: Alternative Investments and Portfolio Management
	if (/volume\s*6|alternative|portfolio\s*management/i.test(vn)) {
		
		return {
			roles: 'a portfolio manager, allocator, investment committee member, fund-of-funds analyst, REIT analyst, private markets analyst, or risk consultant',
			exhibits: `Include exhibits with:
- Real estate data (NOI, cap rates, FFO, AFFO, NAV)
- Private equity fund data (IRR, TVPI, DPI, vintage year, J-curve)
- Hedge fund strategies, returns, and risk metrics
- Commodity futures data (roll yield, spot, forward curves, backwardation/contango)
- ETF tracking data and fund structure
- Factor model output (exposures, factor returns, residuals)
- Active risk, information ratio, Sharpe ratio data
- Portfolio construction constraints and IPS extracts
- Performance evaluation and attribution data`,
			questionDesign: `Question design requirements:
- At least one question MUST require a real estate, private markets, hedge fund, commodity, or portfolio calculation
- At least one question MUST test portfolio interpretation — active risk, information ratio, factor exposure, rebalancing, liquidity, or benchmark fit
- At least one question MUST test suitability or allocation judgment
- One question should require selecting the recommendation most consistent with the client's objective or risk constraint`,
			distractors: `Use realistic distractors based on common CFA Level ${levelRoman} mistakes:
- Confusing FFO and AFFO in REIT valuation
- Using accounting book value instead of NAV
- Confusing backwardation and contango in commodity markets
- Assuming higher return always improves suitability without considering risk
- Using total risk instead of active risk for active management evaluation
- Confusing factor exposure with alpha
- Ignoring liquidity constraints in private assets
- Misinterpreting the J-curve effect in private equity
- Confusing gross and net IRR`
		};
	}

	
	// Default fallback — generic professional exam quality
	return {
		roles: 'a financial professional such as a portfolio manager, equity analyst, credit analyst, CFO, wealth manager, consultant, trader, or risk manager',
		exhibits: `Include realistic exhibits where appropriate:
- Financial statements, valuation tables, or ratio computations
- Regression output, yield curves, or market data
- Client constraints, analyst notes, or assumptions
- Any relevant quantitative data in proper HTML table format`,
		questionDesign: `Question design requirements:
- At least two questions should require calculations whenever appropriate
- At least one question should test interpretation of assumptions, recommendations, or professional judgement
- Questions must assess application, analysis, valuation, judgement, and interpretation — not simple recall`,
		distractors: `Distractors should represent common CFA calculation and conceptual mistakes — plausible but clearly wrong upon careful analysis`
	};
}

// ── Difficulty compliance (CFA question generation) ───────────────────────
// The admin-selected difficulty MUST control the generated question content,
// not merely its metadata label.

export function cmsRouter(prisma, deps = {}) {
	const router = Router();

	// Remove PostgreSQL-incompatible U+0000 characters from all question write payloads.
	router.use((req, _res, next) => {
		if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.path.startsWith('/questions')) {
			req.body = sanitizeDbData(req.body, {
				operation: `cms.${req.method.toLowerCase()} ${req.path}`,
				batchId: req.headers['x-request-id'] || req.headers['x-batch-id'] || null
			});
		}
		next();
	});

	// Injectable AI dependency (defaults preserve production behaviour; tests can override).
	const ai = {
		chatCompletion: deps.chatCompletion || chatCompletion,
		getAIApiKey: deps.getAIApiKey || getAIApiKey,
		getActiveProvider: deps.getActiveProvider || getActiveProvider,
		getActiveModel: deps.getActiveModel || getActiveModel,
		getDefaultModel: deps.getDefaultModel || getDefaultModel,
	};

  // Natural sort comparison - handles "Volume 1", "Volume 10" correctly
  function naturalCompare(a, b) {
    const ax = [], bx = [];
    (a || '').replace(/(\d+)|(\D+)/g, (_, $1, $2) => { ax.push([$1 || Infinity, $2 || '']); });
    (b || '').replace(/(\d+)|(\D+)/g, (_, $1, $2) => { bx.push([$1 || Infinity, $2 || '']); });
    while (ax.length && bx.length) {
      const an = ax.shift();
      const bn = bx.shift();
      const nn = (parseInt(an[0], 10) || 0) - (parseInt(bn[0], 10) || 0) || an[1].localeCompare(bn[1]);
      if (nn) return nn;
    }
    return ax.length - bx.length;
  }

  // Sort volumes by natural order (handles "Volume 1", "Volume 2", "Volume 10" correctly)
  function sortVolumes(volumes) {
    return volumes.slice().sort((a, b) => naturalCompare(a.name, b.name));
  }

  // Local Stripe helper (mirrors billing.ensureStripeProductAndPrice)
  const stripeKey = process.env.STRIPE_SECRET_KEY || '';
  const stripe = stripeKey ? new Stripe(stripeKey, { apiVersion: '2023-10-16' }) : null;

  async function getDefaultVolumeIdForCourse(courseId) {
    if (!courseId) return null;
    const existingLink = await prisma.courseVolume.findFirst({
      where: { courseId: String(courseId) },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      select: { volumeId: true }
    });
    if (existingLink?.volumeId) return existingLink.volumeId;

    const createdVolume = await prisma.volume.create({
      data: { name: 'Volume 1' },
      select: { id: true }
    });
    await prisma.courseVolume.create({
      data: { courseId: String(courseId), volumeId: createdVolume.id, order: 1 }
    });
    return createdVolume.id;
  }

  async function getOrCreateUnassignedModuleForCourse(courseId) {
    if (!courseId) return null;
    const course = await prisma.course.findUnique({ where: { id: String(courseId) }, select: { id: true, level: true } });
    if (!course) return null;
    const volumeId = await getDefaultVolumeIdForCourse(course.id);
    if (!volumeId) return null;
    const existing = await prisma.module.findFirst({
      where: { volumeId, courseId: course.id, name: 'Unassigned' },
      select: { id: true }
    });
    if (existing?.id) return existing.id;
    const max = await prisma.module.findFirst({
      where: { volumeId, courseId: course.id },
      orderBy: [{ order: 'desc' }, { createdAt: 'desc' }],
      select: { order: true }
    });
    const created = await prisma.module.create({
      data: {
        name: 'Unassigned',
        level: course.level,
        courseId: course.id,
        volumeId,
        order: (max?.order ?? 0) + 1
      },
      select: { id: true }
    });
    return created.id;
  }

  async function deriveQuestionPathIdsFromTopic(topicId) {
    if (!topicId) return { courseId: null, volumeId: null, moduleId: null, level: null };
    const topic = await prisma.topic.findUnique({
      where: { id: String(topicId) },
      select: {
        moduleId: true,
        level: true,
        module: {
          select: {
            courseId: true,
            volumeId: true,
            course: {
              select: {
                level: true
              }
            }
          }
        }
      }
    });
    const moduleId = topic?.moduleId ?? null;
    const volumeId = topic?.module?.volumeId ?? null;
    const courseId = topic?.module?.courseId ?? null;
    const level = topic?.level ?? topic?.module?.course?.level ?? null;
    return { courseId, volumeId, moduleId, level };
  }

  async function assertVolumeLinkedToCourse({ courseId, volumeId }) {
    if (!courseId || !volumeId) return false;
    const link = await prisma.courseVolume.findUnique({
      where: { courseId_volumeId: { courseId: String(courseId), volumeId: String(volumeId) } },
      select: { courseId: true }
    }).catch(() => null);
    return !!link;
  }

  async function ensureStripeProductAndPriceLocal(p) {
    if (!stripe) return p;
    let sp = p.stripeProductId ? await stripe.products.retrieve(p.stripeProductId).catch(() => null) : null;
    if (!sp) {
      sp = await stripe.products.create({ name: p.name, active: p.active, description: p.description || undefined });
    } else {
      await stripe.products.update(sp.id, { name: p.name, active: p.active, description: p.description ?? undefined });
    }
    // Prices are immutable for amount/interval
    let needNewPrice = !p.stripePriceId;
    if (p.stripePriceId) {
      try {
        const existing = await stripe.prices.retrieve(p.stripePriceId);
        const recurring = (p.interval === 'MONTHLY' || p.interval === 'YEARLY');
        const intervalOk = recurring ? (existing.recurring && ((p.interval === 'MONTHLY' && existing.recurring.interval === 'month') || (p.interval === 'YEARLY' && existing.recurring.interval === 'year'))) : !existing.recurring;
        const amountOk = existing.unit_amount === p.priceCents;
        const activeOk = existing.active;
        if (!(intervalOk && amountOk && activeOk)) {
          needNewPrice = true;
          await stripe.prices.update(existing.id, { active: false });
        }
      } catch {
        needNewPrice = true;
      }
    }
    let priceId = p.stripePriceId || null;
    if (needNewPrice) {
      const base = { product: sp.id, unit_amount: p.priceCents, currency: 'usd', nickname: p.name };
      const created = await stripe.prices.create({
        ...base,
        ...(p.interval === 'ONE_TIME' ? {} : (p.interval === 'MONTHLY' ? { recurring: { interval: 'month' } } : { recurring: { interval: 'year' } }))
      });
      priceId = created.id;
    }
    if (sp.id !== p.stripeProductId || priceId !== p.stripePriceId) {
      const updated = await prisma.product.update({ where: { id: p.id }, data: { stripeProductId: sp.id, stripePriceId: priceId } });
      return updated;
    }
    return p;
  }
  /**
   * Helper: resolve the page number at a given character offset in the full text
   * by scanning backwards for the nearest [PAGE N] marker.
   */
  function getPageAtOffset(fullText, offset) {
    const before = fullText.substring(0, offset);
    const matches = [...before.matchAll(/\[PAGE (\d+)\]/g)];
    if (matches.length > 0) return parseInt(matches[matches.length - 1][1], 10);
    return null;
  }

  /**
   * LOS detection patterns — CFA Learning Outcome Statements typically start
   * with action verbs like "describe", "explain", "calculate", "compare", etc.
   */
  const LOS_VERBS = [
    'describe', 'explain', 'calculate', 'compare', 'contrast', 'evaluate',
    'discuss', 'distinguish', 'interpret', 'identify', 'define', 'determine',
    'demonstrate', 'formulate', 'recommend', 'justify', 'analyze', 'assess',
    'classify', 'construct', 'estimate', 'illustrate', 'measure', 'select',
    'support', 'critique'
  ];
  const LOS_PATTERN = new RegExp(
    `(?:^|\\n)\\s*(?:(?:the candidate should be able to|the member should be able to|learning outcome(?:s)?:?|los:?)\\s*)?` +
    `((?:${LOS_VERBS.join('|')})\\b[^\\n]{10,200})`,
    'gim'
  );

  /**
   * Formula detection — lines containing mathematical notation patterns
   * (=, /, ×, ^, subscripts, Greek letters, common finance abbreviations).
   */
  const FORMULA_PATTERN = /(?:^|\n)([^\n]*(?:[\=][\s]*[^\n]*[\+\-\*\/\^]|(?:PV|FV|NPV|IRR|WACC|EPS|ROE|ROA|CAPM|YTM|HPR|DDM|FCF|FCFE|FCFF|EVA|σ|β|α|μ|Σ|√|∑|∏|∫|Δ)\s*[=])[^\n]*)/gim;

  /**
   * Validate that traceSection is consistent with the assigned topic name.
   * If mismatch is detected (e.g. topic is "Standard I" but trace says "Standard VI"), correct it.
   */
  function validateTraceSection(traceSection, topicName) {
    if (!traceSection || !topicName) return traceSection || topicName || '';
    const traceLower = traceSection.toLowerCase().trim();
    const topicLower = topicName.toLowerCase().trim();
    // Extract key identifiers from topic name (e.g. "Standard I" from "Standard I: Professionalism")
    const topicKeyMatch = topicName.match(/^(standard\s+[ivxlcdm]+|reading\s+\d+|module\s+\d+|chapter\s+\d+|topic\s+\d+)/i);
    const topicKey = topicKeyMatch ? topicKeyMatch[1].toLowerCase() : null;
    if (topicKey) {
      // Check if traceSection references the same standard/reading/module
      if (traceLower.includes(topicKey)) return traceSection; // consistent
      // Check if traceSection references a DIFFERENT standard/reading (mismatch)
      const traceKeyMatch = traceSection.match(/^(standard\s+[ivxlcdm]+|reading\s+\d+|module\s+\d+|chapter\s+\d+|topic\s+\d+)/i);
      if (traceKeyMatch) {
        const traceKey = traceKeyMatch[1].toLowerCase();
        if (traceKey !== topicKey) {
          // Mismatch detected: replace with topic name as traceSection
          console.log(`[AI trace fix] traceSection "${traceSection}" does not match topic "${topicName}" — correcting`);
          return topicName;
        }
      }
    }
    // General check: does the topic name or a significant portion appear in the trace?
    const topicWords = topicLower.split(/[\s:,\-]+/).filter(w => w.length > 3);
    const matchCount = topicWords.filter(w => traceLower.includes(w)).length;
    if (topicWords.length > 0 && matchCount === 0) {
      // No overlap at all — likely a mismatch
      console.log(`[AI trace fix] traceSection "${traceSection}" has no overlap with topic "${topicName}" — correcting`);
      return `${topicName} — ${traceSection}`;
    }
    return traceSection;
  }

  /**
   * Build a topic-aware curriculum excerpt from extracted PDF text.
   * This enhanced version:
   * 1) Preserves [PAGE N] markers from the extracted text for accurate page references
   * 2) Extracts LOS (Learning Outcome Statements) near selected topics
   * 3) Prioritises formula-containing sections and topic-heading sections
   * 4) Uses larger context windows around high-value hits (LOS + formulas)
   * 5) Returns structured sections with page references
   */
  function buildCurriculumExcerpt(fullText, topicNames = [], conceptNames = [], maxChars = 40000) {
    if (!fullText) return '';
    if (fullText.length <= maxChars) return fullText;

    const keywords = [...topicNames, ...conceptNames]
      .flatMap(n => n.split(/[\s,;:()\-\/]+/).filter(w => w.length > 3))
      .map(w => w.toLowerCase());

    if (keywords.length === 0) {
      return fullText.substring(0, maxChars) + '\n... [document truncated]';
    }

    // ── Phase 1: Find all LOS statements near topics ──────────────────────
    const losHits = [];
    let m;
    while ((m = LOS_PATTERN.exec(fullText)) !== null) {
      const losText = (m[1] || m[0]).trim();
      const pos = m.index;
      const page = getPageAtOffset(fullText, pos);
      // Score: does this LOS relate to our topic keywords?
      const lower = losText.toLowerCase();
      const relevance = keywords.reduce((s, kw) => s + (lower.includes(kw) ? 3 : 0), 0);
      // Also check the surrounding 500 chars for keyword proximity
      const context = fullText.substring(Math.max(0, pos - 500), Math.min(fullText.length, pos + 500)).toLowerCase();
      const proximity = keywords.reduce((s, kw) => s + (context.includes(kw) ? 2 : 0), 0);
      losHits.push({ pos, losText, page, score: relevance + proximity });
    }

    // ── Phase 2: Find all formula sections ────────────────────────────────
    const formulaHits = [];
    while ((m = FORMULA_PATTERN.exec(fullText)) !== null) {
      const formulaText = (m[1] || m[0]).trim();
      const pos = m.index;
      const page = getPageAtOffset(fullText, pos);
      const context = fullText.substring(Math.max(0, pos - 500), Math.min(fullText.length, pos + 500)).toLowerCase();
      const relevance = keywords.reduce((s, kw) => s + (context.includes(kw) ? 2 : 0), 0);
      formulaHits.push({ pos, formulaText, page, score: relevance });
    }

    // ── Phase 3: Score windows with boosted weights for LOS + formulas ───
    const WINDOW = 2500;
    const STEP = 500;
    const windows = [];
    for (let i = 0; i < fullText.length; i += STEP) {
      const chunk = fullText.substring(i, i + WINDOW);
      const lower = chunk.toLowerCase();
      // Base keyword score
      let score = keywords.reduce((s, kw) => {
        let count = 0;
        let idx = 0;
        while ((idx = lower.indexOf(kw, idx)) !== -1) { count++; idx += kw.length; }
        return s + count;
      }, 0);

      // Boost: +10 for each LOS in this window
      for (const los of losHits) {
        if (los.pos >= i && los.pos < i + WINDOW && los.score > 0) score += 10;
      }

      // Boost: +5 for each formula in this window
      for (const f of formulaHits) {
        if (f.pos >= i && f.pos < i + WINDOW && f.score > 0) score += 5;
      }

      // Boost: topic name appears as a heading (all caps or followed by newline)
      for (const tn of topicNames) {
        const tnLower = tn.toLowerCase();
        if (lower.includes(tnLower)) {
          // Check if it looks like a heading (preceded by newline, followed by newline)
          const idx = lower.indexOf(tnLower);
          const before = lower.substring(Math.max(0, idx - 5), idx);
          if (before.includes('\n') || idx < 5) score += 8;
        }
      }

      windows.push({ start: i, score });
    }

    // Sort windows by score descending, take top-scoring until maxChars filled
    windows.sort((a, b) => b.score - a.score);

    const selectedRanges = [];
    let totalChars = 0;

    for (const w of windows) {
      if (totalChars >= maxChars) break;
      if (w.score === 0) break; // Don't include irrelevant sections
      const start = w.start;
      const end = Math.min(w.start + WINDOW, fullText.length);
      const budget = Math.min(end - start, maxChars - totalChars);
      selectedRanges.push({ start, end: start + budget, score: w.score });
      totalChars += budget;
    }

    // Sort selected ranges by position for coherent reading order
    selectedRanges.sort((a, b) => a.start - b.start);

    // Merge adjacent/overlapping ranges
    const merged = [];
    for (const r of selectedRanges) {
      if (merged.length > 0 && r.start <= merged[merged.length - 1].end + 300) {
        merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, r.end);
      } else {
        merged.push({ ...r });
      }
    }

    // Build excerpt with page references
    const excerpt = merged.map((r, i) => {
      const text = fullText.substring(r.start, r.end).trim();
      const page = getPageAtOffset(fullText, r.start);
      const prefix = page ? `[... content from page ${page} ...]\n` : (r.start > 0 ? '[...]\n' : '');
      const suffix = i < merged.length - 1 ? '\n[...]\n' : '';
      return prefix + text + suffix;
    }).join('\n');

    // Prepend a summary of found LOS for the AI
    const relevantLOS = losHits.filter(l => l.score > 0).sort((a, b) => b.score - a.score).slice(0, 20);
    let losSummary = '';
    if (relevantLOS.length > 0) {
      losSummary = 'LEARNING OUTCOME STATEMENTS (LOS) FOUND IN DOCUMENT:\n';
      for (const los of relevantLOS) {
        losSummary += `  • ${los.losText}${los.page ? ` (page ${los.page})` : ''}\n`;
      }
      losSummary += '\n';
    }

    // Prepend a summary of found formulas for the AI
    const relevantFormulas = formulaHits.filter(f => f.score > 0).sort((a, b) => b.score - a.score).slice(0, 15);
    let formulaSummary = '';
    if (relevantFormulas.length > 0) {
      formulaSummary = 'KEY FORMULAS FOUND IN DOCUMENT (use these EXACTLY as written — do not modify notation):\n';
      for (const f of relevantFormulas) {
        formulaSummary += `  • ${f.formulaText}${f.page ? ` (page ${f.page})` : ''}\n`;
      }
      formulaSummary += '\n';
    }

    return losSummary + formulaSummary + excerpt + (merged.length > 0 && merged[merged.length - 1]?.end < fullText.length ? '\n... [additional content omitted]' : '');
  }

  // file upload setup
  const uploadDir = process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads');
  try { fs.mkdirSync(uploadDir, { recursive: true }); } catch {}
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const base = path.basename(file.originalname || 'file', ext).replace(/[^\w\-]+/g, '');
      cb(null, `${Date.now()}_${base}${ext}`);
    }
  });
  const upload = multer({ storage });
  router.post('/upload', requireAuth(), requireRole('ADMIN'), upload.single('file'), (req, res) => {
    const f = req.file;
    if (!f) return res.status(400).json({ error: 'file missing' });
    const fileUrl = `/uploads/${f.filename}`;
    return res.json({ url: fileUrl, filename: f.originalname, size: f.size, mime: f.mimetype });
  });

  // ── Curriculum Document endpoints (PDF upload for AI fine-tuning) ──
  const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

  // List all curriculum documents
  router.get('/curriculum-documents', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    try {
      const docs = await prisma.curriculumDocument.findMany({
        include: { course: { select: { id: true, name: true, level: true } }, volume: { select: { id: true, name: true, description: true } } },
        orderBy: { createdAt: 'desc' }
      });
      return res.json({ documents: docs.map(d => ({
        ...d,
        extractedText: undefined,
        hasText: !!d.extractedText,
        textLength: d.extractedText?.length || 0,
        pageCount: d.extractedText ? (d.extractedText.match(/\[PAGE \d+\]/g) || []).length : 0
      })) });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to list documents' });
    }
  });

  // Upload a curriculum PDF for a course + volume
  router.post('/curriculum-documents', requireAuth(), requireRole('ADMIN'), pdfUpload.single('file'), async (req, res) => {
    try {
      const { courseId, volumeId } = req.body;
      if (!courseId || !volumeId) return res.status(400).json({ error: 'courseId and volumeId are required' });
      const file = req.file;
      if (!file) return res.status(400).json({ error: 'PDF file is required' });
      if (!file.originalname.toLowerCase().endsWith('.pdf')) return res.status(400).json({ error: 'Only PDF files are accepted' });

      // Verify course and volume exist
      const [course, volume] = await Promise.all([
        prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }),
        prisma.volume.findUnique({ where: { id: volumeId }, select: { id: true } })
      ]);
      if (!course) return res.status(404).json({ error: 'Course not found' });
      if (!volume) return res.status(404).json({ error: 'Volume not found' });

      // Extract text from PDF with per-page markers for accurate page referencing
      // Also detect superscript/subscript via font-size and baseline comparisons
      let extractedText = '';
      try {
        const pageTexts = [];
        const result = await pdfParse(file.buffer, {
          pagerender: async function (pageData) {
            const textContent = await pageData.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false });
            let text = '';
            let lastY = null;
            let lastFontSize = null;
            for (const item of textContent.items) {
              const y = item.transform[5];
              const fontSize = Math.abs(item.transform[0]) || item.height || 12;
              if (lastY !== null && Math.abs(lastY - y) > 2) text += '\n';

              // Detect super/subscript: significantly smaller font AND on the same visual line
              const str = item.str;
              if (lastFontSize && fontSize > 0 && lastFontSize > 0) {
                const ratio = fontSize / lastFontSize;
                const yDiff = y - (lastY || y);
                // Superscript: smaller font, shifted up (higher y in PDF coords)
                if (ratio < 0.8 && yDiff > 1 && str.length <= 6) {
                  text += `^{${str}}`;
                  lastY = y;
                  continue;
                }
                // Subscript: smaller font, shifted down (lower y in PDF coords)
                if (ratio < 0.8 && yDiff < -1 && str.length <= 6) {
                  text += `_{${str}}`;
                  lastY = y;
                  continue;
                }
              }

              text += str;
              lastY = y;
              lastFontSize = fontSize;
            }
            const pageNum = pageTexts.length + 1;
            const pageText = text.trim();
            pageTexts.push(pageText);
            return `\n[PAGE ${pageNum}]\n${pageText}`;
          }
        });
        extractedText = result.text || '';
      } catch (pdfErr) {
        console.error('PDF parse error:', pdfErr.message, pdfErr.stack);
        return res.status(400).json({ error: 'Failed to extract text from PDF. Ensure it is a valid, non-encrypted PDF.' });
      }

      if (!extractedText || extractedText.trim().length < 100) {
        return res.status(400).json({ error: 'PDF appears to contain very little extractable text. Please upload a text-based PDF (not scanned images).' });
      }

      // Store original curriculum PDFs in private server storage (never public /uploads).
      const diskFilename = safeCurriculumFilename(file.originalname, 'document.pdf');
      saveCurriculumDocumentBuffer(diskFilename, file.buffer);

      const existingDoc = await prisma.curriculumDocument.findUnique({
        where: { courseId_volumeId: { courseId, volumeId } },
        select: { filename: true }
      });
      if (existingDoc?.filename && existingDoc.filename !== diskFilename) {
        removeCurriculumDocumentFile(existingDoc.filename);
      }

      // Upsert: replace existing document for this course+volume
      const doc = await prisma.curriculumDocument.upsert({
        where: { courseId_volumeId: { courseId, volumeId } },
        create: {
          courseId,
          volumeId,
          filename: diskFilename,
          fileSize: file.size,
          extractedText,
          uploadedById: req.user?.id || null
        },
        update: {
          filename: diskFilename,
          fileSize: file.size,
          extractedText,
          uploadedById: req.user?.id || null
        },
        include: { course: { select: { id: true, name: true, level: true } }, volume: { select: { id: true, name: true, description: true } } }
      });

      // Count detected pages from [PAGE N] markers
      const pageCount = (extractedText.match(/\[PAGE \d+\]/g) || []).length;
      console.log(`[curriculum-upload] ${file.originalname}: ${pageCount} pages, ${extractedText.length} chars extracted`);

      return res.status(201).json({
        document: { ...doc, extractedText: undefined, hasText: true, textLength: extractedText.length, pageCount }
      });
    } catch (err) {
      if (err.code === 'P2002') return res.status(409).json({ error: 'A document already exists for this course + volume combination' });
      return res.status(500).json({ error: err.message || 'Failed to upload document' });
    }
  });

  // Delete a curriculum document
  // Serve original curriculum documents to authorised administrators only.
  router.get('/curriculum-documents/:id/file', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    try {
      const doc = await prisma.curriculumDocument.findUnique({ where: { id: req.params.id }, select: { id: true, filename: true } });
      if (!doc) return res.status(404).json({ error: 'Document not found' });
      const filePath = resolveCurriculumDocumentPath(doc.filename);
      if (!filePath) return res.status(404).json({ error: 'PDF file not found' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${safeCurriculumFilename(doc.filename)}"`);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(filePath);
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to serve document' });
    }
  });

  router.delete('/curriculum-documents/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    try {
      const existing = await prisma.curriculumDocument.findUnique({ where: { id: req.params.id }, select: { filename: true } });
      await prisma.curriculumDocument.delete({ where: { id: req.params.id } });
      if (existing?.filename) removeCurriculumDocumentFile(existing.filename);
      return res.json({ success: true });
    } catch (err) {
      if (err.code === 'P2025') return res.status(404).json({ error: 'Document not found' });
      return res.status(500).json({ error: err.message || 'Failed to delete document' });
    }
  });

  // ── Bulk Upload endpoints ──────────────────────────────────────────
  const xlsUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

  router.post('/bulk/volumes', requireAuth(), requireRole('ADMIN'), xlsUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'file missing' });
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      if (!rows.length) return res.status(400).json({ error: 'Empty spreadsheet' });
      const results = { created: 0, errors: [] };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseName = (row['Course Name'] ?? '').toString().trim();
        const volName = (row['Volume Name/Description'] ?? row['Volume Name'] ?? '').toString().trim();
        const volNumberRaw = row['Volume Number'] != null ? String(row['Volume Number']).trim() : '';
        const volNumberInt = volNumberRaw && !isNaN(Number(volNumberRaw)) ? Number(volNumberRaw) : undefined;
        if (!courseName || !volName) { results.errors.push(`Row ${i + 2}: Missing Course Name or Volume Name`); continue; }
        const course = await prisma.course.findFirst({ where: { name: { equals: courseName, mode: 'insensitive' } } });
        if (!course) { results.errors.push(`Row ${i + 2}: Course "${courseName}" not found`); continue; }
        // Find volume scoped to this course (one volume per course, even if names match)
        const existingLink = await prisma.courseVolume.findFirst({
          where: { courseId: course.id, volume: { name: { equals: volName, mode: 'insensitive' } } },
          include: { volume: true }
        });
        let volume = existingLink?.volume;
        if (!volume) {
          // Create a new volume for this course (never reuse from another course)
          volume = await prisma.volume.create({ data: { name: volName, description: volNumberRaw || undefined } });
          const max = await prisma.courseVolume.findFirst({ where: { courseId: course.id }, orderBy: { order: 'desc' }, select: { order: true } });
          await prisma.courseVolume.create({ data: { courseId: course.id, volumeId: volume.id, order: volNumberInt ?? ((max?.order ?? 0) + 1) } });
        }
        results.created++;
      }
      return res.json({ ok: true, ...results });
    } catch (e) { return res.status(500).json({ error: e.message }); }
  });

  router.post('/bulk/modules', requireAuth(), requireRole('ADMIN'), xlsUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'file missing' });
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      if (!rows.length) return res.status(400).json({ error: 'Empty spreadsheet' });
      const results = { created: 0, errors: [] };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseName = (row['Course Name'] ?? '').toString().trim();
        const volName = (row['Volume Name/Description'] ?? row['Volume Name'] ?? '').toString().trim();
        const lmName = (row['LM Name/Description'] ?? row['LM Name'] ?? '').toString().trim();
        const orderNum = row['Order Number'] != null ? Number(row['Order Number']) : undefined;
        if (!courseName || !volName || !lmName) { results.errors.push(`Row ${i + 2}: Missing required field`); continue; }
        const course = await prisma.course.findFirst({ where: { name: { equals: courseName, mode: 'insensitive' } } });
        if (!course) { results.errors.push(`Row ${i + 2}: Course "${courseName}" not found`); continue; }
        // Find volume scoped to this course
        const volLink = await prisma.courseVolume.findFirst({
          where: { courseId: course.id, volume: { name: { equals: volName, mode: 'insensitive' } } },
          include: { volume: true }
        });
        const volume = volLink?.volume;
        if (!volume) { results.errors.push(`Row ${i + 2}: Volume "${volName}" not found for course "${courseName}"`); continue; }
        const max = await prisma.module.findFirst({ where: { volumeId: volume.id, courseId: course.id }, orderBy: { order: 'desc' }, select: { order: true } });
        const order = orderNum ?? ((max?.order ?? 0) + 1);
        await prisma.module.create({ data: { name: lmName, level: course.level, courseId: course.id, volumeId: volume.id, order } });
        results.created++;
      }
      return res.json({ ok: true, ...results });
    } catch (e) { return res.status(500).json({ error: e.message }); }
  });

  router.post('/bulk/topics', requireAuth(), requireRole('ADMIN'), xlsUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'file missing' });
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      if (!rows.length) return res.status(400).json({ error: 'Empty spreadsheet' });
      const results = { created: 0, errors: [] };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseName = (row['Course Name'] ?? '').toString().trim();
        const volName = (row['Volume Name/Description'] ?? row['Volume Name'] ?? '').toString().trim();
        const lmName = (row['LM Name/Description'] ?? row['LM Name'] ?? '').toString().trim();
        const topicName = (row['Topic Name/Description'] ?? row['Topic Name'] ?? '').toString().trim();
        const orderNum = row['Order Number'] != null ? Number(row['Order Number']) : undefined;
        if (!courseName || !lmName || !topicName) { results.errors.push(`Row ${i + 2}: Missing required field`); continue; }
        const course = await prisma.course.findFirst({ where: { name: { equals: courseName, mode: 'insensitive' } } });
        if (!course) { results.errors.push(`Row ${i + 2}: Course "${courseName}" not found`); continue; }
        const moduleWhere = { name: { equals: lmName, mode: 'insensitive' }, courseId: course.id };
        const mod = await prisma.module.findFirst({ where: moduleWhere });
        if (!mod) { results.errors.push(`Row ${i + 2}: Learning Module "${lmName}" not found for course "${courseName}"`); continue; }
        const losCode = (row['LOS Code'] ?? '').toString().trim() || undefined;
        const commandWord = (row['Command Word'] ?? '').toString().trim() || undefined;
        const learningOutcomeStatement = (row['Learning Outcome Statement'] ?? '').toString().trim() || undefined;
        const max = await prisma.topic.findFirst({ where: { moduleId: mod.id }, orderBy: { order: 'desc' }, select: { order: true } });
        const order = orderNum ?? ((max?.order ?? 0) + 1);
        await prisma.topic.create({ data: { name: topicName, level: course.level, courseId: course.id, moduleId: mod.id, order, losCode, commandWord, learningOutcomeStatement } });
        results.created++;
      }
      return res.json({ ok: true, ...results });
    } catch (e) { return res.status(500).json({ error: e.message }); }
  });

  router.post('/bulk/concepts', requireAuth(), requireRole('ADMIN'), xlsUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'file missing' });
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      if (!rows.length) return res.status(400).json({ error: 'Empty spreadsheet' });
      const results = { created: 0, errors: [] };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseName = (row['Course Name'] ?? '').toString().trim();
        const lmName = (row['LM Name/Description'] ?? row['LM Name'] ?? '').toString().trim();
        const topicName = (row['Topic Name/Description'] ?? row['Topic Name'] ?? '').toString().trim();
        const conceptName = (row['Concept Name/Description'] ?? row['Concept Name'] ?? '').toString().trim();
        const orderNum = row['Order Number'] != null ? Number(row['Order Number']) : undefined;
        if (!courseName || !topicName || !conceptName) { results.errors.push(`Row ${i + 2}: Missing required field`); continue; }
        const course = await prisma.course.findFirst({ where: { name: { equals: courseName, mode: 'insensitive' } } });
        if (!course) { results.errors.push(`Row ${i + 2}: Course "${courseName}" not found`); continue; }
        const topicWhere = { name: { equals: topicName, mode: 'insensitive' }, courseId: course.id };
        const topic = await prisma.topic.findFirst({ where: topicWhere });
        if (!topic) { results.errors.push(`Row ${i + 2}: Topic "${topicName}" not found for course "${courseName}"`); continue; }
        const max = await prisma.concept.findFirst({ where: { topicId: topic.id }, orderBy: { order: 'desc' }, select: { order: true } });
        const order = orderNum ?? ((max?.order ?? 0) + 1);
        const losCode = (row['LOS Code'] ?? '').toString().trim() || undefined;
        const commandWord = (row['Command Word'] ?? '').toString().trim() || undefined;
        const learningOutcomeStatement = (row['Learning Outcome Statement'] ?? '').toString().trim() || undefined;
        await prisma.concept.create({ data: { name: conceptName, topicId: topic.id, order, losCode, commandWord, learningOutcomeStatement } });
        results.created++;
      }
      return res.json({ ok: true, ...results });
    } catch (e) { return res.status(500).json({ error: e.message }); }
  });

  // Levels
  router.get('/levels', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const levels = await prisma.levelDef.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }] });
    return res.json({ levels });
  });
  router.post('/levels', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      code: z.string().min(2),
      order: z.number().int().optional(),
      active: z.boolean().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const level = await prisma.levelDef.create({ data: parse.data });
    return res.status(201).json({ level });
  });
  router.put('/levels/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const schema = z.object({
      name: z.string().min(2).optional(),
      code: z.string().min(2).optional(),
      order: z.number().int().optional(),
      active: z.boolean().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const level = await prisma.levelDef.update({ where: { id }, data: parse.data });
    return res.json({ level });
  });
  router.delete('/levels/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    await prisma.levelDef.delete({ where: { id } });
    return res.json({ ok: true });
  });

  // Courses
  router.get('/courses', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const q = (req.query.q ?? '').toString().trim();
    const level = req.query.level;
    const active = req.query.active;
    const where = {
      AND: [
        q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] } : {},
        level ? { level } : {},
        typeof active !== 'undefined' ? { active: active === 'true' } : {}
      ]
    };
    const [total, rows] = await Promise.all([
      prisma.course.count({ where }),
      prisma.course.findMany({
        where,
        orderBy: { name: 'asc' },
        include: { courseProducts: { include: { product: true } } }
      })
    ]);
    const courses = rows.map(c => ({
      ...c,
      products: (c.courseProducts || []).map(cp => cp.product)
    }));
    return res.json({ total, courses });
  });
  // Course detail
  router.get('/courses/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const course = await prisma.course.findUnique({
      where: { id },
      include: {
        courseProducts: { include: { product: true } },
        enrollments: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: {
                id: true, email: true, firstName: true, lastName: true, phone: true, country: true, createdAt: true
              }
            }
          }
        }
      }
    });
    if (!course) return res.status(404).json({ error: 'Not found' });
    const level = course.level;
    const [volLinks, modulesWithTopics, topics] = await Promise.all([
      prisma.courseVolume.findMany({
        where: { courseId: id },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        include: { volume: true }
      }),
      prisma.module.findMany({
        where: { courseId: id },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        include: {
          volume: { select: { id: true, name: true, description: true } },
          topics: {
            where: { courseId: id },
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
            include: {
              concepts: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, order: true, topicId: true, losCode: true, commandWord: true, learningOutcomeStatement: true, createdAt: true } }
            }
          }
        }
      }),
      prisma.topic.findMany({
        where: { courseId: id },
        orderBy: [{ moduleId: 'asc' }, { moduleNumber: 'asc' }, { order: 'asc' }, { createdAt: 'desc' }],
        include: {
          module: true,
          concepts: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, order: true, topicId: true, losCode: true, commandWord: true, learningOutcomeStatement: true, createdAt: true } }
        }
      })
    ]);
    const [revisionSummaries, exams] = await Promise.all([
      prisma.revisionSummary.findMany({ where: { level }, orderBy: { createdAt: 'desc' } }),
      prisma.exam.findMany({
        where: { courseId: id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, level: true, timeLimitMinutes: true, createdAt: true, type: true, topicId: true, courseId: true, active: true, startAt: true, endAt: true }
      })
    ]);
    // Subscriptions of enrolled users
    const userIds = (course.enrollments || []).map(e => e.userId);
    let subscriptions = [];
    if (userIds.length) {
      subscriptions = await prisma.subscription.findMany({
        where: { userId: { in: userIds } },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, userId: true, provider: true, status: true, plan: true, currency: true, currentPeriodEnd: true, updatedAt: true }
      });
    }
    // Products
    const products = (course.courseProducts || []).map(cp => cp.product);
    // De-duplicate enrollments by userId (keep latest)
    const seen = new Map();
    for (const e of course.enrollments) {
      const prev = seen.get(e.userId);
      if (!prev || new Date(e.createdAt) > new Date(prev.createdAt)) {
        seen.set(e.userId, e);
      }
    }
    const uniqueEnrollments = Array.from(seen.values()).map(e => ({ id: e.id, createdAt: e.createdAt, user: e.user }));
    const volumes = sortVolumes((volLinks || []).map(l => ({ ...l.volume, order: l.order ?? null })));
    return res.json({
      course: {
        ...course,
        products,
        enrollments: uniqueEnrollments
      },
      volumes,
      modules: modulesWithTopics,
      topics,
      revisionSummaries,
      exams,
      subscriptions
    });
  });
  router.post('/courses', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const { name, level, description, examConditions, durationHours, active, createProduct, productName, productDescription, productPriceCents, productInterval, productActive } = req.body ?? {};
    if (!name || !level) return res.status(400).json({ error: 'name and level are required' });
    const created = await prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          name,
          level,
          description: description ?? null,
          examConditions: examConditions ?? null,
          durationHours: typeof durationHours === 'number' ? durationHours : null,
          active: typeof active === 'boolean' ? active : true
        }
      });
      let products = [];
      if (createProduct && productName && typeof productPriceCents === 'number' && productInterval) {
        const levelLabel =
          level === 'LEVEL1' ? 'Level I' :
          level === 'LEVEL2' ? 'Level II' :
          level === 'LEVEL3' ? 'Level III' :
          level === 'NONE' ? 'None' : level;
        const enforcedName = `${course.name} - ${levelLabel}`;
        const p = await tx.product.create({
          data: {
            // Enforce product name to include Course Name and Level
            name: enforcedName,
            description: productDescription ?? null,
            priceCents: productPriceCents,
            interval: productInterval,
            active: typeof productActive === 'boolean' ? productActive : true,
            courseLinks: { create: [{ courseId: course.id }] }
          }
        });
        products = [p];
      }
      return { ...course, products };
    });
    // If auto-created product, ensure Stripe linkage
    try {
      if (created?.products?.length) {
        const first = created.products[0];
        const synced = await ensureStripeProductAndPriceLocal(first);
        if (synced && (synced.stripeProductId || synced.stripePriceId)) {
          created.products = [synced];
        }
      }
    } catch (e) {
      console.warn('[cms] Stripe sync for auto-created product failed:', e?.message ?? e);
    }
    return res.status(201).json({ course: created });
  });
  router.put('/courses/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const { name, level, description, examConditions, durationHours, priceCents, active } = req.body ?? {};
    const course = await prisma.course.update({
      where: { id },
      data: {
        ...(name ? { name } : {}),
        ...(level ? { level } : {}),
        ...(typeof description !== 'undefined' ? { description } : {}),
        ...(typeof examConditions !== 'undefined' ? { examConditions } : {}),
        ...(typeof durationHours !== 'undefined' ? { durationHours } : {}),
        ...(typeof priceCents !== 'undefined' ? { priceCents } : {}),
        ...(typeof active !== 'undefined' ? { active } : {})
      }
    });
    return res.json({ course });
  });
  router.delete('/courses/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const force = req.query.force === 'true';
    const [enrollmentCount, moduleCount, topicCount, examCount, volumeLinkCount] = await Promise.all([
      prisma.enrollment.count({ where: { courseId: id } }),
      prisma.module.count({ where: { courseId: id } }),
      prisma.topic.count({ where: { courseId: id } }),
      prisma.exam.count({ where: { courseId: id } }),
      prisma.courseVolume.count({ where: { courseId: id } })
    ]);
    const related = [];
    if (enrollmentCount) related.push(`${enrollmentCount} enrollment(s)`);
    if (moduleCount) related.push(`${moduleCount} learning module(s)`);
    if (topicCount) related.push(`${topicCount} topic(s)`);
    if (examCount) related.push(`${examCount} exam(s)`);
    if (volumeLinkCount) related.push(`${volumeLinkCount} volume link(s)`);
    if (related.length > 0 && !force) {
      return res.status(409).json({ error: 'Has associated entities', related, message: `This course has ${related.join(', ')}. Delete them all?` });
    }
    if (force) {
      await prisma.$transaction(async (tx) => {
        // Delete exams and their related data
        const exams = await tx.exam.findMany({ where: { courseId: id }, select: { id: true } });
        const examIds = exams.map(e => e.id);
        if (examIds.length) {
          const attempts = await tx.examAttempt.findMany({ where: { examId: { in: examIds } }, select: { id: true } });
          const attemptIds = attempts.map(a => a.id);
          if (attemptIds.length) {
            await tx.examAnswer.deleteMany({ where: { attemptId: { in: attemptIds } } });
            await tx.examAttempt.deleteMany({ where: { id: { in: attemptIds } } });
          }
          await tx.examQuestion.deleteMany({ where: { examId: { in: examIds } } });
          await tx.exam.deleteMany({ where: { id: { in: examIds } } });
        }
        // Delete topics and their related data
        const topics = await tx.topic.findMany({ where: { courseId: id }, select: { id: true } });
        const topicIds = topics.map(t => t.id);
        if (topicIds.length) {
          await tx.learningMaterial.deleteMany({ where: { topicId: { in: topicIds } } });
          await tx.concept.deleteMany({ where: { topicId: { in: topicIds } } });
          const qIds = (await tx.question.findMany({ where: { topicId: { in: topicIds } }, select: { id: true } })).map(q => q.id);
          if (qIds.length) {
            await tx.mcqOption.deleteMany({ where: { questionId: { in: qIds } } });
            await tx.examAnswer.deleteMany({ where: { questionId: { in: qIds } } });
            await tx.examQuestion.deleteMany({ where: { questionId: { in: qIds } } });
            await tx.question.deleteMany({ where: { id: { in: qIds } } });
          }
          await tx.video.deleteMany({ where: { topicId: { in: topicIds } } });
          await tx.revisionSummary.deleteMany({ where: { topicId: { in: topicIds } } });
          await tx.topic.deleteMany({ where: { id: { in: topicIds } } });
        }
        // Delete modules
        await tx.module.deleteMany({ where: { courseId: id } });
        // Delete course links, enrollments, progress
        await tx.courseVolume.deleteMany({ where: { courseId: id } });
        await tx.courseProgress.deleteMany({ where: { courseId: id } });
        await tx.enrollment.deleteMany({ where: { courseId: id } });
        await tx.courseProduct.deleteMany({ where: { courseId: id } });
        await tx.mockExam.deleteMany({ where: { courseId: id } }).catch(() => {});
        await tx.course.delete({ where: { id } });
      });
      return res.json({ ok: true });
    }
    await prisma.enrollment.deleteMany({ where: { courseId: id } });
    await prisma.course.delete({ where: { id } });
    return res.json({ ok: true });
  });

	// Volumes
	router.get('/volumes', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const courseId = (req.query.courseId ?? '').toString().trim();
		if (courseId) {
			const links = await prisma.courseVolume.findMany({
				where: { courseId },
				orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
				include: {
					volume: {
						include: {
							modules: {
								where: { courseId },
								orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
								select: { id: true }
							},
							courseLinks: {
								orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
								include: { course: { select: { id: true, name: true, level: true } } }
							}
						}
					}
				}
			});
			const volumes = sortVolumes(links.map(l => ({ ...l.volume, order: l.order ?? null })));
			return res.json({ volumes });
		}
		const allVolumes = await prisma.volume.findMany({
			orderBy: [{ name: 'asc' }],
			include: {
				courseLinks: {
					orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
					include: { course: { select: { id: true, name: true, level: true } } }
				}
			}
		});
		return res.json({ volumes: sortVolumes(allVolumes) });
	});
	router.get('/volumes/pathways', async (req, res) => {
		const volumes = await prisma.volume.findMany({
			where: { isPathway: true },
			orderBy: [{ name: 'asc' }],
			include: {
				courseLinks: {
					orderBy: [{ order: 'asc' }],
					include: { course: { select: { id: true, name: true, level: true } } }
				}
			}
		});
		return res.json({ volumes });
	});
	router.post('/volumes', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			name: z.string().min(2),
			description: z.string().optional(),
			isPathway: z.boolean().optional(),
			courseId: z.string().optional(),
			courseIds: z.array(z.string()).optional(),
			order: z.number().int().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const volume = await prisma.volume.create({ data: { name: parse.data.name, description: parse.data.description, isPathway: parse.data.isPathway ?? false } });
		// Handle multiple course links
		const courseIds = parse.data.courseIds || (parse.data.courseId ? [parse.data.courseId] : []);
		if (courseIds.length > 0) {
			for (const courseId of courseIds) {
				const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
				if (!course) continue; // Skip invalid course IDs
				const max = await prisma.courseVolume.findFirst({ where: { courseId }, orderBy: { order: 'desc' }, select: { order: true } });
				const order = parse.data.order ?? ((max?.order ?? 0) + 1);
				await prisma.courseVolume.upsert({
					where: { courseId_volumeId: { courseId, volumeId: volume.id } },
					update: { order },
					create: { courseId, volumeId: volume.id, order }
				});
			}
		}
		return res.status(201).json({ volume });
	});
	router.get('/volumes/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const volume = await prisma.volume.findUnique({
			where: { id },
			include: {
				courseLinks: {
					orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
					include: { course: { select: { id: true, name: true, level: true } } }
				}
			}
		});
		if (!volume) return res.status(404).json({ error: 'Volume not found' });
		return res.json({ volume });
	});

	router.put('/volumes/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const schema = z.object({
			name: z.string().min(2).optional(),
			description: z.string().optional(),
			isPathway: z.boolean().optional(),
			// course linkage is managed via /courses/:courseId/volumes endpoints
			order: z.number().int().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const volume = await prisma.volume.update({ 
			where: { id }, 
			data: { 
				...(parse.data.name ? { name: parse.data.name } : {}),
				...(typeof parse.data.description !== 'undefined' ? { description: parse.data.description } : {}),
				...(typeof parse.data.isPathway !== 'undefined' ? { isPathway: parse.data.isPathway } : {})
			} 
		});
		return res.json({ volume });
	});
	router.delete('/volumes/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const force = req.query.force === 'true';
		const [moduleCount, linkCount, weightCount] = await Promise.all([
			prisma.module.count({ where: { volumeId: id } }),
			prisma.courseVolume.count({ where: { volumeId: id } }),
			prisma.mockExamTopicWeight.count({ where: { volumeId: id } })
		]);
		const related = [];
		if (moduleCount) related.push(`${moduleCount} learning module(s)`);
		if (linkCount) related.push(`${linkCount} course link(s)`);
		if (weightCount) related.push(`${weightCount} mock exam weight(s)`);
		if (related.length > 0 && !force) {
			return res.status(409).json({ error: 'Has associated entities', related, message: `This volume has ${related.join(', ')}. Delete them all?` });
		}
		if (force && related.length > 0) {
			await prisma.$transaction(async (tx) => {
				// Delete topics under modules of this volume
				const mods = await tx.module.findMany({ where: { volumeId: id }, select: { id: true } });
				const modIds = mods.map(m => m.id);
				if (modIds.length) {
					const topics = await tx.topic.findMany({ where: { moduleId: { in: modIds } }, select: { id: true } });
					const topicIds = topics.map(t => t.id);
					if (topicIds.length) {
						await tx.learningMaterial.deleteMany({ where: { topicId: { in: topicIds } } });
						await tx.concept.deleteMany({ where: { topicId: { in: topicIds } } });
						const qIds = (await tx.question.findMany({ where: { topicId: { in: topicIds } }, select: { id: true } })).map(q => q.id);
						if (qIds.length) {
							await tx.mcqOption.deleteMany({ where: { questionId: { in: qIds } } });
							await tx.examAnswer.deleteMany({ where: { questionId: { in: qIds } } });
							await tx.examQuestion.deleteMany({ where: { questionId: { in: qIds } } });
							await tx.question.deleteMany({ where: { id: { in: qIds } } });
						}
						await tx.video.deleteMany({ where: { topicId: { in: topicIds } } });
						await tx.revisionSummary.deleteMany({ where: { topicId: { in: topicIds } } });
						await tx.topic.deleteMany({ where: { id: { in: topicIds } } });
					}
					await tx.module.deleteMany({ where: { id: { in: modIds } } });
				}
				await tx.courseVolume.deleteMany({ where: { volumeId: id } });
				await tx.mockExamTopicWeight.deleteMany({ where: { volumeId: id } });
				await tx.volume.delete({ where: { id } });
			});
			return res.json({ ok: true });
		}
		await prisma.volume.delete({ where: { id } });
		return res.json({ ok: true });
	});

	// Course ↔ Volume links
	router.get('/courses/:courseId/volumes', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const courseId = req.params.courseId;
		const links = await prisma.courseVolume.findMany({
			where: { courseId },
			orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
			include: { volume: true }
		});
		const volumes = sortVolumes(links.map(l => ({ ...l.volume, order: l.order ?? null })));
		return res.json({ volumes });
	});
	router.post('/courses/:courseId/volumes', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const courseId = req.params.courseId;
		const schema = z.object({ volumeId: z.string().min(1), order: z.number().int().optional() });
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
		if (!course) return res.status(400).json({ error: 'Invalid courseId' });
		const volume = await prisma.volume.findUnique({ where: { id: parse.data.volumeId }, select: { id: true } });
		if (!volume) return res.status(400).json({ error: 'Invalid volumeId' });
		const max = await prisma.courseVolume.findFirst({ where: { courseId }, orderBy: { order: 'desc' }, select: { order: true } });
		const order = parse.data.order ?? ((max?.order ?? 0) + 1);
		const link = await prisma.courseVolume.upsert({
			where: { courseId_volumeId: { courseId, volumeId: parse.data.volumeId } },
			update: { order },
			create: { courseId, volumeId: parse.data.volumeId, order }
		});
		return res.status(201).json({ link });
	});
	router.delete('/courses/:courseId/volumes/:volumeId', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const { courseId, volumeId } = req.params;
		// ensure no modules under this course use this volume
		const used = await prisma.module.count({ where: { courseId, volumeId } });
		if (used > 0) return res.status(400).json({ error: 'Cannot detach: modules exist under this course+volume' });
		await prisma.courseVolume.delete({ where: { courseId_volumeId: { courseId, volumeId } } });
		return res.json({ ok: true });
	});

  	// Modules (containers for topics; a module has many topics)
	router.get('/modules', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const level = req.query.level;
		const courseId = (req.query.courseId ?? '').toString().trim();
		const volumeId = (req.query.volumeId ?? '').toString().trim();
		const where = {
			...(courseId ? { courseId } : {}),
			...(volumeId ? { volumeId } : {}),
			...(!courseId && !volumeId && level ? { level } : {})
		};
		const modules = await prisma.module.findMany({
			where,
			orderBy: [{ level: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
			include: {
				volume: { select: { id: true, name: true, description: true } },
				topics: {
					...(courseId ? { where: { courseId } } : {}),
					orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
					include: {
						concepts: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, order: true, topicId: true, createdAt: true } }
					}
				}
			}
		});
		return res.json({ modules });
	});
	router.post('/modules', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			name: z.string().min(2),
			courseId: z.string().min(1),
			volumeId: z.string().min(1),
			order: z.number().int().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const volumeId = String(parse.data.volumeId);
		const courseId = String(parse.data.courseId);
		const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, level: true } });
		if (!course) return res.status(400).json({ error: 'Invalid courseId' });
		const volume = await prisma.volume.findUnique({ where: { id: volumeId }, select: { id: true } });
		if (!volume) return res.status(400).json({ error: 'Invalid volumeId' });
		const linked = await assertVolumeLinkedToCourse({ courseId, volumeId });
		if (!linked) return res.status(400).json({ error: 'Volume is not linked to this course' });
		const level = course.level;
		const max = await prisma.module.findFirst({ where: { volumeId }, orderBy: { order: 'desc' }, select: { order: true } });
		const order = parse.data.order ?? (max?.order ?? 0) + 1;
		// Check for duplicate order in same volume
		if (parse.data.order != null) {
			const dup = await prisma.module.findFirst({ where: { volumeId, order } });
			if (dup) return res.status(400).json({ error: `Order ${order} is already taken by another learning module in this volume` });
		}
		const module_ = await prisma.module.create({ data: { name: parse.data.name, level, courseId, volumeId, order } });
		return res.status(201).json({ module: module_ });
	});
	router.put('/modules/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const schema = z.object({
			name: z.string().min(2).optional(),
			courseId: z.string().optional(),
			volumeId: z.string().optional(),
			order: z.number().int().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const existing = await prisma.module.findUnique({ where: { id }, select: { id: true, courseId: true, volumeId: true, order: true } });
		if (!existing) return res.status(404).json({ error: 'Not found' });
		const nextCourseId = parse.data.courseId ? String(parse.data.courseId) : existing.courseId;
		const nextVolumeId = parse.data.volumeId ? String(parse.data.volumeId) : existing.volumeId;
		const course = await prisma.course.findUnique({ where: { id: nextCourseId }, select: { id: true, level: true } });
		if (!course) return res.status(400).json({ error: 'Invalid courseId' });
		const volume = await prisma.volume.findUnique({ where: { id: nextVolumeId }, select: { id: true } });
		if (!volume) return res.status(400).json({ error: 'Invalid volumeId' });
		const linked = await assertVolumeLinkedToCourse({ courseId: nextCourseId, volumeId: nextVolumeId });
		if (!linked) return res.status(400).json({ error: 'Volume is not linked to this course' });
		const level = course.level;
		// Check for duplicate order in same volume (exclude self) — only when order or volume actually changed
		if (typeof parse.data.order !== 'undefined' && parse.data.order != null) {
			const orderChanged = parse.data.order !== existing.order;
			const volumeChanged = nextVolumeId !== existing.volumeId;
			if (orderChanged || volumeChanged) {
				const dup = await prisma.module.findFirst({ where: { volumeId: nextVolumeId, order: parse.data.order, id: { not: id } } });
				if (dup) return res.status(400).json({ error: `Order ${parse.data.order} is already taken by another learning module in this volume` });
			}
		}
		const module_ = await prisma.module.update({
			where: { id },
			data: {
				...(typeof parse.data.name !== 'undefined' ? { name: parse.data.name } : {}),
				level,
				courseId: nextCourseId,
				volumeId: nextVolumeId,
				...(typeof parse.data.order !== 'undefined' ? { order: parse.data.order } : {})
			}
		});
		return res.json({ module: module_ });
	});
	router.delete('/modules/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const force = req.query.force === 'true';
		const mod = await prisma.module.findUnique({ where: { id }, select: { id: true, courseId: true } });
		if (!mod) return res.status(404).json({ error: 'Not found' });
		const topicCount = await prisma.topic.count({ where: { moduleId: id } });
		if (topicCount > 0 && !force) {
			return res.status(409).json({ error: 'Has associated entities', related: [`${topicCount} topic(s)`], message: `This learning module has ${topicCount} topic(s). Delete them all?` });
		}
		if (force && topicCount > 0) {
			await prisma.$transaction(async (tx) => {
				const topics = await tx.topic.findMany({ where: { moduleId: id }, select: { id: true } });
				const topicIds = topics.map(t => t.id);
				if (topicIds.length) {
					await tx.learningMaterial.deleteMany({ where: { topicId: { in: topicIds } } });
					await tx.concept.deleteMany({ where: { topicId: { in: topicIds } } });
					const qIds = (await tx.question.findMany({ where: { topicId: { in: topicIds } }, select: { id: true } })).map(q => q.id);
					if (qIds.length) {
						await tx.mcqOption.deleteMany({ where: { questionId: { in: qIds } } });
						await tx.examAnswer.deleteMany({ where: { questionId: { in: qIds } } });
						await tx.examQuestion.deleteMany({ where: { questionId: { in: qIds } } });
						await tx.question.deleteMany({ where: { id: { in: qIds } } });
					}
					await tx.video.deleteMany({ where: { topicId: { in: topicIds } } });
					await tx.revisionSummary.deleteMany({ where: { topicId: { in: topicIds } } });
					await tx.topic.deleteMany({ where: { id: { in: topicIds } } });
				}
				await tx.module.delete({ where: { id } });
			});
			return res.json({ ok: true });
		}
		// No topics or not forced - old behavior: reassign topics then delete
		const unassignedId = mod.courseId ? await getOrCreateUnassignedModuleForCourse(mod.courseId) : null;
		if (!unassignedId) return res.status(400).json({ error: 'Unable to find course/unassigned module for this module. Fix module.courseId first.' });
		await prisma.topic.updateMany({ where: { moduleId: id }, data: { moduleId: unassignedId } });
		await prisma.module.delete({ where: { id } });
		return res.json({ ok: true });
	});

	// Topics
	router.get('/topics', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const level = req.query.level;
		const courseId = (req.query.courseId ?? '').toString().trim();
		const moduleId = req.query.moduleId;
		const volumeId = req.query.volumeId?.toString();
		const q = (req.query.q ?? '').toString().trim();
		const where = {
			AND: [
				courseId ? { courseId } : {},
				(!courseId && level) ? { level } : {},
				moduleId ? { moduleId } : {},
				volumeId ? { module: { volumeId } } : {},
				q ? { name: { contains: q, mode: 'insensitive' } } : {}
			]
		};
		const [total, topics] = await Promise.all([
			prisma.topic.count({ where }),
			prisma.topic.findMany({
				where,
				orderBy: [{ moduleId: 'asc' }, { moduleNumber: 'asc' }, { order: 'asc' }, { createdAt: 'desc' }],
				include: {
					module: true,
					concepts: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, order: true, topicId: true, losCode: true, commandWord: true, learningOutcomeStatement: true, createdAt: true } }
				}
			})
		]);
		return res.json({ topics, total });
	});
  router.post('/topics', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			name: z.string().min(2),
			courseId: z.string().min(1),
			moduleId: z.string().min(1),
			moduleNumber: z.number().int().optional(),
			order: z.number().int().optional(),
			losCode: z.string().optional(),
			commandWord: z.string().optional(),
			learningOutcomeStatement: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const courseId = parse.data.courseId;
		const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, level: true } });
		if (!course) return res.status(400).json({ error: 'Invalid courseId' });
		const level = course.level;
		const m = await prisma.module.findUnique({ where: { id: parse.data.moduleId }, select: { id: true, courseId: true, volumeId: true } });
		if (!m) return res.status(400).json({ error: 'Invalid moduleId' });
		if (m.courseId && m.courseId !== courseId) return res.status(400).json({ error: 'Module does not belong to this course' });
		if (!m.volumeId) return res.status(400).json({ error: 'Module is missing volumeId. Run backfill or fix module.' });
		const data = { ...parse.data, courseId, level, moduleId: parse.data.moduleId };
		let finalOrder = parse.data.order;
		if (finalOrder == null) {
			const max = await prisma.topic.findFirst({
				where: { moduleId: data.moduleId, courseId },
				orderBy: { order: 'desc' },
				select: { order: true }
			});
			finalOrder = (max?.order ?? 0) + 1;
		} else {
			// Check for duplicate order in same module
			const dup = await prisma.topic.findFirst({ where: { moduleId: data.moduleId, order: finalOrder } });
			if (dup) return res.status(400).json({ error: `Order ${finalOrder} is already taken by another topic in this learning module` });
		}
		delete data.order;
		const topic = await prisma.topic.create({ data: { ...data, order: finalOrder }, include: { module: true } });
		return res.status(201).json({ topic });
	});
	router.put('/topics/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const schema = z.object({
			name: z.string().min(2).optional(),
			courseId: z.string().optional().nullable(),
			moduleId: z.string().optional().nullable(),
			moduleNumber: z.number().int().optional(),
			order: z.number().int().optional(),
			losCode: z.string().optional().nullable(),
			commandWord: z.string().optional().nullable(),
			learningOutcomeStatement: z.string().optional().nullable()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const courseId = typeof parse.data.courseId === 'undefined'
			? undefined
			: (parse.data.courseId || null);
		const existing = await prisma.topic.findUnique({ where: { id }, select: { id: true, courseId: true } });
		if (!existing) return res.status(404).json({ error: 'Not found' });
		const effectiveCourseId = (typeof courseId !== 'undefined') ? courseId : (existing.courseId ?? null);
		const course = effectiveCourseId ? await prisma.course.findUnique({ where: { id: effectiveCourseId }, select: { id: true, level: true } }) : null;
		if (effectiveCourseId && !course) return res.status(400).json({ error: 'Invalid courseId' });
		const level = course ? course.level : undefined;
		const nextModuleId = (typeof parse.data.moduleId === 'undefined')
			? undefined
			: (parse.data.moduleId === null || parse.data.moduleId === '' ? null : parse.data.moduleId);
		if (nextModuleId === null) {
			return res.status(400).json({ error: 'moduleId is required' });
		}
		if (nextModuleId) {
			const m = await prisma.module.findUnique({ where: { id: nextModuleId }, select: { id: true, courseId: true } });
			if (!m) return res.status(400).json({ error: 'Invalid moduleId' });
			if (effectiveCourseId && m.courseId && m.courseId !== effectiveCourseId) return res.status(400).json({ error: 'Module does not belong to this course' });
		}
		// Check for duplicate order in same module (exclude self)
		const effectiveModuleId = nextModuleId || (await prisma.topic.findUnique({ where: { id }, select: { moduleId: true } }))?.moduleId;
		if (typeof parse.data.order !== 'undefined' && parse.data.order != null && effectiveModuleId) {
			const dup = await prisma.topic.findFirst({ where: { moduleId: effectiveModuleId, order: parse.data.order, id: { not: id } } });
			if (dup) return res.status(400).json({ error: `Order ${parse.data.order} is already taken by another topic in this learning module` });
		}
		const data = {
			...parse.data,
			...(typeof level !== 'undefined' ? { level } : {}),
			...(typeof courseId !== 'undefined' ? { courseId } : {}),
			...(typeof nextModuleId !== 'undefined' ? { moduleId: nextModuleId } : {})
		};
		const topic = await prisma.topic.update({ where: { id }, data, include: { module: true } });
		return res.json({ topic });
	});
	router.delete('/topics/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const force = req.query.force === 'true';
		const [questionCount, conceptCount, materialCount, videoCount] = await Promise.all([
			prisma.question.count({ where: { OR: [{ topicId: id }, { topics: { some: { id } } }] } }),
			prisma.concept.count({ where: { topicId: id } }),
			prisma.learningMaterial.count({ where: { topicId: id } }),
			prisma.video.count({ where: { topicId: id } })
		]);
		const related = [];
		if (questionCount) related.push(`${questionCount} question(s)`);
		if (conceptCount) related.push(`${conceptCount} concept(s)`);
		if (materialCount) related.push(`${materialCount} learning material(s)`);
		if (videoCount) related.push(`${videoCount} video(s)`);
		if (related.length > 0 && !force) {
			return res.status(409).json({ error: 'Has associated entities', related, message: `This topic has ${related.join(', ')}. Delete them all?` });
		}
		if (force && related.length > 0) {
			await prisma.$transaction(async (tx) => {
				const qIds = (await tx.question.findMany({ where: { OR: [{ topicId: id }, { topics: { some: { id } } }] }, select: { id: true } })).map(q => q.id);
				if (qIds.length) {
					await tx.mcqOption.deleteMany({ where: { questionId: { in: qIds } } });
					await tx.examAnswer.deleteMany({ where: { questionId: { in: qIds } } });
					await tx.examQuestion.deleteMany({ where: { questionId: { in: qIds } } });
					await tx.question.deleteMany({ where: { id: { in: qIds } } });
				}
				await tx.learningMaterial.deleteMany({ where: { topicId: id } });
				await tx.concept.deleteMany({ where: { topicId: id } });
				await tx.video.deleteMany({ where: { topicId: id } });
				await tx.revisionSummary.deleteMany({ where: { topicId: id } });
				await tx.topic.delete({ where: { id } });
			});
			return res.json({ ok: true });
		}
		await prisma.topic.delete({ where: { id } });
		return res.json({ ok: true });
	});
  router.post('/topics/reorder', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const ids = (req.body?.ids ?? []).filter(Boolean);
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids required' });
    await prisma.$transaction(ids.map((id, idx) => prisma.topic.update({ where: { id }, data: { order: idx + 1 } })));
    return res.json({ ok: true });
  });

  // Learning Materials
  router.get('/topics/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const topic = await prisma.topic.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        level: true,
        order: true,
        moduleNumber: true,
        moduleId: true,
        createdAt: true,
        updatedAt: true,
        module: {
          select: { id: true, name: true, level: true, order: true, createdAt: true, updatedAt: true }
        },
        materials: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        revisionSummaries: { orderBy: { createdAt: 'desc' } },
        videos: { orderBy: { createdAt: 'desc' } }
      }
    });
    if (!topic) return res.status(404).json({ error: 'Not found' });
    // Count practice questions
    const questionCount = await prisma.question.count({ where: { topicId: id } });
    return res.json({ topic, questionCount });
  });
  router.get('/topics/:id/materials', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const topicId = req.params.id;
    const materials = await prisma.learningMaterial.findMany({
      where: { topicId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }]
    });
    const etaSeconds = (materials || []).reduce((acc, m) => acc + (m.estimatedSeconds || 0), 0);
    return res.json({ materials, etaSeconds });
  });
  router.post('/topics/:id/materials', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const topicId = req.params.id;
    const schema = z.object({
      kind: z.enum(['LINK','PDF','VIDEO','IMAGE','HTML']),
      title: z.string().min(2),
      // Accept relative paths from uploader or absolute URLs
      url: z.string().min(1).optional(),
      contentHtml: z.string().optional(),
      imageUrl: z.string().min(1).optional(),
      // time estimation inputs (optional)
      estimatedSeconds: z.number().int().positive().optional(),
      estimatedMinutes: z.number().int().positive().optional(),
      durationSec: z.number().int().positive().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const max = await prisma.learningMaterial.findFirst({ where: { topicId }, orderBy: { order: 'desc' }, select: { order: true } });
    const nextOrder = (max?.order ?? 0) + 1;
    const payload = parse.data;
    const estimatedSeconds = computeEstimatedSeconds(payload.kind, payload);
    const material = await prisma.learningMaterial.create({
      data: {
        topicId,
        order: nextOrder,
        kind: payload.kind,
        title: payload.title,
        url: payload.url ?? null,
        contentHtml: payload.contentHtml ?? null,
        imageUrl: payload.imageUrl ?? null,
        estimatedSeconds
      }
    });
    return res.status(201).json({ material });
  });
  router.put('/materials/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const schema = z.object({
      kind: z.enum(['LINK','PDF','VIDEO','IMAGE','HTML']).optional(),
      title: z.string().min(2).optional(),
      url: z.string().nullable().optional(),
      contentHtml: z.string().nullable().optional(),
      imageUrl: z.string().nullable().optional(),
      order: z.number().int().optional(),
      // time estimation inputs (optional)
      estimatedSeconds: z.number().int().positive().nullable().optional(),
      estimatedMinutes: z.number().int().positive().optional(),
      durationSec: z.number().int().positive().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const existing = await prisma.learningMaterial.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Not found' });
    const payload = parse.data;
    // Recompute estimate if any relevant field provided
    let estimatedSeconds = existing.estimatedSeconds ?? null;
    const needsRecompute = typeof payload.estimatedSeconds !== 'undefined'
      || typeof payload.estimatedMinutes !== 'undefined'
      || typeof payload.durationSec !== 'undefined'
      || (typeof payload.contentHtml !== 'undefined')
      || (payload.kind && payload.kind !== existing.kind);
    if (needsRecompute) {
      estimatedSeconds = computeEstimatedSeconds(payload.kind ?? existing.kind, {
        ...payload,
        contentHtml: (typeof payload.contentHtml !== 'undefined') ? payload.contentHtml ?? undefined : existing.contentHtml ?? undefined
      });
    }
    const material = await prisma.learningMaterial.update({
      where: { id },
      data: {
        ...(payload.kind ? { kind: payload.kind } : {}),
        ...(typeof payload.title !== 'undefined' ? { title: payload.title } : {}),
        ...(typeof payload.url !== 'undefined' ? { url: payload.url } : {}),
        ...(typeof payload.contentHtml !== 'undefined' ? { contentHtml: payload.contentHtml } : {}),
        ...(typeof payload.imageUrl !== 'undefined' ? { imageUrl: payload.imageUrl } : {}),
        ...(typeof payload.order !== 'undefined' ? { order: payload.order } : {}),
        ...(estimatedSeconds != null ? { estimatedSeconds } : {})
      }
    });
    return res.json({ material });
  });
  router.delete('/materials/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    await prisma.learningMaterial.delete({ where: { id } });
    return res.json({ ok: true });
  });

  // Concepts
  router.get('/concepts', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const topicId = (req.query.topicId ?? '').toString().trim() || undefined;
    const moduleId = (req.query.moduleId ?? '').toString().trim() || undefined;
    const courseId = (req.query.courseId ?? '').toString().trim() || undefined;
    const q = (req.query.q ?? '').toString().trim() || undefined;
    const where = {};
    if (topicId) where.topicId = topicId;
    if (moduleId) where.topic = { ...where.topic, moduleId };
    if (courseId) where.topic = { ...where.topic, courseId };
    if (q) where.name = { contains: q, mode: 'insensitive' };
    const concepts = await prisma.concept.findMany({
      where,
      include: {
        topic: {
          select: {
            id: true, name: true, moduleId: true, courseId: true,
            module: { select: { id: true, name: true, volumeId: true, volume: { select: { id: true, name: true, description: true } } } },
            course: { select: { id: true, name: true, level: true } }
          }
        },
        materials: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }
      },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }]
    });
    return res.json({ concepts });
  });
  router.post('/concepts', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      topicId: z.string().min(1),
      order: z.number().int().optional(),
      losCode: z.string().optional(),
      commandWord: z.string().optional(),
      learningOutcomeStatement: z.string().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const { name, topicId, order, losCode, commandWord, learningOutcomeStatement } = parse.data;
    const topic = await prisma.topic.findUnique({ where: { id: topicId } });
    if (!topic) return res.status(404).json({ error: 'Topic not found' });
    let nextOrder = order;
    if (nextOrder == null) {
      const max = await prisma.concept.findFirst({ where: { topicId }, orderBy: { order: 'desc' }, select: { order: true } });
      nextOrder = (max?.order ?? 0) + 1;
    } else {
      const dup = await prisma.concept.findFirst({ where: { topicId, order: nextOrder } });
      if (dup) return res.status(400).json({ error: `Order ${nextOrder} is already taken by another concept in this topic` });
    }
    const concept = await prisma.concept.create({ data: { name, topicId, order: nextOrder, losCode, commandWord, learningOutcomeStatement }, include: { topic: true } });
    return res.status(201).json({ concept });
  });
  router.put('/concepts/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const schema = z.object({
      name: z.string().min(2).optional(),
      order: z.number().int().optional(),
      losCode: z.string().optional().nullable(),
      commandWord: z.string().optional().nullable(),
      learningOutcomeStatement: z.string().optional().nullable()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    // Check for duplicate order in same topic (exclude self)
    if (typeof parse.data.order !== 'undefined' && parse.data.order != null) {
      const existing = await prisma.concept.findUnique({ where: { id }, select: { topicId: true } });
      if (existing) {
        const dup = await prisma.concept.findFirst({ where: { topicId: existing.topicId, order: parse.data.order, id: { not: id } } });
        if (dup) return res.status(400).json({ error: `Order ${parse.data.order} is already taken by another concept in this topic` });
      }
    }
    const concept = await prisma.concept.update({ where: { id }, data: parse.data, include: { topic: true } });
    return res.json({ concept });
  });
  router.delete('/concepts/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const force = req.query.force === 'true';
    const materialCount = await prisma.learningMaterial.count({ where: { conceptId: id } });
    if (materialCount > 0 && !force) {
      return res.status(409).json({ error: 'Has associated entities', related: [`${materialCount} learning material(s)`], message: `This concept has ${materialCount} learning material(s). Delete them all?` });
    }
    if (force && materialCount > 0) {
      await prisma.learningMaterial.deleteMany({ where: { conceptId: id } });
    }
    await prisma.concept.delete({ where: { id } });
    return res.json({ ok: true });
  });
  router.get('/concepts/:id/materials', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const conceptId = req.params.id;
    const materials = await prisma.learningMaterial.findMany({
      where: { conceptId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }]
    });
    const etaSeconds = (materials || []).reduce((acc, m) => acc + (m.estimatedSeconds || 0), 0);
    return res.json({ materials, etaSeconds });
  });
  router.post('/concepts/:id/materials', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const conceptId = req.params.id;
    const concept = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!concept) return res.status(404).json({ error: 'Concept not found' });
    const schema = z.object({
      kind: z.enum(['LINK','PDF','VIDEO','IMAGE','HTML']),
      title: z.string().min(2),
      url: z.string().min(1).optional(),
      contentHtml: z.string().optional(),
      imageUrl: z.string().min(1).optional(),
      estimatedSeconds: z.number().int().positive().optional(),
      estimatedMinutes: z.number().int().positive().optional(),
      durationSec: z.number().int().positive().optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const max = await prisma.learningMaterial.findFirst({ where: { conceptId }, orderBy: { order: 'desc' }, select: { order: true } });
    const nextOrder = (max?.order ?? 0) + 1;
    const payload = parse.data;
    const estimatedSeconds = computeEstimatedSeconds(payload.kind, payload);
    const material = await prisma.learningMaterial.create({
      data: {
        topicId: concept.topicId,
        conceptId,
        order: nextOrder,
        kind: payload.kind,
        title: payload.title,
        url: payload.url ?? null,
        contentHtml: payload.contentHtml ?? null,
        imageUrl: payload.imageUrl ?? null,
        estimatedSeconds
      }
    });
    return res.status(201).json({ material });
  });

	// Questions (MCQ or Vignette-based, CR)
	function escapeCsvCell(v) {
		const s = String(v ?? '');
		if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
		return s;
	}
	function parseCsv(content) {
		const rows = [];
		let i = 0;
		let cell = '';
		let row = [];
		let inQuotes = false;
		while (i < content.length) {
			const ch = content[i];
			const next = content[i + 1];
			if (inQuotes) {
				if (ch === '"' && next === '"') {
					cell += '"';
					i += 2;
					continue;
				}
				if (ch === '"') {
					inQuotes = false;
					i += 1;
					continue;
				}
				cell += ch;
				i += 1;
				continue;
			}
			if (ch === '"') {
				inQuotes = true;
				i += 1;
				continue;
			}
			if (ch === ',') {
				row.push(cell);
				cell = '';
				i += 1;
				continue;
			}
			if (ch === '\n') {
				row.push(cell);
				rows.push(row);
				row = [];
				cell = '';
				i += 1;
				continue;
			}
			if (ch === '\r' && next === '\n') {
				row.push(cell);
				rows.push(row);
				row = [];
				cell = '';
				i += 2;
				continue;
			}
			cell += ch;
			i += 1;
		}
		if (cell.length > 0 || row.length > 0) {
			row.push(cell);
			rows.push(row);
		}
		return rows;
	}

	router.get('/questions/template.csv', requireAuth(), requireRole('ADMIN'), async (_req, res) => {
		const headers = [
			'topic_id',
			'question_text',
			'question_type',
			'answers',
			'correct_answer',
			'difficulty',
			'marks'
		];
		const sample = [
			'',
			'What is 2+2?',
			'MCQ',
			'1|2|3|4',
			'4',
			'EASY',
			'1'
		];
		const csv = `${headers.join(',')}\n${sample.map(escapeCsvCell).join(',')}\n`;
		res.setHeader('Content-Type', 'text/csv; charset=utf-8');
		res.setHeader('Content-Disposition', 'attachment; filename="question_template.csv"');
		return res.send(csv);
	});

	router.get('/questions/template.xlsx', requireAuth(), requireRole('ADMIN'), async (_req, res) => {
		// Column order: QID, Difficulty, LOS, Trace (Section), Trace (Page), Question (Stem), A, B, C, Correct, Key Formula(s), Worked Solution (concise), topic_id
		const headers = ['QID', 'Difficulty', 'LOS', 'Trace (Section)', 'Trace (Page)', 'Question (Stem)', 'A', 'B', 'C', 'Correct', 'Key Formula(s)', 'Worked Solution (concise)', 'topic_id'];
		// Difficulty: 1 = EASY, 2 = MEDIUM, 3 = HARD
		const sampleData = [
			['IND9-001', 1, 't-test for correlation', 'Section 4.2', '125', 'Sample correlation r=0.35 with n=28. Test H0: ρ=0. The t-statistic is:', '1.91', '2.10', '1.71', 'A', 't = r√((n-2)/(1-r²))', 't=1.9052.', ''],
			['IND9-002', 2, 'Chi-square test of independence', 'Section 5.1', '180', '2×2 table observed: [[40,10],[20,30]]. χ² statistic is closest to:', '16.67', '18.33', '15.00', 'A', 'χ² = Σ (O-E)²/E', 'χ²=16.666...≈7.', ''],
			['IND9-003', 3, 'Hypothesis testing', 'Section 6.3', '210', 'A sample has mean 52, std 8, n=64. Test if population mean > 50 at 5% level:', 'Reject H0', 'Fail to reject H0', 'Inconclusive', 'A', 'z = (x̄ - μ) / (σ/√n)', 'z=2, p<0.05, reject.', '']
		];
		const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleData]);
		ws['!cols'] = [
			{ wch: 12 },  // QID
			{ wch: 10 },  // Difficulty
			{ wch: 25 },  // LOS
			{ wch: 15 },  // Trace (Section)
			{ wch: 12 },  // Trace (Page)
			{ wch: 50 },  // Question (Stem)
			{ wch: 20 },  // A
			{ wch: 20 },  // B
			{ wch: 20 },  // C
			{ wch: 8 },   // Correct
			{ wch: 25 },  // Key Formula(s)
			{ wch: 30 },  // Worked Solution
			{ wch: 30 }   // topic_id
		];
		const wb = XLSX.utils.book_new();
		XLSX.utils.book_append_sheet(wb, ws, 'Questions');
		const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
		res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
		res.setHeader('Content-Disposition', 'attachment; filename="question_template.xlsx"');
		return res.send(buf);
	});

	router.post('/questions/bulk-upload', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({ csv: z.string().min(1).optional(), xlsx: z.string().min(1).optional() });
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		let rows = [];
		if (parse.data.xlsx) {
			try {
				const buf = Buffer.from(parse.data.xlsx, 'base64');
				const wb = XLSX.read(buf, { type: 'buffer' });
				const ws = wb.Sheets[wb.SheetNames[0]];
				rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
			} catch (e) {
				return res.status(400).json({ error: 'Invalid Excel file format' });
			}
		} else if (parse.data.csv) {
			rows = parseCsv(parse.data.csv);
		} else {
			return res.status(400).json({ error: 'Must provide csv or xlsx content' });
		}

		if (rows.length < 2) return res.status(400).json({ error: 'File must include header and at least one data row' });

		const headerRaw = rows[0].map(h => (h ?? '').toString().trim().toLowerCase());
		const header = headerRaw.map(h => {
			if (h === 'question (stem)' || h === 'question_stem' || h === 'stem') return 'question_text';
			if (h === 'a') return 'option_a';
			if (h === 'b') return 'option_b';
			if (h === 'c') return 'option_c';
			if (h === 'd') return 'option_d';
			if (h === 'key formula(s)' || h === 'key_formulas' || h === 'keyformulas') return 'key_formulas';
			if (h === 'worked solution (concise)' || h === 'worked_solution' || h === 'workedsolution') return 'worked_solution';
			if (h === 'trace (section)' || h === 'trace_section' || h === 'tracesection') return 'trace_section';
			if (h === 'trace (page)' || h === 'trace_page' || h === 'tracepage') return 'trace_page';
			return h.replace(/\s+/g, '_');
		});

		const idx = (name) => header.indexOf(name);
		const hasNewFormat = idx('option_a') >= 0 || idx('qid') >= 0;
		const hasOldFormat = idx('question_text') >= 0 && idx('question_type') >= 0;

		if (!hasNewFormat && !hasOldFormat) {
			return res.status(400).json({ error: 'Invalid template format. Use the Excel template from the download.' });
		}

		// Difficulty mapping: 1=EASY, 2=MEDIUM, 3=HARD (or text values)
		const mapDifficulty = (val) => {
			const v = String(val ?? '').trim();
			if (v === '1' || v.toUpperCase() === 'EASY') return 'EASY';
			if (v === '2' || v.toUpperCase() === 'MEDIUM') return 'MEDIUM';
			if (v === '3' || v.toUpperCase() === 'HARD') return 'HARD';
			return v.toUpperCase();
		};

		const errors = [];
		let createdCount = 0;

		for (let r = 1; r < rows.length; r++) {
			const row = rows[r];
			if (!row || row.every(c => !String(c ?? '').trim())) continue;
			const get = (col) => (row[idx(col)] ?? '').toString().trim();
			const rowNum = r + 1;

			let topicId, questionText, questionType, difficulty, marks, options, correctAnswer;
			let qid = '', los = '', traceSection = '', tracePage = '', keyFormulas = '', workedSolution = '';

			if (hasNewFormat && idx('option_a') >= 0) {
				topicId = get('topic_id');
				questionText = get('question_text');
				difficulty = mapDifficulty(get('difficulty'));
				qid = get('qid') || '';
				los = get('los') || '';
				traceSection = get('trace_section') || '';
				tracePage = get('trace_page') || '';
				keyFormulas = get('key_formulas') || '';
				workedSolution = get('worked_solution') || '';

				const optA = get('option_a');
				const optB = get('option_b');
				const optC = get('option_c');
				const optD = idx('option_d') >= 0 ? get('option_d') : '';
				options = [optA, optB, optC, optD].filter(Boolean);

				// Map correct answer: A->optA, B->optB, C->optC, D->optD
				const correctRaw = get('correct').toUpperCase().trim();
				if (correctRaw === 'A') correctAnswer = optA;
				else if (correctRaw === 'B') correctAnswer = optB;
				else if (correctRaw === 'C') correctAnswer = optC;
				else if (correctRaw === 'D') correctAnswer = optD;
				else correctAnswer = correctRaw; // fallback to literal value

				questionType = options.length > 0 ? 'MCQ' : 'CONSTRUCTED_RESPONSE';
				marks = idx('marks') >= 0 ? Number(get('marks') || 1) : 1;
			} else {
				topicId = get('topic_id');
				questionText = get('question_text');
				questionType = get('question_type');
				const answersRaw = idx('answers') >= 0 ? get('answers') : '';
				correctAnswer = idx('correct_answer') >= 0 ? get('correct_answer') : '';
				difficulty = mapDifficulty(get('difficulty'));
				marks = Number(get('marks') || 1);
				options = answersRaw ? answersRaw.split('|').map(s => s.trim()).filter(Boolean) : [];

				qid = idx('qid') >= 0 ? get('qid') : '';
				los = idx('los') >= 0 ? get('los') : '';
				traceSection = idx('trace_section') >= 0 ? get('trace_section') : '';
				tracePage = idx('trace_page') >= 0 ? get('trace_page') : '';
				keyFormulas = idx('key_formulas') >= 0 ? get('key_formulas') : '';
				workedSolution = idx('worked_solution') >= 0 ? get('worked_solution') : '';
			}

			if (!topicId) {
				errors.push({ row: rowNum, error: 'Missing required topic_id' });
				continue;
			}
			if (!questionText) {
				errors.push({ row: rowNum, error: 'question_text/Question (Stem) required' });
				continue;
			}
			if (!['EASY', 'MEDIUM', 'HARD'].includes(difficulty)) {
				errors.push({ row: rowNum, error: `Invalid difficulty: ${difficulty}. Must be 1 (EASY), 2 (MEDIUM), 3 (HARD) or text EASY/MEDIUM/HARD` });
				continue;
			}
			if (!Number.isFinite(marks) || marks <= 0) {
				errors.push({ row: rowNum, error: 'points must be a positive number' });
				continue;
			}

			const normalizedType = questionType === 'TRUE_FALSE' ? 'MCQ' :
				(questionType === 'SHORT_ANSWER' ? 'CONSTRUCTED_RESPONSE' : (questionType || 'MCQ'));

			if (!['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE'].includes(normalizedType)) {
				errors.push({ row: rowNum, error: `Unsupported question_type: ${questionType}` });
				continue;
			}

			if (normalizedType !== 'CONSTRUCTED_RESPONSE') {
				if (options.length < 2) {
					errors.push({ row: rowNum, error: 'At least 2 answer options required (A, B columns or answers column with | separator)' });
					continue;
				}
				if (!correctAnswer) {
					errors.push({ row: rowNum, error: 'Correct answer required for MCQ (use A, B, C, or D in Correct column)' });
					continue;
				}
				if (!options.includes(correctAnswer)) {
					errors.push({ row: rowNum, error: `Correct answer "${correctAnswer}" must match one of the options exactly` });
					continue;
				}
			}

			try {
				const pathIds = await deriveQuestionPathIdsFromTopic(topicId);
				if (!pathIds.courseId || !pathIds.volumeId || !pathIds.moduleId) {
					throw new Error('Topic path is incomplete. Ensure topic has module and module has volume.');
				}

				const { courseId, volumeId, moduleId } = pathIds;
				const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, level: true } });
				if (!course) throw new Error('Derived course not found');

				await prisma.$transaction(async (tx) => {
					const created = await tx.question.create({
						data: {
							stem: questionText,
							type: normalizedType,
							level: course.level,
							difficulty,
							marks,
							topicId,
							courseId,
							volumeId,
							moduleId,
							topics: { connect: [{ id: topicId }] },
							qid: qid || null,
							los: los || null,
							traceSection: traceSection || null,
							tracePage: tracePage || null,
							keyFormulas: keyFormulas || null,
							workedSolution: workedSolution || null
						}
					});
					if (normalizedType !== 'CONSTRUCTED_RESPONSE' && options.length > 0) {
						await tx.mcqOption.createMany({
							data: options.map((opt, position) => ({
								questionId: created.id,
								text: opt,
								isCorrect: opt === correctAnswer,
								position
							}))
						});
					}
				});

				createdCount += 1;
			} catch (e) {
				errors.push({ row: rowNum, error: e?.message ?? String(e) });
			}
		}

		return res.json({ created: createdCount, errors });
	});

	router.get('/questions', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const q = (req.query.q ?? '').toString().trim();
		const topicId = req.query.topicId?.toString();
		const topicIds = req.query.topicIds?.toString();
		const level = req.query.level?.toString();
		const courseId = req.query.courseId?.toString();
		const volumeId = req.query.volumeId?.toString();
		const moduleId = req.query.moduleId?.toString();
		const difficulty = req.query.difficulty?.toString();
		const difficulties = req.query.difficulties?.toString();
		const type = req.query.type?.toString();
		const types = req.query.types?.toString();
		const aiGenerated = req.query.aiGenerated?.toString() === 'true';
		const page = Math.max(1, parseInt(req.query.page, 10) || 1);
		const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 20));
		const topicIdList = topicIds ? topicIds.split(',').filter(Boolean) : (topicId ? [topicId] : []);
		const difficultyList = difficulties ? difficulties.split(',').filter(Boolean) : (difficulty ? [difficulty] : []);
		const typeList = types ? types.split(',').filter(Boolean) : (type ? [type] : []);

		// Only show top-level questions (parentId IS NULL). Sub-questions are hidden.
		const where = {
			AND: [
				{ parentId: null },
				q ? {
					OR: [
						{ stem: { contains: q, mode: 'insensitive' } },
						{ vignetteText: { contains: q, mode: 'insensitive' } }
					]
				} : {},
				topicIdList.length > 0 ? { OR: [{ topicId: { in: topicIdList } }, { topics: { some: { id: { in: topicIdList } } } }] } : {},
				level ? { level } : {},
				courseId ? { courseId } : {},
				volumeId ? { volumeId } : {},
				moduleId ? { moduleId } : {},
				difficultyList.length > 0 ? { difficulty: { in: difficultyList } } : {},
				typeList.length > 0 ? { type: { in: typeList } } : {},
				aiGenerated ? { isAiGenerated: true } : {}
			]
		};

		const [total, questions] = await Promise.all([
			prisma.question.count({ where }),
			prisma.question.findMany({
				where,
				orderBy: { createdAt: 'desc' },
				skip: (page - 1) * pageSize,
				take: pageSize,
				include: {
					options: { orderBy: { position: 'asc' } },
					topics: { select: { id: true, name: true } },
					concepts: { select: { id: true, name: true, topicId: true } },
					_count: { select: { children: true } }
				}
			})
		]);

		// Attach _childCount for UI display
		const mapped = questions.map(q => ({
			...cleanQuestionFields(q),
			_childCount: q._count?.children ?? 0
		}));

		return res.json({ questions: mapped, total, logicalTotal: total });
	});
	router.post('/questions', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			stem: z.string().min(1),
			type: z.enum(['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']),
			level: z.enum(['NONE','LEVEL1', 'LEVEL2', 'LEVEL3']),
			difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
			topicId: z.string().optional(),
			topicIds: z.array(z.string()).optional(),
			marks: z.number().int().positive().optional(),
			orderIndex: z.number().int().nonnegative().optional(),
			parentId: z.string().optional(),
			vignetteText: z.string().optional(),
			imageUrl: z.string().url().optional().nullable(),
			options: z.array(z.object({ text: z.string(), isCorrect: z.boolean() })).optional(),
			// Sub-questions array (for creating parent + children in one call)
			subQuestions: z.array(z.object({
				stem: z.string().min(1),
				marks: z.number().int().positive().optional(),
				options: z.array(z.object({ text: z.string(), isCorrect: z.boolean(), rationale: z.string().optional().nullable() })).optional(),
				qid: z.string().optional().nullable(),
				difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
				los: z.string().optional().nullable(),
				traceSection: z.string().optional().nullable(),
				tracePage: z.string().optional().nullable(),
				keyFormulas: z.string().optional().nullable(),
				workedSolution: z.string().optional().nullable(),
				questionGuidelines: z.string().optional().nullable(),
				output: z.string().optional().nullable(),
				topicId: z.string().optional().nullable(),
				conceptIds: z.array(z.string()).optional()
			})).optional(),
			qid: z.string().optional().nullable(),
			los: z.string().optional().nullable(),
			traceSection: z.string().optional().nullable(),
			tracePage: z.string().optional().nullable(),
			keyFormulas: z.string().optional().nullable(),
			workedSolution: z.string().optional().nullable(),
			conceptIds: z.array(z.string()).optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const { vignetteText, parentId, options, subQuestions, qid, los, traceSection, tracePage, keyFormulas, workedSolution, orderIndex, topicIds: rawTopicIds, conceptIds, ...q } = parse.data;
		// Clean AI-generated HTML before persisting (collapse stacked <br>, empty paragraphs)
		if (q.stem) q.stem = cleanQuestionHtml(q.stem);
		if (vignetteText) parse.data.vignetteText = cleanQuestionHtml(vignetteText);
		if (keyFormulas) parse.data.keyFormulas = cleanQuestionHtml(keyFormulas);
		if (workedSolution) parse.data.workedSolution = cleanQuestionHtml(workedSolution);
		if (Array.isArray(options)) parse.data.options = options.map(o => ({ ...o, text: cleanQuestionHtml(o.text) }));
		if (Array.isArray(subQuestions)) parse.data.subQuestions = subQuestions.map(sq => ({
			...sq,
			stem: cleanQuestionHtml(sq.stem),
			options: Array.isArray(sq.options) ? sq.options.map(o => ({ ...o, text: normalizeOptionText(cleanQuestionHtml(o.text)).text })) : sq.options
		}));
		// Resolve topic IDs: prefer topicIds array, fall back to single topicId
		const resolvedTopicIds = (Array.isArray(rawTopicIds) && rawTopicIds.length > 0) ? rawTopicIds : (q.topicId ? [q.topicId] : []);
		if (resolvedTopicIds.length === 0) {
			return res.status(400).json({ error: 'At least one topic is required (topicId or topicIds)' });
		}
		const primaryTopicId = resolvedTopicIds[0];
		const pathIds = await deriveQuestionPathIdsFromTopic(primaryTopicId);
		if (!pathIds.courseId || !pathIds.volumeId || !pathIds.moduleId) {
			return res.status(400).json({ error: 'Topic path is incomplete. Ensure topic has module and module has volume.' });
		}

		// If parentId is provided, validate it exists
		if (parentId) {
			const parent = await prisma.question.findUnique({ where: { id: parentId }, select: { id: true } });
			if (!parent) return res.status(400).json({ error: 'Parent question not found' });
		}

		const resolvedConceptIds = Array.isArray(conceptIds) && conceptIds.length > 0 ? conceptIds : [];
		const question = await prisma.question.create({
			data: {
				...q,
				topicId: primaryTopicId,
				...pathIds,
				topics: { connect: resolvedTopicIds.map(id => ({ id })) },
				...(resolvedConceptIds.length > 0 ? { concepts: { connect: resolvedConceptIds.map(id => ({ id })) } } : {}),
				parentId: parentId || null,
				vignetteText: parse.data.vignetteText || null,
				orderIndex: typeof orderIndex === 'number' ? orderIndex : 0,
				imageUrl: parse.data.imageUrl || null,
				qid: qid || null,
				los: los || null,
				traceSection: traceSection || null,
				tracePage: tracePage || null,
				keyFormulas: parse.data.keyFormulas || null,
				workedSolution: parse.data.workedSolution || null
			}
		});

		// Create MCQ options for standalone MCQ or parent vignette question itself (if any)
		if (q.type === 'MCQ' && parse.data.options && parse.data.options.length) {
			await prisma.mcqOption.createMany({
				data: parse.data.options.map((o, position) => ({ questionId: question.id, text: normalizeOptionText(o.text).text, isCorrect: o.isCorrect, position }))
			});
		}

		// Create sub-questions if provided (for vignette/constructed bundles created in one call)
		if (Array.isArray(parse.data.subQuestions) && parse.data.subQuestions.length > 0 && !parentId) {
			for (let i = 0; i < parse.data.subQuestions.length; i++) {
				const sq = parse.data.subQuestions[i];
				const childTopicId = sq.topicId || primaryTopicId;
				const childPathIds = sq.topicId && sq.topicId !== primaryTopicId ? await deriveQuestionPathIdsFromTopic(sq.topicId) : pathIds;
				const childConceptIds = Array.isArray(sq.conceptIds) ? sq.conceptIds : resolvedConceptIds;
				const child = await prisma.question.create({
					data: {
						stem: sq.stem,
						type: q.type === 'VIGNETTE_MCQ' ? 'MCQ' : 'CONSTRUCTED_RESPONSE',
						level: q.level,
						difficulty: sq.difficulty || q.difficulty,
						topicId: childTopicId,
						...childPathIds,
						topics: { connect: [{ id: childTopicId }] },
						...(childConceptIds.length ? { concepts: { connect: childConceptIds.map(cid => ({ id: cid })) } } : {}),
						parentId: question.id,
						orderIndex: i + 1,
						marks: sq.marks || 1,
						qid: sq.qid || null,
						los: sq.los || null,
						traceSection: sq.traceSection || null,
						tracePage: sq.tracePage || null,
						keyFormulas: cleanQuestionHtml(sq.keyFormulas || null),
						workedSolution: cleanQuestionHtml(sq.workedSolution || null),
						questionGuidelines: sq.questionGuidelines || null,
						output: sq.output || null
					}
				});
				// Create MCQ options for vignette sub-questions
				if (q.type === 'VIGNETTE_MCQ' && sq.options && sq.options.length) {
					await prisma.mcqOption.createMany({
						data: sq.options.map((o, position) => ({ questionId: child.id, text: normalizeOptionText(o.text).text, isCorrect: o.isCorrect, position, rationale: normalizeOptionRationale(o.rationale) }))
					});
				}
			}
		}

		const full = await prisma.question.findUnique({
			where: { id: question.id },
			include: {
				options: { orderBy: { position: 'asc' } },
				children: {
					orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
					include: { options: { orderBy: { position: 'asc' } } }
				}
			}
		});
		return res.status(201).json({ question: full });
	});

	// Generate questions using OpenAI (admin only)
	router.post('/questions/generate-ai', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			courseId: z.string(),
			volumeId: z.string().optional(),
			topicId: z.string().optional(),
			topicIds: z.array(z.string()).optional(),
			conceptIds: z.array(z.string()).optional(),
			questionType: z.enum(['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']),
			difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
			difficulties: z.array(z.enum(['EASY', 'MEDIUM', 'HARD'])).optional(),
			count: z.coerce.number().int().min(1).max(10),
			model: z.string().optional(),
			provider: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const { courseId, volumeId, topicId, topicIds, conceptIds, questionType, difficulty, difficulties, count, model, provider } = parse.data;
		const aiProvider = provider || await ai.getActiveProvider(prisma);
		const aiModel = model || await ai.getActiveModel(prisma) || ai.getDefaultModel(aiProvider);
		const diffList = Array.isArray(difficulties) && difficulties.length
			? difficulties
			: (difficulty ? [difficulty] : ['MEDIUM']);

		const apiKey = await ai.getAIApiKey(prisma, aiProvider);
		if (!apiKey) return res.status(400).json({ error: `AI API key not configured for ${aiProvider}. Set it in .env or in Admin settings.` });

		const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, level: true } });
		if (!course) return res.status(400).json({ error: 'Course not found' });
		let topicIdList = Array.isArray(topicIds) && topicIds.length
			? topicIds
			: (topicId ? [topicId] : []);
		// If no topics selected, auto-resolve from course modules and randomly sample
		if (topicIdList.length === 0) {
			const autoTopics = await prisma.topic.findMany({
				where: { courseId, ...(volumeId ? { module: { volumeId } } : {}) },
				select: { id: true },
				orderBy: { order: 'asc' }
			});
			topicIdList = autoTopics.map(t => t.id);
			if (topicIdList.length === 0) return res.status(400).json({ error: 'No topics found for the selected course/volume' });
			// Shuffle to randomize which topics are used (avoids always picking first ones)
			for (let i = topicIdList.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[topicIdList[i], topicIdList[j]] = [topicIdList[j], topicIdList[i]];
			}
			// Sample a reasonable subset so the AI focuses on different topics each run
			const maxTopics = questionType === 'VIGNETTE_MCQ' ? Math.max(4, count * 4) : Math.max(3, count * 2);
			if (topicIdList.length > maxTopics) topicIdList = topicIdList.slice(0, maxTopics);
		}

		// Load and validate topics
		let selectedTopics = await prisma.topic.findMany({
			where: { id: { in: topicIdList } },
			select: { id: true, name: true, courseId: true, moduleId: true, module: { select: { name: true, volumeId: true } } }
		});
		if (selectedTopics.length !== topicIdList.length) return res.status(400).json({ error: 'One or more topics not found' });
		// Shuffle selectedTopics so round-robin assignment spreads across different topics each run
		for (let i = selectedTopics.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[selectedTopics[i], selectedTopics[j]] = [selectedTopics[j], selectedTopics[i]];
		}
		for (const t of selectedTopics) {
			if (t.courseId && t.courseId !== courseId) return res.status(400).json({ error: 'One or more topics do not belong to selected course' });
			if (volumeId && t.module?.volumeId && t.module.volumeId !== volumeId) return res.status(400).json({ error: 'One or more topics do not belong to selected volume' });
		}

		// Resolve volume name for better prompt context
		let volumeName = 'N/A';
		let effectiveVolumeId = volumeId;
		if (volumeId) {
			const vol = await prisma.volume.findUnique({ where: { id: volumeId }, select: { name: true } });
			if (vol) volumeName = vol.name;
		} else if (selectedTopics.length > 0 && selectedTopics[0].module?.volumeId) {
			effectiveVolumeId = selectedTopics[0].module.volumeId;
			const vol = await prisma.volume.findUnique({ where: { id: effectiveVolumeId }, select: { name: true } });
			if (vol) volumeName = vol.name;
		}

		// Load concepts for prompt context (must be before curriculum excerpt for topic-aware extraction)
		let legacyConcepts = [];
		if (Array.isArray(conceptIds) && conceptIds.length > 0) {
			legacyConcepts = await prisma.concept.findMany({ where: { id: { in: conceptIds } }, select: { id: true, name: true, topicId: true } });
		} else {
			legacyConcepts = await prisma.concept.findMany({ where: { topicId: { in: topicIdList } }, orderBy: [{ order: 'asc' }], select: { id: true, name: true, topicId: true } });
			// Shuffle auto-resolved concepts so prompt context varies each run
			for (let i = legacyConcepts.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[legacyConcepts[i], legacyConcepts[j]] = [legacyConcepts[j], legacyConcepts[i]];
			}
		}

		// Load curriculum document for fine-tuning (if uploaded for this course + volume)
		let curriculumExcerpt = '';
		if (effectiveVolumeId) {
			const currDoc = await prisma.curriculumDocument.findUnique({
				where: { courseId_volumeId: { courseId, volumeId: effectiveVolumeId } },
				select: { extractedText: true }
			});
			if (currDoc?.extractedText) {
				// Use topic-aware windowed extraction so relevant sections are found even in large PDFs
				// Reduce excerpt size for VIGNETTE_MCQ to speed up generation
				const excerptMaxChars = questionType === 'VIGNETTE_MCQ' ? 8000 : 40000;
				curriculumExcerpt = buildCurriculumExcerpt(
					currDoc.extractedText,
					selectedTopics.map(t => t.name),
					legacyConcepts.map(c => c.name),
					excerptMaxChars
				);
			}
		}
		const legacyConceptLabel = legacyConcepts.length > 0 ? legacyConcepts.map(c => c.name).join(', ') : 'All concepts under the selected topics';
		const levelLabel = (course.level || 'LEVEL1').replace('LEVEL', 'Level ');
		const levelRoman = cfaLevelRoman(course.level);
		const topicLabel = selectedTopics.map(t => t.name).join(', ');

		// Detect ethics topics — ethics questions must NEVER include tables (check volume, module, and topic names)
		const isEthics = [volumeName, ...selectedTopics.map(t => t.module?.name).filter(Boolean), ...selectedTopics.map(t => t.name)].some(n => n && /ethics/i.test(n));
		const typeLabel = questionType === 'MCQ'
			? 'Multiple choice (MCQ) with exactly 3 options (A, B, C) and exactly one correct answer'
			: questionType === 'VIGNETTE_MCQ'
			? isEthics
				? 'Vignette / item-set (CFA Level ' + levelRoman + ' exam style): 250-650 PROSE word case study passage (vignetteText only — word count is prose words only, HTML tags/table markup do NOT count) with a named protagonist, EXACTLY 4 MCQ sub-questions with 3 choices (A,B,C) each, total 12 points. ETHICS vignette — purely narrative, NO tables/exhibits/charts.'
				: 'Vignette / item-set (CFA Level ' + levelRoman + ' exam style): 250-650 PROSE word case study passage (vignetteText only — word count is prose words only, HTML tags/table markup do NOT count) with a named protagonist, realistic exhibits, EXACTLY 4 MCQ sub-questions with 3 choices (A,B,C) each, total 12 points. At least 2 calculation questions, at least 1 interpretation question.'
			: 'Constructed response (written answer requiring calculations or explanations)';
		const difficultyLabel = diffList.join(', ');
		const difficultyInstructionBlock = buildDifficultyMandatoryBlock(diffList, { questionType, count });
		const singleDifficulty = diffList.length === 1 ? normalizeDifficultyValue(diffList[0]) : null;
		const curriculumSection = curriculumExcerpt
			? `\n\nCURRICULUM REFERENCE MATERIAL (THIS IS YOUR PRIMARY SOURCE — all questions MUST be grounded in this document):\n---\n${curriculumExcerpt}\n---\n`
			: '';
		const volPrompt = questionType === 'VIGNETTE_MCQ' ? getVolumeVignettePrompt(volumeName, levelRoman) : null;
		const prompt = `You are a senior CFA Level ${levelRoman} exam writer. Generate ORIGINAL exam-quality questions in JSON format. DO NOT copy third-party material..

CORE REQUIREMENTS:
- Professional exam quality — assess application, analysis, valuation, judgement
- Avoid trick questions, "All of the above", "None of the above"
- Numerical answers must match worked solution exactly
- Use UNIQUE fictional company names (invent fresh names each time)
- ALL metadata fields below are REQUIRED

${difficultyInstructionBlock}

FORMATTING RULES (STRICT) — these apply to ALL HTML in "vignetteText", "stem", options, explanations, and workedSolution:
- Do NOT insert blank paragraphs before or after an Exhibit.
- Do NOT use multiple <br> tags.
- Do NOT output <p>&nbsp;</p>.
- Place the exhibit immediately after the preceding paragraph.
- There must never be more than one blank line between paragraphs.
- The HTML must be compact with no unnecessary vertical spacing.

VIGNETTE REQUIREMENTS (for VIGNETTE_MCQ):
- 4 sub-questions (3 points each), total 12 points
- Protagonist: ${volPrompt ? volPrompt.roles : 'a financial professional'}
- UNIQUE randomly generated name and company — NEVER repeat names
- VOLUME / MODULE CONTEXT: The vignette MUST be explicitly grounded in the volume "${volumeName}". The opening line MUST be "${volumeName}". The case study content, protagonist's role, and business scenario must directly reflect the volume topic area.
- SUB-QUESTION GROUNDING RULE: Every sub-question MUST directly reference specific information, data, or exhibits from the vignette. No sub-question can ask about something not present in the vignette. For each sub-question, verify: "Can a candidate derive the answer using ONLY information provided in the vignette above?" If No, rewrite the sub-question.
- CALCULATION INPUT VERIFICATION: Every number used in workedSolution must appear EXPLICITLY in the vignetteText or an exhibit. After writing all 4 sub-questions, trace each number in each workedSolution back to its source in the vignette. If any input value is NOT explicitly stated in the vignette, add it to the vignette. Never assume the candidate knows standard values (e.g. risk-free rate, tax rate, market premium) — state them in the vignette.
- All information required to answer must be in the vignette
- Generate ONE realistic business scenario with rich detail — include background context, market conditions, specific dates, multiple data points, and professional reasoning.
- EXHIBITS / STATEMENTS (use in SOME vignettes — about 50% of the time, NOT every vignette):
  In some vignettes, include labeled Exhibit or Statement blocks within the vignetteText. These provide structured information that sub-questions can then ask about. At least 1-2 sub-questions MUST directly reference these exhibits/statements (e.g. "Based on Statement 2..." or "Which of the factors listed in Exhibit 2..." or "Which task would least likely conform to...").
  CONTENT TYPES — randomly vary the type used. A single vignette can mix multiple types (e.g. Requirements in one block and Tasks in another):
    • Statements: e.g. "Statement 1: The portfolio manager believes that..." / "Statement 2: Interest rates are expected to..."
    • Factors: e.g. "Factor 1: Credit spread volatility" / "Factor 2: Duration mismatch"
    • Requirements: e.g. "Requirement 1: All trades must be pre-approved..." / "Requirement 2: Client suitability must be documented..."
    • Recommendations: e.g. "Recommendation 1: Increase allocation to fixed income" / "Recommendation 2: Hedge currency exposure using forwards"
    • Observations: e.g. "Observation 1: The fund underperformed its benchmark by 200 bps" / "Observation 2: Tracking error has increased over the past quarter"
    • Tasks: e.g. "Task 1: systems are in place to detect violations of laws, rules, regulations, and firm policies;" / "Task 2: the firm has adequate documented compliance policies and procedures;" / "Task 3: inadequate procedures are identified and recommendations submitted to senior management"
  A vignette can have MULTIPLE blocks with DIFFERENT types — for example, one block lists Requirements for investment recommendations, and another block lists Tasks that a committee proposes. Sub-questions can ask about specific items from either block (e.g. "Which requirement is most appropriate to prevent..." or "Which task would least likely conform to...").
  SUB-QUESTION DESIGN FOR EXHIBITS/STATEMENTS: When exhibits/statements are included, at least 2 of the 4 sub-questions MUST directly ask about the labeled items. The answer options (A, B, C) should reference the items BY THEIR LABEL. Examples:
    - "Which of Kingfisher's proposed requirements is most appropriate?" → A. Requirement 1 / B. Requirement 2 / C. Requirement 3
    - "Which statement made by Chen is least accurate?" → A. Statement 1 / B. Statement 2 / C. Statement 3
    - "Which task would least likely conform to Standard IV(C)?" → A. Task 1 / B. Task 2 / C. Task 3
    - "Which factor is most relevant to the portfolio's underperformance?" → A. Factor 1 / B. Factor 2 / C. Factor 3
    - "Which recommendation is most consistent with the IPS?" → A. Recommendation 1 / B. Recommendation 2 / C. Recommendation 3
    - "Which observation best supports the analyst's conclusion?" → A. Observation 1 / B. Observation 2 / C. Observation 3
    The stem asks about correctness, accuracy, appropriateness, or conformity, and the options are the labeled items (e.g. "Statement 1", "Task 2", "Requirement 3"). This tests whether the student can evaluate each item against the relevant standard, concept, or principle.
  FORMAT: Use a heading <p><strong>Exhibit N: [Title]</strong></p>, then present items in a CLEAN TABLE with NO cell borders — only a top header line and bottom footer line. Use this exact style:
    <table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;margin:8px 0;">
    <thead><tr><th style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;">[Column Header]</th></tr></thead>
    <tbody><tr><td style="padding:4px 8px;text-align:left;border:none;"><strong>[Type] 1:</strong> [text]</td></tr>
    <tr><td style="padding:4px 8px;text-align:left;border:none;"><strong>[Type] 2:</strong> [text]</td></tr></tbody></table>
    The table must have NO internal cell borders, NO vertical lines — only a thin horizontal line under the header and at the bottom of the table. All rows must align cleanly. Include 1-3 exhibit/statement blocks when used. Place the Exhibit heading and its table IMMEDIATELY after the preceding paragraph — NO blank lines, <p>&nbsp;</p>, or <br> tags around the exhibit. Never stack multiple <br> tags.
- Never create questions before the vignette is complete.
- Do NOT shorten vignette. Vignettes under 250 prose words are REJECTED.
WORD COUNT VERIFICATION (do this before returning JSON):
- Strip all HTML tags from vignetteText mentally and count only the remaining prose words.
- If fewer than 250 prose words, EXPAND the case study by adding more background, additional scenarios, analyst observations, market context, or client constraints.
- If more than 650 prose words, trim slightly.
- Vignettes with tables: tables reduce visible prose — compensate by writing MORE narrative paragraphs around and between tables.
- Return the JSON only after vignetteText has at least 250 prose words.

${isEthics ? `- ETHICS: PURELY NARRATIVE — NO tables, exhibits, charts, <table> tags, <pre> tags` : `- Include realistic exhibits: financial statements, regression output, yield curves, valuation tables, client constraints
- TWO TABLE TYPES — choose the right style based on content:
  DATA TABLES (financial data, numbers, ratios): Use HTML <table> tags — randomly choose between these two styles per data table:
    Style A (Full borders): style="border-collapse:collapse;width:auto;border:1px solid #999;" with <th>/<td> style="border:1px solid #999;padding:4px 8px;"
    Style B (Top/bottom only): style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;" with <th> style="border-bottom:1px solid #000;padding:4px 8px;" and <td> style="padding:4px 8px;border:none;"
  CRITICAL TABLE STRUCTURE RULE — MULTIPLE COLUMNS: Data tables MUST use SEPARATE COLUMNS for each data attribute. NEVER cram all information into a single column. For example, a fund performance table MUST have columns like: Fund Type | Current Value | Commitment — NOT one column with "Venture Capital: Current Value: $120 million, Commitment: $80 million". Each distinct piece of data (name, value, ratio, date, amount, return, weight) gets its OWN column with a proper <th> header. Minimum 2 columns for any data table, typically 3-5 columns.
  EXHIBIT/STATEMENT TABLES (Statements, Factors, Requirements, Recommendations, Observations, Tasks): ALWAYS use clean style with NO cell borders — only header line and footer line:
    style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;" with <th> style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;" and <td> style="padding:4px 8px;text-align:left;border:none;"
- NO markdown pipe tables`}
- IMPORTANT: Question stems and option text must be plain language — do NOT include LaTeX formulas or math notation in stems/options. Formulas belong ONLY in keyFormulas and workedSolution.
${volPrompt ? `${volPrompt.questionDesign}\n${volPrompt.distractors}` : '- At least 2 calculation questions, 1 interpretation question\n- Distractors: common CFA mistakes'}
${curriculumExcerpt ? `CURRICULUM DOCUMENT RULES:
1. "los": Copy EXACT Learning Outcome Statement from document (verbs: describe, explain, calculate, etc.)
2. "tracePage": Use EXACT page from [PAGE N] markers (e.g. "p. 145")
3. "traceSection": EXACT section heading matching the assigned topic
4. LaTeX: Use \\( ... \\) for inline, \\[ ... \\] for block. \\frac, \\sigma, \\beta, \\alpha, \\sqrt, \\sum, \\cdot` : ''}

Context:
- Course: ${course.name} (${levelLabel})
- Volume: ${volumeName}
- Topics: ${topicLabel}
- Concepts: ${legacyConceptLabel}
- Type: ${typeLabel}
- Difficulty: ${difficultyLabel}
- Count: ${count}
${curriculumSection}
traceSection MUST match the assigned topic (e.g. "Standard I" topic → "Standard I(A)" section).

Return JSON with "items" key. Each question/sub-question MUST include:
- "stem": string (question text in plain language — NO LaTeX formulas, NO math notation. Use words like "calculate the present value" instead of showing the formula)
- "options": for MCQ: array of 3 objects { "text": string, "isCorrect": boolean } (plain text only — no formulas)
- "explanation": string
- "qid": string (unique ID like "Q-TOPIC-001")
- "los": string (EXACT learning outcome from document)
- "traceSection": string (EXACT section heading matching topic)
- "tracePage": string (EXACT page from [PAGE N] markers)
- "keyFormulas": string (key formula(s) using VALID LaTeX — e.g. "\\( PV = \\frac{CF_1}{(1+r)^{1}} + \\frac{CF_2}{(1+r)^{2}} \\)". ALL braces must be balanced.)
- "workedSolution": string (step-by-step worked solution using valid LaTeX for all math — be thorough)

CRITICAL — ANSWER CONSISTENCY RULE (MUST FOLLOW — VIOLATIONS PRODUCE HALLUCINATED ANSWERS):
For EVERY question (numerical OR text-based):
1. FIRST write the complete workedSolution with every step shown, using ONLY numbers explicitly stated in the vignette.
2. DERIVE the final answer (number or conclusion) from your worked solution.
3. The correct MCQ option (isCorrect: true) MUST match EXACTLY what your worked solution concludes.
4. NEVER pick the correct answer first and then write the solution — always solve first, then set the matching option as correct.
5. DOUBLE-CHECK: After generating each question, re-read the workedSolution's final line and verify the option marked isCorrect matches it. If the solution says "Portfolio B is preferred" then "Portfolio B" must be correct, NOT "Portfolio A".
6. DO NOT default to option A. The correct answer MUST be randomly distributed across positions A, B, and C. Aim for roughly 1/3 A, 1/3 B, 1/3 C across all questions. NEVER place the correct answer in position A for more than 2 consecutive questions. Vary the position deliberately.
7. For numerical questions: verify the exact number in the correct option appears in the worked solution. Common error: computing 12.17% in the solution but marking 11.16% as correct — this is WRONG.
8. For comparison questions (e.g. "which portfolio?"): the workedSolution must explicitly state which option wins, and THAT option must be marked isCorrect.
9. Distractor options must be plausible but different from the correct answer (e.g. common calculation errors, or the "losing" alternative in comparisons).
10. RANDOMIZATION CHECK: Before finalizing, count how many questions have A correct, B correct, C correct. If any letter has more than 50% of the correct answers, redistribute by reordering options in some questions.
11. FINAL ACCURACY VERIFICATION: Read each sub-question's workedSolution from start to finish. Check that every input number exists in the vignette. Recompute the final answer. Confirm isCorrect:true matches the recomputed answer. If ANY mismatch is found, fix the workedSolution or correct option BEFORE returning JSON.
Violating this rule produces hallucinated answers that damage student trust. Accuracy is mandatory.

For VIGNETTE_MCQ: items must be an array of ${count} objects, each with { "vignetteText": string, "questions": array of EXACTLY 4 MCQ sub-questions }. EVERY sub-question MUST include ALL these fields: "stem", "options", "qid", "los", "traceSection", "tracePage", "keyFormulas", "workedSolution", "explanation". These fields are REQUIRED on each sub-question — not just on the parent.
VIGNETTE MCQ QUALITY RULES:
- Exactly FOUR multiple-choice questions per vignette, three answer choices only (A, B, C)
- Total question value: 12 points
- MINIMUM 250 prose words in vignetteText (target 250–650). HTML tags and table markup do NOT count — only prose words count. Vignettes under 250 prose words are REJECTED.
- All information required to answer must be contained within the vignette
- IMPORTANT: Question stems and option text must be plain language — do NOT include LaTeX formulas or math notation in stems/options. Formulas belong ONLY in keyFormulas and workedSolution.
- LOS MATCHING RULE: Each sub-question's "los" MUST match the LEARNING OUTCOME STATEMENT for the specific topic being tested by THAT sub-question. If the sub-question tests topic "Inventory Valuation", the LOS must be the exact LOS for inventory valuation (e.g. "describe and apply inventory valuation methods under IFRS and US GAAP"). Do NOT use the same LOS for all 4 sub-questions — each sub-question (which tests a different topic/concept) must have its OWN LOS that matches its specific topic.
- SUB-QUESTION STATEMENT MATCHING: Each sub-question's "stem" MUST be answerable using only the information in the vignette. After writing the stem, verify: "Is all the data needed to answer this question present in the vignette?" If a stem asks "What is the expected return?" then the vignette MUST contain the inputs (risk-free rate, beta, market return, etc.). If any input is missing, add it to the vignette or rewrite the stem.

ADVANCED CFA LEVEL ${levelRoman} ITEM-SET DESIGN REQUIREMENTS:
The generated vignette must simulate a real CFA Level ${levelRoman} examination case. The candidate should feel they are analyzing a professional investment situation, not answering a textbook quiz.

Every vignette MUST contain:
1. A CENTRAL INVESTMENT PROBLEM — one of: portfolio allocation decision, valuation decision, risk assessment, investment recommendation, analyst disagreement, or client suitability decision.
2. MULTIPLE LAYERS OF INFORMATION — include relevant information, irrelevant information, conflicting information, and assumptions requiring judgement. The candidate must filter and interpret.
3. PROFESSIONAL UNCERTAINTY — the vignette should NOT immediately reveal the answer. Candidates must evaluate alternatives. Difficulty comes from interpretation, not confusing wording.

VIGNETTE WRITING STYLE — Write like CFA Institute curriculum examples:
- Include named investment professionals, institutional investors, investment committee discussions, analyst reports, portfolio constraints, market environment, economic assumptions.
- AVOID generic wording like "An investor wants to invest...". Instead write: "During a quarterly investment committee meeting, Sarah Williams, senior analyst at Horizon Capital, reviews..."

QUESTION COMPLEXITY REQUIREMENTS — The 4 sub-questions must NOT all test the same concept. Test different aspects, but ALL must match the SELECTED TARGET DIFFICULTY (see the MANDATORY TARGET DIFFICULTY block above):
  Question 1 — Analytical application of the main concept (calculate a key metric / identify the framework).
  Question 2 — Interpretation of exhibit information (compare alternatives, evaluate assumptions, understand implications).
  Question 3 — Multi-step calculation + interpretation (Step 1: calculate a metric → Step 2: interpret the result → Step 3: select the most appropriate conclusion). Do NOT create single-step arithmetic questions.
  Question 4 — Professional judgement / recommendation (e.g. "The analyst's recommendation is most appropriate because:", "The portfolio manager should most likely:").

DIFFICULTY CONTROL — The SELECTED TARGET DIFFICULTY is authoritative. Do NOT apply a fixed difficulty mix. PREFER stems using: "most appropriate", "least likely", "best explains", "most consistent with", "should most likely".

REALISTIC CFA TRAPS — Incorrect options MUST represent mistakes actually made by CFA candidates:
  Alternative Investments: confusing equity REITs vs mortgage REITs, confusing NAV vs book value, ignoring leverage effects, confusing income return vs capital appreciation.
  Fixed Income: confusing duration vs convexity, ignoring credit spread changes.
  Equity: confusing enterprise value vs equity value, incorrect growth assumptions.
  Portfolio Management: ignoring investor constraints, selecting highest return instead of suitable portfolio.
  Accounting: confusing IFRS vs US GAAP treatment.

EXHIBIT REQUIREMENTS — When using exhibits, make them meaningful. Do NOT add tables only for appearance. Every exhibit MUST be referenced by at least one question. Good exhibits include:
  Alternative Investments: REIT operating data, occupancy rates, capitalization rates, NAV calculations, leverage ratios.
  Equity: financial forecasts, valuation multiples, comparable companies.
  Fixed Income: yield curve, spread changes, duration statistics.
  Portfolio: performance attribution, risk measures, IPS constraints.

ANSWER QUALITY CONTROL — Before returning JSON, solve every question internally. For each question verify:
  1. The correct answer can be PROVEN from the vignette data.
  2. The distractors represent realistic CFA mistakes.
  3. The answer is NOT obvious from wording alone.
  4. The explanation teaches the candidate why the answer is correct.

EXPLANATION REQUIREMENTS — Each explanation MUST include:
  WHY CORRECT: Explain the CFA concept and reasoning.
  WHY OTHER OPTIONS ARE WRONG: Explain the specific misconception for each distractor.
  COMMON CFA MISTAKE: State the error a candidate would typically make.

FINAL EXAM SIMULATION CHECK — Before generating, ask: "Would a CFA Level ${levelRoman} candidate need 5-10 minutes to carefully analyze this item set?" If NO, make it more complex. The output must resemble a professional CFA Level ${levelRoman} mock examination question, NOT an educational exercise.

MATH IN vignetteText: If the vignetteText contains any mathematical expressions, formulas, or variables, ALWAYS wrap them in LaTeX delimiters \\\\( ... \\\\). NEVER put raw LaTeX like \\times, CF_{SGD}, e^{-r} in prose without delimiters.
For MCQ or CONSTRUCTED_RESPONSE: items must be an array of ${count} objects.`;

		try {
			const aiResult = await ai.chatCompletion({
				apiKey, provider: aiProvider, model: aiModel,
				messages: [
					{ role: 'system', content: `You are a senior CFA Level ${levelRoman} exam writer producing ORIGINAL, professional exam-quality item sets. You DO NOT copy or imitate any third-party prep provider. Always return valid JSON only.\n\nIMPORTANT: For every MCQ question, you MUST first solve the problem completely in workedSolution, then set the option matching your final answer as isCorrect. NEVER default to option A — distribute correct answers RANDOMLY and EVENLY across A, B, C positions (roughly 33% each). If you notice most correct answers landing on A, shuffle option order so correct moves to B or C.\n\nFor VIGNETTE sub-questions: EVERY sub-question MUST have its own los, traceSection, tracePage, keyFormulas, workedSolution, and explanation fields filled in. These are required for student revision. Each workedSolution must also explain why the incorrect answers are wrong.\n\nCRITICAL RULE — NO FORMULAS IN QUESTIONS: The "stem" field and "options" text must NEVER contain LaTeX, math notation, formulas, \\\\( \\\\), \\\\[ \\\\], or mathematical symbols like \\\\frac, \\\\sigma, \\\\beta. Question stems must use plain English (e.g. "What is the expected return?" NOT "What is \\\\( E(R) \\\\)?"). ALL formulas and math go ONLY in "keyFormulas" and "workedSolution" fields.\n\nCRITICAL RULE — VIGNETTE LENGTH: For VIGNETTE_MCQ, the vignetteText MUST contain at least 250 words of prose (not counting HTML tags). Write detailed, rich case studies with background, context, multiple scenarios, and data. Short vignettes under 250 prose words are unacceptable.\n\nCRITICAL RULE — CFA LEVEL ${levelRoman} EXAM SIMULATION: Vignette sub-questions must simulate a real CFA Level ${levelRoman} exam. NEVER generate simple recall, definition, or direct comprehension questions. Each item set must include four sub-questions testing different aspects, ALL at the requested difficulty stated in the user prompt (see the DIFFICULTY REQUIREMENT block). Stems must use professional context (e.g. "Based on the assumptions Chen provided, the value is closest to:" NOT "Calculate the value"). Distractors must represent real CFA candidate mistakes. The candidate should need 5-10 minutes to analyze the item set.\n\nCRITICAL RULE — VIGNETTE GROUNDING: Every sub-question MUST reference specific data or exhibits from the vignette. No sub-question can ask about information not provided. Every number used in any workedSolution must appear explicitly in the vignetteText or an exhibit. After writing all sub-questions, trace each input number back to its source in the vignette.\n\nCRITICAL RULE — ACCURACY VERIFICATION: After generating every sub-question, re-read the workedSolution from start to finish. Verify the option marked isCorrect:true matches the solution's final computed answer. If the worked solution computes 12.17%, the option with 12.17% must be isCorrect:true — NOT 11.16% or any other number. Fix any mismatch before returning JSON.\n\n${LATEX_SYSTEM_RULES}` },
					{ role: 'user', content: prompt }
				],
				temperature: 0.5,
				maxTokens: questionType === 'VIGNETTE_MCQ' ? 12000 : 4000,
				jsonMode: true,
				timeout: questionType === 'VIGNETTE_MCQ' ? 900000 : 300000,
			});
			let raw = (aiResult?.text ?? aiResult?.content ?? '') || '{}';
console.log('AI raw output:', raw);
			// Strip markdown code fences that some models (e.g. gpt-5.2) wrap around JSON
			raw = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').replace(/(<br\s*\/?>\s*){2,}/gi, '<br>').trim();
			// Try to find a JSON object or array if the model returned extra text
			const jsonMatch = raw.match(/(\{.*\}|\[.*\])/s);
			if (jsonMatch) raw = jsonMatch[1];
			// Remove trailing commas before closing braces (common JSON parsing issue)
			raw = raw.replace(/,(\s*[}\]])/g, '$1');

			let items = [];
			try {
				const parsed = JSON.parse(raw);
				items = Array.isArray(parsed.questions) ? parsed.questions : Array.isArray(parsed) ? parsed : (parsed.items ? parsed.items : [parsed]);
			} catch {
				try {
					// Try wrapping in array if single object
					const single = JSON.parse(raw);
					items = Array.isArray(single) ? single : [single];
				} catch {
					// Try to fix common JSON escape issues: unescaped control chars, stray backslashes
					const fixed = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
					try {
						const parsed = JSON.parse(fixed);
						items = Array.isArray(parsed.questions) ? parsed.questions : Array.isArray(parsed) ? parsed : (parsed.items ? parsed.items : [parsed]);
					} catch {
						items = [];
					}
				}
			}
			if (!Array.isArray(items)) items = [];

			// ── Auto-repair keyFormulas / workedSolution LaTeX ────────────
			const repairLatexFields = (obj) => {
				if (obj.keyFormulas) obj.keyFormulas = autoRepairLatex(String(obj.keyFormulas));
				if (obj.workedSolution) obj.workedSolution = autoRepairLatex(String(obj.workedSolution));
			};
			items.forEach(it => { repairLatexFields(it); if (Array.isArray(it.questions)) it.questions.forEach(sq => repairLatexFields(sq)); });

			// ── Strip LaTeX/formulas from stems and options (safety net) ────
			const stripLatexFromText = (text) => {
				if (!text || typeof text !== 'string') return text;
				// Remove \( ... \) and \[ ... \] delimited blocks, replace with inner text stripped of commands
				let result = text.replace(/\\\((.+?)\\\)/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				result = result.replace(/\\\[(.+?)\\\]/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				// Remove $...$ and $$...$$ delimited LaTeX
				result = result.replace(/\$\$(.+?)\$\$/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				result = result.replace(/\$(.+?)\$/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				// Remove standalone LaTeX commands that shouldn't be in plain text
				result = result.replace(/\\(frac|sigma|beta|alpha|gamma|delta|epsilon|theta|lambda|mu|rho|phi|psi|omega|sqrt|sum|prod|int|cdot|times|div|pm|mp|leq|geq|neq|approx|infty|partial|nabla|left|right|text|mathrm|mathbf|mathit|overline|underline|hat|bar|tilde|vec|log|ln|exp|sin|cos|tan)\b/g, '');
				// Remove remaining backslash-prefixed commands
				result = result.replace(/\\[a-zA-Z]{2,}/g, '');
				// Clean up leftover braces and carets
				result = result.replace(/[{}]/g, '').replace(/\s{2,}/g, ' ').trim();
				return result;
			};
			const cleanStemAndOptions = (obj) => {
				if (obj.stem) obj.stem = stripLatexFromText(obj.stem);
				if (Array.isArray(obj.options)) {
					obj.options.forEach(opt => { if (opt.text) opt.text = stripLatexFromText(opt.text); });
				}
			};
			items.forEach(it => {
				cleanStemAndOptions(it);
				if (Array.isArray(it.questions)) it.questions.forEach(sq => cleanStemAndOptions(sq));
			});

			// ── Convert markdown pipe tables to HTML tables ──────────────
			const convertPipeTablesToHtml = (text) => {
				if (!text || typeof text !== 'string') return text;
				return text.replace(
					/((?:^|\n)\|[^\n]+\|\s*\n\|[\s:|-]+\|\s*\n(?:\|[^\n]+\|\s*\n?)+)/g,
					(tableBlock) => {
						const lines = tableBlock.trim().split('\n').map(l => l.trim()).filter(l => l.startsWith('|'));
						if (lines.length < 2) return tableBlock;
						const parseRow = (line) => line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
						const isSeparator = (line) => /^\|[\s:|-]+\|$/.test(line);
						const headerCells = parseRow(lines[0]);
						const dataLines = lines.filter((l, i) => i > 0 && !isSeparator(l));
						// Randomly choose between full borders and top/bottom only (CFA exam style)
						const useFullBorders = Math.random() < 0.5;
						let html;
						if (useFullBorders) {
							const style = 'border:1px solid #999;padding:4px 8px;text-align:left';
							const thStyle = `${style};font-weight:600`;
							html = '<table style="border-collapse:collapse;width:auto;border:1px solid #999;margin:6px 0;">';
							html += '<thead><tr>' + headerCells.map(c => `<th style="${thStyle}">${c}</th>`).join('') + '</tr></thead>';
							html += '<tbody>';
							dataLines.forEach(line => {
								const cells = parseRow(line);
								html += '<tr>' + cells.map(c => `<td style="${style}">${c}</td>`).join('') + '</tr>';
							});
						} else {
							const thStyle = 'border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left';
							const tdStyle = 'padding:4px 8px;text-align:left;border:none';
							const tdLastStyle = 'padding:4px 8px;text-align:left;border-bottom:1px solid #000';
							html = '<table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;margin:6px 0;">';
							html += '<thead><tr>' + headerCells.map(c => `<th style="${thStyle}">${c}</th>`).join('') + '</tr></thead>';
							html += '<tbody>';
							dataLines.forEach((line, idx) => {
								const cells = parseRow(line);
								const isLast = idx === dataLines.length - 1;
								html += '<tr>' + cells.map(c => `<td style="${isLast ? tdLastStyle : tdStyle}">${c}</td>`).join('') + '</tr>';
							});
						}
						html += '</tbody></table>';
						return html;
					}
				);
			};
			items.forEach(it => { if (it.vignetteText) it.vignetteText = convertPipeTablesToHtml(it.vignetteText); });

			// ── Fix table width: replace width:100% with width:auto ────
			items.forEach(it => { if (it.vignetteText) it.vignetteText = it.vignetteText.replace(/width:\s*100%/g, 'width:auto'); });

			// ── Compact HTML: strip blank paragraphs, &nbsp;, stacked <br> ──
			items.forEach(it => {
				if (it.vignetteText) it.vignetteText = cleanQuestionHtml(it.vignetteText);
				if (Array.isArray(it.questions)) it.questions.forEach(q => {
					if (q?.stem) q.stem = cleanQuestionHtml(q.stem);
					if (q?.explanation) q.explanation = cleanQuestionHtml(q.explanation);
					if (q?.workedSolution) q.workedSolution = cleanQuestionHtml(q.workedSolution);
					if (q?.keyFormulas) q.keyFormulas = cleanQuestionHtml(q.keyFormulas);
					if (q?.conclusion) q.conclusion = cleanQuestionHtml(q.conclusion);
					if (Array.isArray(q.options)) q.options.forEach(o => {
						if (o?.text) o.text = cleanQuestionHtml(o.text);
					});
				});
			});

			// ── Answer consistency validation (generate) ─────────────────
			// Helper: extract a normalized number from text, accounting for "million", "billion", "$2.24 million" → 2240000
			const extractNormNum = (text) => {
				const t = text.toLowerCase().replace(/[,$]/g, '');
				const magnitudes = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3 };
				for (const [word, mult] of Object.entries(magnitudes)) {
					const m = t.match(new RegExp(`(-?\\d+\\.?\\d*)\\s*${word}`));
					if (m) return parseFloat(m[1]) * mult;
				}
				const pctMatch = t.match(/(-?\d+\.?\d*)\s*%/);
				if (pctMatch) return parseFloat(pctMatch[1]);
				const plainMatch = t.match(/(-?\d[\d,]*\.?\d*)/);
				if (plainMatch) return parseFloat(plainMatch[1].replace(/,/g, ''));
				return null;
			};
			// Check if the option text is a percentage value
			const isPercentOption = (text) => /\d+\.?\d*\s*%/.test(text);
			// Extract only percentage numbers from worked solution
			const extractWsPercentages = (ws) => {
				const pcts = new Set();
				for (const m of ws.matchAll(/(-?\d+\.?\d*)\s*%/g)) {
					pcts.add(parseFloat(m[1]));
				}
				// Also match "= 0.04 or 4.00%" style — the decimal before "or X%"
				for (const m of ws.matchAll(/=\s*(-?0?\.\d+)/g)) {
					pcts.add(parseFloat(m[1]) * 100);
				}
				return [...pcts].filter(n => !isNaN(n));
			};
			// Extract final answer from worked solution (text after "thus", "therefore", last "= X")
			const extractFinalAnswer = (ws) => {
				const finals = new Set();
				const conclusionMatch = ws.match(/(?:thus|therefore|hence|the (?:answer|result|return|value|price) is)[^.]*?(-?\d+\.?\d*)\s*%?/i);
				if (conclusionMatch) finals.add(parseFloat(conclusionMatch[1]));
				// Last "= number" in the WS
				const eqMatches = [...ws.matchAll(/=\s*(-?\d+\.?\d*)\s*%?/g)];
				if (eqMatches.length > 0) {
					const lastEq = eqMatches[eqMatches.length - 1];
					finals.add(parseFloat(lastEq[1]));
				}
				// "or X%" pattern
				for (const m of ws.matchAll(/(-?\d+\.?\d*)\s*%/g)) finals.add(parseFloat(m[1]));
				return [...finals].filter(n => !isNaN(n));
			};
			// Helper: extract ALL normalized numbers from worked solution
			const extractAllWsNums = (ws) => {
				const nums = new Set();
				const magnitudes = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3 };
				for (const [word, mult] of Object.entries(magnitudes)) {
					for (const m of ws.matchAll(new RegExp(`(-?\\d+\\.?\\d*)\\s*${word}`, 'g'))) {
						nums.add(parseFloat(m[1]) * mult);
					}
				}
				for (const m of ws.matchAll(/(-?\d[\d,]*\.?\d*)/g)) {
					nums.add(parseFloat(m[1].replace(/,/g, '')));
				}
				return [...nums].filter(n => !isNaN(n));
			};
			// Helper: check if two numbers match (within tolerance or proportional)
			const numsMatch = (a, b) => {
				if (Math.abs(a - b) < 0.015) return true;
				if (a !== 0 && Math.abs((a - b) / a) < 0.005) return true;
				return false;
			};
			const validateAnswerConsistency = (item) => {
				if (questionType === 'CONSTRUCTED_RESPONSE') return item;
				const opts = Array.isArray(item.options) ? item.options : [];
				const correct = opts.find(o => o.isCorrect);
				const ws = (item.workedSolution || item.explanation || '').toLowerCase();
				if (!correct || !ws || correct.text.length < 2) return item;
				const optNum = extractNormNum(correct.text);
				if (optNum != null && !isNaN(optNum)) {
					// For percentage options, ONLY match against percentages/final answer in the WS
					// This prevents matching "5.00%" against "$5.00" (a price) in intermediate calculations
					let targetNums;
					if (isPercentOption(correct.text)) {
						targetNums = extractWsPercentages(ws);
						if (targetNums.length === 0) targetNums = extractFinalAnswer(ws);
					} else {
						targetNums = extractAllWsNums(ws);
					}
					const found = targetNums.some(n => numsMatch(n, optNum));
					if (found) return item;
					// The current correct option's number is NOT in the worked solution — try to find the right one
					for (const opt of opts) {
						if (opt === correct) continue;
						const num = extractNormNum(opt.text);
						if (num == null || isNaN(num)) continue;
						const checkNums = isPercentOption(opt.text) ? (extractWsPercentages(ws).length > 0 ? extractWsPercentages(ws) : extractFinalAnswer(ws)) : targetNums;
						if (checkNums.some(n => numsMatch(n, num))) {
							opt.isCorrect = true;
							correct.isCorrect = false;
							console.warn(`[ai-generate] Auto-corrected answer (numeric): ${correct.text} → ${opt.text}`);
							break;
						}
					}
					return item;
				}
				// ── Conclusion-aware text matching ──
				// Check the LAST portion of the worked solution for which option text is endorsed
				const conclusion = ws.slice(-Math.min(ws.length, 300));
				const conclusionPatterns = [
					/hence\s+(.+?)\s+is\s+(preferred|correct|better|optimal|chosen|selected)/,
					/therefore,?\s+(.+?)\s+is\s+(preferred|correct|better|optimal|chosen|selected)/,
					/(.+?)\s+is\s+the\s+(preferred|correct|better|optimal)\s+(choice|answer|option|portfolio|investment|strategy)/,
					/(.+?)\s+should\s+be\s+(chosen|selected|preferred)/,
					/(.+?)\s+maximizes?\s+(utility|return|value|wealth)/,
					/(.+?)\s+provides?\s+(higher|greater|more|maximum)\s+(utility|return|value)/,
					/select\s+(.+?)(?:\.|$)/,
					/choose\s+(.+?)(?:\.|$)/,
					/the\s+answer\s+is\s+(.+?)(?:\.|$)/,
					/correct\s+answer\s+is\s+(.+?)(?:\.|$)/,
				];
				for (const pat of conclusionPatterns) {
					const m = conclusion.match(pat);
					if (m) {
						const mentioned = m[1].trim();
						// Find which option's text is contained in this mention
						for (const opt of opts) {
							if (opt === correct) continue;
							const optLower = opt.text.toLowerCase().trim();
							if (optLower.length > 2 && (mentioned.includes(optLower) || optLower.includes(mentioned))) {
								opt.isCorrect = true;
								correct.isCorrect = false;
								console.warn(`[ai-generate] Auto-corrected answer (conclusion): ${correct.text} → ${opt.text}`);
								return item;
							}
						}
					}
				}
				// ── Phrase-based fallback for standalone letter references ──
				const letters = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, opts.length);
				const optByLetter = {};
				opts.forEach((o, i) => { if (i < letters.length) optByLetter[letters[i]] = o; });
				const findCurrentLetter = () => {
					for (const [l, o] of Object.entries(optByLetter)) { if (o === correct) return l; }
					return '';
				};
				const foundLetters = [];
				const letterPatterns = [
					/correct\s+answer\s+is\s+([A-F])/i, /option\s+([A-F])\s+is\s+(correct|right|preferred)/i,
					/([A-F])\s+is\s+(correct|right|preferred|better)/i, /([A-F])\s+has\s+higher/i,
					/therefore,?\s+([A-F])/i, /([A-F])\s+should\s+be\s+(chosen|selected|preferred)/i,
					/choose\s+([A-F])/i, /select\s+([A-F])/i,
				];
				for (const pat of letterPatterns) {
					const m = ws.match(pat);
					if (m) foundLetters.push(m[1].toUpperCase());
				}
				if (foundLetters.length > 0) {
					const counts = {};
					for (const l of foundLetters) counts[l] = (counts[l] || 0) + 1;
					const current = findCurrentLetter();
					let best = current, bestCount = 0;
					for (const l of Object.keys(optByLetter)) {
						if ((counts[l] || 0) > bestCount) { best = l; bestCount = counts[l]; }
					}
					if (best && best !== current && optByLetter[best]) {
						optByLetter[best].isCorrect = true;
						correct.isCorrect = false;
						console.warn(`[ai-generate] Auto-corrected answer (letter): ${correct.text} → ${optByLetter[best].text}`);
					}
					return item;
				}
				// ── Last resort: check which option text appears in the conclusion ──
				const textsInConclusion = [];
				for (const opt of opts) {
					const t = opt.text.toLowerCase().trim();
					if (t.length > 2 && conclusion.includes(t)) textsInConclusion.push(opt);
				}
				if (textsInConclusion.length === 1 && textsInConclusion[0] !== correct) {
					textsInConclusion[0].isCorrect = true;
					correct.isCorrect = false;
					console.warn(`[ai-generate] Auto-corrected answer (conclusion-text): ${correct.text} → ${textsInConclusion[0].text}`);
					return item;
				}
				// Broader fallback: if only one option's text appears anywhere in ws
				const textsInWs = [];
				for (const opt of opts) {
					const t = opt.text.toLowerCase().trim();
					if (t.length > 3 && ws.includes(t)) textsInWs.push(opt);
				}
				if (textsInWs.length === 1 && textsInWs[0] !== correct) {
					textsInWs[0].isCorrect = true;
					correct.isCorrect = false;
					console.warn(`[ai-generate] Auto-corrected answer (text-match): ${correct.text} → ${textsInWs[0].text}`);
				}
				return item;
			};
			if (questionType === 'VIGNETTE_MCQ') {
				for (const item of items) {
					if (Array.isArray(item.questions)) {
						item.questions.forEach(sq => validateAnswerConsistency(sq));
					}
				}
			} else {
				items.forEach(it => validateAnswerConsistency(it));
			}

			// ── Server-side random shuffle of MCQ options ──────────────────
			// This guarantees true randomization of correct answer position (A/B/C)
			// regardless of AI bias toward any particular position.
			const shuffleOptions = (item) => {
				const opts = Array.isArray(item.options) ? item.options : [];
				if (opts.length < 2) return;
				// Fisher-Yates shuffle
				for (let i = opts.length - 1; i > 0; i--) {
					const j = Math.floor(Math.random() * (i + 1));
					[opts[i], opts[j]] = [opts[j], opts[i]];
				}
				item.options = opts;
			};
			if (questionType === 'VIGNETTE_MCQ') {
				for (const item of items) {
					if (Array.isArray(item.questions)) item.questions.forEach(sq => shuffleOptions(sq));
				}
			} else if (questionType !== 'CONSTRUCTED_RESPONSE') {
				items.forEach(it => shuffleOptions(it));
			}

			const level = course.level || 'LEVEL1';
			const created = [];
			items = sanitizeDbData(items, {
				operation: 'cms.questions.generate-ai.save',
				batchId: req.headers['x-request-id'] || null,
				path: 'questions'
			});

			// For creation, spread questions across selected topics (round-robin with random start)
			let topicCursor = Math.floor(Math.random() * selectedTopics.length);
			let diffCursor = Math.floor(Math.random() * diffList.length);
			const nextTopicId = () => {
				const t = selectedTopics[topicCursor % selectedTopics.length];
				topicCursor++;
				return t.id;
			};
			const getTopicName = () => {
				return selectedTopics[(topicCursor - 1) % selectedTopics.length]?.name || '';
			};
			const nextDifficulty = () => {
				const d = diffList[diffCursor % diffList.length];
				diffCursor++;
				return d;
			};
			// Honor the AI-returned difficulty when it matches the requested set.
			const resolveDifficulty = (returned) => {
				if (singleDifficulty) return singleDifficulty;
				const r = normalizeDifficultyValue(returned);
				if (r && diffList.includes(r)) return r;
				return nextDifficulty();
			};

			// ── Validate vignette items have sub-questions ──────────────
			if (questionType === 'VIGNETTE_MCQ') {
				items = items.filter(normalizeVignetteSubQuestions);
				if (items.length === 0) {
					console.warn('[ai-generate] No valid vignette sub-questions after normalization.');
					return res.status(400).json({ error: 'AI generated vignette(s) without valid sub-questions. Please try again.' });
				}
			}

			if (questionType === 'VIGNETTE_MCQ' && items.length > 0 && items[0].vignetteText) {
				// Each item is a separate case study bundle
				for (const item of items) {
					if (!item.vignetteText) continue;
					const useTopicId = nextTopicId();
					const useDifficulty = resolveDifficulty(item.difficulty);
					const parentPathIds = await deriveQuestionPathIdsFromTopic(useTopicId);
					if (!parentPathIds.courseId || !parentPathIds.volumeId || !parentPathIds.moduleId) continue;
					const parent = await prisma.question.create({
						data: {
							stem: '(Vignette parent)',
							type: 'VIGNETTE_MCQ',
							level,
							difficulty: useDifficulty,
							topicId: useTopicId,
							...parentPathIds,
							topics: { connect: selectedTopics.map(t => ({ id: t.id })) },
							vignetteText: item.vignetteText,
							marks: 1,
							isAiGenerated: true
						}
					});
					const subQ = Array.isArray(item.questions) ? item.questions : [];
					for (let si = 0; si < subQ.length; si++) {
						const sq = subQ[si];
						const s = (sq.stem || '').trim();
						if (!s || s.length < 5) continue;
						const opts = Array.isArray(sq.options) ? sq.options.filter(o => (o.text || '').trim().length > 0) : [];
						if (opts.length < 2) continue;
						const child = await prisma.question.create({
							data: {
								stem: s,
								type: 'MCQ',
								level,
								difficulty: useDifficulty,
								topicId: useTopicId,
								...parentPathIds,
								topics: { connect: selectedTopics.map(t => ({ id: t.id })) },
								...(legacyConcepts.length > 0 ? { concepts: { connect: legacyConcepts.map(c => ({ id: c.id })) } } : {}),
								parentId: parent.id,
								orderIndex: si + 1,
								marks: 1,
								qid: sq.qid || null,
								los: sq.los || null,
								traceSection: validateTraceSection(sq.traceSection || '', getTopicName()) || null,
								tracePage: sq.tracePage || null,
								keyFormulas: sq.keyFormulas || null,
								workedSolution: (() => { const ws = (sq.workedSolution || '').trim(); const ex = (sq.explanation || '').trim(); if (ws && ex) return `${ex}\n\n--- Worked Solution ---\n${ws}`; return ex || ws || null; })(),
								isAiGenerated: true
							}
						});
						if (Array.isArray(opts) && opts.length >= 2) {
							await prisma.mcqOption.createMany({
								data: opts.map((o, position) => ({ questionId: child.id, text: normalizeOptionText(o.text).text || 'Option', isCorrect: !!o.isCorrect, position }))
							});
						}
					}
					const full = await prisma.question.findUnique({
						where: { id: parent.id },
						include: { options: { orderBy: { position: 'asc' } }, children: { orderBy: [{ orderIndex: 'asc' }], include: { options: { orderBy: { position: 'asc' } } } } }
					});
					created.push(full);
				}
			} else {
				for (let i = 0; i < Math.min(items.length, count); i++) {
					const item = items[i];
					const stem = (item.stem || item.question || '').trim();
					if (!stem || stem.length < 5) continue;
					const opts = item.options || [];
					const useTopicId = nextTopicId();
					const useDifficulty = resolveDifficulty(item.difficulty);
					const pathIds = await deriveQuestionPathIdsFromTopic(useTopicId);
					if (!pathIds.courseId || !pathIds.volumeId || !pathIds.moduleId) continue;
					const question = await prisma.question.create({
						data: {
							stem,
							type: questionType,
							level,
							difficulty: useDifficulty,
							topicId: useTopicId,
							...pathIds,
							topics: { connect: [{ id: useTopicId }] },
							...(legacyConcepts.length > 0 ? { concepts: { connect: legacyConcepts.map(c => ({ id: c.id })) } } : {}),
							marks: 1,
							qid: item.qid || null,
							los: item.los || null,
							traceSection: validateTraceSection(item.traceSection || '', getTopicName()) || null,
							tracePage: item.tracePage || null,
							keyFormulas: item.keyFormulas || null,
							workedSolution: (() => { const ws = (item.workedSolution || '').trim(); const ex = (item.explanation || '').trim(); if (ws && ex) return `${ex}\n\n--- Worked Solution ---\n${ws}`; return ex || ws || null; })(),
							isAiGenerated: true
						}
					});
					if (questionType !== 'CONSTRUCTED_RESPONSE' && Array.isArray(opts) && opts.length >= 2) {
						await prisma.mcqOption.createMany({
							data: opts.map((o, position) => ({ questionId: question.id, text: normalizeOptionText(o.text).text || 'Option', isCorrect: !!o.isCorrect, position }))
						});
					}
					const full = await prisma.question.findUnique({ where: { id: question.id }, include: { options: { orderBy: { position: 'asc' } } } });
					created.push(full);
				}
			}
			return res.status(201).json({ created: created.length, questions: created });
		} catch (err) {
			const status = err?.status || err?.response?.status;
			const msg = err?.error?.message || err?.response?.data?.error?.message || err?.message || 'OpenAI request failed';
			// eslint-disable-next-line no-console
			console.error('AI generate failed:', {
				status,
				message: msg,
				name: err?.name,
				code: err?.code,
				type: err?.type,
				param: err?.param,
				stack: err?.stack
			});
			return res.status(502).json({
				error: msg,
				upstreamStatus: status || null
			});
		}
	});

	// Generate questions using OpenAI (admin only) - preview only (no DB writes)
	router.post('/questions/generate-ai/preview', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			courseId: z.string(),
			volumeId: z.string().optional(),
			moduleIds: z.array(z.string()).optional(),
			topicIds: z.array(z.string()).optional(),
			conceptIds: z.array(z.string()).optional(),
			questionType: z.enum(['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']),
			constructedMode: z.enum(['single', 'bundle']).optional(),
			difficulties: z.array(z.enum(['EASY', 'MEDIUM', 'HARD'])).optional(),
			difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
			count: z.coerce.number().int().min(1).max(10),
			model: z.string().optional(),
			provider: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		let { courseId, volumeId, moduleIds, topicIds, conceptIds, questionType, constructedMode, difficulty, difficulties, count, model, provider } = parse.data;
		// Constructed Response defaults to case-study format (bundle with sub-questions)
		if (questionType === 'CONSTRUCTED_RESPONSE' && !constructedMode) constructedMode = 'bundle';
		const aiProvider = provider || await ai.getActiveProvider(prisma);
		const aiModel = model || await ai.getActiveModel(prisma) || ai.getDefaultModel(aiProvider);
		const diffList = Array.isArray(difficulties) && difficulties.length
			? difficulties
			: (difficulty ? [difficulty] : ['MEDIUM']);

		const apiKey = await ai.getAIApiKey(prisma, aiProvider);
		if (!apiKey) return res.status(400).json({ error: `AI API key not configured for ${aiProvider}. Set it in .env or in Admin settings.` });

		const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, level: true } });
		if (!course) return res.status(400).json({ error: 'Course not found' });

		// Auto-resolve topics from moduleIds/course when none selected
		let autoResolved = false;
		if (!topicIds || topicIds.length === 0) {
			autoResolved = true;
			const topicWhere = { courseId };
			if (Array.isArray(moduleIds) && moduleIds.length > 0) {
				topicWhere.moduleId = { in: moduleIds };
			} else if (volumeId) {
				topicWhere.module = { volumeId };
			}
			const autoTopics = await prisma.topic.findMany({ where: topicWhere, select: { id: true }, orderBy: { order: 'asc' } });
			topicIds = autoTopics.map(t => t.id);
			if (topicIds.length === 0) return res.status(400).json({ error: 'No topics found for the selected course/volume/modules' });
			// Shuffle to randomize which topics are used (avoids always picking first ones)
			for (let i = topicIds.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[topicIds[i], topicIds[j]] = [topicIds[j], topicIds[i]];
			}
			// Sample a reasonable subset so the AI focuses on different topics each run
			const maxTopics = questionType === 'VIGNETTE_MCQ' ? Math.max(4, count * 4) : Math.max(3, count * 2);
			if (topicIds.length > maxTopics) topicIds = topicIds.slice(0, maxTopics);
		}

		// Resolve volume name for better prompt context
		let volumeName = 'N/A';
		let effectiveVolumeId = volumeId;
		if (volumeId) {
			const vol = await prisma.volume.findUnique({ where: { id: volumeId }, select: { name: true } });
			if (vol) volumeName = vol.name;
		}

		let selectedTopics = await prisma.topic.findMany({
			where: { id: { in: topicIds } },
			select: { id: true, name: true, courseId: true, moduleId: true, module: { select: { id: true, name: true, volumeId: true } } }
		});
		if (selectedTopics.length !== topicIds.length) return res.status(400).json({ error: 'One or more topics not found' });
		// Shuffle selectedTopics so round-robin assignment spreads across different topics each run
		for (let i = selectedTopics.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[selectedTopics[i], selectedTopics[j]] = [selectedTopics[j], selectedTopics[i]];
		}
		for (const t of selectedTopics) {
			if (t.courseId && t.courseId !== courseId) return res.status(400).json({ error: 'One or more topics do not belong to selected course' });
			if (volumeId && t.module?.volumeId && t.module.volumeId !== volumeId) return res.status(400).json({ error: 'One or more topics do not belong to selected volume' });
		}

		// Derive volume from topics if not explicitly selected
		if (!effectiveVolumeId && selectedTopics.length > 0 && selectedTopics[0].module?.volumeId) {
			effectiveVolumeId = selectedTopics[0].module.volumeId;
			if (!volumeId) {
				const vol = await prisma.volume.findUnique({ where: { id: effectiveVolumeId }, select: { name: true } });
				if (vol) volumeName = vol.name;
			}
		}

		// Load concepts: must be before curriculum excerpt for topic-aware extraction
		let selectedConcepts = [];
		if (Array.isArray(conceptIds) && conceptIds.length > 0) {
			selectedConcepts = await prisma.concept.findMany({
				where: { id: { in: conceptIds } },
				select: { id: true, name: true, topicId: true }
			});
		} else {
			// Auto-resolve all concepts under selected topics
			selectedConcepts = await prisma.concept.findMany({
				where: { topicId: { in: topicIds } },
				orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
				select: { id: true, name: true, topicId: true }
			});
			// Shuffle auto-resolved concepts so prompt context varies each run
			for (let i = selectedConcepts.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[selectedConcepts[i], selectedConcepts[j]] = [selectedConcepts[j], selectedConcepts[i]];
			}
		}

		// Load curriculum document for fine-tuning (if uploaded for this course + volume)
		let previewCurriculumExcerpt = '';
		if (effectiveVolumeId) {
			const currDoc = await prisma.curriculumDocument.findUnique({
				where: { courseId_volumeId: { courseId, volumeId: effectiveVolumeId } },
				select: { extractedText: true }
			});
			if (currDoc?.extractedText) {
				// Use topic-aware windowed extraction so relevant sections are found even in large PDFs
				// Reduce excerpt size for VIGNETTE_MCQ to speed up generation
				const excerptMaxChars = questionType === 'VIGNETTE_MCQ' ? 8000 : 40000;
				previewCurriculumExcerpt = buildCurriculumExcerpt(
					currDoc.extractedText,
					selectedTopics.map(t => t.name),
					selectedConcepts.map(c => c.name),
					excerptMaxChars
				);
			}
		}

		// ── SSE: switch to streaming before the long OpenAI call ─────────────────
		// DigitalOcean (and most cloud networks) kill TCP connections with no data
		// flowing for ~60 s. SSE heartbeats every 10 s keep the pipe alive.
		res.writeHead(200, {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache, no-transform',
			'X-Accel-Buffering': 'no',
			'Connection': 'keep-alive',
		});
		const sseHeartbeat = setInterval(() => { try { res.write(':heartbeat\n\n'); } catch {} }, 10000);
		const sseSend = (event, payload) => { try { res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`); } catch {} };
		const sseEnd = () => { clearInterval(sseHeartbeat); try { res.end(); } catch {} };

		const levelLabel = (course.level || 'LEVEL1').replace('LEVEL', 'Level ');
		const levelRoman = cfaLevelRoman(course.level);
		const isConstructedBundle = questionType === 'CONSTRUCTED_RESPONSE' && constructedMode === 'bundle';
		const topicLabel = selectedTopics.map(t => t.name).join(', ');

		// Detect ethics topics — ethics questions must NEVER include tables (check volume, module, and topic names)
		const moduleNames = selectedTopics.map(t => t.module?.name).filter(Boolean);
		const isEthics = [volumeName, ...moduleNames, ...selectedTopics.map(t => t.name)].some(n => n && /ethics/i.test(n));
		const typeLabel = questionType === 'MCQ'
			? 'Multiple choice (MCQ) with exactly 3 options (A, B, C) and exactly one correct answer'
			: questionType === 'VIGNETTE_MCQ'
				? isEthics
					? 'Vignette / item-set (CFA Level ' + levelRoman + ' exam style): 250-650 PROSE word case study passage (vignetteText only — word count is prose words only, HTML tags/table markup do NOT count) with a named protagonist, EXACTLY 4 MCQ sub-questions with 3 choices (A,B,C) each, total 12 points. ETHICS vignette — purely narrative, NO tables/exhibits/charts.'
					: 'Vignette / item-set (CFA Level ' + levelRoman + ' exam style): 250-650 PROSE word case study passage (vignetteText only — word count is prose words only, HTML tags/table markup do NOT count) with a named protagonist, realistic exhibits, EXACTLY 4 MCQ sub-questions with 3 choices (A,B,C) each, total 12 points. At least 2 calculation questions, at least 1 interpretation question.'
				: isConstructedBundle
					? isEthics
						? 'Constructed response case study: a detailed realistic scenario/case study passage (250-650 words) with a named protagonist. This is an ETHICS case study — PURELY NARRATIVE, NO tables, NO exhibits, NO charts. Followed by multiple constructed-response sub-questions requiring analysis or written explanations.'
						: 'Constructed response case study: a detailed realistic scenario/case study passage (250-650 words) with a named protagonist and at least one HTML data table as an Exhibit, followed by multiple constructed-response sub-questions requiring calculations, analysis, or written explanations'
					: 'Constructed response (written answer requiring calculations or explanations)';
		const conceptLabel = selectedConcepts.length > 0 ? selectedConcepts.map(c => c.name).join(', ') : 'All concepts under the selected topics';
		const difficultyLabel = diffList.join(', ');
		// Requested difficulty drives the prompt content, not just metadata.
		const difficultyInstructionBlock = buildDifficultyMandatoryBlock(diffList, { questionType, count });
		const singleDifficulty = diffList.length === 1 ? normalizeDifficultyValue(diffList[0]) : null;

		const isBundleType = questionType === 'VIGNETTE_MCQ' || isConstructedBundle;

		const metaFieldsBlock = `EVERY question MUST include ALL of these metadata fields (populate ALL of them, never leave null):
- "difficulty": string (EXACTLY the requested difficulty for this question — one of: ${difficultyLabel})
- "qid": string (a short unique random identifier — generate a random alphanumeric code for each question, e.g. "Q-${selectedTopics[0]?.name?.substring(0,4)?.toUpperCase() || 'CFA'}-${Math.random().toString(36).substring(2,6).toUpperCase()}" — each qid MUST be unique and randomly generated, NEVER use sequential numbering like 001, 002, 003)
- "los": string (the EXACT Learning Outcome Statement from the curriculum document — copy it VERBATIM, e.g. "describe the features of a fixed-income security". These appear just below topic headings and start with verbs like describe, explain, calculate, etc.)
- "traceSection": string (the EXACT section/reading/topic heading from the curriculum document that MATCHES THE ASSIGNED TOPIC. CRITICAL: the traceSection MUST correspond to the specific topic the question is about — e.g. if the topic is "Standard I: Professionalism", the traceSection MUST reference Standard I content, NEVER Standard VI or any other standard. The traceSection must be consistent with the topic tag. Do NOT reference sections outside the assigned topic.)
- "tracePage": string (the EXACT page number from the [PAGE N] markers in the curriculum document, e.g. "p. 145" or "p. 145-148" — do NOT guess page numbers)
- "keyFormulas": string (key formula(s) using VALID LaTeX — e.g. "\\( PV = \\frac{CF_1}{(1+r)^{1}} + \\frac{CF_2}{(1+r)^{2}} \\)", "\\( WACC = w_{d} \\cdot r_{d} \\cdot (1-t) + w_{e} \\cdot r_{e} \\)". Use \\frac, \\sigma, \\beta, \\alpha etc. ALL braces must be balanced. Include variable definitions.)
- "workedSolution": string (step-by-step worked solution using valid LaTeX for all math — be thorough so students can learn from it)
- "explanation": string (concise explanation of why the answer is correct and common mistakes to avoid)`;
		const volPrompt = questionType === 'VIGNETTE_MCQ' ? getVolumeVignettePrompt(volumeName, levelRoman) : null;

		let formatBlock;
		if (questionType === 'MCQ') {
			formatBlock = `Return a JSON object with this EXACT shape:
{ "items": [ ... ${count} MCQ question objects ... ] }

Each object in the "items" array MUST have:
- "stem": string (the question text, may use simple HTML like <p>, <strong>, <em>, <ul>, <li> for formatting)
- "options": array of exactly 3 objects { "text": string, "isCorrect": boolean } with exactly ONE isCorrect: true
- Plus ALL metadata fields listed below

DO NOT wrap questions inside "vignetteText" or "questions" sub-arrays. Each item is a standalone MCQ question at the top level of the "items" array.

CRITICAL — ANSWER CONSISTENCY RULE (MUST FOLLOW — VIOLATIONS PRODUCE HALLUCINATED ANSWERS):
For EVERY question (numerical OR text-based):
1. FIRST write the complete workedSolution with every step shown.
2. DERIVE the final answer (number or conclusion) from your worked solution.
3. The correct MCQ option (isCorrect: true) MUST match EXACTLY what your worked solution concludes.
4. NEVER pick the correct answer first and then write the solution — always solve first, then set the matching option as correct.
5. DOUBLE-CHECK: After generating each question, re-read the workedSolution's final line and verify the option marked isCorrect matches it. If the solution says "Portfolio B is preferred" then "Portfolio B" must be correct, NOT "Portfolio A".
6. DO NOT default to option A. The correct answer MUST be randomly distributed across positions A, B, and C. Aim for roughly 1/3 A, 1/3 B, 1/3 C. NEVER place the correct answer in position A for more than 2 consecutive questions. Vary deliberately.
7. For numerical questions: verify the exact number in the correct option appears in the worked solution. Common error: computing 12.17% in the solution but marking 11.16% as correct — this is WRONG.
8. For comparison questions (e.g. "which portfolio?"): the workedSolution must explicitly state which option wins, and THAT option must be marked isCorrect.
9. Distractor options must be plausible but different from the correct answer (e.g. common calculation errors, or the "losing" alternative in comparisons).
10. RANDOMIZATION CHECK: Before finalizing, count how many questions have A correct, B correct, C correct. If any letter has more than 50% of the correct answers, redistribute by reordering options in some questions.

${metaFieldsBlock}`;
		} else if (questionType === 'VIGNETTE_MCQ') {
			formatBlock = `Return a JSON object with this EXACT shape:
{ "items": [ ${count > 1 ? `${count} separate vignette case study objects` : '1 vignette case study object'} ] }

Each object in "items" MUST follow this structure:
{
  "vignetteText": string — A LONG, RICH CFA-EXAM-STYLE CASE STUDY PASSAGE (MINIMUM 250 prose words, target 250-650). IMPORTANT: word count means PROSE words only — HTML tags, table markup, style attributes, and exhibit labels do NOT count. When tables are included, write MORE narrative prose around them to compensate. Requirements:
    • Open with EXACTLY: "<p><strong>${volumeName}</strong></p>\n<p><strong>TOTAL POINT VALUE OF THIS QUESTION SET IS 12 POINTS</strong></p>"
    • VOLUME / MODULE GROUNDING: The case study MUST be explicitly tied to "${volumeName}". The business scenario, protagonist's role, and all content must directly relate to this volume's topic area.
    • Introduce a named protagonist who is ${volPrompt ? volPrompt.roles : 'a financial professional'} with a UNIQUE, RANDOMLY GENERATED full name and a UNIQUE fictional company name — NEVER reuse names like Sarah Chen, Rebecca Jones, Michael Torres, Apex Capital, or Meridian Asset Management. Invent fresh, diverse names every time (vary ethnicity, gender, and firm style). Example pattern: "[Unique Name], CFA, is a [role] at [Unique Firm]. She/He is evaluating..."
    • SUB-QUESTION GROUNDING RULE: Every sub-question MUST directly reference specific data or exhibits from this vignette. No sub-question can ask about something not present. For each: "Can the candidate answer using ONLY information above?"
    • CALCULATION INPUT RULE: Every number used in any sub-question's workedSolution MUST appear EXPLICITLY in the vignetteText or an exhibit. After writing all 4 sub-questions, trace every input value back to its source in the vignette. Never assume standard values — state them.
    • All information required to answer the questions MUST be contained within the vignette
    • Present multiple related financial scenarios, each with specific data, dates, company names, and context
    • EXHIBITS / STATEMENTS (use in SOME vignettes — about 50% of the time, NOT every vignette): Include labeled Exhibit or Statement blocks. Randomly vary the content type: Statements, Factors, Requirements, Recommendations, Observations, Tasks. A single vignette can mix MULTIPLE types (e.g. one block with Requirements and another with Tasks). Format: <p><strong>Exhibit N: [Title]</strong></p> then present items in a CLEAN TABLE with NO cell borders — only header line and footer line:
      <table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;margin:8px 0;">
      <thead><tr><th style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;">[Title]</th></tr></thead>
      <tbody><tr><td style="padding:4px 8px;text-align:left;border:none;"><strong>[Type] 1:</strong> [text]</td></tr></tbody></table>
      NO internal cell borders, NO vertical lines. Include 1-3 blocks when used.
      SUB-QUESTION DESIGN: When exhibits/statements are included, at least 2 sub-questions MUST ask about the labeled items with answer options referencing items BY LABEL (e.g. stem: "Which statement is least accurate?" options: A. Statement 1 / B. Statement 2 / C. Statement 3). This tests if the student can evaluate each item against the relevant standard or concept.
    • MATH FORMATTING: If the vignetteText contains ANY mathematical expressions, formulas, variables, or equations, wrap them in LaTeX delimiters \\( ... \\). For example: "The value is \\( V = CF_{SGD} \\times e^{-r_{SGD}T} \\)" — NEVER put raw LaTeX like \\times, CF_{SGD}, e^{-r} directly in prose without \\( \\) delimiters.
    • TABLE FORMATTING — TWO TABLE TYPES based on content:
      DATA TABLES (financial data, numbers, ratios): Use HTML <table> tags. Randomly choose between:
        Style A (Full borders): <table style="border-collapse:collapse;width:auto;border:1px solid #999;"> with every <th> and <td> having style="border:1px solid #999;padding:4px 8px;"
        Style B (Top/bottom only): <table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;"> with <th> style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;" and <td> style="padding:4px 8px;text-align:left;border:none;"
      CRITICAL — MULTIPLE COLUMNS: Data tables MUST have SEPARATE columns for each data attribute. NEVER put all data in one column. Example: a fund table needs columns Fund Type | Current Value | Commitment — NOT a single column with concatenated text. Each value (name, amount, ratio, return, weight, date) gets its OWN <th>/<td> column. Minimum 2 columns, typically 3-5.
      EXHIBIT/STATEMENT TABLES (Statements, Factors, Requirements, Recommendations, Observations, Tasks): ALWAYS use the clean no-border style described above (only header and footer lines, NO cell borders).
      NEVER use markdown pipe tables or ASCII tables.
${isEthics ? `    • ETHICS TOPIC: This is an ETHICS vignette — it MUST be PURELY NARRATIVE. Do NOT include ANY tables, exhibits, charts, <table> tags, <pre> tags, or ASCII data grids. ALL information (scenarios, facts, timelines) must be woven naturally into prose paragraphs. No Exhibit labels.` : `    • EXHIBIT REQUIREMENTS:
${volPrompt ? volPrompt.exhibits : `Include realistic exhibits where appropriate: financial statements, regression output, yield curves, valuation tables, client constraints, analyst notes, assumptions, market data.`}
      Also supported: <pre> blocks for regression output, ASCII charts, or structured data where a table format is not appropriate.`}
  "questions": array of EXACTLY 4 MCQ sub-questions (no more, no less). Each sub-question MUST:
    • Reference specific information ${isEthics ? 'from the narrative passage' : 'or exhibit data from the vignetteText'} (e.g. ${isEthics ? '"Regarding Jones\'s recommendation to the board..."' : '"Based on Exhibit 1..." or "Regarding Jones\'s evaluation of XYZ..."'})
    • Have "stem": string, "options": exactly 3 objects { "text": string, "isCorrect": boolean } with exactly ONE correct
    • IMPORTANT: The "stem" and "options" text must be plain language — do NOT include LaTeX formulas, \\( \\), or mathematical notation in question stems or option text. Formulas belong ONLY in "keyFormulas" and "workedSolution".
    • Cover a different aspect of the scenario/topic than the other sub-questions
    • Each sub-question is worth 3 points (do NOT include a "marks" field for vignette MCQ sub-questions)
${selectedTopics.length > 1 ? `    • TOPIC DISTRIBUTION: The selected topics are [${selectedTopics.map(t => t.name).join(', ')}]. You MUST spread these topics equally across the 4 sub-questions. Each sub-question should test a different topic from this list. Assign topics round-robin so all selected topics are covered.
` : ''}
${volPrompt ? `    • VOLUME-SPECIFIC QUESTION DESIGN:
${volPrompt.questionDesign}

    • VOLUME-SPECIFIC DISTRACTORS:
${volPrompt.distractors}
` : `    • At least two questions should require calculations whenever appropriate
    • At least one question should test interpretation of assumptions, recommendations, or professional judgement
    • Distractors should represent common CFA mistakes — NOT trick answers
`}
    • ADVANCED CFA LEVEL ${levelRoman} ITEM-SET DESIGN:
      The vignette must simulate a real CFA Level ${levelRoman} exam case — the candidate should feel they are analyzing a professional investment situation, not answering a textbook quiz.
      Every vignette MUST contain: (1) a central investment problem (portfolio allocation, valuation, risk assessment, investment recommendation, analyst disagreement, or client suitability), (2) multiple layers of information including relevant, irrelevant, and conflicting data plus assumptions requiring judgement, (3) professional uncertainty where the answer is not immediately obvious.
      VIGNETTE WRITING STYLE: Include named investment professionals, institutional investors, investment committee discussions, analyst reports, portfolio constraints, market environment, economic assumptions. AVOID generic wording like "An investor wants to invest...". Instead: "During a quarterly investment committee meeting, Sarah Williams, senior analyst at Horizon Capital, reviews..."
    • QUESTION COMPLEXITY — The 4 sub-questions must NOT all test the same concept. Test different aspects, but ALL must match the requested difficulty (${difficultyLabel}).
      Q1 — Concept application: apply the main concept (classify, calculate a key metric, identify the framework).
      Q2 — Analytical interpretation: interpret exhibit information (compare alternatives, evaluate assumptions, understand implications).
      Q3 — Calculation + judgement: multi-step calculation (calculate a metric → interpret the result → select a conclusion).
      Q4 — Investment decision / professional judgement: recommend an action ("most appropriate because:", "should most likely:", "should reject because:").
    • DIFFICULTY CONTROL (MANDATORY): ${singleDifficulty ? `ALL 4 sub-questions MUST be ${singleDifficulty} difficulty.` : `Distribute the requested difficulties (${difficultyLabel}) across the 4 sub-questions.`} The requested difficulty OVERRIDES the fixed Q1-Q4 spread above. Match the ACTUAL content (stem, scenario, reasoning steps, calculations, distractors) to the requested difficulty. PREFER professional stems: "most appropriate", "least likely", "best explains", "most consistent with", "should most likely".
    • REALISTIC CFA TRAPS: Distractors MUST represent real CFA candidate mistakes (confusing equity vs mortgage REITs, NAV vs book value, duration vs convexity, enterprise vs equity value, IFRS vs US GAAP, ignoring investor constraints, selecting highest return instead of suitable portfolio).
    • EXHIBIT QUALITY: Every exhibit MUST be referenced by at least one question. Do NOT add tables only for appearance.
    • EXPLANATION REQUIREMENTS: Each explanation must include: WHY CORRECT (CFA concept and reasoning), WHY OTHER OPTIONS ARE WRONG (specific misconception per distractor), COMMON CFA MISTAKE (the typical error).
    • FINAL CHECK: "Would a CFA Level ${levelRoman} candidate need 5-10 minutes to analyze this item set?" If NO, make it more complex.
    • CRITICAL — ANSWER CONSISTENCY RULE (MUST FOLLOW):
      For EVERY sub-question (numerical OR text-based):
      1. FIRST complete the worked solution using ONLY numbers from the vignette, compute the final answer or conclusion.
      2. The option with isCorrect: true MUST match EXACTLY what your worked solution concludes.
      3. DOUBLE-CHECK: Verify the correct option text matches the worked solution's final value/conclusion. If the solution says "Portfolio B is preferred", then "Portfolio B" must be isCorrect, NOT "Portfolio A".
      4. DO NOT default to option A. The correct answer MUST be randomly distributed across A, B, C positions. NEVER place correct in position A for more than 2 consecutive sub-questions. Aim for roughly equal distribution.
      5. For comparison questions: the workedSolution must explicitly state which wins, and THAT must be marked correct.
      6. RANDOMIZATION CHECK: Across the 4 sub-questions, ensure at least 2 different positions (A/B/C) are used for correct answers. If all correct answers are in the same position, reorder the options.
      7. FINAL ACCURACY VERIFICATION: Read each sub-question's workedSolution. Trace every input number back to the vignette. Recompute the final answer. Verify isCorrect matches the recomputed answer. Fix any mismatches.
    • EVERY sub-question MUST include ALL metadata fields listed below (los, traceSection, tracePage, keyFormulas, workedSolution, explanation). These are REQUIRED on EACH sub-question individually — students need them for revision.
    • LOS MATCHING RULE: Each sub-question's "los" MUST match the LEARNING OUTCOME STATEMENT for the specific topic that sub-question tests. Do NOT reuse the same LOS across sub-questions — each sub-question must have its own LOS matching its specific concept/topic.
    • Each "explanation" MUST include: (1) the answer key, (2) full solution, (3) formula used, (4) explanation of why EACH incorrect answer is wrong, (5) key concepts tested.
}

${metaFieldsBlock}`;
		} else if (isConstructedBundle) {
			formatBlock = `Return a JSON object with this EXACT shape:
{ "items": [ ${count > 1 ? `${count} separate case study objects` : '1 case study object'} ] }

Each object in "items" MUST follow this structure:
{
  "vignetteText": string — A LONG, RICH CFA-EXAM-STYLE CASE STUDY PASSAGE (250-650 words). Requirements:
    • Open with EXACTLY: "<p><strong>${volumeName}</strong></p>\n<p><strong>TOTAL POINT VALUE OF THIS QUESTION SET IS 12 POINTS</strong></p>"
    • Introduce a named protagonist with a UNIQUE, RANDOMLY GENERATED full name and a UNIQUE fictional company name — NEVER reuse names like Sarah Chen, Michael Torres, Rebecca Jones, Apex Capital, or Meridian Asset Management. Invent fresh, diverse names every time (vary ethnicity, gender, and firm style). Example pattern: "[Unique Name], CFA, is a [role] at [Unique Firm]..."
    • Present multiple related financial scenarios with specific data, dates, company names, and context
${isEthics ? `    • ETHICS TOPIC: This is an ETHICS case study — it MUST be PURELY NARRATIVE. Do NOT include ANY tables, exhibits, charts, <table> tags, <pre> tags, or ASCII data grids. ALL information must be woven naturally into prose paragraphs.` : `    • IMPORTANT — VARY THE EXHIBIT FORMAT across case studies. Do NOT always use tables. Mix approaches:
      FORMAT A (TABLE): Include 1-2 HTML tables as CFA Exhibits with realistic financial data (use for ~40% of case studies)
      FORMAT B (NARRATIVE ONLY): No exhibit at all — embed ALL specific numbers, ratios, and data richly in the prose only (use for ~30% of case studies)
      FORMAT C (CHART/GRAPH): Include a text-based chart as a CFA Exhibit using <pre> with ASCII/labelled data (use for ~30% of case studies)
    • Different case studies MUST use different formats — do not repeat the same format for every case study
    • The passage should weave naturally between narrative context and any numerical exhibits`}
  "questions": array of EXACTLY 4 OR 5 constructed-response sub-questions (varies per case study — generate 4 for some case studies and 5 for others, never the same for every case study). Each MUST:
    • Reference specific ${isEthics ? 'details from the narrative passage' : 'data or exhibits from the vignetteText'}
    • Have "stem" — clearly state what to calculate/explain. In SOME sub-questions (not all), include roman-numeral sub-points within the stem when it makes sense, e.g.:
      "Determine whether the stock market is overvalued using the:\ni. Fed model.\nii. Yardeni model.\nJustify each response with one reason."
      Only use sub-points when the question naturally breaks into distinct parts. Other sub-questions should be single direct prompts.
    • Have "marks" (integer — SPREAD the 12 total points UNEVENLY across the sub-questions. NEVER give every sub-question the same point value. Examples: a 4-question set could be 4,3,3,2 or 3,2,4,3; a 5-question set could be 3,2,3,2,2 or 2,2,3,2,3. Award more points to harder/multi-part sub-questions and fewer to shorter ones. The total across ALL sub-questions MUST equal exactly 12)
    • Have "questionGuidelines" (DETAILED point criteria showing how points are split — e.g. "Formula identification (1 point)\nCorrect substitution (1 point)\nFinal calculation (1 point)\nInterpretation (1 point)" — each step MUST show its point allocation so students can self-assess)
    • Have "output" (full model answer that would receive maximum points — use valid LaTeX for all formulas and show the step-by-step working with point allocations inline, e.g. "Step 1: Identify formula... [1 point]\nStep 2: Substitute values... [1 point]")
${selectedTopics.length > 1 ? `    • TOPIC DISTRIBUTION: The selected topics are [${selectedTopics.map(t => t.name).join(', ')}]. You MUST spread these topics equally across the sub-questions. Each sub-question should test a different topic from this list. Assign topics round-robin so all selected topics are covered.
` : ''}
    • Plus ALL metadata fields below. No "options" field.
}

${metaFieldsBlock}`;
		} else {
			formatBlock = `Return a JSON object with this EXACT shape:
{ "items": [ ... ${count} constructed response question objects ... ] }

Each object in the "items" array MUST have:
- "stem": string (clearly describe what the candidate must calculate/explain and how many points are available)
- "marks": integer (points for this question)
- "questionGuidelines": string (DETAILED point criteria showing how points are split per step — e.g. "Formula identification (1 point)\nCorrect substitution (1 point)\nFinal calculation (1 point)" — each component MUST show its point value so students can self-assess)
- "output": string (full model answer using valid LaTeX for formulas — show step-by-step working with point allocations inline, e.g. "Step 1: \\( formula \\) [1 point]\nStep 2: Substitute... [1 point]")
- No "options" field
- Plus ALL metadata fields listed below (keyFormulas and workedSolution are especially important for constructed response)

${metaFieldsBlock}`;
		}

		// Fetch existing question stems for the selected topics to prevent duplicates
		let existingStemsBlock = '';
		try {
			const existingQuestions = await prisma.question.findMany({
				where: { topicId: { in: topicIds }, type: questionType },
				select: { stem: true },
				orderBy: { createdAt: 'desc' },
				take: 50
			});
			if (existingQuestions.length > 0) {
				const stems = existingQuestions
					.map(q => (q.stem || '').replace(/<[^>]+>/g, '').trim())
					.filter(s => s.length > 15)
					.slice(0, 30)
					.map((s, i) => `${i + 1}. ${s.substring(0, 150)}`);
				if (stems.length > 0) {
					existingStemsBlock = `\n\nDUPLICATE AVOIDANCE — The following questions ALREADY EXIST in our question bank. You MUST NOT generate questions that are the same or very similar to any of these. Generate COMPLETELY DIFFERENT questions that test different aspects or use different scenarios:\n${stems.join('\n')}\n`;
				}
			}
		} catch { /* ignore if fetch fails */ }

		const previewCurriculumSection = previewCurriculumExcerpt
			? `\n\nCURRICULUM REFERENCE MATERIAL (THIS IS YOUR PRIMARY SOURCE — all questions MUST be grounded in this document):\n---\n${previewCurriculumExcerpt}\n---\n`
			: '';
			const testVol = questionType === 'VIGNETTE_MCQ' ? getVolumeVignettePrompt(volumeName, levelRoman) : null;
	
		const prompt = `You are a senior CFA Level ${levelRoman} exam writer. Generate ORIGINAL exam-quality questions in JSON format. DO NOT copy third-party material.

CORE REQUIREMENTS:
- Professional exam quality — assess application, analysis, valuation, judgement
- Avoid trick questions, "All of the above", "None of the above"
- Numerical answers must match worked solution exactly
- Use UNIQUE fictional company names (invent fresh names each time)
- ALL metadata fields below are REQUIRED

${difficultyInstructionBlock}

FORMATTING RULES (STRICT) — these apply to ALL HTML in "vignetteText", "stem", options, explanations, and workedSolution:
- Do NOT insert blank paragraphs before or after an Exhibit.
- Do NOT use multiple <br> tags.
- Do NOT output <p>&nbsp;</p>.
- Place the exhibit immediately after the preceding paragraph.
- There must never be more than one blank line between paragraphs.
- The HTML must be compact with no unnecessary vertical spacing.
VIGNETTE REQUIREMENTS (for VIGNETTE_MCQ):
- MINIMUM 250 PROSE words in vignetteText (target 250–650 words of actual prose text). HTML tags, table markup, and exhibit labels do NOT count toward this minimum — only narrative prose words count.
- 4 sub-questions (3 points each), total 12 points
- Protagonist: ${testVol ? testVol.roles : 'a financial professional'}
- UNIQUE randomly generated name and company — NEVER repeat names
- All information required to answer must be in the vignette
- Generate ONE realistic business scenario with rich detail — include background context, market conditions, specific dates, multiple data points, and professional reasoning.
- Generate all exhibits where necessary
- EXHIBITS / STATEMENTS (use in SOME vignettes — about 50% of the time, NOT every vignette):
  In some vignettes, include labeled Exhibit or Statement blocks within the vignetteText. These provide structured information that sub-questions can then ask about. At least 1-2 sub-questions MUST directly reference these exhibits/statements (e.g. "Based on Statement 2..." or "Which of the factors listed in Exhibit 2..." or "Which task would least likely conform to...").
  CONTENT TYPES — randomly vary the type used. A single vignette can mix multiple types (e.g. Requirements in one block and Tasks in another):
    • Statements: e.g. "Statement 1: The portfolio manager believes that..." / "Statement 2: Interest rates are expected to..."
    • Factors: e.g. "Factor 1: Credit spread volatility" / "Factor 2: Duration mismatch"
    • Requirements: e.g. "Requirement 1: All trades must be pre-approved..." / "Requirement 2: Client suitability must be documented..."
    • Recommendations: e.g. "Recommendation 1: Increase allocation to fixed income" / "Recommendation 2: Hedge currency exposure using forwards"
    • Observations: e.g. "Observation 1: The fund underperformed its benchmark by 200 bps" / "Observation 2: Tracking error has increased over the past quarter"
    • Tasks: e.g. "Task 1: systems are in place to detect violations of laws, rules, regulations, and firm policies;" / "Task 2: the firm has adequate documented compliance policies and procedures;" / "Task 3: inadequate procedures are identified and recommendations submitted to senior management"
  A vignette can have MULTIPLE blocks with DIFFERENT types — for example, one block lists Requirements for investment recommendations, and another block lists Tasks that a committee proposes. Sub-questions can ask about specific items from either block (e.g. "Which requirement is most appropriate to prevent..." or "Which task would least likely conform to...").
  SUB-QUESTION DESIGN FOR EXHIBITS/STATEMENTS: When exhibits/statements are included, at least 2 of the 4 sub-questions MUST directly ask about the labeled items. The answer options (A, B, C) should reference the items BY THEIR LABEL. Examples:
    - "Which of Kingfisher's proposed requirements is most appropriate?" → A. Requirement 1 / B. Requirement 2 / C. Requirement 3
    - "Which statement made by Chen is least accurate?" → A. Statement 1 / B. Statement 2 / C. Statement 3
    - "Which task would least likely conform to Standard IV(C)?" → A. Task 1 / B. Task 2 / C. Task 3
    - "Which factor is most relevant to the portfolio's underperformance?" → A. Factor 1 / B. Factor 2 / C. Factor 3
    - "Which recommendation is most consistent with the IPS?" → A. Recommendation 1 / B. Recommendation 2 / C. Recommendation 3
    - "Which observation best supports the analyst's conclusion?" → A. Observation 1 / B. Observation 2 / C. Observation 3
    The stem asks about correctness, accuracy, appropriateness, or conformity, and the options are the labeled items (e.g. "Statement 1", "Task 2", "Requirement 3"). This tests whether the student can evaluate each item against the relevant standard, concept, or principle.
  FORMAT: Use a heading <p><strong>Exhibit N: [Title]</strong></p>, then present items in a CLEAN TABLE with NO cell borders — only a top header line and bottom footer line. Use this exact style:
    <table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;margin:8px 0;">
    <thead><tr><th style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;">[Column Header]</th></tr></thead>
    <tbody><tr><td style="padding:4px 8px;text-align:left;border:none;"><strong>[Type] 1:</strong> [text]</td></tr>
    <tr><td style="padding:4px 8px;text-align:left;border:none;"><strong>[Type] 2:</strong> [text]</td></tr></tbody></table>
    The table must have NO internal cell borders, NO vertical lines — only a thin horizontal line under the header and at the bottom of the table. All rows must align cleanly. Include 1-3 exhibit/statement blocks when used. Place the Exhibit heading and its table IMMEDIATELY after the preceding paragraph — NO blank lines, <p>&nbsp;</p>, or <br> tags around the exhibit. Never stack multiple <br> tags.
- Never create questions before the vignette is complete.
- Do NOT shorten vignette. Vignettes under 250 prose words are REJECTED.
WORD COUNT VERIFICATION (do this before returning JSON):
- Strip all HTML tags from vignetteText mentally and count only the remaining prose words.
- If fewer than 250 prose words, EXPAND the case study by adding more background, additional scenarios, analyst observations, market context, or client constraints.
- If more than 650 prose words, trim slightly.
- Vignettes with tables: tables reduce visible prose — compensate by writing MORE narrative paragraphs around and between tables.
- Return the JSON only after vignetteText has at least 250 prose words.

${isEthics ? `- ETHICS: PURELY NARRATIVE — NO tables, exhibits, charts, <table> tags, <pre> tags` : `- Include realistic exhibits: financial statements, regression output, yield curves, valuation tables, client constraints
- TWO TABLE TYPES — choose the right style based on content:
  DATA TABLES (financial data, numbers, ratios): Use HTML <table> tags — randomly choose between these two styles per data table:
    Style A (Full borders): style="border-collapse:collapse;width:auto;border:1px solid #999;" with <th>/<td> style="border:1px solid #999;padding:4px 8px;"
    Style B (Top/bottom only): style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;" with <th> style="border-bottom:1px solid #000;padding:4px 8px;" and <td> style="padding:4px 8px;border:none;"
  CRITICAL TABLE STRUCTURE RULE — MULTIPLE COLUMNS: Data tables MUST use SEPARATE COLUMNS for each data attribute. NEVER cram all information into a single column. For example, a fund performance table MUST have columns like: Fund Type | Current Value | Commitment — NOT one column with "Venture Capital: Current Value: $120 million, Commitment: $80 million". Each distinct piece of data (name, value, ratio, date, amount, return, weight) gets its OWN column with a proper <th> header. Minimum 2 columns for any data table, typically 3-5 columns.
  EXHIBIT/STATEMENT TABLES (Statements, Factors, Requirements, Recommendations, Observations, Tasks): ALWAYS use clean style with NO cell borders — only header line and footer line:
    style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;" with <th> style="border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left;" and <td> style="padding:4px 8px;text-align:left;border:none;"
- NO markdown pipe tables`}
- IMPORTANT: Question stems and option text must be plain language — do NOT include LaTeX formulas or math notation in stems/options. Formulas belong ONLY in keyFormulas and workedSolution.
${testVol ? `${testVol.questionDesign}\n${testVol.distractors}` : '- At least 2 calculation questions, 1 interpretation question\n- Distractors: common CFA mistakes'}
ADVANCED CFA LEVEL ${levelRoman} ITEM-SET DESIGN:
The vignette must simulate a real CFA Level ${levelRoman} exam case — not a textbook quiz. Include: (1) a central investment problem (portfolio allocation, valuation, risk assessment, recommendation, analyst disagreement, or client suitability), (2) multiple layers of relevant, irrelevant, and conflicting information plus assumptions requiring judgement, (3) professional uncertainty where the answer is not immediately obvious.
VIGNETTE WRITING STYLE: Include named investment professionals, institutional investors, investment committee discussions, analyst reports, portfolio constraints, market environment, economic assumptions. AVOID: "An investor wants to invest...". Instead: "During a quarterly investment committee meeting, Sarah Williams, senior analyst at Horizon Capital, reviews..."
QUESTION COMPLEXITY — The questions/sub-questions must NOT all test the same concept. Test different aspects, but ALL must match the requested difficulty (${difficultyLabel}):
  Q1 — Concept application: apply the main concept (classify, calculate a key metric, identify the framework).
  Q2 — Analytical interpretation: interpret data/exhibits (compare alternatives, evaluate assumptions, understand implications).
  Q3 — Calculation + judgement: multi-step calculation (calculate a metric → interpret the result → select a conclusion).
  Q4 — Investment decision / professional judgement: recommend an action ("most appropriate because:", "should most likely:", "should reject because:").
DIFFICULTY (MANDATORY): ${singleDifficulty ? `ALL questions and sub-questions MUST be ${singleDifficulty} difficulty.` : `Distribute the requested difficulties (${difficultyLabel}) across the questions.`} The requested difficulty OVERRIDES the fixed Q1-Q4 spread above. Match the actual content — stem, scenario, reasoning steps, calculations and distractors — to the requested difficulty. PREFER: "most appropriate", "least likely", "best explains", "most consistent with".
REALISTIC CFA TRAPS: Distractors must represent real CFA candidate mistakes (confusing similar concepts, ignoring constraints, wrong formula application, IFRS vs US GAAP).
EXHIBIT QUALITY: Every exhibit MUST be referenced by at least one question. No decorative tables.
EXPLANATION REQUIREMENTS: Each explanation must include: WHY CORRECT, WHY OTHER OPTIONS ARE WRONG (specific misconception), COMMON CFA MISTAKE.
FINAL CHECK: "Would a CFA Level ${levelRoman} candidate need 5-10 minutes to analyze this?" If NO, make it more complex.

${previewCurriculumExcerpt ? `CURRICULUM DOCUMENT RULES:
1. "los": Copy EXACT Learning Outcome Statement from document (verbs: describe, explain, calculate, etc.)
2. "tracePage": Use EXACT page from [PAGE N] markers (e.g. "p. 145")
3. "traceSection": EXACT section heading matching the assigned topic
4. LaTeX: Use \\( ... \\) for inline, \\[ ... \\] for block. \\frac, \\sigma, \\beta, \\alpha, \\sqrt, \\sum, \\cdot` : ''}

Context:
- Course: ${course.name} (${levelLabel})
- Volume: ${volumeName}
- Topics: ${topicLabel}
- Concepts: ${conceptLabel}
- Type: ${typeLabel}
- Difficulty: ${difficultyLabel}
- Count: ${count}
${previewCurriculumSection}${existingStemsBlock}
Each question MUST include "conceptName" from the Concepts list above.
traceSection MUST match the assigned topic (e.g. "Standard I" topic → "Standard I(A)" section).

${formatBlock}`;

		try {
			console.log('[AI Preview] Starting AI call for questionType:', questionType, 'provider:', aiProvider, 'model:', aiModel, 'requestedDifficulty:', diffList.join(','));
			const aiResult = await ai.chatCompletion({
				apiKey, provider: aiProvider, model: aiModel,
				messages: [
					{ role: 'system', content: `You are a senior CFA Level ${levelRoman} exam writer. Return valid JSON only. Follow the detailed rules in the user prompt below. Always solve in workedSolution first, then set isCorrect to match. Distribute correct answers randomly across A/B/C.\n\nCRITICAL RULE — NO FORMULAS IN QUESTIONS: The "stem" field and "options" text must NEVER contain LaTeX, math notation, formulas, \\( \\), \\[ \\], or mathematical symbols like \\frac, \\sigma, \\beta. Question stems must use plain English (e.g. "What is the expected return?" NOT "What is \\( E(R) \\)?"). ALL formulas and math go ONLY in "keyFormulas" and "workedSolution" fields.\n\nCRITICAL RULE — VIGNETTE GROUNDING: Every sub-question MUST reference specific data/exhibits from the vignette. No sub-question can ask about information not provided. Every number used in workedSolution must appear explicitly in the vignetteText. After writing all sub-questions, trace each input number back to the vignette.\n\nCRITICAL RULE — VIGNETTE LENGTH: For VIGNETTE_MCQ, the vignetteText MUST contain at least 250 words of prose (not counting HTML tags). Write detailed, rich case studies with background, context, multiple scenarios, and data. Short vignettes under 250 prose words are unacceptable.\n\nCRITICAL RULE — CFA LEVEL ${levelRoman} EXAM SIMULATION: Vignette sub-questions must simulate a real CFA Level ${levelRoman} exam. NEVER generate simple recall, definition, or direct comprehension questions. Each item set must include four sub-questions testing different aspects, ALL at the requested difficulty stated in the user prompt (see the DIFFICULTY REQUIREMENT block). Stems must use professional context (e.g. "Based on the assumptions Chen provided, the value is closest to:" NOT "Calculate the value"). Distractors must represent real CFA candidate mistakes. The candidate should need 5-10 minutes to analyze the item set.\n\nCRITICAL RULE — ACCURACY VERIFICATION: After generating every sub-question, re-read the workedSolution and verify the option marked isCorrect matches the solution's final computed answer. If the solution yields 12.17%, the option with 12.17% must be isCorrect:true. Fix any mismatch before returning JSON.` },
					{ role: 'user', content: prompt }
				],
				temperature: 0.5,
				maxTokens: questionType === 'VIGNETTE_MCQ' ? 12000 : 4000,
				jsonMode: true,
				timeout: questionType === 'VIGNETTE_MCQ' ? 900000 : 300000,
			});
			console.log('[AI Preview] AI call completed');
			// Normalized helper return: prefer `text`, fall back to legacy `content`.
			const rawContent = (aiResult?.text ?? aiResult?.content ?? '') || '';
			const raw = rawContent.replace(/(<br\s*\/?>\s*){2,}/gi, '<br>').trim() || '{}';
			console.log('[AI Preview] Raw response:', raw);
			// Parse helper (also reused for the difficulty regeneration pass below)
			const parseAiJson = (content) => {
				const cleaned = content?.replace(/(<br\s*\/?>\s*){2,}/gi, '<br>').trim() || '{}';
				let parsed;
				try {
					parsed = JSON.parse(cleaned);
				} catch {
					const jsonMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
					if (!jsonMatch) return { items: [], parsed: null, parseError: true };
					try { parsed = JSON.parse(jsonMatch[1].trim()); } catch { return { items: [], parsed: null, parseError: true }; }
				}
				let parsedItems = Array.isArray(parsed?.items) ? parsed.items : (Array.isArray(parsed?.questions) ? parsed.questions : []);
				// If the model returned a bare array or wrapped under another key, recover it
				if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
					if (Array.isArray(parsed)) parsedItems = parsed;
					else if (Array.isArray(parsed?.data)) parsedItems = parsed.data;
					else if (Array.isArray(parsed?.vignettes)) parsedItems = parsed.vignettes;
					else if (Array.isArray(parsed?.result)) parsedItems = parsed.result;
				}
				return { items: Array.isArray(parsedItems) ? parsedItems : [], parsed, parseError: false };
			};
			const initialParse = parseAiJson(rawContent || '{}');
			if (initialParse.parseError) {
				console.error('[AI Preview] JSON parse error. Raw response (first 500 chars):', rawContent.substring(0, 500));
				sseSend('error', {
					error: 'AI_RESPONSE_PARSE_FAILED',
					message: 'AI provider returned a response that could not be parsed as JSON.',
					provider: aiProvider,
					model: aiModel,
					rawPreview: rawContent.substring(0, 500),
				});
				return sseEnd();
			}
			let items = initialParse.items;
			const parsed = initialParse.parsed;
			console.log('[AI Preview] JSON parsed successfully, items count:', items.length);
			// Diagnostic: capture the real structure so we can see why sub-questions fail
			if (items.length > 0) {
				const it = items[0];
				let diag = `[ai-preview] items=${items.length}; top-keys=${Object.keys(it).join(',')}`;
				if (Array.isArray(it.questions)) {
					const sq = it.questions[0];
					diag += ` | questions=${it.questions.length} sq1-keys=${sq && typeof sq === 'object' ? Object.keys(sq).join(',') : typeof sq}`;
					if (sq && typeof sq === 'object') {
						diag += ` | sq1-options=${Array.isArray(sq.options) ? `array(${sq.options.length})` : typeof sq.options} | sq1-stem=${String(sq.stem || '').length}chars`;
					}
				} else {
					diag += ' | NO questions array';
				}
				console.log(diag);
			} else {
				console.log('[AI-Preview] items is empty after parse; parsed top-level keys:', parsed && typeof parsed === 'object' ? Object.keys(parsed).join(',') : typeof parsed);
				console.log('[AI-Preview] raw (first 800):', raw.substring(0, 800));
				sseSend('error', {
					error: 'AI_GENERATION_EMPTY',
					message: 'AI provider returned a response but it contained no questions.',
					provider: aiProvider,
					model: aiModel,
					rawPreview: rawContent.substring(0, 500),
				});
				return sseEnd();
			}

			// Robust MCQ post-processing: if AI returned MCQ items in bundle format, flatten them
			if (questionType === 'MCQ' && items.length > 0) {
				const flattened = [];
				for (const it of items) {
					if (Array.isArray(it.questions) && it.questions.length > 0) {
						// AI wrapped MCQ items inside a bundle - extract sub-questions
						for (const sq of it.questions) {
							flattened.push(sq);
						}
					} else if (it.stem || it.question) {
						flattened.push(it);
					}
				}
				if (flattened.length > 0) items = flattened;
				// Normalize alternative field names for options
				items = items.map(it => {
					const opts = it.options || it.choices || it.answers || [];
					const normalizedOpts = Array.isArray(opts) ? opts.map(o => ({
						text: o.text || o.label || o.answer || o.content || '',
						isCorrect: o.isCorrect === true || o.correct === true || o.is_correct === true
					})) : [];
					return { ...it, stem: it.stem || it.question || it.text || '', options: normalizedOpts };
				});
			}

			// ── Difficulty enforcement: target plan → generate → audit → regenerate ──
			// The administrator-selected difficulty is authoritative. Each question is
			// assigned a target BEFORE validation, independently audited, and rewritten
			// (up to 2 attempts) if it does not genuinely meet the target. Questions that
			// never pass are excluded — never relabelled.
			try {
				const isBundleType = questionType === 'VIGNETTE_MCQ' || isConstructedBundle;
				const requestedLevels = (Array.isArray(diffList) && diffList.length ? diffList : ['MEDIUM'])
					.map(normalizeDifficultyValue).filter(Boolean);
				if (requestedLevels.length === 0) requestedLevels.push('MEDIUM');

				const unitRefs = [];
				if (isBundleType) {
					items.forEach((b, bIdx) => (Array.isArray(b.questions) ? b.questions : []).forEach((sq, qi) => unitRefs.push({ loc: { bIdx, qi }, q: sq })));
				} else {
					items.forEach((it, i) => unitRefs.push({ loc: { i }, q: it }));
				}

				// Target difficulty per question, decided BEFORE validation.
				const targets = unitRefs.map((_, i) => requestedLevels[i % requestedLevels.length]);

				const units = unitRefs.map(({ loc, q }) => {
					const opts = Array.isArray(q.options)
						? q.options.map(o => ({ text: typeof o === 'string' ? o : (o.text || ''), isCorrect: !!(o && o.isCorrect) }))
						: [];
					return {
						loc,
						qid: q.qid || q.qid === 0 ? q.qid : (q.stem || '').slice(0, 24),
						stem: String(q.stem || q.question || '').trim(),
						options: opts,
						workedSolution: String(q.workedSolution || q.explanation || '').trim(),
						explanation: String(q.explanation || '').trim(),
						keyFormulas: String(q.keyFormulas || ''),
						los: q.los || '',
						topicName: q.topicName || '',
						conceptName: q.conceptName || '',
					};
				});

				console.log('[AI Question Generation] Requested difficulty:', requestedLevels.join(','), 'Question count:', units.length, 'Provider:', aiProvider, 'Model:', aiModel);

				const results = await enforceDifficulty({
					units,
					targets,
					chatCompletion: ai.chatCompletion,
					apiKey,
					provider: aiProvider,
					model: aiModel,
					level: course.level || levelRoman,
					maxAttempts: 2,
					maxTokens: questionType === 'VIGNETTE_MCQ' ? 4000 : 2000,
					timeout: 120000,
					logger: console,
				});

				const keyOf = (loc) => (loc && loc.bIdx != null) ? `b:${loc.bIdx}:${loc.qi}` : `f:${loc?.i}`;
				const resultByKey = new Map(results.map(r => [keyOf(r.loc), r]));

				if (isBundleType) {
					const newBundles = [];
					items.forEach((b, bIdx) => {
						const kept = [];
						(Array.isArray(b.questions) ? b.questions : []).forEach((sq, qi) => {
							const r = resultByKey.get(`b:${bIdx}:${qi}`);
							if (!r || !r.pass) return;
							kept.push({
								...sq,
								stem: r.unit.stem,
								options: r.unit.options,
								workedSolution: r.unit.workedSolution,
								explanation: r.unit.explanation,
								keyFormulas: r.unit.keyFormulas,
								los: r.unit.los || sq.los,
								difficulty: r.target,
							});
						});
						if (kept.length > 0) newBundles.push({ ...b, questions: kept });
					});
					items = newBundles;
					if (items.length === 0) {
						sseSend('error', {
							error: 'AI_DIFFICULTY_VALIDATION_FAILED',
							message: `Unable to generate a question set meeting the selected ${requestedLevels.join('/')} difficulty after validation. Please retry.`,
							provider: aiProvider, model: aiModel,
						});
						return sseEnd();
					}
				} else {
					const kept = [];
					items.forEach((it, i) => {
						const r = resultByKey.get(`f:${i}`);
						if (!r || !r.pass) return;
						kept.push({
							...it,
							stem: r.unit.stem,
							options: r.unit.options,
							workedSolution: r.unit.workedSolution,
							explanation: r.unit.explanation,
							keyFormulas: r.unit.keyFormulas,
							los: r.unit.los || it.los,
							difficulty: r.target,
						});
					});
					items = kept;
					if (items.length === 0) {
						sseSend('error', {
							error: 'AI_DIFFICULTY_VALIDATION_FAILED',
							message: `Unable to generate a question meeting the selected ${requestedLevels.join('/')} difficulty after validation. Please retry.`,
							provider: aiProvider, model: aiModel,
						});
						return sseEnd();
					}
				}
				console.log(`[AI Preview] Difficulty enforcement complete: ${results.filter(r => r.pass).length}/${results.length} question(s) passed validation.`);
			} catch (diffErr) {
				// Non-fatal: keep the generation (validator/infra failure must not wipe output).
				console.warn('[AI Preview] Difficulty enforcement error (non-fatal):', diffErr?.message || diffErr);
			}

			const level = course.level || 'LEVEL1';
			// Generate truly random unique qids server-side
			const usedQids = new Set();
			const generateRandomQid = (topicName) => {
				const prefix = (topicName || 'CFA').substring(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, '');
				let qid;
				do {
					const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
					qid = `Q-${prefix}-${rand}`;
				} while (usedQids.has(qid));
				usedQids.add(qid);
				return qid;
			};
			let topicCursor = Math.floor(Math.random() * selectedTopics.length);
			let diffCursor = Math.floor(Math.random() * diffList.length);
			const nextTopic = () => {
				const t = selectedTopics[topicCursor % selectedTopics.length];
				topicCursor++;
				return t;
			};
			const nextDifficulty = () => {
				const d = diffList[diffCursor % diffList.length];
				diffCursor++;
				return d;
			};
			// Honor the AI-returned difficulty when it matches the requested set.
			// A single requested difficulty always wins so the stored label matches
			// the difficulty the content was actually generated at.
			const resolveDifficulty = (returned) => {
				if (singleDifficulty) return singleDifficulty;
				const r = normalizeDifficultyValue(returned);
				if (r && diffList.includes(r)) return r;
				return nextDifficulty();
			};

			// Map AI-returned conceptName back to concept IDs
			const mapConceptIds = (item) => {
				const cn = (item.conceptName || '').trim().toLowerCase();
				if (!cn || selectedConcepts.length === 0) return [];
				const exact = selectedConcepts.find(c => c.name.toLowerCase() === cn);
				if (exact) return [exact.id];
				// Fuzzy: find concept whose name contains the AI label or vice versa
				const partial = selectedConcepts.find(c => c.name.toLowerCase().includes(cn) || cn.includes(c.name.toLowerCase()));
				if (partial) return [partial.id];
				return [];
			};

			// ── Auto-repair keyFormulas / workedSolution LaTeX ────────────
			const repairLatexFields = (obj) => {
				if (obj.keyFormulas) obj.keyFormulas = autoRepairLatex(String(obj.keyFormulas));
				if (obj.workedSolution) obj.workedSolution = autoRepairLatex(String(obj.workedSolution));
			};
			items.forEach(it => { repairLatexFields(it); if (Array.isArray(it.questions)) it.questions.forEach(sq => repairLatexFields(sq)); });

			// ── Strip LaTeX/formulas from stems and options (safety net) ────
			const stripLatexFromText = (text) => {
				if (!text || typeof text !== 'string') return text;
				// Remove \( ... \) and \[ ... \] delimited blocks, replace with inner text stripped of commands
				let result = text.replace(/\\\((.+?)\\\)/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				result = result.replace(/\\\[(.+?)\\\]/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				// Remove $...$ and $$...$$ delimited LaTeX
				result = result.replace(/\$\$(.+?)\$\$/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				result = result.replace(/\$(.+?)\$/g, (_, inner) => inner.replace(/\\[a-zA-Z]+/g, '').replace(/[{}^_]/g, '').replace(/\s{2,}/g, ' ').trim());
				// Remove standalone LaTeX commands that shouldn't be in plain text
				result = result.replace(/\\(frac|sigma|beta|alpha|gamma|delta|epsilon|theta|lambda|mu|rho|phi|psi|omega|sqrt|sum|prod|int|cdot|times|div|pm|mp|leq|geq|neq|approx|infty|partial|nabla|left|right|text|mathrm|mathbf|mathit|overline|underline|hat|bar|tilde|vec|log|ln|exp|sin|cos|tan)\b/g, '');
				// Remove remaining backslash-prefixed commands
				result = result.replace(/\\[a-zA-Z]{2,}/g, '');
				// Clean up leftover braces and carets
				result = result.replace(/[{}]/g, '').replace(/\s{2,}/g, ' ').trim();
				return result;
			};
			const cleanStemAndOptions = (obj) => {
				if (obj.stem) obj.stem = stripLatexFromText(obj.stem);
				if (Array.isArray(obj.options)) {
					obj.options.forEach(opt => { if (opt.text) opt.text = stripLatexFromText(opt.text); });
				}
			};
			items.forEach(it => {
				cleanStemAndOptions(it);
				if (Array.isArray(it.questions)) it.questions.forEach(sq => cleanStemAndOptions(sq));
			});

			// ── Convert markdown pipe tables to HTML tables (preview) ────
			const convertPipeTablesToHtml = (text) => {
				if (!text || typeof text !== 'string') return text;
				return text.replace(
					/((?:^|\n)\|[^\n]+\|\s*\n\|[\s:|-]+\|\s*\n(?:\|[^\n]+\|\s*\n?)+)/g,
					(tableBlock) => {
						const lines = tableBlock.trim().split('\n').map(l => l.trim()).filter(l => l.startsWith('|'));
						if (lines.length < 2) return tableBlock;
						const parseRow = (line) => line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
						const isSeparator = (line) => /^\|[\s:|-]+\|$/.test(line);
						const headerCells = parseRow(lines[0]);
						const dataLines = lines.filter((l, i) => i > 0 && !isSeparator(l));
						// Randomly choose between full borders and top/bottom only (CFA exam style)
						const useFullBorders = Math.random() < 0.5;
						let html;
						if (useFullBorders) {
							const style = 'border:1px solid #999;padding:4px 8px;text-align:left';
							const thStyle = `${style};font-weight:600`;
							html = '<table style="border-collapse:collapse;width:auto;border:1px solid #999;margin:6px 0;">';
							html += '<thead><tr>' + headerCells.map(c => `<th style="${thStyle}">${c}</th>`).join('') + '</tr></thead>';
							html += '<tbody>';
							dataLines.forEach(line => {
								const cells = parseRow(line);
								html += '<tr>' + cells.map(c => `<td style="${style}">${c}</td>`).join('') + '</tr>';
							});
						} else {
							const thStyle = 'border-bottom:1px solid #000;padding:4px 8px;font-weight:600;text-align:left';
							const tdStyle = 'padding:4px 8px;text-align:left;border:none';
							const tdLastStyle = 'padding:4px 8px;text-align:left;border-bottom:1px solid #000';
							html = '<table style="border-collapse:collapse;width:auto;border-top:1px solid #000;border-bottom:1px solid #000;margin:6px 0;">';
							html += '<thead><tr>' + headerCells.map(c => `<th style="${thStyle}">${c}</th>`).join('') + '</tr></thead>';
							html += '<tbody>';
							dataLines.forEach((line, idx) => {
								const cells = parseRow(line);
								const isLast = idx === dataLines.length - 1;
								html += '<tr>' + cells.map(c => `<td style="${isLast ? tdLastStyle : tdStyle}">${c}</td>`).join('') + '</tr>';
							});
						}
						html += '</tbody></table>';
						return html;
					}
				);
			};
			items.forEach(it => { if (it.vignetteText) it.vignetteText = convertPipeTablesToHtml(it.vignetteText); });

			// ── Fix table width: replace width:100% with width:auto ────
			items.forEach(it => { if (it.vignetteText) it.vignetteText = it.vignetteText.replace(/width:\s*100%/g, 'width:auto'); });

			// ── Compact HTML: strip blank paragraphs, &nbsp;, stacked <br> ──
			items.forEach(it => {
				if (it.vignetteText) it.vignetteText = cleanQuestionHtml(it.vignetteText);
				if (Array.isArray(it.questions)) it.questions.forEach(q => {
					if (q?.stem) q.stem = cleanQuestionHtml(q.stem);
					if (q?.explanation) q.explanation = cleanQuestionHtml(q.explanation);
					if (q?.workedSolution) q.workedSolution = cleanQuestionHtml(q.workedSolution);
					if (q?.keyFormulas) q.keyFormulas = cleanQuestionHtml(q.keyFormulas);
					if (q?.conclusion) q.conclusion = cleanQuestionHtml(q.conclusion);
					if (Array.isArray(q.options)) q.options.forEach(o => {
						if (o?.text) o.text = cleanQuestionHtml(o.text);
					});
				});
			});

			// ── Answer consistency validation (preview) ──────────────────
			// Helper: extract a normalized number from text, accounting for "million", "billion", "$2.24 million" → 2240000
			const extractNormNum = (text) => {
				const t = text.toLowerCase().replace(/[,$]/g, '');
				const magnitudes = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3 };
				for (const [word, mult] of Object.entries(magnitudes)) {
					const m = t.match(new RegExp(`(-?\\d+\\.?\\d*)\\s*${word}`));
					if (m) return parseFloat(m[1]) * mult;
				}
				const pctMatch = t.match(/(-?\d+\.?\d*)\s*%/);
				if (pctMatch) return parseFloat(pctMatch[1]);
				const plainMatch = t.match(/(-?\d[\d,]*\.?\d*)/);
				if (plainMatch) return parseFloat(plainMatch[1].replace(/,/g, ''));
				return null;
			};
			const isPercentOption = (text) => /\d+\.?\d*\s*%/.test(text);
			const extractWsPercentages = (ws) => {
				const pcts = new Set();
				for (const m of ws.matchAll(/(-?\d+\.?\d*)\s*%/g)) pcts.add(parseFloat(m[1]));
				for (const m of ws.matchAll(/=\s*(-?0?\.\d+)/g)) pcts.add(parseFloat(m[1]) * 100);
				return [...pcts].filter(n => !isNaN(n));
			};
			const extractFinalAnswer = (ws) => {
				const finals = new Set();
				const conclusionMatch = ws.match(/(?:thus|therefore|hence|the (?:answer|result|return|value|price) is)[^.]*?(-?\d+\.?\d*)\s*%?/i);
				if (conclusionMatch) finals.add(parseFloat(conclusionMatch[1]));
				const eqMatches = [...ws.matchAll(/=\s*(-?\d+\.?\d*)\s*%?/g)];
				if (eqMatches.length > 0) finals.add(parseFloat(eqMatches[eqMatches.length - 1][1]));
				for (const m of ws.matchAll(/(-?\d+\.?\d*)\s*%/g)) finals.add(parseFloat(m[1]));
				return [...finals].filter(n => !isNaN(n));
			};
			const extractAllWsNums = (ws) => {
				const nums = new Set();
				const magnitudes = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3 };
				for (const [word, mult] of Object.entries(magnitudes)) {
					for (const m of ws.matchAll(new RegExp(`(-?\\d+\\.?\\d*)\\s*${word}`, 'g'))) {
						nums.add(parseFloat(m[1]) * mult);
					}
				}
				for (const m of ws.matchAll(/(-?\d[\d,]*\.?\d*)/g)) {
					nums.add(parseFloat(m[1].replace(/,/g, '')));
				}
				return [...nums].filter(n => !isNaN(n));
			};
			const numsMatch = (a, b) => {
				if (Math.abs(a - b) < 0.015) return true;
				if (a !== 0 && Math.abs((a - b) / a) < 0.005) return true;
				return false;
			};
			const validateAnswerConsistency = (item) => {
				if (questionType === 'CONSTRUCTED_RESPONSE' && !isConstructedBundle) return item;
				const opts = Array.isArray(item.options) ? item.options : [];
				const correct = opts.find(o => o.isCorrect);
				const ws = (item.workedSolution || item.explanation || '').toLowerCase();
				if (!correct || !ws || correct.text.length < 2) return item;
				const optNum = extractNormNum(correct.text);
				if (optNum != null && !isNaN(optNum)) {
					let targetNums;
					if (isPercentOption(correct.text)) {
						targetNums = extractWsPercentages(ws);
						if (targetNums.length === 0) targetNums = extractFinalAnswer(ws);
					} else {
						targetNums = extractAllWsNums(ws);
					}
					const found = targetNums.some(n => numsMatch(n, optNum));
					if (found) return item;
					for (const opt of opts) {
						if (opt === correct) continue;
						const num = extractNormNum(opt.text);
						if (num == null || isNaN(num)) continue;
						const checkNums = isPercentOption(opt.text) ? (extractWsPercentages(ws).length > 0 ? extractWsPercentages(ws) : extractFinalAnswer(ws)) : targetNums;
						if (checkNums.some(n => numsMatch(n, num))) {
							opt.isCorrect = true;
							correct.isCorrect = false;
							if (process.env.NODE_ENV !== 'production') {
								console.warn(`[ai-preview] Auto-corrected answer (numeric): ${correct.text} → ${opt.text}`);
							}
							break;
						}
					}
					return item;
				}
				// ── Conclusion-aware text matching ──
				// Check the LAST portion of the worked solution for which option text is endorsed
				const conclusion = ws.slice(-Math.min(ws.length, 300));
				const conclusionPatterns = [
					/hence\s+(.+?)\s+is\s+(preferred|correct|better|optimal|chosen|selected)/,
					/therefore,?\s+(.+?)\s+is\s+(preferred|correct|better|optimal|chosen|selected)/,
					/(.+?)\s+is\s+the\s+(preferred|correct|better|optimal)\s+(choice|answer|option|portfolio|investment|strategy)/,
					/(.+?)\s+should\s+be\s+(chosen|selected|preferred)/,
					/(.+?)\s+maximizes?\s+(utility|return|value|wealth)/,
					/(.+?)\s+provides?\s+(higher|greater|more|maximum)\s+(utility|return|value)/,
					/select\s+(.+?)(?:\.|$)/,
					/choose\s+(.+?)(?:\.|$)/,
					/the\s+answer\s+is\s+(.+?)(?:\.|$)/,
					/correct\s+answer\s+is\s+(.+?)(?:\.|$)/,
				];
				for (const pat of conclusionPatterns) {
					const m = conclusion.match(pat);
					if (m) {
						const mentioned = m[1].trim();
						// Find which option's text is contained in this mention
						for (const opt of opts) {
							if (opt === correct) continue;
							const optLower = opt.text.toLowerCase().trim();
							if (optLower.length > 2 && (mentioned.includes(optLower) || optLower.includes(mentioned))) {
								opt.isCorrect = true;
								correct.isCorrect = false;
								if (process.env.NODE_ENV !== 'production') {
									console.warn(`[ai-preview] Auto-corrected answer (conclusion): ${correct.text} → ${opt.text}`);
								}
								return item;
							}
						}
					}
				}
				// ── Phrase-based fallback for standalone letter references ──
				const letters = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, opts.length);
				const optByLetter = {};
				opts.forEach((o, i) => { if (i < letters.length) optByLetter[letters[i]] = o; });
				const findCurrentLetter = () => {
					for (const [l, o] of Object.entries(optByLetter)) { if (o === correct) return l; }
					return '';
				};
				const foundLetters = [];
				const letterPatterns = [
					/correct\s+answer\s+is\s+([A-F])/i, /option\s+([A-F])\s+is\s+(correct|right|preferred)/i,
					/([A-F])\s+is\s+(correct|right|preferred|better)/i, /([A-F])\s+has\s+higher/i,
					/therefore,?\s+([A-F])/i, /([A-F])\s+should\s+be\s+(chosen|selected|preferred)/i,
					/choose\s+([A-F])/i, /select\s+([A-F])/i,
				];
				for (const pat of letterPatterns) {
					const m = ws.match(pat);
					if (m) foundLetters.push(m[1].toUpperCase());
				}
				if (foundLetters.length > 0) {
					const counts = {};
					for (const l of foundLetters) counts[l] = (counts[l] || 0) + 1;
					const current = findCurrentLetter();
					let best = current, bestCount = 0;
					for (const l of Object.keys(optByLetter)) {
						if ((counts[l] || 0) > bestCount) { best = l; bestCount = counts[l]; }
					}
					if (best && best !== current && optByLetter[best]) {
						optByLetter[best].isCorrect = true;
						correct.isCorrect = false;
						if (process.env.NODE_ENV !== 'production') {
							console.warn(`[ai-preview] Auto-corrected answer (letter): ${correct.text} → ${optByLetter[best].text}`);
						}
					}
					return item;
				}
				// ── Last resort: check which option text appears in the conclusion ──
				const textsInConclusion = [];
				for (const opt of opts) {
					const t = opt.text.toLowerCase().trim();
					if (t.length > 2 && conclusion.includes(t)) textsInConclusion.push(opt);
				}
				if (textsInConclusion.length === 1 && textsInConclusion[0] !== correct) {
					textsInConclusion[0].isCorrect = true;
					correct.isCorrect = false;
					if (process.env.NODE_ENV !== 'production') {
						console.warn(`[ai-preview] Auto-corrected answer (conclusion-text): ${correct.text} → ${textsInConclusion[0].text}`);
					}
					return item;
				}
				// Broader fallback: if only one option's text appears anywhere in ws
				const textsInWs = [];
				for (const opt of opts) {
					const t = opt.text.toLowerCase().trim();
					if (t.length > 3 && ws.includes(t)) textsInWs.push(opt);
				}
				if (textsInWs.length === 1 && textsInWs[0] !== correct) {
					textsInWs[0].isCorrect = true;
					correct.isCorrect = false;
					if (process.env.NODE_ENV !== 'production') {
						console.warn(`[ai-preview] Auto-corrected answer (text-match): ${correct.text} → ${textsInWs[0].text}`);
					}
				}
				return item;
			};

			// ── Server-side random shuffle of MCQ options ──────────────────
			const shuffleOptions = (opts) => {
				if (!Array.isArray(opts) || opts.length < 2) return opts;
				for (let i = opts.length - 1; i > 0; i--) {
					const j = Math.floor(Math.random() * (i + 1));
					[opts[i], opts[j]] = [opts[j], opts[i]];
				}
				return opts;
			};

			if (questionType === 'VIGNETTE_MCQ' || isConstructedBundle) {
				// Normalize sub-question field names for VIGNETTE_MCQ
				if (questionType === 'VIGNETTE_MCQ') {
					items = items.filter(normalizeVignetteSubQuestions);
				}
				// Each item in the array is a separate case study bundle
				const bundles = items.map((bundle) => {
					const vignetteText = String(bundle.vignetteText || '').trim();
					const sub = Array.isArray(bundle.questions) ? bundle.questions : [];
					if (sub.length > 0) console.log('[preview] AI sub-question keys:', Object.keys(sub[0]), '| stem sample:', String(sub[0]?.stem || sub[0]?.question || sub[0]?.text || '').slice(0, 80));
					const subQuestions = sub.map((sq) => {
						validateAnswerConsistency(sq);
						if (!isConstructedBundle && Array.isArray(sq.options)) shuffleOptions(sq.options);
						const t = nextTopic();
						const useDifficulty = resolveDifficulty(sq.difficulty);
						const cIds = mapConceptIds(sq);
						return {
							stem: sq.stem || sq.question || sq.text || sq.question_text || sq.questionText || sq.prompt || '',
							options: isConstructedBundle ? [] : (Array.isArray(sq.options) ? sq.options : []),
							explanation: sq.explanation || '',
							topicId: t.id,
							topicName: t.name,
							conceptIds: cIds,
							conceptName: sq.conceptName || '',
							difficulty: useDifficulty,
							marks: (questionType === 'VIGNETTE_MCQ') ? 3 : (sq.marks ? Number(sq.marks) : 1),
							qid: generateRandomQid(t.name),
							los: sq.los || '',
							traceSection: validateTraceSection(sq.traceSection || '', t.name),
							tracePage: sq.tracePage || '',
							keyFormulas: sq.keyFormulas || '',
							workedSolution: sq.workedSolution || '',
							questionGuidelines: sq.questionGuidelines || '',
							output: sq.output || ''
						};
					});
					return { vignetteText, questions: subQuestions };
				}).filter(b => b.vignetteText && b.questions.length > 0);
				if (bundles.length === 0) {
					sseSend('error', { error: 'AI generated vignette(s) without valid sub-questions. Please try again.' });
					return sseEnd();
				}
				sseSend('result', { course: { id: course.id, name: course.name, level }, questionType, concepts: selectedConcepts, generated: { bundles }, promptSent: prompt });
				return sseEnd();
			}

			items = items.slice(0, count);
			const normalized = items.map((it) => {
				validateAnswerConsistency(it);
				if (questionType !== 'CONSTRUCTED_RESPONSE' && Array.isArray(it.options)) shuffleOptions(it.options);
				const t = nextTopic();
				const useDifficulty = resolveDifficulty(it.difficulty);
				const cIds = mapConceptIds(it);
				return {
					stem: it.stem || it.question || '',
					options: Array.isArray(it.options) ? it.options : [],
					explanation: it.explanation || '',
					topicId: t.id,
					topicName: t.name,
					conceptIds: cIds,
					conceptName: it.conceptName || '',
					difficulty: useDifficulty,
					marks: it.marks ? Number(it.marks) : 1,
					qid: generateRandomQid(t.name),
					los: it.los || '',
					traceSection: validateTraceSection(it.traceSection || '', t.name),
					tracePage: it.tracePage || '',
					keyFormulas: it.keyFormulas || '',
					workedSolution: it.workedSolution || '',
					questionGuidelines: it.questionGuidelines || '',
					output: it.output || ''
				};
			});

			sseSend('result', { course: { id: course.id, name: course.name, level }, questionType, concepts: selectedConcepts, generated: { items: normalized }, promptSent: prompt });
			return sseEnd();
		} catch (err) {
			const msg = err?.message || err?.error?.message || 'OpenAI request failed';
			console.error('[AI Preview] Error caught at route level:', err?.stack || err?.message);
			sseSend('error', { error: msg });
			return sseEnd();
		}
	});

	// Accept AI-generated preview and save to DB (supports selectedIndices for individual item selection)
	router.post('/questions/generate-ai/accept', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			questionType: z.enum(['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']),
			generated: z.any(),
			selectedIndices: z.array(z.number().int().min(0)).optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const { questionType, generated, selectedIndices } = parse.data;

		// Helper: check for near-duplicate stems in existing questions
		async function isDuplicateStem(stem) {
			if (!stem || stem.length < 10) return false;
			const plain = stem.replace(/<[^>]+>/g, '').trim().toLowerCase();
			const words = plain.split(/\s+/).slice(0, 12).join(' ');
			if (!words || words.length < 10) return false;
			const existing = await prisma.question.findFirst({
				where: { stem: { contains: words.substring(0, Math.min(words.length, 60)) } },
				select: { id: true }
			});
			return !!existing;
		}

		// Merge explanation into workedSolution since 'explanation' doesn't exist in the DB schema
		// This ensures students see full context during revision
		function mergeWorkedSolution(item) {
			const ws = (item?.workedSolution || '').trim();
			const expl = (item?.explanation || '').trim();
			if (ws && expl) return `${expl}\n\n--- Worked Solution ---\n${ws}`;
			if (expl) return expl;
			return ws || null;
		}

		try {
			const created = [];
			const skippedDuplicates = [];

			// Handle bundle-based types (VIGNETTE_MCQ or CONSTRUCTED_RESPONSE case study)
			// generated.bundles is an array of { vignetteText, questions }
			const hasBundles = Array.isArray(generated?.bundles) && generated.bundles.length > 0;
			if (hasBundles && (questionType === 'VIGNETTE_MCQ' || questionType === 'CONSTRUCTED_RESPONSE')) {
				let bundles = generated.bundles;
				// selectedIndices refers to which bundles to save
				if (Array.isArray(selectedIndices) && selectedIndices.length > 0) {
					bundles = bundles.filter((_, idx) => selectedIndices.includes(idx));
				}
				if (bundles.length === 0) return res.status(400).json({ error: 'No case studies selected' });

				const isConstructed = questionType === 'CONSTRUCTED_RESPONSE';
				for (const bundle of bundles) {
					const vignetteText = cleanQuestionHtml(String(bundle.vignetteText || '').trim());
					if (!vignetteText) continue;
					const questions = Array.isArray(bundle.questions) ? bundle.questions : [];
					if (questions.length === 0) continue;

					const firstTopicId = String(questions[0]?.topicId || '').trim();
					if (!firstTopicId) continue;
					const parentPathIds = await deriveQuestionPathIdsFromTopic(firstTopicId);
					if (!parentPathIds.courseId || !parentPathIds.volumeId || !parentPathIds.moduleId) continue;

					// Use a transaction so any child failure is immediately visible as an error (no orphaned parents)
					const mapping = {
						ok: true,
						level: parentPathIds.level,
						course: { id: parentPathIds.courseId },
						volume: { id: parentPathIds.volumeId },
						module: { id: parentPathIds.moduleId },
						topicIds: [firstTopicId]
					};
					const persisted = await persistLegacyGeneratedItem(prisma, {
						item: { ...bundle, topicId: firstTopicId },
						questionType,
						mapping,
						client: 'milven-admin-ai'
					});
					created.push(persisted.question);
				}
				return res.status(201).json({ created: created.length, questions: created, skippedDuplicates });
			}

			let items = Array.isArray(generated?.items) ? generated.items : [];
			if (items.length === 0) return res.status(400).json({ error: 'items required' });
			// Filter by selectedIndices if provided
			if (Array.isArray(selectedIndices) && selectedIndices.length > 0) {
				items = items.filter((_, idx) => selectedIndices.includes(idx));
			}
			if (items.length === 0) return res.status(400).json({ error: 'No questions selected' });
			// Insert atomically — a single transaction prevents partial inserts.
			const flatCreated = await prisma.$transaction(async (tx) => {
				const rows = [];
				for (const item of items) {
					const stem = cleanQuestionHtml(String(item?.stem || '').trim());
					if (!stem || stem.length < 5) continue;
					if (await isDuplicateStem(stem)) {
						skippedDuplicates.push(stem.substring(0, 60));
						continue;
					}
					const topicId = String(item?.topicId || '').trim();
					if (!topicId) continue;
					const pathIds = await deriveQuestionPathIdsFromTopic(topicId);
					if (!pathIds.courseId || !pathIds.volumeId || !pathIds.moduleId) continue;
					const mapping = {
						ok: true,
						level: pathIds.level,
						course: { id: pathIds.courseId },
						volume: { id: pathIds.volumeId },
						module: { id: pathIds.moduleId },
						topicIds: [topicId]
					};
					const persisted = await persistLegacyGeneratedItem(prisma, {
						item: { ...item, stem, topicId },
						questionType,
						mapping,
						client: 'milven-admin-ai',
						tx
					});
					rows.push(persisted.question);
				}
				return rows;
			});
			created.push(...flatCreated);
			return res.status(201).json({ created: created.length, questions: created, skippedDuplicates });
		} catch (err) {
			console.error('[questions.generate-ai.accept]', {
				name: err?.name,
				code: err?.code,
				message: err?.message
			});
			return res.status(500).json({ error: 'Unable to save the generated questions. Please try again.' });
		}
	});

  router.get('/questions/difficulty-audit', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const report = await scanDifficultyRepairs(prisma, { limit: req.query.limit });
    return res.json(report);
  });

  router.post('/questions/difficulty-repair', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    if (req.body?.apply !== true) return res.status(400).json({ error: 'Administrator approval is required. Send { "apply": true, "repairs": [...] }.' });
    const repairs = (Array.isArray(req.body?.repairs) ? req.body.repairs : []).map(repair => ({
      questionId: repair.questionId,
      expectedDifficulty: repair.expectedDifficulty,
      proposedDifficulty: repair.proposedDifficulty
    }));
    const result = await applyDifficultyRepairs(prisma, repairs, { actorId: req.user.id });
    if (!result.ok && result.statusCode) return res.status(result.statusCode).json(result);
    return res.status(result.ok ? 200 : 207).json(result);
  });

  router.get('/questions/option-text-audit', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const report = await scanOptionTextRepairs(prisma, { limit: req.query.limit });
    return res.json(report);
  });

  router.post('/questions/option-text-repair', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    if (req.body?.apply !== true) return res.status(400).json({ error: 'Administrator approval is required. Send { "apply": true, "options": [...] }.' });
    const repairs = (Array.isArray(req.body?.options) ? req.body.options : [])
      .filter(option => option && typeof option.id === 'string')
      .map(option => ({ id: option.id, field: option.field === 'rationale' ? 'rationale' : 'text', expectedText: typeof option.expectedText === 'string' ? option.expectedText : undefined }));
    const result = await applyOptionTextRepairs(prisma, repairs, { actorId: req.user.id });
    if (!result.ok && result.statusCode) return res.status(result.statusCode).json(result);
    return res.status(result.ok ? 200 : 207).json(result);
  });

  router.get('/questions/formula-audit', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const report = await auditQuestionFormulas(prisma, { limit: req.query.limit });
    return res.json(report);
  });

  router.get('/questions/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const q = await prisma.question.findUnique({
      where: { id },
      include: {
        options: { orderBy: { position: 'asc' } },
        topics: { select: { id: true, name: true, moduleId: true, module: { select: { id: true, name: true, volumeId: true } } } },
        concepts: { select: { id: true, name: true, topicId: true } },
        children: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
          include: { options: { orderBy: { position: 'asc' } }, topics: { select: { id: true, name: true } }, concepts: { select: { id: true, name: true, topicId: true } } }
        }
      }
    });
    if (!q) return res.status(404).json({ error: 'Not found' });
    return res.json({ question: cleanQuestionFields(q) });
  });
  router.put('/questions/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const schema = z.object({
      stem: z.string().min(1).optional(),
      type: z.enum(['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']).optional(),
      level: z.enum(['NONE','LEVEL1', 'LEVEL2', 'LEVEL3']).optional(),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
      topicId: z.string().optional(),
      topicIds: z.array(z.string()).optional(),
      marks: z.number().int().positive().optional(),
      orderIndex: z.number().int().nonnegative().optional(),
      vignetteText: z.string().optional().nullable(),
      imageUrl: z.string().url().optional().nullable(),
      options: z.array(z.object({ text: z.string(), isCorrect: z.boolean(), rationale: z.string().optional().nullable() })).optional(),
      // Sub-questions array for bulk update of children
      subQuestions: z.array(z.object({
        id: z.string().optional(),
        stem: z.string().min(1),
        marks: z.number().int().positive().optional(),
        options: z.array(z.object({ text: z.string(), isCorrect: z.boolean(), rationale: z.string().optional().nullable() })).optional(),
        qid: z.string().optional().nullable(),
        difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
        los: z.string().optional().nullable(),
        traceSection: z.string().optional().nullable(),
        tracePage: z.string().optional().nullable(),
        keyFormulas: z.string().optional().nullable(),
        workedSolution: z.string().optional().nullable(),
        correctAnswerExplanation: z.string().optional().nullable(),
        incorrectOptionsExplanation: z.string().optional().nullable(),
        commonMistake: z.string().optional().nullable(),
        conceptsTested: z.string().optional().nullable(),
        sourceConcept: z.string().optional().nullable(),
        sourceSetId: z.string().optional().nullable(),
        answerVerificationStatus: z.enum(['UNVERIFIED', 'SOURCE_PROVIDED', 'AUTOMATIC_CHECKED', 'HUMAN_VERIFIED']).optional().nullable(),
        questionGuidelines: z.string().optional().nullable(),
        output: z.string().optional().nullable(),
        topicId: z.string().optional().nullable(),
        conceptIds: z.array(z.string()).optional()
      })).optional(),
      qid: z.string().optional().nullable(),
      caseStudyTitle: z.string().optional().nullable(),
      sourceSetId: z.string().optional().nullable(),
      los: z.string().optional().nullable(),
      traceSection: z.string().optional().nullable(),
      tracePage: z.string().optional().nullable(),
      keyFormulas: z.string().optional().nullable(),
      workedSolution: z.string().optional().nullable(),
      correctAnswerExplanation: z.string().optional().nullable(),
      incorrectOptionsExplanation: z.string().optional().nullable(),
      commonMistake: z.string().optional().nullable(),
      conceptsTested: z.string().optional().nullable(),
      sourceConcept: z.string().optional().nullable(),
      answerVerificationStatus: z.enum(['UNVERIFIED', 'SOURCE_PROVIDED', 'AUTOMATIC_CHECKED', 'HUMAN_VERIFIED']).optional().nullable(),
      conceptIds: z.array(z.string()).optional()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const payload = parse.data;
    // Compact generated HTML before persisting: collapse 3+ consecutive <br> to one,
    // remove blank <p>&nbsp;</p> paragraphs so previews/saved questions in the system
    // never carry the large vertical gaps the AI emits.
    const compactHtml = (v) => (typeof v === 'string' ? cleanQuestionHtml(v) : v);
    payload.vignetteText = compactHtml(payload.vignetteText);
    payload.stem = compactHtml(payload.stem);
    payload.keyFormulas = compactHtml(payload.keyFormulas);
    payload.workedSolution = compactHtml(payload.workedSolution);
    payload.correctAnswerExplanation = compactHtml(payload.correctAnswerExplanation);
    payload.incorrectOptionsExplanation = compactHtml(payload.incorrectOptionsExplanation);
    payload.commonMistake = compactHtml(payload.commonMistake);
    payload.conceptsTested = compactHtml(payload.conceptsTested);
    payload.sourceConcept = compactHtml(payload.sourceConcept);
    payload.caseStudyTitle = compactHtml(payload.caseStudyTitle);
    if (Array.isArray(payload.options)) {
      payload.options = payload.options.map(o => ({ ...o, text: compactHtml(o.text), rationale: compactHtml(o.rationale) }));
    }
    if (Array.isArray(payload.subQuestions)) {
      payload.subQuestions = payload.subQuestions.map(sq => ({
        ...sq,
        stem: compactHtml(sq.stem),
        keyFormulas: compactHtml(sq.keyFormulas),
        workedSolution: compactHtml(sq.workedSolution),
        correctAnswerExplanation: compactHtml(sq.correctAnswerExplanation),
        incorrectOptionsExplanation: compactHtml(sq.incorrectOptionsExplanation),
        commonMistake: compactHtml(sq.commonMistake),
        conceptsTested: compactHtml(sq.conceptsTested),
        sourceConcept: compactHtml(sq.sourceConcept),
        options: Array.isArray(sq.options) ? sq.options.map(o => ({ ...o, text: compactHtml(o.text), rationale: compactHtml(o.rationale) })) : sq.options
      }));
    }
    const existing = await prisma.question.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Not found' });
    const newType = payload.type ?? existing.type;

    // Update core question fields
    // Resolve topic IDs: prefer topicIds array, fall back to single topicId
    const resolvedTopicIds = (Array.isArray(payload.topicIds) && payload.topicIds.length > 0)
      ? payload.topicIds
      : (typeof payload.topicId !== 'undefined' ? [payload.topicId] : null);
    let pathIds = null;
    let primaryTopicId = undefined;
    if (resolvedTopicIds && resolvedTopicIds.length > 0) {
      primaryTopicId = resolvedTopicIds[0];
      pathIds = await deriveQuestionPathIdsFromTopic(primaryTopicId);
      if (!pathIds.courseId || !pathIds.volumeId || !pathIds.moduleId) {
        return res.status(400).json({ error: 'Topic path is incomplete. Ensure topic has module and module has volume.' });
      }
    }
    await prisma.question.update({
      where: { id },
      data: {
        ...(typeof payload.stem !== 'undefined' ? { stem: payload.stem } : {}),
        ...(typeof payload.type !== 'undefined' ? { type: payload.type } : {}),
        ...(typeof payload.level !== 'undefined' ? { level: payload.level } : {}),
        ...(typeof payload.difficulty !== 'undefined' ? { difficulty: payload.difficulty } : {}),
        ...(typeof primaryTopicId !== 'undefined' ? { topicId: primaryTopicId } : {}),
        ...(resolvedTopicIds ? { topics: { set: resolvedTopicIds.map(tid => ({ id: tid })) } } : {}),
        ...(Array.isArray(payload.conceptIds) ? { concepts: { set: payload.conceptIds.map(cid => ({ id: cid })) } } : {}),
        ...(typeof payload.orderIndex !== 'undefined' ? { orderIndex: payload.orderIndex } : {}),
        ...(typeof payload.marks !== 'undefined' ? { marks: payload.marks } : {}),
        ...(typeof payload.vignetteText !== 'undefined' ? { vignetteText: payload.vignetteText || null } : {}),
        ...(typeof payload.imageUrl !== 'undefined' ? { imageUrl: payload.imageUrl || null } : {}),
        ...(typeof payload.qid !== 'undefined' ? { qid: payload.qid || null } : {}),
        ...(typeof payload.caseStudyTitle !== 'undefined' ? { caseStudyTitle: payload.caseStudyTitle || null } : {}),
        ...(typeof payload.sourceSetId !== 'undefined' ? { sourceSetId: payload.sourceSetId || null } : {}),
        ...(typeof payload.los !== 'undefined' ? { los: payload.los || null } : {}),
        ...(typeof payload.traceSection !== 'undefined' ? { traceSection: payload.traceSection || null } : {}),
        ...(typeof payload.tracePage !== 'undefined' ? { tracePage: payload.tracePage || null } : {}),
        ...(typeof payload.keyFormulas !== 'undefined' ? { keyFormulas: payload.keyFormulas || null } : {}),
        ...(typeof payload.workedSolution !== 'undefined' ? { workedSolution: payload.workedSolution || null } : {}),
        ...(typeof payload.correctAnswerExplanation !== 'undefined' ? { correctAnswerExplanation: payload.correctAnswerExplanation || null } : {}),
        ...(typeof payload.incorrectOptionsExplanation !== 'undefined' ? { incorrectOptionsExplanation: payload.incorrectOptionsExplanation || null } : {}),
        ...(typeof payload.commonMistake !== 'undefined' ? { commonMistake: payload.commonMistake || null } : {}),
        ...(typeof payload.conceptsTested !== 'undefined' ? { conceptsTested: payload.conceptsTested || null } : {}),
        ...(typeof payload.sourceConcept !== 'undefined' ? { sourceConcept: payload.sourceConcept || null } : {}),
        ...(typeof payload.answerVerificationStatus !== 'undefined' ? { answerVerificationStatus: payload.answerVerificationStatus || null } : {}),
        ...(pathIds ? pathIds : {})
      }
    });

    // Options for standalone MCQ
    if (newType === 'MCQ' && payload.options) {
      await prisma.mcqOption.deleteMany({ where: { questionId: id } });
      if (payload.options.length) {
        await prisma.mcqOption.createMany({
          data: payload.options.map((o, position) => ({ questionId: id, text: normalizeOptionText(o.text).text, isCorrect: o.isCorrect, position, rationale: normalizeOptionRationale(o.rationale) }))
        });
      }
    }

    // Sync sub-questions for vignette/constructed parent
    if (Array.isArray(payload.subQuestions) && (newType === 'VIGNETTE_MCQ' || newType === 'CONSTRUCTED_RESPONSE')) {
      const topicId = payload.topicId || existing.topicId;
      const effPathIds = pathIds || await deriveQuestionPathIdsFromTopic(topicId);

      // Get existing children
      const existingChildren = await prisma.question.findMany({
        where: { parentId: id },
        select: { id: true }
      });
      const existingChildIds = new Set(existingChildren.map(c => c.id));
      const incomingChildIds = new Set(payload.subQuestions.filter(sq => sq.id).map(sq => sq.id));

      // Delete children that are no longer in the list
      const toDelete = [...existingChildIds].filter(cid => !incomingChildIds.has(cid));
      if (toDelete.length) {
        await prisma.mcqOption.deleteMany({ where: { questionId: { in: toDelete } } });
        await prisma.question.deleteMany({ where: { id: { in: toDelete } } });
      }

      // Upsert each sub-question
      for (let i = 0; i < payload.subQuestions.length; i++) {
        const sq = payload.subQuestions[i];
        const childType = newType === 'VIGNETTE_MCQ' ? 'MCQ' : 'CONSTRUCTED_RESPONSE';
        if (sq.id && existingChildIds.has(sq.id)) {
          // Update existing child
          const childTopicId = sq.topicId || topicId;
          const childPathIds = sq.topicId && sq.topicId !== topicId ? await deriveQuestionPathIdsFromTopic(sq.topicId) : effPathIds;
          if (sq.topicId && (!childPathIds.courseId || !childPathIds.volumeId || !childPathIds.moduleId)) {
            return res.status(400).json({ error: 'Child topic path is incomplete.' });
          }
          await prisma.question.update({
            where: { id: sq.id },
            data: {
              stem: cleanQuestionHtml(sq.stem),
              orderIndex: i + 1,
              marks: sq.marks || 1,
              ...(typeof sq.difficulty !== 'undefined' ? { difficulty: sq.difficulty } : {}),
              ...(childTopicId ? { topicId: childTopicId, topics: { set: [{ id: childTopicId }] } } : {}),
              ...(childPathIds ? childPathIds : {}),
              ...(typeof sq.qid !== 'undefined' ? { qid: sq.qid || null } : {}),
              ...(typeof sq.los !== 'undefined' ? { los: sq.los || null } : {}),
              ...(typeof sq.traceSection !== 'undefined' ? { traceSection: sq.traceSection || null } : {}),
              ...(typeof sq.tracePage !== 'undefined' ? { tracePage: sq.tracePage || null } : {}),
              ...(typeof sq.keyFormulas !== 'undefined' ? { keyFormulas: cleanQuestionHtml(sq.keyFormulas || null) } : {}),
              ...(typeof sq.workedSolution !== 'undefined' ? { workedSolution: cleanQuestionHtml(sq.workedSolution || null) } : {}),
              ...(typeof sq.correctAnswerExplanation !== 'undefined' ? { correctAnswerExplanation: cleanQuestionHtml(sq.correctAnswerExplanation || null) } : {}),
              ...(typeof sq.incorrectOptionsExplanation !== 'undefined' ? { incorrectOptionsExplanation: cleanQuestionHtml(sq.incorrectOptionsExplanation || null) } : {}),
              ...(typeof sq.commonMistake !== 'undefined' ? { commonMistake: cleanQuestionHtml(sq.commonMistake || null) } : {}),
              ...(typeof sq.conceptsTested !== 'undefined' ? { conceptsTested: cleanQuestionHtml(sq.conceptsTested || null) } : {}),
              ...(typeof sq.sourceConcept !== 'undefined' ? { sourceConcept: cleanQuestionHtml(sq.sourceConcept || null) } : {}),
              ...(typeof sq.sourceSetId !== 'undefined' ? { sourceSetId: sq.sourceSetId || null } : {}),
              ...(typeof sq.answerVerificationStatus !== 'undefined' ? { answerVerificationStatus: sq.answerVerificationStatus || null } : {}),
              ...(typeof sq.questionGuidelines !== 'undefined' ? { questionGuidelines: sq.questionGuidelines || null } : {}),
              ...(typeof sq.output !== 'undefined' ? { output: sq.output || null } : {}),
              ...(Array.isArray(sq.conceptIds) ? { concepts: { set: sq.conceptIds.map(cid => ({ id: cid })) } } : {})
            }
          });
          // Replace options
          if (newType === 'VIGNETTE_MCQ' && sq.options) {
            await prisma.mcqOption.deleteMany({ where: { questionId: sq.id } });
            if (sq.options.length) {
              await prisma.mcqOption.createMany({
                data: sq.options.map((o, position) => ({ questionId: sq.id, text: normalizeOptionText(o.text).text, isCorrect: o.isCorrect, position, rationale: normalizeOptionRationale(o.rationale) }))
              });
            }
          }
        } else {
          // Create new child
          const childTopicId = sq.topicId || topicId;
          const childPathIds = sq.topicId && sq.topicId !== topicId ? await deriveQuestionPathIdsFromTopic(sq.topicId) : effPathIds;
          if (sq.topicId && (!childPathIds.courseId || !childPathIds.volumeId || !childPathIds.moduleId)) {
            return res.status(400).json({ error: 'Child topic path is incomplete.' });
          }
          const child = await prisma.question.create({
            data: {
              stem: cleanQuestionHtml(sq.stem),
              type: childType,
              level: payload.level || existing.level,
              difficulty: sq.difficulty || payload.difficulty || existing.difficulty,
              topicId: childTopicId,
              ...childPathIds,
              topics: childTopicId ? { connect: [{ id: childTopicId }] } : {},
              ...(Array.isArray(sq.conceptIds) && sq.conceptIds.length ? { concepts: { connect: sq.conceptIds.map(cid => ({ id: cid })) } } : {}),
              parentId: id,
              orderIndex: i + 1,
              marks: sq.marks || 1,
              qid: sq.qid || null,
              los: sq.los || null,
              traceSection: sq.traceSection || null,
              tracePage: sq.tracePage || null,
              keyFormulas: cleanQuestionHtml(sq.keyFormulas || null),
              workedSolution: cleanQuestionHtml(sq.workedSolution || null),
              correctAnswerExplanation: cleanQuestionHtml(sq.correctAnswerExplanation || null),
              incorrectOptionsExplanation: cleanQuestionHtml(sq.incorrectOptionsExplanation || null),
              commonMistake: cleanQuestionHtml(sq.commonMistake || null),
              conceptsTested: cleanQuestionHtml(sq.conceptsTested || null),
              sourceConcept: cleanQuestionHtml(sq.sourceConcept || null),
              sourceSetId: sq.sourceSetId || null,
              answerVerificationStatus: sq.answerVerificationStatus || null,
              questionGuidelines: sq.questionGuidelines || null,
              output: sq.output || null
            }
          });
          if (newType === 'VIGNETTE_MCQ' && sq.options && sq.options.length) {
            await prisma.mcqOption.createMany({
              data: sq.options.map((o, position) => ({ questionId: child.id, text: normalizeOptionText(o.text).text, isCorrect: o.isCorrect, position, rationale: normalizeOptionRationale(o.rationale) }))
            });
          }
        }
      }
    }

    const full = await prisma.question.findUnique({
      where: { id },
      include: {
        options: { orderBy: { position: 'asc' } },
        children: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
          include: { options: { orderBy: { position: 'asc' } } }
        }
      }
    });
    return res.json({ question: full });
  });
  router.delete('/questions/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const id = req.params.id;
    const existing = await prisma.question.findUnique({ where: { id }, select: { id: true, parentId: true } });
    if (!existing) return res.status(404).json({ error: 'Not found' });

    // Collect all IDs to delete (self + all children recursively via Prisma onDelete: Cascade)
    const children = await prisma.question.findMany({ where: { parentId: id }, select: { id: true } });
    const allIds = [id, ...children.map(c => c.id)];

    // Delete options, exam links, answers for all affected questions
    await prisma.mcqOption.deleteMany({ where: { questionId: { in: allIds } } });
    // Remove from exams
    await prisma.examQuestion.deleteMany({ where: { questionId: { in: allIds } } }).catch(() => {});
    await prisma.examAnswer.deleteMany({ where: { questionId: { in: allIds } } }).catch(() => {});
    // Delete children first, then parent
    if (children.length) {
      await prisma.question.deleteMany({ where: { parentId: id } });
    }
    await prisma.question.delete({ where: { id } });
    return res.json({ ok: true, deletedCount: allIds.length });
  });

  // Fetch sub-questions (children) of a parent question
  router.get('/questions/:id/children', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const parentId = req.params.id;
    const questions = await prisma.question.findMany({
      where: { parentId },
      orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
      include: { options: { orderBy: { position: 'asc' } } }
    });
    return res.json({ questions: questions.map(cleanQuestionFields) });
  });

	// Revision summaries
	router.get('/revision-summaries', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const level = req.query.level;
		const q = (req.query.q ?? '').toString().trim();
		const where = {
			AND: [level ? { level } : {}, q ? { title: { contains: q, mode: 'insensitive' } } : {}]
		};
		const [total, summaries] = await Promise.all([
			prisma.revisionSummary.count({ where }),
			prisma.revisionSummary.findMany({ where, orderBy: { createdAt: 'desc' } })
		]);
		return res.json({ summaries, total });
	});
	router.post('/revision-summaries', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			title: z.string().min(3),
			level: z.enum(['NONE','LEVEL1', 'LEVEL2', 'LEVEL3']),
			topicId: z.string().optional(),
			contentUrl: z.string().url().optional(),
			contentHtml: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const summary = await prisma.revisionSummary.create({ data: parse.data });
		return res.status(201).json({ summary });
	});
	router.put('/revision-summaries/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		const schema = z.object({
			title: z.string().min(3),
			level: z.enum(['NONE','LEVEL1', 'LEVEL2', 'LEVEL3']),
			topicId: z.string().optional(),
			contentUrl: z.string().url().optional(),
			contentHtml: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const summary = await prisma.revisionSummary.update({ where: { id }, data: parse.data });
		return res.json({ summary });
	});
	router.delete('/revision-summaries/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const id = req.params.id;
		await prisma.revisionSummary.delete({ where: { id } });
		return res.json({ ok: true });
	});

	return router;
}

// Helpers
function computeEstimatedSeconds(kind, payload) {
  // 1) Direct inputs
  if (typeof payload.estimatedSeconds === 'number' && payload.estimatedSeconds > 0) {
    return payload.estimatedSeconds;
  }
  if (typeof payload.estimatedMinutes === 'number' && payload.estimatedMinutes > 0) {
    return payload.estimatedMinutes * 60;
  }
  // 2) Kind-based heuristics
  if (kind === 'VIDEO') {
    if (typeof payload.durationSec === 'number' && payload.durationSec > 0) {
      return Math.max(60, payload.durationSec); // at least 1 minute
    }
    return 5 * 60; // default 5 min if unknown
  }
  if (kind === 'HTML' && typeof payload.contentHtml === 'string') {
    const text = payload.contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const words = text ? text.split(' ').length : 0;
    const minutes = Math.max(1, Math.ceil(words / 200)); // ~200 wpm
    return minutes * 60;
  }
  // PDFs/Links/Images default small slot unless provided
  return 2 * 60;
}

// Exported for unit testing of difficulty compliance helpers.
export { DIFFICULTY_LEVELS, DIFFICULTY_RUBRICS, normalizeDifficultyValue, buildTargetPlan, buildDifficultyMandatoryBlock, buildDifficultyAuditorPrompt, buildDifficultyRepairPrompt, enforceDifficulty };
