import katex from 'katex';
import { normalizeDifficultyValue } from '../questionDifficulty.js';
import { validateAcademicMapping } from './questionCurriculum.js';
import { expectedLabels, QUESTION_TYPES } from './questionSchema.js';

const UNSAFE_HTML = /<\s*(script|iframe|object|embed|form|input|button|meta|link)\b|<[^>]*\son[a-z]+\s*=|javascript\s*:/i;
const MATH_PATTERN = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|\$([^$\n]+?)\$/g;

function issue(code, message, path, severity = 'error', details = undefined) {
	return { code, message, path, severity, ...(details ? { details } : {}) };
}

function stripHtml(value) {
	return String(value || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function wordCount(value) {
	return stripHtml(value).split(/\s+/).filter(Boolean).length;
}

function contentFingerprint(value) {
	return stripHtml(value).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function meaningfulText(value, minimumWords = 3) {
	const text = stripHtml(value);
	if (!text || wordCount(text) < minimumWords) return false;
	if (/^see (the )?worked solution\.?$/i.test(text)) return false;
	if (/^(n\/?a|none|not provided|correct|incorrect)\.?$/i.test(text)) return false;
	return true;
}

function requiresFormula(subject) {
	return /\\\(|\\\[|\$\$|\$[^$]+\$|=\s*[-+\d(]|\b(calculate|compute|value|return|duration|ratio|price|yield|volatility)\b/i.test(`${subject.stem || ''} ${subject.workedSolution || ''}`);
}

function walkStrings(value, path = '', visitor) {
	if (typeof value === 'string') {
		visitor(value, path);
		return;
	}
	if (Array.isArray(value)) {
		value.forEach((entry, index) => walkStrings(entry, `${path}[${index}]`, visitor));
		return;
	}
	if (value && typeof value === 'object' && !(value instanceof Date)) {
		for (const [key, entry] of Object.entries(value)) {
			walkStrings(entry, path ? `${path}.${key}` : key, visitor);
		}
	}
}

function validateMathFields(payload, errors, warnings) {
	const fields = [
		['keyFormulas', payload.keyFormulas],
		['workedSolution', payload.workedSolution],
		['correctAnswerExplanation', payload.correctAnswerExplanation],
		['incorrectOptionsExplanation', payload.incorrectOptionsExplanation],
		['commonMistake', payload.commonMistake],
		['conceptsTested', payload.conceptsTested],
		['formulas', payload.formulas],
		['expectedOutput', payload.expectedOutput]
	];
	for (const child of payload.subQuestions || []) {
		fields.push(
			[`subQuestions.${child.externalQuestionId}.keyFormulas`, child.keyFormulas],
			[`subQuestions.${child.externalQuestionId}.workedSolution`, child.workedSolution],
			[`subQuestions.${child.externalQuestionId}.correctAnswerExplanation`, child.correctAnswerExplanation],
			[`subQuestions.${child.externalQuestionId}.incorrectOptionsExplanation`, child.incorrectOptionsExplanation],
			[`subQuestions.${child.externalQuestionId}.commonMistake`, child.commonMistake],
			[`subQuestions.${child.externalQuestionId}.conceptsTested`, child.conceptsTested],
			[`subQuestions.${child.externalQuestionId}.expectedOutput`, child.expectedOutput]
		);
	}
	for (const [path, value] of fields) {
		if (!value) continue;
		const text = String(value);
		if (/\b(ext|rac)\{/.test(text) || /\bimes\b/.test(text)) {
			errors.push(issue('MALFORMED_LATEX', `Malformed LaTeX command in ${path}.`, path));
		}
		for (const match of text.matchAll(MATH_PATTERN)) {
			const expression = match[1] || match[2] || match[3] || match[4] || '';
			if (!expression.trim()) {
				warnings.push(issue('EMPTY_MATH', `Empty math delimiter in ${path}.`, path, 'warning'));
				continue;
			}
			try {
				katex.renderToString(expression, { throwOnError: true, strict: 'ignore', displayMode: Boolean(match[2] || match[3]) });
			} catch (error) {
				errors.push(issue('INVALID_LATEX', `Invalid LaTeX in ${path}: ${error.message}`, path));
			}
		}
	}
}

function numericValues(text) {
	const values = [];
	const clean = String(text || '').replace(/,/g, '');
	const magnitudes = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3 };
	for (const [word, multiplier] of Object.entries(magnitudes)) {
		for (const match of clean.matchAll(new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s*${word}`, 'gi'))) {
			values.push(Number(match[1]) * multiplier);
		}
	}
	for (const match of clean.matchAll(/-?\d+(?:\.\d+)?/g)) values.push(Number(match[0]));
	return values.filter(Number.isFinite);
}

function closeNumber(a, b) {
	if (Math.abs(a - b) < 0.000001) return true;
	if (a !== 0 && Math.abs((a - b) / a) <= 0.006) return true;
	return false;
}

function numericConsistency(option, options, workedSolution, errors) {
	if (/\d\s*[-\u2013]\s*\d/.test(String(option?.text || ''))) return;
	const valueMatch = String(option?.text || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
	if (!valueMatch) return;
	const correctValue = Number(valueMatch[0]);
	if (!Number.isFinite(correctValue)) return;
	const solutionNumbers = numericValues(workedSolution);
	if (solutionNumbers.some(number => closeNumber(number, correctValue))) return;
	const otherMatch = options
		.filter(candidate => candidate !== option)
		.map(candidate => String(candidate.text || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/))
		.find(Boolean);
	if (otherMatch) {
		const otherValue = Number(otherMatch[0]);
		if (solutionNumbers.some(number => closeNumber(number, otherValue))) {
			errors.push(issue(
				'ANSWER_SOLUTION_NUMERIC_MISMATCH',
				`The correct option ${correctValue} is not supported by the worked solution, while distractor ${otherValue} appears in it.`,
				'options',
				'error'
			));
		}
	}
}

function validateOptions(options, path, errors, warnings, { required = true } = {}) {
	const list = Array.isArray(options) ? options : [];
	if (required && list.length === 0) {
		errors.push(issue('OPTIONS_REQUIRED', 'MCQ options are required.', path));
		return;
	}
	if (!required && list.length === 0) return;
	if (list.length !== 3) {
		errors.push(issue('OPTION_COUNT', 'CFA MCQs must contain exactly three options (A, B, C).', path, 'error', { count: list.length }));
	}
	const labels = expectedLabels(list.length);
	const texts = new Set();
	let correct = 0;
	list.forEach((option, index) => {
		const optionPath = `${path}[${index}]`;
		if (!String(option.text || '').trim()) errors.push(issue('OPTION_TEXT_REQUIRED', 'Option text is required.', `${optionPath}.text`));
		if (option.label && option.label !== labels[index]) {
			errors.push(issue('OPTION_LABEL_ORDER', `Option label ${option.label} must be ${labels[index]} at position ${index + 1}.`, `${optionPath}.label`));
		}
		if (option.isCorrect) correct += 1;
		const normalized = stripHtml(option.text).toLowerCase();
		if (normalized) {
			if (texts.has(normalized)) errors.push(issue('DUPLICATE_OPTION', 'Options must be distinct.', `${optionPath}.text`));
			texts.add(normalized);
		}
	});
	if (correct !== 1) {
		errors.push(issue('CORRECT_OPTION_COUNT', `Exactly one option must be correct; received ${correct}.`, path));
	}
}

function validateCommon(payload, errors, warnings) {
	if (!QUESTION_TYPES.includes(payload.questionType)) {
		errors.push(issue('QUESTION_TYPE_INVALID', 'Unsupported question type.', 'questionType'));
	}
	const difficulty = normalizeDifficultyValue(payload.difficulty);
	if (!difficulty) errors.push(issue('DIFFICULTY_INVALID', 'Difficulty must be EASY, MEDIUM or HARD.', 'difficulty'));
	const assessed = normalizeDifficultyValue(payload.difficultyAssessment?.actualDifficulty || payload.reviewMetadata?.assessedDifficulty);
	if (assessed && difficulty && assessed !== difficulty) {
		warnings.push(issue(
			'DIFFICULTY_MISMATCH',
			`Requested ${difficulty} but the supplied assessment reports ${assessed}. Review before approval; the requested target was not changed.`,
			'difficulty',
			'warning',
			{ requested: difficulty, assessed }
		));
	}
	if (!payload.marks || payload.marks < 1) errors.push(issue('MARKS_INVALID', 'Points must be a positive integer.', 'marks'));
	if (!(payload.subQuestions || []).length && !payload.workedSolution && !payload.expectedOutput && !payload.markingGuidelines) {
		errors.push(issue('SOLUTION_REQUIRED', 'A worked solution, marking guideline, or expected output is required.', 'workedSolution'));
	}
}

function validateSubject(subject, path, errors, warnings, { mcq = false, constructed = false } = {}) {
	if (!subject.stem || String(subject.stem).trim().length < 5) {
		errors.push(issue('STEM_REQUIRED', 'Question stem is required.', `${path}.stem`));
	}
	if (!subject.externalQuestionId) {
		errors.push(issue('EXTERNAL_QID_REQUIRED', 'externalQuestionId is required.', `${path}.externalQuestionId`));
	}
	if (!normalizeDifficultyValue(subject.difficulty)) {
		errors.push(issue('DIFFICULTY_INVALID', 'Difficulty must be EASY, MEDIUM or HARD.', `${path}.difficulty`));
	}
	if (mcq) validateOptions(subject.options, `${path}.options`, errors, warnings);
	if (mcq) {
		const correct = (subject.options || []).find(option => option?.isCorrect);
		const distractors = (subject.options || []).filter(option => option && !option.isCorrect);
		if (correct) numericConsistency(correct, subject.options, subject.workedSolution, errors);
		if (!subject.workedSolution && !subject.explanation) {
			errors.push(issue('WORKED_SOLUTION_REQUIRED', 'MCQ worked solution or explanation is required.', `${path}.workedSolution`));
		}
		const correctExplanation = meaningfulText(subject.correctAnswerExplanation) ? subject.correctAnswerExplanation : (meaningfulText(correct?.rationale) ? correct.rationale : null);
		const distractorExplanation = meaningfulText(subject.incorrectOptionsExplanation)
			? subject.incorrectOptionsExplanation
			: (distractors.length > 0 && distractors.every(option => meaningfulText(option.rationale)) ? distractors.map(option => option.rationale).join(' ') : null);
		if (!correctExplanation) {
			warnings.push(issue(
				'CORRECT_ANSWER_EXPLANATION_MISSING',
				'Add a meaningful correct-answer explanation. A short "Correct." rationale or "See worked solution." is not sufficient.',
				`${path}.correctAnswerExplanation`,
				'warning'
			));
		}
		if (!distractorExplanation) {
			warnings.push(issue(
				'DISTRACTOR_EXPLANATION_MISSING',
				'Add a meaningful combined incorrect-options explanation or a substantive rationale for every distractor.',
				`${path}.incorrectOptionsExplanation`,
				'warning'
			));
		}
		if (!meaningfulText(subject.commonMistake, 2)) {
			warnings.push(issue(
				'COMMON_MISTAKE_MISSING',
				'Add the common candidate mistake tested by this item.',
				`${path}.commonMistake`,
				'warning'
			));
		}
		if (!meaningfulText(subject.conceptsTested, 2) && !(subject.conceptIds || []).length) {
			warnings.push(issue(
				'CONCEPTS_TESTED_MISSING',
				'Add the concepts tested or at least one mapped conceptId.',
				`${path}.conceptsTested`,
				'warning'
			));
		}
		if (!meaningfulText(subject.los, 3)) {
			warnings.push(issue('LOS_MISSING', 'Add the supplied or verified learning outcome statement.', `${path}.los`, 'warning'));
		}
		if (!meaningfulText(subject.traceSection, 1)) {
			warnings.push(issue('CURRICULUM_SECTION_MISSING', 'Add the curriculum section reference.', `${path}.traceSection`, 'warning'));
		}
		if (!meaningfulText(subject.tracePage, 1)) {
			warnings.push(issue('CURRICULUM_PAGE_MISSING', 'Add the curriculum page reference.', `${path}.tracePage`, 'warning'));
		}
		const correctFingerprint = contentFingerprint(correctExplanation);
		const workedFingerprint = contentFingerprint(subject.workedSolution);
		const incorrectFingerprint = contentFingerprint(distractorExplanation);
		if (correctFingerprint && (correctFingerprint === workedFingerprint || correctFingerprint === incorrectFingerprint)) {
			errors.push(issue(
				'EXPLANATION_CONTENT_DUPLICATED',
				'The correct-answer explanation must be distinct from the worked solution and the incorrect-options explanation.',
				`${path}.correctAnswerExplanation`
			));
		}
		if (workedFingerprint && workedFingerprint === incorrectFingerprint) {
			errors.push(issue(
				'EXPLANATION_CONTENT_DUPLICATED',
				'The incorrect-options explanation must be distinct from the worked solution.',
				`${path}.incorrectOptionsExplanation`
			));
		}
		if (!subject.keyFormulas && requiresFormula(subject)) {
			warnings.push(issue('KEY_FORMULAS_MISSING_FOR_CALCULATION', 'Add the key formula(s) or explicitly state that no formula is required.', `${path}.keyFormulas`, 'warning'));
		}
	}
	if (constructed) {
		if (!subject.markingGuidelines && !subject.workedSolution && !subject.expectedOutput) {
			errors.push(issue('MARKING_GUIDELINES_REQUIRED', 'Constructed-response marking guidance is required.', `${path}.markingGuidelines`));
		}
	}
}

function subjectCompleteness(subject) {
	const options = Array.isArray(subject.options) ? subject.options : [];
	const correct = options.find(option => option?.isCorrect);
	const distractors = options.filter(option => option && !option.isCorrect);
	return {
		correctAnswerExplanation: meaningfulText(subject.correctAnswerExplanation) || meaningfulText(correct?.rationale),
		incorrectOptionsExplanation: meaningfulText(subject.incorrectOptionsExplanation) || (distractors.length > 0 && distractors.every(option => meaningfulText(option.rationale))),
		commonMistake: meaningfulText(subject.commonMistake, 2),
		conceptsTested: meaningfulText(subject.conceptsTested, 2) || (subject.conceptIds || []).length > 0,
		workedSolution: meaningfulText(subject.workedSolution, 3),
		los: meaningfulText(subject.los, 3),
		traceSection: meaningfulText(subject.traceSection, 1),
		tracePage: meaningfulText(subject.tracePage, 1),
		keyFormulas: Boolean(subject.keyFormulas),
		sourceConcept: meaningfulText(subject.sourceConcept, 2)
	};
}

export function assessCompleteness(payload) {
	const subjects = payload.questionType === 'MCQ'
		? [{ subject: payload, path: 'question' }]
		: payload.questionType === 'VIGNETTE_MCQ'
			? (payload.subQuestions || []).map((child, index) => ({ subject: child, path: `subQuestions[${index}]` }))
			: [];
	const expectedFields = [
		'correctAnswerExplanation', 'incorrectOptionsExplanation', 'commonMistake',
		'conceptsTested', 'sourceConcept', 'workedSolution', 'los', 'traceSection', 'tracePage', 'keyFormulas'
	];
	const coreFields = [
		'correctAnswerExplanation', 'incorrectOptionsExplanation', 'commonMistake',
		'conceptsTested', 'workedSolution', 'los', 'traceSection', 'tracePage'
	];
	const items = subjects.map(({ subject, path }) => {
		const fields = subjectCompleteness(subject);
		const formulaRequired = requiresFormula(subject);
		const missingCoreFields = coreFields.filter(field => !fields[field]);
		if (formulaRequired && !fields.keyFormulas) missingCoreFields.push('keyFormulas');
		return {
			path,
			externalQuestionId: subject.externalQuestionId || null,
			fields,
			formulaStatus: fields.keyFormulas ? 'PRESENT' : formulaRequired ? 'MISSING' : 'NOT_REQUIRED',
			missingCoreFields,
			missingOptionalFields: expectedFields.filter(field => !fields[field])
		};
	});
	const sourceFieldMappingLoss = [];
	const childMappings = payload.reviewMetadata?.fieldMapping?.children;
	if (Array.isArray(childMappings)) {
		childMappings.forEach((mapping, index) => {
			for (const field of mapping?.unmappedFields || []) {
				sourceFieldMappingLoss.push({ path: `subQuestions[${index}]`, field });
			}
		});
	}
	const fieldAudit = payload.reviewMetadata?.fieldMappingAudit;
	for (const entry of fieldAudit?.unmappedFields || []) {
		sourceFieldMappingLoss.push({ path: entry.path || 'question', field: entry.field });
	}
	return {
		subjects: items,
		missingCoreFields: items.flatMap(item => item.missingCoreFields.map(field => `${item.path}.${field}`)),
		missingOptionalFields: items.flatMap(item => item.missingOptionalFields.map(field => `${item.path}.${field}`)),
		sourceFieldMappingLoss,
		unknownFields: fieldAudit?.unknownFields || [],
		derivedFields: fieldAudit?.derivedFields || [],
		complete: items.every(item => item.missingCoreFields.length === 0) && sourceFieldMappingLoss.length === 0
	};
}

export async function validateQuestionPayload(prisma, payload, { batchExternalIds = [] } = {}) {
	const errors = [];
	const warnings = [];
	const info = [];

	walkStrings(payload, '', (value, path) => {
		if (value.includes('\u0000')) errors.push(issue('NULL_BYTE', 'U+0000 NULL bytes are not allowed.', path));
		if (UNSAFE_HTML.test(value)) errors.push(issue('UNSAFE_HTML', 'Scripts, event handlers and executable HTML are not allowed.', path));
	});

	validateCommon(payload, errors, warnings);
	validateMathFields(payload, errors, warnings);

	const parentMapping = await validateAcademicMapping(prisma, {
		courseId: payload.courseId,
		volumeId: payload.volumeId,
		moduleId: payload.moduleId,
		primaryTopicId: payload.primaryTopicId,
		additionalTopicIds: payload.additionalTopicIds,
		conceptIds: payload.conceptIds
	});
	errors.push(...parentMapping.errors);
	warnings.push(...parentMapping.warnings);

	const externalIds = new Set(batchExternalIds.filter(Boolean));
	if (payload.externalQuestionId) {
		if (externalIds.has(payload.externalQuestionId)) {
			errors.push(issue('DUPLICATE_EXTERNAL_QID_BATCH', 'External question ID is duplicated within this batch.', 'externalQuestionId'));
		}
		externalIds.add(payload.externalQuestionId);
	}

	if (payload.questionType === 'MCQ') {
		validateSubject(payload, 'question', errors, warnings, { mcq: true });
		if (Array.isArray(payload.subQuestions) && payload.subQuestions.length) {
			errors.push(issue('MCQ_CHILDREN_UNSUPPORTED', 'A standalone MCQ cannot contain sub-questions.', 'subQuestions'));
		}
	}

	if (payload.questionType === 'VIGNETTE_MCQ') {
		const proseWords = wordCount(payload.vignetteText);
		if (!payload.vignetteText || proseWords < 30) {
			errors.push(issue('VIGNETTE_REQUIRED', 'A substantive vignette/case study is required.', 'vignetteText'));
		} else if (proseWords < 150) {
			warnings.push(issue('VIGNETTE_SHORT', `Vignette has ${proseWords} words; CFA item sets normally use at least 250.`, 'vignetteText', 'warning'));
		}
		if (!Array.isArray(payload.options) || payload.options.length === 0) {
			// Parent item sets should not carry standalone MCQ options.
		} else {
			warnings.push(issue('VIGNETTE_PARENT_OPTIONS_IGNORED', 'Parent vignette options are ignored; options belong on each sub-question.', 'options', 'warning'));
		}
		const children = payload.subQuestions || [];
		if (children.length === 0) errors.push(issue('VIGNETTE_CHILDREN_REQUIRED', 'At least one vignette sub-question is required.', 'subQuestions'));
		else if (children.length !== 4) info.push(issue('VIGNETTE_CHILD_COUNT', `Item set contains ${children.length} sub-question(s); four is the usual CFA format.`, 'subQuestions', 'info'));
		const childIdSet = new Set();
		for (const [index, child] of children.entries()) {
			if (child.externalQuestionId) {
				if (childIdSet.has(child.externalQuestionId)) {
					errors.push(issue('DUPLICATE_CHILD_QID', 'Child external question IDs must be unique.', `subQuestions[${index}].externalQuestionId`));
				}
				if (batchExternalIds.includes(child.externalQuestionId)) {
					errors.push(issue('DUPLICATE_EXTERNAL_QID_BATCH', 'Child external question ID is already used by another batch item.', `subQuestions[${index}].externalQuestionId`));
				}
				childIdSet.add(child.externalQuestionId);
			}
			const childTopicId = child.primaryTopicId || payload.primaryTopicId;
			const childMapping = await validateAcademicMapping(prisma, {
				courseId: payload.courseId,
				volumeId: payload.volumeId,
				moduleId: payload.moduleId,
				primaryTopicId: childTopicId,
				additionalTopicIds: child.additionalTopicIds,
				conceptIds: child.conceptIds
			});
			errors.push(...childMapping.errors.map(error => ({ ...error, path: `subQuestions[${index}].${error.path || ''}` })));
			warnings.push(...childMapping.warnings.map(warning => ({ ...warning, path: `subQuestions[${index}].${warning.path || ''}` })));
			validateSubject(child, `subQuestions[${index}]`, errors, warnings, { mcq: true });
			validateMathFields(child, errors, warnings);
		}
		const totalMarks = children.reduce((sum, child) => sum + (child.marks || 0), 0);
		if (payload.marks && totalMarks && payload.marks !== totalMarks) {
			warnings.push(issue('MARKS_TOTAL_MISMATCH', `Parent points (${payload.marks}) differ from the sub-question total (${totalMarks}).`, 'marks', 'warning'));
		}
	}

	if (payload.questionType === 'CONSTRUCTED_RESPONSE') {
		const children = payload.subQuestions || [];
		if (children.length) {
			if (!payload.vignetteText || wordCount(payload.vignetteText) < 20) {
				warnings.push(issue('CASE_STUDY_SHORT', 'Constructed-response item sets should include a case study.', 'vignetteText', 'warning'));
			}
			for (const [index, child] of children.entries()) {
				validateSubject(child, `subQuestions[${index}]`, errors, warnings, { constructed: true });
				validateMathFields(child, errors, warnings);
			}
			const totalMarks = children.reduce((sum, child) => sum + (child.marks || 0), 0);
			if (payload.marks && totalMarks && payload.marks !== totalMarks) {
				warnings.push(issue('MARKS_TOTAL_MISMATCH', `Parent points (${payload.marks}) differ from the sub-question total (${totalMarks}).`, 'marks', 'warning'));
			}
		} else {
			validateSubject(payload, 'question', errors, warnings, { constructed: true });
		}
	}

	const completeness = assessCompleteness(payload);
	if (completeness.sourceFieldMappingLoss.length) {
		errors.push(issue(
			'FIELD_MAPPING_LOSS',
			'One or more source fields were present in the payload but are missing from the normalized draft.',
			'reviewMetadata.fieldMappingAudit',
			'error',
			{ fields: completeness.sourceFieldMappingLoss }
		));
	}
	if (completeness.unknownFields.length) {
		warnings.push(issue(
			'UNKNOWN_FIELD',
			'One or more fields are not part of the canonical MCP schema and were ignored.',
			'reviewMetadata.fieldMappingAudit',
			'warning',
			{ fields: completeness.unknownFields }
		));
	}
	for (const audit of payload.reviewMetadata?.optionTextAudit || []) {
		warnings.push(issue(
			'OPTION_TEXT_FORMATTING_ARTIFACT',
			'Option text contained transport escape artifacts. The normalized option text is used for persistence.',
			audit.path,
			'warning',
			{ artifacts: audit.artifacts, original: audit.original, cleaned: audit.cleaned }
		));
	}
	const structuralStatus = errors.length === 0 ? 'STRUCTURALLY_VALID' : 'INVALID';
	const reviewStatus = errors.length > 0
		? 'INVALID'
		: completeness.complete ? 'READY_FOR_APPROVAL' : 'NEEDS_REVIEW';
	const summary = {
		errors: errors.length,
		warnings: warnings.length,
		info: info.length,
		ok: errors.length === 0,
		status: reviewStatus,
		structuralStatus,
		reviewStatus,
		completeness,
		automaticValidationOnly: true,
		humanReviewRequired: true,
		checkedAt: new Date().toISOString()
	};

	return {
		ok: errors.length === 0,
		errors,
		warnings,
		info,
		summary,
		academic: parentMapping.ok ? {
			course: parentMapping.course,
			volume: parentMapping.volume,
			module: parentMapping.module,
			topics: parentMapping.topics,
			concepts: parentMapping.concepts,
			level: parentMapping.level
	} : null
	};
}
