/**
 * Pure helpers for points-based academic performance aggregation.
 *
 * Volumes are built from the subscribed curriculum structure and totals are
 * aggregated from learning-module points so volume percentages are weighted by
 * available points rather than averaged from module percentages.
 */

export const MIN_PERFORMANCE_ANSWERS = 10;

export function isAnswerAttempted(answer) {
	if (!answer) return false;
	const question = answer.question || {};
	if (question.type === 'CONSTRUCTED_RESPONSE') {
		return answer.marksAwarded != null || String(answer.textAnswer || '').trim().length > 0;
	}
	return answer.selectedOptionId != null || answer.isCorrect != null;
}

export function calculateAnswerPoints(answer) {
	if (!answer || answer.excludedFromMarking) return { earned: 0, total: 0, excluded: true, pending: false };
	const question = answer.question || {};
	const rawMarks = question.marks ?? 1;
	const total = Number.isFinite(Number(rawMarks)) ? Number(rawMarks) : 1;
	if (question.type === 'CONSTRUCTED_RESPONSE') {
		const hasText = String(answer.textAnswer || '').trim().length > 0;
		if (answer.marksAwarded == null && hasText) return { earned: 0, total: 0, excluded: false, pending: true };
		if (answer.marksAwarded == null) return { earned: 0, total, excluded: false, pending: false };
		const awarded = Number(answer.marksAwarded);
		return { earned: Number.isFinite(awarded) ? awarded : 0, total, excluded: false, pending: false };
	}
	return { earned: answer.isCorrect === true ? total : 0, total, excluded: false, pending: false };
}

export function resolveAnswerModuleId(answer) {
	const question = answer?.question || {};
	const topic = question.topic || {};
	const module = topic.module || {};
	return question.moduleId || topic.moduleId || module.id || null;
}

export function classifyPerformance({ earned = 0, total = 0, answerCount = 0, pendingCount = 0 } = {}) {
	if (!answerCount) return { status: 'not_attempted', percent: null };
	if (answerCount < MIN_PERFORMANCE_ANSWERS || total <= 0) {
		return { status: 'insufficient_data', percent: null };
	}
	return {
		status: 'actual',
		percent: Math.round((earned / total) * 100),
		pendingCount
	};
}

