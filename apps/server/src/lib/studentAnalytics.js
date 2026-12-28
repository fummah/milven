import {
	buildVolumePerformance,
	calculateAnswerPoints,
	classifyPerformance,
	isAnswerAttempted,
	MIN_PERFORMANCE_ANSWERS
} from './academicPerformance.js';

export const STUDENT_ANALYTICS_CONFIG = Object.freeze({
	targetScore: 70,
	minimumPerformanceAnswers: MIN_PERFORMANCE_ANSWERS,
	minimumPeerSample: 30,
	activePeerWindowDays: 180,
	minimumParticipationRatio: 0.25,
	readinessWeights: Object.freeze({
		mockExamAverage: 0.4,
		questionAccuracy: 0.35,
		recentExamAverage: 0.25
	}),
	milestones: Object.freeze({
		mockScoreThreshold: 60,
		mockCountTarget: 3,
		practiceTarget: 4,
		minimumHealthyScore: 40
	})
});

const ELIGIBLE_ATTEMPT_STATUSES = new Set(['SUBMITTED', 'EXPIRED']);
const EXCLUDED_SUBMISSION_REASONS = new Set([
	'CANCELLED', 'STUDENT_CANCELLED', 'ADMIN_CANCELLED', 'MOCK_CANCELLED', 'MASTER_CANCELLED',
	'CLOSED', 'ADMIN_CLOSED', 'MASTER_CLOSED', 'TERMINATED', 'FAILED', 'BREAK_EXPIRED', 'AVAILABILITY_EXPIRED'
]);

function round1(value) {
	return Math.round(Number(value) * 10) / 10;
}

