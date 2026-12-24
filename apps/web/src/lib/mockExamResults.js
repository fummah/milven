import { isTerminalAttemptStatus } from './examLifecycle.js';

function finiteNumber(value) {
	const numeric = Number(value);
	return Number.isFinite(numeric) ? numeric : null;
}

function scoreOrNull(value) {
	if (value == null || value === '') return null;
	return finiteNumber(value);
}

const CFA_LEVEL_LABELS = {
	LEVEL1: 'Level I',
	LEVEL2: 'Level II',
	LEVEL3: 'Level III'
};

export function formatCfaLevelLabel(level) {
	if (!level) return '';
	if (CFA_LEVEL_LABELS[level]) return CFA_LEVEL_LABELS[level];
	const match = /^LEVEL\s*([123])$/i.exec(String(level));
	if (match) return `Level ${['I', 'II', 'III'][Number(match[1]) - 1]}`;
	return String(level);
}

export function titleIdentifiesCfaLevel(value) {
	return /\bLevel\s*(?:I{1,3}|1|2|3)\b/i.test(String(value || ''));
}

export function getMockExamCardIdentity(mock) {
	const title = mock?.title || mock?.course?.name || 'Mock Exam';
	const courseName = mock?.course?.name || '';
	const level = mock?.course?.level;
	const courseDescriptor = courseName && courseName !== title ? courseName : '';
	const levelLabel = formatCfaLevelLabel(level);
	const metaPrefix = courseDescriptor
		|| (levelLabel && !titleIdentifiesCfaLevel(title) && !titleIdentifiesCfaLevel(courseName) ? levelLabel : '');
	return { title, metaPrefix };
}

export function isSingleSessionMock(mock) {
	return Boolean(mock) && !mock.session2ExamId && (mock.breakMinutes === 0 || !mock.breakMinutes);
}

export function getMockSessionAttempt(mock, session) {
	const attempts = session === 1 ? mock?.session1Exam?.attempts : mock?.session2Exam?.attempts;
	return Array.isArray(attempts) && attempts.length > 0 ? attempts[0] : null;
}

export function getSubmittedAttemptId(mock, session) {
	const attempt = getMockSessionAttempt(mock, session);
	return attempt?.id && isTerminalAttemptStatus(attempt.status) ? attempt.id : null;
}

export function canShowWholeExamResults(mock) {
	if (!mock || mock.status !== 'COMPLETED' || isSingleSessionMock(mock)) return false;
	const hasSubmittedAttempt = Boolean(getSubmittedAttemptId(mock, 1) || getSubmittedAttemptId(mock, 2));
	const hasStoredScores = [mock.session1Score, mock.session2Score, mock.totalScore].some(value => scoreOrNull(value) != null);
	return hasSubmittedAttempt || hasStoredScores;
}

export function getWholeExamResultsPath(mockExamId) {
	return `/student/mock-exams/${encodeURIComponent(mockExamId)}/results`;
}

/**
 * Existing MockExam completion scoring averages the two session percentages
 * and rounds to one decimal place. Preserve that model when stored totals are absent.
 */
export function deriveMockOverallScore(session1Score, session2Score) {
	const session1 = scoreOrNull(session1Score) ?? 0;
	const session2 = scoreOrNull(session2Score) ?? 0;
	return Math.round(((session1 + session2) / 2) * 10) / 10;
}

export function calculateMarksScorePercent(earnedMarks, availableMarks) {
	const earned = scoreOrNull(earnedMarks) ?? 0;
	const available = scoreOrNull(availableMarks) ?? 0;
	if (available <= 0) return 0;
	return Math.min(100, Math.round((earned / available) * 1000) / 10);
}

export function resolveMockExamScores(mock, overrides = {}) {
	const storedSession1 = scoreOrNull(mock?.session1Score);
	const storedSession2 = scoreOrNull(mock?.session2Score);
	const storedTotal = scoreOrNull(mock?.totalScore);
	const attempt1 = getMockSessionAttempt(mock, 1);
	const attempt2 = getMockSessionAttempt(mock, 2);
	const liveSession1 = scoreOrNull(overrides.session1Score)
		?? (isTerminalAttemptStatus(attempt1?.status) ? scoreOrNull(attempt1.scorePercent) : null);
	const liveSession2 = scoreOrNull(overrides.session2Score)
		?? (isTerminalAttemptStatus(attempt2?.status) ? scoreOrNull(attempt2.scorePercent) : null);
	const session1Score = storedSession1 ?? liveSession1;
	const session2Score = storedSession2 ?? liveSession2;
	const singleSession = isSingleSessionMock(mock);

	let totalScore = storedTotal;
	if (totalScore == null) {
		if (singleSession) totalScore = session1Score;
		else if (session1Score != null || session2Score != null) {
			totalScore = deriveMockOverallScore(session1Score, session2Score);
		}
	}

	return {
		session1Score,
		session2Score,
		totalScore,
		isSingleSession: singleSession,
		hasStoredTotal: storedTotal != null
	};
}

export function formatScoreValue(value) {
	const numeric = scoreOrNull(value);
	if (numeric == null) return '—';
	return String(Math.round(numeric * 10) / 10);
}

