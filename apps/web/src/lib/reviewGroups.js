// Group review records by their real parent case study ID so a vignette is
// never repeated for every child question. Unrelated records and single
// questions stay as individual groups.

export function getReviewParentId(entry) {
	const question = entry?.question || {};
	return question.parentId || question.parent?.id || null;
}

export function groupReviewEntries(entries = []) {
	const list = Array.isArray(entries) ? entries : [];
	const groups = [];
	const byParent = new Map();

	list.forEach((entry, index) => {
		const question = entry?.question || {};
		const parentId = getReviewParentId(entry);
		const hasParent = Boolean(parentId);
		const key = hasParent ? `parent:${parentId}` : `single:${entry?.id || entry?.questionId || index}`;
		let group = byParent.get(key);
		if (!group) {
			group = {
				key,
				type: hasParent ? 'vignette' : 'single',
				parentId: hasParent ? parentId : null,
				vignetteText: hasParent ? (question.parent?.vignetteText || '') : '',
				entries: []
			};
			byParent.set(key, group);
			groups.push(group);
		}
		group.entries.push(entry);
	});

	return groups;
}

// Pack whole groups into pages targeting a question count while keeping each
// case study group intact on one page.
export function paginateReviewGroups(groups = [], targetSize = 8) {
	const list = Array.isArray(groups) ? groups : [];
	const pageSize = Math.max(1, Number(targetSize) || 8);
	const pages = [];
	let current = [];
	let currentCount = 0;

	for (const group of list) {
		const groupCount = Math.max(1, Array.isArray(group?.entries) ? group.entries.length : 1);
		if (current.length > 0 && currentCount + groupCount > pageSize) {
			pages.push(current);
			current = [];
			currentCount = 0;
		}
		current.push(group);
		currentCount += groupCount;
		if (currentCount >= pageSize) {
			pages.push(current);
			current = [];
			currentCount = 0;
		}
	}

	if (current.length > 0) pages.push(current);
	return pages;
}

export function getTotalReviewQuestions(groups = []) {
	return (Array.isArray(groups) ? groups : []).reduce(
		(total, group) => total + (Array.isArray(group?.entries) ? group.entries.length : 0),
		0
	);
}