export function buildVolumePerformance({ volumeLinks = [], modules = [], answers = [], peerAnswers = [] } = {}) {
	const volumeMap = new Map();

	for (const link of volumeLinks) {
		const volume = link?.volume || link;
		if (!volume?.id) continue;
		if (!volumeMap.has(volume.id)) {
			const rawOrder = Number(link?.order);
			volumeMap.set(volume.id, {
				id: volume.id,
				name: volume.name || 'Unknown Volume',
				courseId: link?.courseId || null,
				isPathway: Boolean(volume.isPathway),
				order: Number.isFinite(rawOrder) ? rawOrder : 0,
				earned: 0,
				total: 0,
				answerCount: 0,
				pendingCount: 0,
				peerEarned: 0,
				peerTotal: 0,
				peerAnswerCount: 0,
				modules: new Map()
			});
		}
	}

	const moduleLookup = new Map();
	for (const module of modules) {
		if (!module?.id) continue;
		const volume = volumeMap.get(module.volumeId);
		if (!volume || volume.modules.has(module.id)) continue;
		const rawOrder = Number(module.order);
		const entry = {
			id: module.id,
			name: module.name || 'Unknown Module',
			volumeId: module.volumeId,
			courseId: module.courseId || volume.courseId || null,
			order: Number.isFinite(rawOrder) ? rawOrder : 0,
			earned: 0,
			total: 0,
			answerCount: 0,
			pendingCount: 0,
			peerEarned: 0,
			peerTotal: 0,
			peerAnswerCount: 0
		};
		volume.modules.set(module.id, entry);
		moduleLookup.set(module.id, entry);
	}

	const fieldKey = (prefix, name) => prefix
		? `${prefix}${name[0].toUpperCase()}${name.slice(1)}`
		: name;

	const aggregate = (list, prefix) => {
		for (const answer of list) {
			if (!answer || answer.excludedFromMarking) continue;
			const moduleId = resolveAnswerModuleId(answer);
			const module = moduleId ? moduleLookup.get(moduleId) : null;
			if (!module) continue;
			if (isAnswerAttempted(answer)) module[fieldKey(prefix, 'answerCount')] += 1;
			const points = calculateAnswerPoints(answer);
			if (points.excluded) continue;
			if (points.pending) {
				if (!prefix) module.pendingCount += 1;
				continue;
			}
			if (points.total <= 0) continue;
			module[fieldKey(prefix, 'earned')] += points.earned;
			module[fieldKey(prefix, 'total')] += points.total;
		}
	};

	aggregate(answers, '');
	aggregate(peerAnswers, 'peer');

	const withResult = (entry, prefix = '') => {
		const earned = entry[fieldKey(prefix, 'earned')];
		const total = entry[fieldKey(prefix, 'total')];
		const answerCount = entry[fieldKey(prefix, 'answerCount')];
		const result = classifyPerformance({
			earned,
			total,
			answerCount,
			pendingCount: prefix === '' ? entry.pendingCount : 0
		});
		const base = {
			id: entry.id,
			name: entry.name,
			order: entry.order,
			earned,
			correct: earned,
			total,
			answerCount,
			percent: result.percent,
			status: result.status,
			attempted: answerCount > 0
		};
		if (prefix === '') {
			base.pendingCount = entry.pendingCount;
			base.peerEarned = entry.peerEarned;
			base.peerTotal = entry.peerTotal;
			base.peerAnswerCount = entry.peerAnswerCount;
			const peerResult = classifyPerformance({
				earned: entry.peerEarned,
				total: entry.peerTotal,
				answerCount: entry.peerAnswerCount
			});
			base.peerPercent = peerResult.percent;
			base.peerStatus = peerResult.status;
		}
		return base;
	};

	return Array.from(volumeMap.values())
		.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)))
		.map((volume) => {
			const moduleResults = Array.from(volume.modules.values())
				.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)))
				.map(module => ({ ...withResult(module), volumeId: module.volumeId, courseId: module.courseId }));
			volume.earned = moduleResults.reduce((sum, module) => sum + module.earned, 0);
			volume.total = moduleResults.reduce((sum, module) => sum + module.total, 0);
			volume.answerCount = moduleResults.reduce((sum, module) => sum + module.answerCount, 0);
			volume.pendingCount = moduleResults.reduce((sum, module) => sum + module.pendingCount, 0);
			volume.peerEarned = moduleResults.reduce((sum, module) => sum + module.peerEarned, 0);
			volume.peerTotal = moduleResults.reduce((sum, module) => sum + module.peerTotal, 0);
			volume.peerAnswerCount = moduleResults.reduce((sum, module) => sum + module.peerAnswerCount, 0);
			const volumeResult = classifyPerformance({
				earned: volume.earned,
				total: volume.total,
				answerCount: volume.answerCount,
				pendingCount: volume.pendingCount
			});
			const peerResult = classifyPerformance({
				earned: volume.peerEarned,
				total: volume.peerTotal,
				answerCount: volume.peerAnswerCount
			});
			return {
				id: volume.id,
				name: volume.name,
				courseId: volume.courseId,
				isPathway: volume.isPathway,
				order: volume.order,
				earned: volume.earned,
				correct: volume.earned,
				total: volume.total,
				answerCount: volume.answerCount,
				pendingCount: volume.pendingCount,
				percent: volumeResult.percent,
				status: volumeResult.status,
				attempted: volume.answerCount > 0,
				peerEarned: volume.peerEarned,
				peerTotal: volume.peerTotal,
				peerAnswerCount: volume.peerAnswerCount,
				peerPercent: peerResult.percent,
				peerStatus: peerResult.status,
				modules: moduleResults
			};
		});
}