export function summarizeExamAnswers(answers = []) {
	const list = Array.isArray(answers) ? answers : [];
	let scoredQuestions = 0;
	let excludedQuestions = 0;
	let earnedMarks = 0;
	let availableMarks = 0;
	let pendingConstructed = 0;
	let objectiveCorrect = 0;
	let objectiveIncorrect = 0;
	let objectiveUnanswered = 0;
	let constructedMarked = 0;
	let constructedFullyCorrect = 0;

	for (const answer of list) {
		if (answer?.excludedFromMarking) {
			excludedQuestions += 1;
			continue;
		}
		scoredQuestions += 1;
		const question = answer?.question || {};
		const maxMarks = Math.max(0, scoreOrNull(question.marks) ?? 1);
		availableMarks += maxMarks;

		if (question.type === 'CONSTRUCTED_RESPONSE') {
			if (answer?.marksAwarded == null) {
				pendingConstructed += 1;
			} else {
				const awarded = Math.max(0, Math.min(maxMarks, scoreOrNull(answer.marksAwarded) ?? 0));
				earnedMarks += awarded;
				constructedMarked += 1;
				if (awarded >= maxMarks && maxMarks > 0) constructedFullyCorrect += 1;
			}
			continue;
		}

		if (answer?.isCorrect === true) {
			earnedMarks += maxMarks;
			objectiveCorrect += 1;
		} else {
			objectiveIncorrect += 1;
			if (!answer?.selectedOptionId && !answer?.textAnswer) objectiveUnanswered += 1;
		}
	}

	return {
		totalQuestions: list.length,
		scoredQuestions,
		excludedQuestions,
		earnedMarks,
		availableMarks,
		pendingConstructed,
		objectiveCorrect,
		objectiveIncorrect,
		objectiveUnanswered,
		constructedMarked,
		constructedFullyCorrect,
		hasPendingMarks: pendingConstructed > 0
	};
}

export function combineExamMetrics(attempts = []) {
	const validAttempts = (Array.isArray(attempts) ? attempts : []).filter(Boolean);
	const answers = validAttempts.flatMap(attempt => attempt.answers || []);
	return {
		...summarizeExamAnswers(answers),
		sessionCount: validAttempts.length
	};
}

function mergeNode(map, node, prefix, index) {
	const id = node?.id ?? null;
	const key = id != null ? `id:${id}` : `${prefix}:missing:${index}`;
	if (!map.has(key)) {
		map.set(key, {
			id,
			name: node?.name || 'Unknown',
			earned: 0,
			total: 0,
			modules: new Map()
		});
	}
	return map.get(key);
}

function mergeChildNode(map, node, prefix, index) {
	const id = node?.id ?? null;
	const key = id != null ? `id:${id}` : `${prefix}:missing:${index}`;
	if (!map.has(key)) {
		map.set(key, {
			id,
			name: node?.name || 'Unknown',
			earned: 0,
			total: 0,
			topics: new Map()
		});
	}
	return map.get(key);
}

function mergeTopicNode(map, node, prefix, index) {
	const id = node?.id ?? null;
	const key = id != null ? `id:${id}` : `${prefix}:missing:${index}`;
	if (!map.has(key)) {
		map.set(key, {
			id,
			name: node?.name || 'Unknown',
			earned: 0,
			total: 0,
			concepts: new Map()
		});
	}
	return map.get(key);
}

function mergeConceptNode(map, node, prefix, index) {
	const id = node?.id ?? null;
	const key = id != null ? `id:${id}` : `${prefix}:missing:${index}`;
	if (!map.has(key)) {
		map.set(key, {
			id,
			name: node?.name || 'Unknown',
			earned: 0,
			total: 0
		});
	}
	return map.get(key);
}

function addMarks(entry, node) {
	entry.earned += scoreOrNull(node?.correct ?? node?.earned) ?? 0;
	entry.total += scoreOrNull(node?.total ?? node?.available) ?? 0;
}

function finalizeNode(entry) {
	const total = entry.total;
	return {
		id: entry.id,
		name: entry.name,
		correct: entry.earned,
		total,
		percent: total > 0 ? Math.round((entry.earned / total) * 100) : 0
	};
}

function finalizeConcept(entry) {
	return finalizeNode(entry);
}

function finalizeTopic(entry) {
	const concepts = Array.from(entry.concepts.values()).map(finalizeConcept);
	return {
		...finalizeNode(entry),
		concepts
	};
}

function finalizeModule(entry) {
	return {
		...finalizeNode(entry),
		topics: Array.from(entry.topics.values()).map(finalizeTopic)
	};
}

/**
 * Combine per-attempt analytics trees by actual academic IDs, summing earned
 * and available marks before recalculating percentages.
 */
export function combinePerformanceTrees(trees = []) {
	const volumeMap = new Map();
	const inputTrees = Array.isArray(trees) ? trees : [];

	inputTrees.forEach((tree, treeIndex) => {
		if (!Array.isArray(tree)) return;
		tree.forEach((volume, volumeIndex) => {
			const volumeEntry = mergeNode(volumeMap, volume, `tree:${treeIndex}:volume`, volumeIndex);
			addMarks(volumeEntry, volume);
			(volume?.modules || []).forEach((module, moduleIndex) => {
				const moduleEntry = mergeChildNode(
					volumeEntry.modules,
					module,
					`tree:${treeIndex}:volume:${volumeIndex}:module`,
					moduleIndex
				);
				addMarks(moduleEntry, module);
				(module?.topics || []).forEach((topic, topicIndex) => {
					const topicEntry = mergeTopicNode(
						moduleEntry.topics,
						topic,
						`tree:${treeIndex}:volume:${volumeIndex}:module:${moduleIndex}:topic`,
						topicIndex
					);
					addMarks(topicEntry, topic);
					(topic?.concepts || []).forEach((concept, conceptIndex) => {
						const conceptEntry = mergeConceptNode(
							topicEntry.concepts,
							concept,
							`tree:${treeIndex}:volume:${volumeIndex}:module:${moduleIndex}:topic:${topicIndex}:concept`,
							conceptIndex
						);
						addMarks(conceptEntry, concept);
					});
				});
			});
		});
	});

	return Array.from(volumeMap.values()).map(entry => ({
		...finalizeNode(entry),
		modules: Array.from(entry.modules.values()).map(finalizeModule)
	}));
}
