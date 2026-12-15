const hasNumber = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

const getAnswerQuestion = (answer) => answer?.question || null;

export function countItemSets(examQuestions = []) {
	if (!Array.isArray(examQuestions)) return 0;
	const parentIds = new Set();
	const standaloneIds = [];
	for (const entry of examQuestions) {
		const question = entry?.question || {};
		const parentId = question.parentId;
		if (parentId) {
			parentIds.add(parentId);
		} else {
			const id = entry?.questionId || question.id;
			if (id) standaloneIds.push(id);
		}
	}
	const trueStandalone = standaloneIds.filter(id => !parentIds.has(id)).length;
	return parentIds.size + trueStandalone;
}

export function countAnswerItemSets(answers = []) {
	if (!Array.isArray(answers)) return 0;
	const parentIds = new Set();
	const standaloneIds = [];
	for (const answer of answers) {
		const question = getAnswerQuestion(answer);
		if (!question) continue;
		if (question.parentId) {
			parentIds.add(question.parentId);
		} else {
			const id = question.id || answer.questionId;
			if (id) standaloneIds.push(id);
		}
	}
	const trueStandalone = standaloneIds.filter(id => !parentIds.has(id)).length;
	return parentIds.size + trueStandalone;
}

function summarizeMarkGroups(groups, questionCount) {
	const itemMarks = [...groups.values()].map(group => group.marks);
	if (itemMarks.length === 0) return null;
	const first = itemMarks[0];
	const uniform = itemMarks.every(marks => marks === first);
	return {
		totalMarks: itemMarks.reduce((sum, marks) => sum + marks, 0),
		itemCount: itemMarks.length,
		pointsPerItem: uniform ? first : null,
		questionCount
	};
}

export function deriveMarkStats(answers = []) {
	if (!Array.isArray(answers) || answers.length === 0) return null;
	const groups = new Map();
	let sawMarks = false;
	let questionCount = 0;
	for (const answer of answers) {
		const question = getAnswerQuestion(answer);
		if (!question) continue;
		questionCount += 1;
		const marksValue = Number(question.marks);
		const marks = hasNumber(question.marks) && marksValue > 0 ? marksValue : 0;
		if (marks > 0) sawMarks = true;
		const key = question.parentId || question.id || answer.questionId || `question-${questionCount}`;
		const group = groups.get(key) || { marks: 0, count: 0 };
		group.marks += marks;
		group.count += 1;
		groups.set(key, group);
	}
	if (!sawMarks) return null;
	return summarizeMarkGroups(groups, questionCount);
}

export function deriveExamQuestionMarkStats(examQuestions = []) {
	if (!Array.isArray(examQuestions) || examQuestions.length === 0) return null;
	const groups = new Map();
	let sawMarks = false;
	let questionCount = 0;
	for (const entry of examQuestions) {
		const question = entry?.question || {};
		questionCount += 1;
		const marksValue = Number(question.marks);
		const marks = hasNumber(question.marks) && marksValue > 0 ? marksValue : 0;
		if (marks > 0) sawMarks = true;
		const key = question.parentId || entry?.questionId || question.id || `question-${questionCount}`;
		const group = groups.get(key) || { marks: 0, count: 0 };
		group.marks += marks;
		group.count += 1;
		groups.set(key, group);
	}
	if (!sawMarks) return null;
	return summarizeMarkGroups(groups, questionCount);
}

export function formatLevelLabel(level) {
	if (level === 'LEVEL3') return 'CFA Level III';
	if (level === 'LEVEL2') return 'CFA Level II';
	if (level === 'LEVEL1') return 'CFA Level I';
	return '';
}

