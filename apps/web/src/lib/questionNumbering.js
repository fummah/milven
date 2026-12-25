/**
 * Shared Milven examination question-numbering utilities.
 *
 * Every answerable question receives one continuous Arabic number across
 * standalone MCQs, vignette/case-study subquestions, constructed responses,
 * and both sessions of a full mock examination. Case-study headings keep
 * their own independent sequence.
 */

const ROMAN_TO_LETTER = {
	i: 'a', ii: 'b', iii: 'c', iv: 'd', v: 'e', vi: 'f', vii: 'g', viii: 'h',
	ix: 'i', x: 'j', xi: 'k', xii: 'l', xiii: 'm', xiv: 'n', xv: 'o', xvi: 'p',
	xvii: 'q', xviii: 'r', xix: 's', xx: 't'
};

const ROMAN_VALUES = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

function romanToInteger(token) {
	let total = 0;
	let previous = 0;
	for (let index = token.length - 1; index >= 0; index -= 1) {
		const value = ROMAN_VALUES[token[index]];
		if (!value) return 0;
		if (value < previous) total -= value;
		else {
			total += value;
			previous = value;
		}
	}
	return total;
}

function isRomanNumeralToken(token) {
	if (!token) return false;
	const lower = String(token).toLowerCase();
	if (!/^[ivxlcdm]+$/.test(lower)) return false;
	return romanToInteger(lower) > 0;
}

function getLeadingHtmlPrefix(value) {
	const match = String(value).match(/^\s*(?:(?:<[^>]+>\s*)*)/);
	return match ? match[0] : '';
}

/**
 * Remove duplicate question-number prefixes from the start of a displayed
 * stem while leaving Roman numerals that appear inside academic content
 * (for example "Type II error", "Tier I capital" or "i.e.") untouched.
 */
export function stripQuestionNumberPrefix(value) {
	let text = value == null ? '' : String(value);
	for (let pass = 0; pass < 5; pass += 1) {
		const prefix = getLeadingHtmlPrefix(text);
		let rest = text.slice(prefix.length);
		const before = rest;
		rest = rest.replace(/^(?:Question|Q)\.?\s*\d+\s*(?:[:.)\-\u2013\u2014]|&nbsp;)\s*/i, '');
		rest = rest.replace(/^(?:\(\d+\)|\d+[.)])(?:&nbsp;|\s)+/, '');
		rest = rest.replace(/^(?:\(([ivxlcdm]+)\)|([ivxlcdm]+)[.)])(?:&nbsp;|\s)+/i, (match, parenthesized, dotted) => {
			const token = parenthesized || dotted;
			return isRomanNumeralToken(token) ? '' : match;
		});
		if (rest === before) break;
		text = prefix + rest;
	}
	return text;
}

// Backwards-compatible alias for earlier exam components.
export const stripQuestionNumberingPrefix = stripQuestionNumberPrefix;

/**
 * Convert nested lowercase Roman list markers to lowercase letter markers so
 * they do not compete with continuous Arabic question numbering. Uppercase
 * academic Roman numerals (e.g. "Type II error") are intentionally preserved.
 */
export function fixNestedNumbering(value) {
	if (!value) return value;
	const text = String(value);
	const hasNestedRoman = /(?:^|[\s>])([ivx]+)[.)]\s/.test(text);
	if (!hasNestedRoman) return text;
	return text.replace(/(?:<br\s*\/?>|\n)?\s*([ivx]+)[.)]\s/g, (match, numeral, offset) => {
		const letter = ROMAN_TO_LETTER[numeral];
		if (!letter) return match;
		const prefix = offset > 0 ? '<br/>' : '';
		return `${prefix}${letter}) `;
	});
}

export function prepareQuestionStem(value) {
	return fixNestedNumbering(stripQuestionNumberPrefix(value));
}

function getEntryQuestion(entry) {
	if (entry?.question && typeof entry.question === 'object') return entry.question;
	return entry || {};
}

function getEntryId(entry) {
	const question = getEntryQuestion(entry);
	return question?.id || entry?.questionId || entry?.id || null;
}

function getEntryParentId(entry) {
	const question = getEntryQuestion(entry);
	return question?.parentId || entry?.parentId || null;
}

function normalizeStart(startNumber) {
	const numeric = Number(startNumber);
	return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 1;
}

/**
 * Count answerable questions from allocated exam questions. Legacy mocks may
 * include a vignette parent row alongside its children; the non-answerable
 * parent row is excluded and duplicate IDs are counted once.
 */
