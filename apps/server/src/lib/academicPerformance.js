/**
 * Pure helpers for points-based academic performance aggregation.
 *
 * Volumes are built from the subscribed curriculum structure and totals are
 * aggregated from learning-module points so volume percentages are weighted by
 * available points rather than averaged from module percentages.
 */

export function calculateAnswerPoints(answer) {
	if (!answer || answer.excludedFromMarking) return { earned: 0, total: 0, excluded: true };
	const question = answer.question || {};
	const rawMarks = question.marks ?? 1;
	const total = Number.isFinite(Number(rawMarks)) ? Number(rawMarks) : 1;
	let earned = 0;
	if (question.type === 'CONSTRUCTED_RESPONSE') {
		earned = Number.isFinite(Number(answer.marksAwarded)) ? Number(answer.marksAwarded) : 0;
	} else if (answer.isCorrect === true) {
		earned = total;
	}
	return { earned, total, excluded: false };
}

export function resolveAnswerModuleId(answer) {
	const question = answer?.question || {};
	const topic = question.topic || {};
	const module = topic.module || {};
	return question.moduleId || topic.moduleId || module.id || null;
}

export function buildVolumePerformance({ volumeLinks = [], modules = [], answers = [] } = {}) {
	const volumeMap = new Map();

	for (const link of volumeLinks) {
		const volume = link?.volume || link;
		if (!volume?.id) continue;
		if (!volumeMap.has(volume.id)) {
			const rawOrder = Number(link?.order);
			volumeMap.set(volume.id, {
				id: volume.id,
				name: volume.name || 'Unknown Volume',
				order: Number.isFinite(rawOrder) ? rawOrder : 0,
				earned: 0,
				total: 0,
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
			order: Number.isFinite(rawOrder) ? rawOrder : 0,
			earned: 0,
			total: 0
		};
		volume.modules.set(module.id, entry);
		moduleLookup.set(module.id, entry);
	}

	for (const answer of answers) {
		if (!answer || answer.excludedFromMarking) continue;
		const moduleId = resolveAnswerModuleId(answer);
		const module = moduleId ? moduleLookup.get(moduleId) : null;
		if (!module) continue;
		const points = calculateAnswerPoints(answer);
		if (!points || points.excluded || points.total <= 0) continue;
		module.earned += points.earned;
		module.total += points.total;
	}

	const withResult = (entry) => {
		const attempted = entry.total > 0;
		return {
			id: entry.id,
			name: entry.name,
			order: entry.order,
			earned: entry.earned,
			correct: entry.earned,
			total: entry.total,
			percent: attempted ? Math.round((entry.earned / entry.total) * 100) : null,
			attempted
		};
	};

	return Array.from(volumeMap.values())
		.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)))
		.map((volume) => {
			const moduleResults = Array.from(volume.modules.values())
				.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)))
				.map(withResult);
			const earned = moduleResults.reduce((sum, module) => sum + module.earned, 0);
			const total = moduleResults.reduce((sum, module) => sum + module.total, 0);
			const attemptable = total > 0;
			return {
				id: volume.id,
				name: volume.name,
				order: volume.order,
				earned,
				correct: earned,
				total,
				percent: attemptable ? Math.round((earned / total) * 100) : null,
				attempted: attemptable,
				modules: moduleResults
			};
		});
}