export function getGeneralFormatInfo(level, { breakMinutes } = {}) {
	const breakValue = hasNumber(breakMinutes) ? Number(breakMinutes) : 30;
	if (level === 'LEVEL1') {
		return {
			title: 'CFA Level I Exam Format (General)',
			stats: [
				{ label: 'Sessions', value: '2' },
				{ label: 'Questions per session', value: '90' },
				{ label: 'Minutes per session', value: '135' }
			],
			bullets: [
				'Multiple-choice questions delivered in timed sessions.',
				'Candidates are advised to spend approximately 90 seconds per question.',
				`Maximum break time between sessions is ${breakValue} minutes.`
			],
			paragraphs: [
				'The CFA Level I exam consists of multiple-choice questions, divided into two timed sessions.',
				`Candidates are advised to spend approximately 90 seconds per question. Maximum break time between sessions is ${breakValue} minutes.`
			]
		};
	}
	if (level === 'LEVEL2') {
		return {
			title: 'CFA Level II Exam Format (General)',
			stats: [
				{ label: 'Sessions', value: '2' },
				{ label: 'Item sets per session', value: '11' },
				{ label: 'Questions per item set', value: '4' }
			],
			bullets: [
				'Total of 22 item sets across both sessions.',
				'Each item set is based on a vignette.'
			],
			paragraphs: [
				'The CFA Level II exam is standardized with 11 item sets for each session, for a total of 22 on the exam. Each vignette is followed by 4 questions.'
			]
		};
	}
	if (level === 'LEVEL3') {
		return {
			title: 'CFA Level III Exam Format (General)',
			stats: [
				{ label: 'Sessions', value: '2' },
				{ label: 'Total case studies', value: '22' },
				{ label: 'Points per case study', value: '12' }
			],
			bullets: [
				'Each session has 11 case studies.',
				'Two case studies (one per session) are not scored.',
				'CFA Program curriculum topic areas are randomly placed on the exam.'
			],
			requirements: [
				'English answers based on the vignette.'
			],
			paragraphs: [
				'The Level III exam consists of 2 sessions with a mix of vignette-based multiple-choice item sets and constructed response (essay) case studies. Each session has 11 case studies (22 total across both sessions). Each case study is worth 12 points. Two case studies (one per session) are not scored.',
				'All questions must be answered in English based on the information in the vignette. The CFA Program curriculum topic areas for Level III will be randomly placed on the exam.'
			]
		};
	}
	return null;
}

function splitConditionSentences(text) {
	return text
		.replace(/([.!?])\s+/g, '$1\n')
		.split('\n')
		.map(sentence => sentence.trim())
		.filter(Boolean);
}

export function getExamConditionBullets(examConditions, level, generalFormat) {
	if (!examConditions) return [];
	let text = String(examConditions).replace(/\s+/g, ' ').trim();
	text = text.replace(/^Level\s+(?:I|II|III)\s*[:\-–—]\s*/i, '').trim();
	let bullets = [];
	const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
	const isStandardLevel3Conditions = normalized.includes('the exam consists of item sets and constructed response essay sets')
		&& normalized.includes('both question types combine vignettes with accompanying multiple choice items for item sets and constructed response items for essay sets');

	if (level === 'LEVEL3' && isStandardLevel3Conditions) {
		bullets = [
			'Vignette-based multiple-choice item sets.',
			'Constructed response (essay) sets.',
			'Both use case studies: multiple-choice or constructed-response items.'
		];
	} else {
		for (const sentence of splitConditionSentences(text)) {
			if (/\bwith an optional\s+/i.test(sentence)) {
				const [main, rest] = sentence.split(/\s+with an optional\s+/i);
				bullets.push(`${main.replace(/[.]$/, '')}.`);
				bullets.push(`Optional ${rest.trim()}`);
			} else {
				bullets.push(sentence);
			}
		}
	}

	const requirements = generalFormat?.requirements || [];
	for (const requirement of requirements) {
		if (!bullets.some(bullet => bullet.toLowerCase().includes('english'))) {
			bullets.push(requirement);
		}
	}
	return bullets;
}

function getSessionStatus({ sessionNumber, currentSession, mock, attempt, sessionAttempt }) {
	const mockStatus = mock?.status;
	if (mockStatus === 'CANCELLED') return 'Cancelled';
	if (mockStatus === 'COMPLETED') return 'Completed';
	if (sessionAttempt?.status === 'SUBMITTED') return 'Completed';
	if (sessionNumber === currentSession) {
		return attempt?.status === 'SUBMITTED' ? 'Completed' : 'In progress';
	}
	if (sessionNumber === 1 && (mockStatus === 'BREAK' || mockStatus === 'SESSION2')) return 'Completed';
	if (mockStatus === 'PENDING') return 'Not started';
	return 'Upcoming';
}