export function countAnswerableQuestions(entries = []) {
	return numberQuestionEntries(entries, 1).length;
}

/**
 * Annotate an allocated question list with continuous questionNumber values.
 * Supports both raw question objects and examQuestion wrapper entries.
 */
export function numberQuestionEntries(entries = [], startNumber = 1) {
	const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
	const childParentIds = new Set();
	for (const entry of list) {
		const parentId = getEntryParentId(entry);
		if (parentId) childParentIds.add(String(parentId));
	}
	const seenIds = new Set();
	const seenParentOnly = new Set();
	let next = normalizeStart(startNumber);
	const numbered = [];
	for (const entry of list) {
		const id = getEntryId(entry);
		const parentId = getEntryParentId(entry);
		if (id && seenIds.has(String(id))) continue;
		// Skip a non-answerable parent shell when its child questions are present.
		if (id && !parentId && childParentIds.has(String(id))) continue;
		if (!id && !parentId) {
			const fallbackKey = `question-${seenParentOnly.size}`;
			if (seenParentOnly.has(fallbackKey)) continue;
			seenParentOnly.add(fallbackKey);
		}
		if (id) seenIds.add(String(id));
		numbered.push({ ...entry, questionNumber: next });
		next += 1;
	}
	return numbered;
}

/**
 * Annotate student answers (already in authoritative exam order) with a
 * continuous questionNumber. Existing precomputed numbers are preserved so
 * nested review components never restart numbering.
 */
export function numberAnswers(answers = [], startNumber = 1) {
	const list = Array.isArray(answers) ? answers : [];
	let next = normalizeStart(startNumber);
	return list.map((answer) => {
		const provided = Number(answer?.questionNumber);
		const questionNumber = Number.isInteger(provided) && provided > 0 ? provided : next;
		next = Math.max(next, questionNumber) + 1;
		return { ...answer, questionNumber };
	});
}

export function numberReviewGroups(groups = [], startNumber = 1) {
	const list = Array.isArray(groups) ? groups : [];
	let next = normalizeStart(startNumber);
	return list.map((group) => {
		const answers = (Array.isArray(group?.answers) ? group.answers : []).map((answer) => {
			const provided = Number(answer?.questionNumber);
			const questionNumber = Number.isInteger(provided) && provided > 0 ? provided : next;
			next = Math.max(next, questionNumber) + 1;
			return { ...answer, questionNumber };
		});
		return {
			...group,
			answers,
			firstQuestionNumber: answers[0]?.questionNumber ?? null,
			lastQuestionNumber: answers[answers.length - 1]?.questionNumber ?? null
		};
	});
}

export function getGroupQuestionRange(group) {
	const answers = Array.isArray(group?.answers) ? group.answers : [];
	const first = group?.firstQuestionNumber ?? answers.find(answer => Number.isInteger(answer?.questionNumber))?.questionNumber ?? null;
	const lastFromAnswers = [...answers].reverse().find(answer => Number.isInteger(answer?.questionNumber))?.questionNumber ?? null;
	const last = group?.lastQuestionNumber ?? lastFromAnswers ?? first;
	if (first == null || last == null) return null;
	return { start: first, end: last, label: formatQuestionRange(first, last) };
}

export function formatQuestionNumber(value) {
	const number = Number(value);
	return Number.isInteger(number) && number > 0 ? `${number}.` : '';
}

export function formatQuestionRange(start, end) {
	const first = Number(start);
	const last = Number(end);
	if (!Number.isFinite(first) || !Number.isFinite(last)) return '';
	return first === last ? `${first}` : `${first}\u2013${last}`;
}

/**
 * Continuous mock session numbering derived from the actual number of
 * questions allocated to Session 1 (never hardcoded).
 */
export function getMockSessionStartNumber(mock, session = 1) {
	if (Number(session) !== 2) return 1;
	const session1Count = countAnswerableQuestions(mock?.session1Exam?.examQuestions);
	return session1Count > 0 ? session1Count + 1 : 1;
}

export function getMockSessionQuestionRange(mock, session = 1) {
	const sessionNumber = Number(session) === 2 ? 2 : 1;
	const exam = sessionNumber === 2 ? mock?.session2Exam : mock?.session1Exam;
	const count = countAnswerableQuestions(exam?.examQuestions);
	if (count <= 0) return null;
	const start = getMockSessionStartNumber(mock, sessionNumber);
	const end = start + count - 1;
	return { start, end, label: formatQuestionRange(start, end) };
}