function average(values) {
	const numbers = values.map(Number).filter(Number.isFinite);
	if (!numbers.length) return null;
	return round1(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
}

function ordinal(value) {
	const rounded = Math.round(Number(value) || 0);
	const mod100 = rounded % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${rounded}th`;
	const mod10 = rounded % 10;
	if (mod10 === 1) return `${rounded}st`;
	if (mod10 === 2) return `${rounded}nd`;
	if (mod10 === 3) return `${rounded}rd`;
	return `${rounded}th`;
}

function getAttemptAnswers(attempt) {
	return Array.isArray(attempt?.answers) ? attempt.answers : [];
}

export function attemptAnsweredCount(attempt) {
	return getAttemptAnswers(attempt).filter(isAnswerAttempted).length;
}

export function isEligibleCompletedAttempt(attempt, config = STUDENT_ANALYTICS_CONFIG) {
	if (!attempt) return false;
	const status = String(attempt.status || '').toUpperCase();
	if (!ELIGIBLE_ATTEMPT_STATUSES.has(status)) return false;
	const reason = String(attempt.submissionReason || '').toUpperCase();
	if (EXCLUDED_SUBMISSION_REASONS.has(reason)) return false;
	const answers = getAttemptAnswers(attempt);
	const answered = answers.filter(isAnswerAttempted).length;
	if (answered <= 0) return false;
	const minimumRequired = answers.length > 0
		? Math.max(1, Math.ceil(answers.length * config.minimumParticipationRatio))
		: 1;
	return answered >= minimumRequired;
}

function calculateAttemptScoreFromAnswers(attempt) {
	const answers = getAttemptAnswers(attempt);
	let earned = 0;
	let total = 0;
	for (const answer of answers) {
		if (answer?.excludedFromMarking) continue;
		const points = calculateAnswerPoints(answer);
		if (points.excluded || points.pending || points.total <= 0) continue;
		earned += points.earned;
		total += points.total;
	}
	if (total <= 0) return null;
	return round1((earned / total) * 100);
}

export function resolveAttemptScore(attempt) {
	const pendingConstructed = getAttemptAnswers(attempt).some((answer) => {
		return answer?.question?.type === 'CONSTRUCTED_RESPONSE'
			&& isAnswerAttempted(answer)
			&& answer.marksAwarded == null;
	});
	if (pendingConstructed) return calculateAttemptScoreFromAnswers(attempt);
	const stored = Number(attempt?.scorePercent);
	if (Number.isFinite(stored)) return round1(stored);
	return calculateAttemptScoreFromAnswers(attempt);
}

function attemptCompletionDate(attempt) {
	const value = attempt?.submittedAt || attempt?.deadlineAt || attempt?.startedAt || attempt?.createdAt;
	const time = value ? new Date(value).getTime() : 0;
	return Number.isFinite(time) ? new Date(time) : new Date(0);
}

export function buildCompletedExamEntries(attempts = [], mocks = []) {
	const eligibleAttempts = attempts.filter(attempt => isEligibleCompletedAttempt(attempt));
	const mockByExamId = new Map();
	for (const mock of mocks) {
		if (mock?.session1ExamId) mockByExamId.set(mock.session1ExamId, { mock, session: 1 });
		if (mock?.session2ExamId) mockByExamId.set(mock.session2ExamId, { mock, session: 2 });
	}
	const entries = [];
	const mockBuckets = new Map();

	for (const attempt of eligibleAttempts) {
		const context = mockByExamId.get(attempt.examId);
		if (context?.mock?.id) {
			if (!mockBuckets.has(context.mock.id)) {
				mockBuckets.set(context.mock.id, { mock: context.mock, sessions: new Map() });
			}
			const bucket = mockBuckets.get(context.mock.id);
			const existing = bucket.sessions.get(context.session);
			if (!existing || attemptCompletionDate(attempt) >= attemptCompletionDate(existing)) {
				bucket.sessions.set(context.session, attempt);
			}
			continue;
		}
		const score = resolveAttemptScore(attempt);
		if (score == null) continue;
		const type = String(attempt.exam?.type || '').toUpperCase();
		const kind = type === 'PRACTICE' ? 'practice' : type === 'COURSE' ? 'course' : 'exam';
		entries.push({
			id: `attempt:${attempt.id}`,
			kind,
			sourceType: kind === 'practice' ? 'practice' : kind === 'course' ? 'milven_course_exam' : 'exam',
			isMock: false,
			mockSource: null,
			sessionCount: 1,
			examId: attempt.examId,
			attemptIds: [attempt.id],
			title: attempt.exam?.name || 'Examination',
			score,
			date: attemptCompletionDate(attempt).toISOString(),
			attempts: [attempt]
		});
	}

	for (const { mock, sessions } of mockBuckets.values()) {
		if (['CANCELLED', 'EXPIRED', 'CLOSED', 'TERMINATED', 'FAILED'].includes(String(mock.status || '').toUpperCase())) continue;
		const requiredSessions = mock.session2ExamId ? [1, 2] : [1];
		if (!requiredSessions.every(session => sessions.has(session))) continue;
		const sessionAttempts = requiredSessions.map(session => sessions.get(session));
		const sessionScores = sessionAttempts.map(resolveAttemptScore);
		if (sessionScores.some(score => score == null)) continue;
		const score = round1(sessionScores.reduce((sum, value) => sum + value, 0) / sessionScores.length);
		const latestDate = sessionAttempts
			.map(attemptCompletionDate)
			.sort((a, b) => b.getTime() - a.getTime())[0];
		const isMilvenMock = Boolean(mock.isScheduled || mock.scheduledExamId);
		entries.push({
			id: `mock:${mock.id}`,
			kind: 'mock',
			sourceType: isMilvenMock ? 'milven_mock' : 'student_mock',
			isMock: true,
			mockSource: isMilvenMock ? 'milven_scheduled_mock' : 'student_generated_mock',
			sessionCount: sessionAttempts.length,
			mockExamId: mock.id,
			examId: null,
			attemptIds: sessionAttempts.map(attempt => attempt.id),
			title: mock.title || sessionAttempts[0]?.exam?.name || 'Mock Examination',
			score,
			sessionScores,
			date: latestDate.toISOString(),
			attempts: sessionAttempts
		});
	}

	entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || String(a.id).localeCompare(String(b.id)));
	return {
		entries: entries.map((entry, index) => ({ ...entry, index: index + 1, label: `Exam ${index + 1}` })),
		eligibleAttempts
	};
}

export function summarizeAnswers(answers = []) {
	let objectiveEarned = 0;
	let objectiveTotal = 0;
	let objectiveAnswered = 0;
	let overallEarned = 0;
	let overallTotal = 0;
	let gradedAnswers = 0;
	let pendingConstructed = 0;
	let answeredQuestions = 0;
	for (const answer of answers) {
		if (!answer || answer.excludedFromMarking) continue;
		const question = answer.question || {};
		const attempted = isAnswerAttempted(answer);
		if (attempted) answeredQuestions += 1;
		const points = calculateAnswerPoints(answer);
		if (points.pending) {
			if (attempted) pendingConstructed += 1;
			continue;
		}
		if (points.total <= 0) continue;
		overallEarned += points.earned;
		overallTotal += points.total;
		if (attempted) gradedAnswers += 1;
		if (question.type !== 'CONSTRUCTED_RESPONSE') {
			objectiveEarned += points.earned;
			objectiveTotal += points.total;
			if (attempted) objectiveAnswered += 1;
		}
	}
	const objectiveClass = classifyPerformance({
		earned: objectiveEarned,
		total: objectiveTotal,
		answerCount: objectiveAnswered
	});
	const overallClass = classifyPerformance({
		earned: overallEarned,
		total: overallTotal,
		answerCount: gradedAnswers,
		pendingCount: pendingConstructed
	});
	return {
		objective: {
			earned: objectiveEarned,
			total: objectiveTotal,
			answerCount: objectiveAnswered,
			percent: objectiveClass.percent,
			status: objectiveClass.status
		},
		overall: {
			earned: overallEarned,
			total: overallTotal,
			answerCount: gradedAnswers,
			percent: overallClass.percent,
			status: overallClass.status,
			pendingCount: pendingConstructed
		},
		answeredQuestions,
		pendingConstructed
	};
}

function buildTopicPerformance(answers = [], peerAnswers = []) {
	const aggregate = (list) => {
		const map = new Map();
		for (const answer of list) {
			if (!answer || answer.excludedFromMarking) continue;
			const topic = answer.question?.topic;
			const topicName = topic?.name || 'General';
			if (!map.has(topicName)) {
				map.set(topicName, { topic: topicName, earned: 0, total: 0, answerCount: 0, correct: 0 });
			}
			const bucket = map.get(topicName);
			if (isAnswerAttempted(answer)) bucket.answerCount += 1;
			const points = calculateAnswerPoints(answer);
			if (points.excluded || points.pending || points.total <= 0) continue;
			bucket.earned += points.earned;
			bucket.total += points.total;
			if (answer.isCorrect === true) bucket.correct += 1;
		}
		return map;
	};
	const userMap = aggregate(answers);
	const peerMap = aggregate(peerAnswers);
	return Array.from(userMap.values()).map((bucket) => {
		const result = classifyPerformance({
			earned: bucket.earned,
			total: bucket.total,
			answerCount: bucket.answerCount
		});
		const peer = peerMap.get(bucket.topic);
		const peerResult = peer ? classifyPerformance({
			earned: peer.earned,
			total: peer.total,
			answerCount: peer.answerCount
		}) : { status: 'not_attempted', percent: null };
		return {
			topic: bucket.topic,
			earned: bucket.earned,
			total: bucket.total,
			correct: bucket.correct,
			answerCount: bucket.answerCount,
			percent: result.percent,
			status: result.status,
			peerPercent: peerResult.percent,
			peerStatus: peerResult.status
		};
	}).sort((a, b) => b.answerCount - a.answerCount);
}

export function computeReadiness({ entries, summary }) {
	const config = STUDENT_ANALYTICS_CONFIG;
	const recentEntries = entries.slice(-3);
	const recentAverage = average(recentEntries.map(entry => entry.score));
	const mockEntries = entries.filter(entry => entry.isMock);
	const mockAverage = average(mockEntries.map(entry => entry.score));
	const questionAccuracy = summary.overall.percent;
	const components = [];
	if (mockEntries.length > 0 && mockAverage != null) {
		components.push({ key: 'mockExamAverage', label: 'Mock examination average', weight: config.readinessWeights.mockExamAverage, value: mockAverage });
	}
	if (summary.overall.status === 'actual' && questionAccuracy != null) {
		components.push({ key: 'questionAccuracy', label: 'Question accuracy (points)', weight: config.readinessWeights.questionAccuracy, value: questionAccuracy });
	}
	if (recentEntries.length > 0 && recentAverage != null) {
		components.push({ key: 'recentExamAverage', label: 'Recent examination average (last 3)', weight: config.readinessWeights.recentExamAverage, value: recentAverage });
	}
	const totalWeight = components.reduce((sum, item) => sum + item.weight, 0);
	const hasEnoughHistory = entries.length > 0 && summary.answeredQuestions >= MIN_PERFORMANCE_ANSWERS && totalWeight > 0;
	const score = hasEnoughHistory
		? Math.max(0, Math.min(100, Math.round(components.reduce((sum, item) => sum + item.value * item.weight, 0) / totalWeight)))
		: null;
	return {
		score,
		available: score != null,
		sampleSize: summary.answeredQuestions,
		minimumSampleSize: MIN_PERFORMANCE_ANSWERS,
		components: components.map(item => ({
			...item,
			normalizedWeight: totalWeight > 0 ? round1((item.weight / totalWeight) * 100) : 0
		})),
		formula: 'Weighted performance indicator: 40% mock examination average, 35% question accuracy by points, and 25% recent examination average (last 3). Components without data are removed and remaining weights are renormalised. Requires at least one eligible completed exam and 10 answered questions.',
		limitations: 'Exam readiness is an internal study indicator, not a pass probability or guarantee. It does not use curriculum completion or study hours.',
		status: hasEnoughHistory ? 'available' : 'insufficient_data'
	};
}

export function computeMilestones({ entries, summary, volumePerformance, targetScore }) {
	const config = STUDENT_ANALYTICS_CONFIG.milestones;
	const mockEntries = entries.filter(entry => entry.isMock);
	const qualityMockCount = mockEntries.filter(entry => entry.score >= config.mockScoreThreshold).length;
	const recentAverage = average(entries.slice(-3).map(entry => entry.score));
	const previousAverage = entries.length >= 4
		? average(entries.slice(Math.max(0, entries.length - 6), Math.max(0, entries.length - 3)).map(entry => entry.score))
		: null;
	const trendDelta = recentAverage != null && previousAverage != null ? round1(recentAverage - previousAverage) : null;
	const declining = trendDelta != null && trendDelta < -1;
	const belowFloor = entries.length > 0 && recentAverage != null && recentAverage < config.minimumHealthyScore;
	const practiceCount = entries.filter(entry => entry.kind === 'practice' || entry.kind === 'course').length;
	const weakestModule = volumePerformance
		.flatMap(volume => volume.modules.map(module => ({ ...module, volumeName: volume.name })))
		.filter(module => module.status === 'actual')
		.sort((a, b) => a.percent - b.percent)[0] || null;

	const milestones = [
		{
			key: 'quality-mocks',
			title: `Score ${config.mockScoreThreshold}%+ in ${config.mockCountTarget} eligible mock exams`,
			current: qualityMockCount,
			target: config.mockCountTarget,
			achieved: qualityMockCount >= config.mockCountTarget && !belowFloor && !declining
		},
		{
			key: 'practice-target',
			title: `Complete ${config.practiceTarget} eligible practice or course exams`,
			current: practiceCount,
			target: config.practiceTarget,
			achieved: practiceCount >= config.practiceTarget && !belowFloor && !declining
		},
		{
			key: 'improvement',
			title: 'Improve your recent examination average',
			current: trendDelta,
			target: 0,
			achieved: trendDelta != null && trendDelta > 0 && !belowFloor
		}
	];

	let status = 'in_progress';
	let title = 'Next performance milestone';
	let message = 'Build consistent examination performance to unlock the next milestone.';
	if (entries.length === 0) {
		title = 'Start your performance history';
		message = 'Complete an eligible examination to begin tracking quality milestones.';
	} else if (belowFloor || declining) {
		status = 'needs_attention';
		title = 'Focus on performance recovery';
		message = belowFloor
			? `Recent average performance is below ${config.minimumHealthyScore}%. Target your weakest learning modules before increasing volume.`
			: 'Recent examination scores are declining. Review your weakest learning modules before taking another mock.';
	} else if (milestones.some(item => item.achieved)) {
		const achieved = milestones.find(item => item.achieved);
		status = 'achieved';
		title = 'Quality milestone achieved';
		message = achieved.title;
	} else {
		const next = milestones
			.filter(item => !item.achieved)
			.sort((a, b) => {
				const aProgress = Number(a.current) / Math.max(1, Number(a.target));
				const bProgress = Number(b.current) / Math.max(1, Number(b.target));
				return bProgress - aProgress;
			})[0];
		if (next) {
			title = next.title;
			message = next.key === 'quality-mocks'
				? `${qualityMockCount} of ${config.mockCountTarget} mock examinations are currently at ${config.mockScoreThreshold}% or above.`
				: next.key === 'practice-target'
					? `${practiceCount} of ${config.practiceTarget} eligible practice or course examinations completed.`
					: 'Improve your recent average compared with your previous examinations.';
		}
	}
	const encouragement = entries.length === 0
		? { title: 'Begin with a diagnostic practice exam', message: 'Your recommendations will adapt as soon as you complete your first examination.', tone: 'neutral' }
		: belowFloor || declining
			? {
				title: 'Focus on your weakest areas first',
				message: weakestModule
					? `Start with ${weakestModule.name} in ${weakestModule.volumeName}; recent performance needs recovery before volume should increase.`
					: 'Recent performance is below the healthy threshold. Review core material before adding more mock exams.',
				tone: 'warning'
			}
			: {
				title: trendDelta != null && trendDelta > 0 ? 'Performance is improving' : 'Keep building consistency',
				message: weakestModule
					? `Next focus: ${weakestModule.name} (${weakestModule.percent}% across ${weakestModule.answerCount} answers).`
					: `Aim for at least ${targetScore}% on your next eligible examination.`,
				tone: trendDelta != null && trendDelta > 0 ? 'positive' : 'neutral'
			};

	return {
		config,
		items: milestones,
		status,
		title,
		message,
		encouragement,
		trendDelta,
		declining,
		belowFloor
	};
}

export function computeLevel3Analytics(answers, entries, currentUser, volumePerformance, targetScore) {
	if (String(currentUser?.level || '').toUpperCase() !== 'LEVEL3') return null;
	const itemSetAnswers = answers.filter(answer => {
		const type = answer?.question?.type;
		return type === 'MCQ' || type === 'VIGNETTE_MCQ';
	});
	const constructedAnswers = answers.filter(answer => answer?.question?.type === 'CONSTRUCTED_RESPONSE');
	let itemEarned = 0;
	let itemTotal = 0;
	let itemAnswered = 0;
	for (const answer of itemSetAnswers) {
		if (answer?.excludedFromMarking) continue;
		if (isAnswerAttempted(answer)) itemAnswered += 1;
		const points = calculateAnswerPoints(answer);
		if (points.excluded || points.total <= 0) continue;
		itemEarned += points.earned;
		itemTotal += points.total;
	}
	const itemSetClass = classifyPerformance({ earned: itemEarned, total: itemTotal, answerCount: itemAnswered });

	let essayEarned = 0;
	let essayTotal = 0;
	let gradedCount = 0;
	let pendingCount = 0;
	let constructedAttempted = 0;
	for (const answer of constructedAnswers) {
		if (!answer || answer.excludedFromMarking) continue;
		const attempted = isAnswerAttempted(answer);
		if (attempted) constructedAttempted += 1;
		const points = calculateAnswerPoints(answer);
		if (points.pending) {
			if (attempted) pendingCount += 1;
			continue;
		}
		if (points.total <= 0) continue;
		if (answer.marksAwarded != null) gradedCount += 1;
		essayEarned += points.earned;
		essayTotal += points.total;
	}
	const essayPercent = gradedCount > 0 && essayTotal > 0 ? Math.round((essayEarned / essayTotal) * 100) : null;
	const essayStatus = essayPercent != null
		? 'actual'
		: pendingCount > 0 ? 'insufficient_data' : 'not_attempted';

	const pathwayVolume = currentUser?.pathwayVolumeId
		? volumePerformance.find(volume => volume.isPathway && volume.id === currentUser.pathwayVolumeId)
		: null;
	const coreVolumes = volumePerformance.filter(volume => !volume.isPathway);
	const pathwayVolumes = currentUser?.pathwayVolumeId
		? volumePerformance.filter(volume => volume.isPathway && volume.id === currentUser.pathwayVolumeId)
		: [];
	return {
		itemSet: {
			earned: itemEarned,
			total: itemTotal,
			answerCount: itemAnswered,
			percent: itemSetClass.percent,
			status: itemSetClass.status
		},
		constructedResponse: {
			earned: essayEarned,
			total: essayTotal,
			answerCount: constructedAttempted,
			gradedCount,
			pendingCount,
			percent: essayPercent,
			status: essayStatus
		},
		overall: {
			completedExams: entries.length,
			averageScore: average(entries.map(entry => entry.score)),
			targetScore
		},
		pathway: currentUser?.pathwayVolumeId ? {
			id: currentUser.pathwayVolumeId,
			name: pathwayVolume?.name || null,
			configured: Boolean(pathwayVolume)
		} : {
			id: null,
			name: null,
			configured: false
		},
		coreVolumes,
		pathwayVolumes
	};
}

function buildPeerSummary(activePeers) {
	const scores = activePeers.map(peer => peer.averageScore).filter(Number.isFinite);
	return {
		participants: activePeers.length,
		eligiblePeerCount: activePeers.length,
		avgScore: average(scores),
		avgAttempts: average(activePeers.map(peer => peer.completedExams)),
		avgQuestions: average(activePeers.map(peer => peer.answeredQuestions)),
		avgMockAverage: average(activePeers.map(peer => peer.mockAverage).filter(Number.isFinite)),
		avgAccuracy: average(activePeers.map(peer => peer.accuracy).filter(Number.isFinite))
	};
}

export function buildPeerComparison({ currentUser, userEntries, activePeers, effectiveLevel, totalAnswered, windowDays }) {
	const config = STUDENT_ANALYTICS_CONFIG;
	const eligiblePeerCount = activePeers.length;
	const userWindowEntries = userEntries.filter(entry => new Date(entry.date).getTime() >= Date.now() - windowDays * 86400000);
	const comparisonEntries = userWindowEntries.length > 0 ? userWindowEntries : userEntries;
	const userScore = average(comparisonEntries.map(entry => entry.score));
	const summary = buildPeerSummary(activePeers);
	const sufficientPeers = eligiblePeerCount >= config.minimumPeerSample && userScore != null;
	let percentile = null;
	if (sufficientPeers) {
		const below = activePeers.filter(peer => peer.averageScore < userScore).length;
		const tied = activePeers.filter(peer => peer.averageScore === userScore).length;
		percentile = round1(((below + tied * 0.5) / eligiblePeerCount) * 100);
		// A student below the peer average must never be presented in a top-half standing.
		if (summary.avgScore != null && userScore < summary.avgScore) {
			percentile = Math.min(percentile, 49);
		}
	}
	const percentileLabel = percentile != null ? `${ordinal(percentile)} percentile` : null;
	const insufficientPeerData = !sufficientPeers;
	const message = insufficientPeerData
		? 'Insufficient peer data for a reliable comparison.'
		: `Comparison based on ${eligiblePeerCount} eligible active ${effectiveLevel} peers from the last ${windowDays} days.`;

	const topicPeerMap = new Map();
	const peerTopicAggregate = (answers) => {
		for (const answer of answers) {
			if (!answer || answer.excludedFromMarking) continue;
			const topic = answer.question?.topic?.name || 'General';
			if (!topicPeerMap.has(topic)) topicPeerMap.set(topic, { earned: 0, total: 0, answerCount: 0 });
			const bucket = topicPeerMap.get(topic);
			if (isAnswerAttempted(answer)) bucket.answerCount += 1;
			const points = calculateAnswerPoints(answer);
			if (points.excluded || points.pending || points.total <= 0) continue;
			bucket.earned += points.earned;
			bucket.total += points.total;
		}
	};
	for (const peer of activePeers) peerTopicAggregate(peer.answers);

	const peerTrendByMonth = new Map();
	for (const peer of activePeers) {
		for (const entry of peer.entries) {
			const month = String(entry.date).slice(0, 7);
			if (!peerTrendByMonth.has(month)) peerTrendByMonth.set(month, []);
			peerTrendByMonth.get(month).push(entry.score);
		}
	}
	const peerTrend = userEntries.map(entry => {
		const month = String(entry.date).slice(0, 7);
		const values = peerTrendByMonth.get(month) || [];
		return {
			date: entry.date,
			label: entry.label,
			score: values.length >= 2 ? average(values) : null
		};
	});
	const peerTrendReliable = !insufficientPeerData && peerTrend.filter(item => item.score != null).length >= Math.min(2, userEntries.length) && userEntries.length > 0;

	return {
		windowDays,
		minimumPeerSample: config.minimumPeerSample,
		activePeerDefinition: `Students at ${effectiveLevel} with at least one eligible completed examination in the last ${config.activePeerWindowDays} days${effectiveLevel === 'LEVEL3' ? ', filtered to the same selected pathway where available' : ''}.`,
		eligiblePeerCount,
		insufficientPeerData,
		message,
		percentile,
		percentileLabel,
		userSampleScore: userScore,
		level: {
			label: effectiveLevel,
			participants: eligiblePeerCount,
			eligiblePeerCount,
			avgScore: summary.avgScore,
			avgAttempts: summary.avgAttempts,
			avgQuestions: summary.avgQuestions,
			avgMockAverage: summary.avgMockAverage,
			avgAccuracy: summary.avgAccuracy,
			yourAttempts: userEntries.length,
			yourQuestions: totalAnswered,
			yourScore: userScore,
			percentile,
			percentileLabel,
			insufficientPeerData,
			peerDataMessage: message,
			windowDays
		},
		course: {
			participants: eligiblePeerCount,
			eligiblePeerCount,
			avgScore: summary.avgScore,
			avgAttempts: summary.avgAttempts,
			avgQuestions: summary.avgQuestions,
			insufficientPeerData,
			peerDataMessage: message
		},
		topics: {
			coverageComparison: []
		},
		peerTopicAggregates: topicPeerMap,
		peerTrend,
		peerTrendReliable,
		userPathwayVolumeId: currentUser?.pathwayVolumeId || null
	};
}

function buildRecommendations({ volumePerformance, availableQuestionCounts, level, itemSetPercent, essayPercent, targetScore }) {
	const modules = volumePerformance
		.flatMap(volume => (volume.modules || []).map(module => ({
			...module,
			volumeName: volume.name,
			volumeId: volume.id,
			courseId: module.courseId || volume.courseId || ''
		})));
	const actualWeak = modules
		.filter(module => module.status === 'actual' && module.percent < targetScore)
		.sort((a, b) => a.percent - b.percent);
	const insufficient = modules
		.filter(module => module.status === 'insufficient_data' || module.status === 'not_attempted')
		.sort((a, b) => (a.status === 'insufficient_data' ? -1 : 1) - (b.status === 'insufficient_data' ? -1 : 1));
	const targets = [...actualWeak, ...insufficient].slice(0, 3);
	const fallback = modules.slice(0, 3);
	const selected = targets.length > 0 ? targets : fallback;
	if (selected.length === 0) return [];

	return selected.map((module, index) => {
		const counts = availableQuestionCounts.get(module.id) || {};
		const levelType = level === 'LEVEL1' ? 'MCQ' : level === 'LEVEL2' ? 'VIGNETTE_MCQ' : null;
		let recommendedType = levelType;
		if (level === 'LEVEL3') {
			recommendedType = essayPercent != null && (itemSetPercent == null || essayPercent < itemSetPercent)
				? 'CONSTRUCTED_RESPONSE'
				: 'VIGNETTE_MCQ';
		}
		let availableQuestions = Number(counts[recommendedType] || 0);
		if (!availableQuestions) {
			const fallbackType = Object.keys(counts).find(type => Number(counts[type] || 0) > 0);
			if (fallbackType) recommendedType = fallbackType;
			availableQuestions = Object.values(counts).reduce((sum, count) => sum + Number(count || 0), 0);
		}
		const query = new URLSearchParams();
		if (module.courseId) query.set('courseId', module.courseId);
		if (module.volumeId) query.set('volumeId', module.volumeId);
		if (module.id) query.set('moduleId', module.id);
		if (recommendedType) query.set('questionType', recommendedType);
		const practiceQuery = new URLSearchParams(query);
		practiceQuery.set('practice', '1');
		const suggestedQuestionCount = availableQuestions > 0
			? Math.max(1, Math.min(availableQuestions, module.status === 'actual' ? Math.max(5, Math.round(availableQuestions * 0.25)) : Math.min(20, availableQuestions)))
			: 0;
		if (suggestedQuestionCount > 0) practiceQuery.set('questionCount', String(suggestedQuestionCount));
		const actions = [];
		if (availableQuestions > 0 && selected.length > 0) {
			actions.push({
				type: 'practice',
				label: 'Practice questions',
				path: `/student/exams?${practiceQuery.toString()}`
			});
		}
		actions.push({
			type: 'notes',
			label: 'Review Milven Notes',
			path: `/student/module-notes?${query.toString()}`
		});
		actions.push({
			type: 'slides',
			label: 'View Milven Slides',
			path: `/student/slides?${query.toString()}`
		});
		actions.push({
			type: 'summary',
			label: 'Open Summary Sheets',
			path: `/student/summary-sheets?${query.toString()}`
		});

		const performanceNote = module.status === 'actual'
			? `${module.percent}% across ${module.answerCount} answers in ${module.volumeName}`
			: module.status === 'insufficient_data'
				? `${module.answerCount} answer${module.answerCount === 1 ? '' : 's'} in ${module.volumeName} â€” insufficient data`
				: `Not attempted yet in ${module.volumeName}`;
		return {
			id: `${module.volumeId}:${module.id}:${index}`,
			type: 'module',
			title: `Strengthen ${module.name}`,
			description: performanceNote,
			moduleId: module.id,
			moduleName: module.name,
			volumeId: module.volumeId,
			volumeName: module.volumeName,
			courseId: module.courseId,
			availableQuestions,
			suggestedQuestionCount,
			questionType: recommendedType,
			actions
		};
	});
}

export async function getStudentAnalytics(prisma, authUser) {
	const config = STUDENT_ANALYTICS_CONFIG;
	const userId = authUser.id;
	const currentUser = await prisma.user.findUnique({
		where: { id: userId },
		select: { id: true, level: true, pathwayVolumeId: true, role: true }
	}) || { id: userId, level: authUser.level, pathwayVolumeId: null, role: authUser.role };
	const userLevel = currentUser.level || authUser.level || 'LEVEL1';

	const enrollments = await prisma.enrollment.findMany({
		where: { userId, status: { not: 'CANCELLED' }, course: { active: true } },
		select: { courseId: true, course: { select: { id: true, name: true, level: true } } }
	}).catch(() => []);
	const enrolledCourseIds = enrollments.map(item => item.courseId).filter(Boolean);
	const subscribedCourseIds = [...new Set(
		enrollments
			.filter(item => item.course?.id && item.course.level === userLevel)
			.map(item => item.course.id)
	)];

	const [rawVolumeLinks, rawModules] = subscribedCourseIds.length > 0
		? await Promise.all([
			prisma.courseVolume.findMany({
				where: { courseId: { in: subscribedCourseIds } },
				include: { volume: true },
				orderBy: [{ order: 'asc' }, { createdAt: 'asc' }]
			}).catch(() => []),
			prisma.module.findMany({
				where: { courseId: { in: subscribedCourseIds }, level: userLevel },
				select: { id: true, name: true, volumeId: true, order: true, courseId: true },
				orderBy: [{ order: 'asc' }, { name: 'asc' }]
			}).catch(() => [])
		])
		: [[], []];

	const isLevel3 = String(userLevel).toUpperCase() === 'LEVEL3';
	const volumeLinks = rawVolumeLinks.filter(link => {
		if (!isLevel3) return true;
		if (!link.volume?.isPathway) return true;
		return Boolean(currentUser.pathwayVolumeId) && link.volumeId === currentUser.pathwayVolumeId;
	});
	const allowedVolumeIds = new Set(volumeLinks.map(link => link.volumeId));
	const modules = rawModules.filter(module => allowedVolumeIds.has(module.volumeId));

	const attempts = await prisma.examAttempt.findMany({
		where: { userId, status: { in: ['SUBMITTED', 'EXPIRED'] } },
		include: {
			exam: { select: { id: true, name: true, type: true, level: true, courseId: true } },
			answers: {
				include: {
					question: {
						select: {
							id: true, type: true, marks: true, courseId: true, volumeId: true, moduleId: true, topicId: true,
							topic: {
								select: {
									id: true, name: true, moduleId: true,
									module: {
										select: {
											id: true, name: true, volumeId: true,
											volume: { select: { id: true, name: true, isPathway: true } }
										}
									}
								}
							}
						}
					}
				}
			}
		},
		orderBy: [{ submittedAt: 'asc' }, { startedAt: 'asc' }]
	}).catch(() => []);
	const userMocks = await prisma.mockExam.findMany({
		where: { userId },
		select: {
			id: true, title: true, status: true, isScheduled: true, scheduledExamId: true,
			session1ExamId: true, session2ExamId: true, totalScore: true, session1Score: true, session2Score: true,
			completedAt: true, courseId: true
		}
	}).catch(() => []);

	const { entries } = buildCompletedExamEntries(attempts, userMocks);
	const eligibleAnswers = entries.flatMap(entry => entry.attempts.flatMap(attempt => getAttemptAnswers(attempt)));
	const summary = summarizeAnswers(eligibleAnswers);
	const totalQuestions = summary.answeredQuestions;
	const examAverage = average(entries.map(entry => entry.score));
	const mockEntries = entries.filter(entry => entry.isMock);
	const mockExamAverage = average(mockEntries.map(entry => entry.score));
	const questionAccuracy = summary.overall.percent != null ? summary.overall.percent : summary.objective.percent;
	const recentExamAverage = average(entries.slice(-3).map(entry => entry.score));

	// Peer cohort: active students at the same CFA level within the active window.
	const now = Date.now();
	const windowStart = new Date(now - config.activePeerWindowDays * 86400000);
	const peerAttemptsRaw = await prisma.examAttempt.findMany({
		where: {
			userId: { not: userId },
			status: { in: ['SUBMITTED', 'EXPIRED'] },
			OR: [
				{ submittedAt: { gte: windowStart } },
				{ submittedAt: null, startedAt: { gte: windowStart } }
			],
			user: { role: 'STUDENT', level: userLevel }
		},
		select: {
			id: true, userId: true, examId: true, status: true, submissionReason: true,
			scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true,
			user: { select: { id: true, level: true, pathwayVolumeId: true } },
			exam: { select: { id: true, name: true, type: true, level: true, courseId: true } },
			answers: {
				select: {
					questionId: true, isCorrect: true, marksAwarded: true, selectedOptionId: true,
					textAnswer: true, excludedFromMarking: true,
					question: {
						select: {
							id: true, type: true, marks: true, courseId: true, moduleId: true, volumeId: true, topicId: true,
							topic: { select: { id: true, name: true, moduleId: true } }
						}
					}
				}
			}
		}
	}).catch(() => []);
	const peerUserIds = [...new Set(peerAttemptsRaw.map(attempt => attempt.userId).filter(Boolean))];
	const peerMocksRaw = peerUserIds.length > 0
		? await prisma.mockExam.findMany({
			where: { userId: { in: peerUserIds } },
			select: {
				id: true, userId: true, title: true, status: true, isScheduled: true, scheduledExamId: true,
				session1ExamId: true, session2ExamId: true, totalScore: true, session1Score: true, session2Score: true,
				completedAt: true
			}
		}).catch(() => [])
		: [];
	const peerAttemptsByUser = new Map();
	for (const attempt of peerAttemptsRaw) {
		const peerPathway = attempt.user?.pathwayVolumeId || null;
		if (isLevel3 && currentUser.pathwayVolumeId && peerPathway !== currentUser.pathwayVolumeId) continue;
		if (!peerAttemptsByUser.has(attempt.userId)) peerAttemptsByUser.set(attempt.userId, []);
		peerAttemptsByUser.get(attempt.userId).push(attempt);
	}
	const peerMocksByUser = new Map();
	for (const mock of peerMocksRaw) {
		if (!peerMocksByUser.has(mock.userId)) peerMocksByUser.set(mock.userId, []);
		peerMocksByUser.get(mock.userId).push(mock);
	}
	const activePeers = [];
	for (const [peerId, peerAttempts] of peerAttemptsByUser.entries()) {
		const { entries: peerEntries } = buildCompletedExamEntries(peerAttempts, peerMocksByUser.get(peerId) || []);
		if (peerEntries.length === 0) continue;
		const peerAnswers = peerEntries.flatMap(entry => entry.attempts.flatMap(attempt => getAttemptAnswers(attempt)));
		const peerSummary = summarizeAnswers(peerAnswers);
		const peerMockEntries = peerEntries.filter(entry => entry.isMock);
		activePeers.push({
			userId: peerId,
			entries: peerEntries,
			answers: peerAnswers,
			completedExams: peerEntries.length,
			averageScore: average(peerEntries.map(entry => entry.score)),
			mockAverage: average(peerMockEntries.map(entry => entry.score)),
			accuracy: peerSummary.overall.percent != null ? peerSummary.overall.percent : peerSummary.objective.percent,
			answeredQuestions: peerSummary.answeredQuestions
		});
	}

	const peerComparison = buildPeerComparison({
		currentUser,
		userEntries: entries,
		activePeers,
		effectiveLevel: userLevel,
		totalAnswered: totalQuestions,
		windowDays: config.activePeerWindowDays
	});
	const peerAnswers = activePeers.flatMap(peer => peer.answers);
	const volumePerformance = buildVolumePerformance({
		volumeLinks,
		modules,
		answers: eligibleAnswers,
		peerAnswers
	});
	const topicPerformance = buildTopicPerformance(eligibleAnswers, peerAnswers);
	// Compute topic peer coverage from valid samples only.
	const topicPeerAggregates = peerComparison.peerTopicAggregates;
	peerComparison.peerTopicAggregates = undefined;
	peerComparison.topics = {
		coverageComparison: topicPerformance.map(item => {
			const peerBucket = topicPeerAggregates.get(item.topic);
			const peerResult = peerBucket ? classifyPerformance({
				earned: peerBucket.earned,
				total: peerBucket.total,
				answerCount: peerBucket.answerCount
			}) : { status: 'not_attempted', percent: null };
			return {
				topic: item.topic,
				yourScore: item.percent,
				yourStatus: item.status,
				peerAvgScore: peerResult.percent,
				peerStatus: peerResult.status,
				peerParticipation: peerBucket?.answerCount || 0
			};
		}),
		strongestTopic: topicPerformance.filter(item => item.status === 'actual').sort((a, b) => b.percent - a.percent)[0] || null,
		weakestTopic: topicPerformance.filter(item => item.status === 'actual').sort((a, b) => a.percent - b.percent)[0] || null
	};

	// Available logical questions per learning module for recommendations.
	const availableQuestionCounts = new Map();
	if (subscribedCourseIds.length > 0) {
		try {
			const grouped = await prisma.question.groupBy({
				by: ['moduleId', 'type'],
				where: {
					parentId: null,
					level: userLevel,
					courseId: { in: subscribedCourseIds },
					moduleId: { not: null }
				},
				_count: { _all: true }
			});
			for (const row of grouped) {
				if (!row.moduleId) continue;
				if (!availableQuestionCounts.has(row.moduleId)) availableQuestionCounts.set(row.moduleId, {});
				availableQuestionCounts.get(row.moduleId)[row.type] = row._count?._all ?? row._count ?? 0;
			}
		} catch { /* recommendations can fall back to learning resources */ }
	}

	// Attach live question-bank counts so practice links never request more logical questions than a module contains.
	for (const volume of volumePerformance) {
		for (const module of volume.modules || []) {
			const counts = availableQuestionCounts.get(module.id) || {};
			module.availableQuestions = Object.values(counts).reduce((sum, count) => sum + Number(count || 0), 0);
			module.availableQuestionTypes = Object.keys(counts).filter(type => Number(counts[type] || 0) > 0);
		}
	}

	const readiness = computeReadiness({ entries, summary });
	const milestones = computeMilestones({
		entries,
		summary,
		volumePerformance,
		targetScore: config.targetScore
	});
	const level3 = computeLevel3Analytics(
		eligibleAnswers,
		entries,
		currentUser,
		volumePerformance,
		config.targetScore
	);
	const recommendations = buildRecommendations({
		volumePerformance,
		availableQuestionCounts,
		level: userLevel,
		itemSetPercent: level3?.itemSet?.percent ?? null,
		essayPercent: level3?.constructedResponse?.percent ?? null,
		targetScore: config.targetScore
	});
	const scoreTrend = entries.map(entry => ({
		index: entry.index,
		label: entry.label,
		date: entry.date,
		score: Math.round(entry.score),
		exactScore: entry.score,
		kind: entry.kind,
		sourceType: entry.sourceType,
		sourceLabel: entry.kind === 'mock'
			? (entry.sourceType === 'milven_mock' ? 'Milven mock' : 'Student mock')
			: entry.kind === 'practice' ? 'Practice' : entry.kind === 'course' ? 'Milven course exam' : 'Exam',
		isMock: entry.isMock,
		title: entry.title
	}));
	const peerTrend = peerComparison.peerTrendReliable ? peerComparison.peerTrend : [];
	delete peerComparison.peerTrend;
	delete peerComparison.peerTrendReliable;
	delete peerComparison.userPathwayVolumeId;

	return {
		hasData: entries.length > 0,
		generatedAt: new Date().toISOString(),
		level: userLevel,
		levelLabel: userLevel === 'LEVEL1' ? 'CFA Level I' : userLevel === 'LEVEL2' ? 'CFA Level II' : userLevel === 'LEVEL3' ? 'CFA Level III' : userLevel,
		targetScore: config.targetScore,
		readinessScore: readiness.score,
		readinessAvailable: readiness.available,
		readiness,
		passEstimate: null,
		totalAttempts: entries.length,
		completedExams: entries.length,
		completedSessions: entries.reduce((sum, entry) => sum + entry.attemptIds.length, 0),
		mockExamsCompleted: mockEntries.length,
		totalQuestions,
		totalPointsEarned: summary.overall.earned,
		totalPointsAvailable: summary.overall.total,
		avgScore: questionAccuracy,
		questionAccuracy,
		overallPointsPercent: summary.overall.percent,
		examAverage,
		recentExamAverage,
		mockExamAverage,
		scoreTrend,
		peerTrend,
		weeklyProgress: [],
		topicPerformance,
		volumePerformance,
		level3,
		peerComparison,
		readinessFormula: readiness.formula,
		milestones,
		recommendations,
		config: {
			targetScore: config.targetScore,
			minimumPerformanceAnswers: config.minimumPerformanceAnswers,
			minimumPeerSample: config.minimumPeerSample,
			activePeerWindowDays: config.activePeerWindowDays
		},
		lastAttemptDate: entries[entries.length - 1]?.date || null
	};
}