export function buildSessionSummaries({ mock, level, currentSession, attempt }) {
	const isVignette = level === 'LEVEL2' || level === 'LEVEL3';
	const answers = Array.isArray(attempt?.answers) ? attempt.answers : [];
	const answerCount = isVignette ? countAnswerItemSets(answers) : answers.length;
	const currentMarkStats = deriveMarkStats(answers);
	const sessionNumber = Number(currentSession) || 1;
	const hasSecondSession = Boolean(mock?.session2ExamId || mock?.session2Exam || sessionNumber === 2);
	const sessionNumbers = hasSecondSession ? [1, 2] : [1];

	const labelFor = level === 'LEVEL3'
		? { countLabel: 'Case studies', pointsLabel: 'Points per case study' }
		: level === 'LEVEL2'
			? { countLabel: 'Item sets', pointsLabel: 'Marks per item set' }
			: { countLabel: 'Questions', pointsLabel: 'Marks per question' };

	return sessionNumbers.map(number => {
		const sessionExam = number === 1 ? mock?.session1Exam : mock?.session2Exam;
		const examQuestions = sessionExam?.examQuestions;
		let count;
		if (Array.isArray(examQuestions)) {
			const fromMock = isVignette ? countItemSets(examQuestions) : examQuestions.length;
			count = fromMock > 0 ? fromMock : (sessionNumber === number ? answerCount : 0);
		} else {
			count = sessionNumber === number ? answerCount : null;
		}
		if (!mock && sessionNumber !== number) count = null;

		const sessionAttempt = sessionExam?.attempts?.[0];
		const explicitMinutes = number === 1 ? mock?.session1Minutes : mock?.session2Minutes;
		const minutes = hasNumber(explicitMinutes)
			? Number(explicitMinutes)
			: (hasNumber(sessionExam?.timeLimitMinutes)
				? Number(sessionExam.timeLimitMinutes)
				: (number === 1 && hasNumber(attempt?.exam?.timeLimitMinutes) ? Number(attempt.exam.timeLimitMinutes) : null));

		const fromExam = Array.isArray(examQuestions) ? deriveExamQuestionMarkStats(examQuestions) : null;
		const markStats = (sessionNumber === number && currentMarkStats) ? currentMarkStats : fromExam;

		return {
			number,
			isCurrent: sessionNumber === number,
			count,
			minutes,
			status: getSessionStatus({ sessionNumber: number, currentSession: sessionNumber, mock, attempt, sessionAttempt }),
			pointsPerItem: markStats?.pointsPerItem ?? null,
			totalMarks: markStats?.totalMarks ?? null,
			...labelFor
		};
	});
}

export function buildConfiguredSummary(sessions = [], level) {
	const [first, second] = sessions;
	if (!first) return '';
	const noun = level === 'LEVEL3' ? 'case studies' : level === 'LEVEL2' ? 'item sets' : 'multiple-choice questions';
	const countText = session => (session?.count == null ? 'the configured number of' : String(session.count));
	const minutesText = session => (session?.minutes == null ? null : `${session.minutes} min`);
	if (second) {
		if (level === 'LEVEL1' && first.count != null && second.count != null) {
			const total = first.count + second.count;
			const firstMinutes = minutesText(first);
			const secondMinutes = minutesText(second);
			const timing = firstMinutes && secondMinutes
				? ` across two sessions of ${firstMinutes} and ${secondMinutes}`
				: '';
			return `This examination has ${total} multiple-choice questions${timing}. Session 1 contains ${first.count} questions and Session 2 contains ${second.count} questions.`;
		}
		return `This examination: ${countText(first)} ${noun} in Session 1 · ${countText(second)} ${noun} in Session 2.`;
	}
	const minutes = minutesText(first);
	if (level === 'LEVEL1') {
		return `This examination contains ${countText(first)} multiple-choice questions${minutes ? ` with a ${minutes} time limit` : ''}.`;
	}
	return `This examination: ${countText(first)} ${noun}${minutes ? ` · ${minutes}` : ''}.`;
}
