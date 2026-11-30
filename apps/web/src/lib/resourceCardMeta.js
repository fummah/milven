export function normalizeMetaLabel(value) {
	return String(value ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');
}

export function buildResourceMeta(resource, variant) {
	const rows = [];
	if (resource.volume?.name) rows.push(resource.volume.name);
	if (variant === 'slide') {
		rows.push(resource.scope === 'WHOLE_VOLUME' ? 'Whole Volume Review' : resource.module?.name);
		if (resource.slideCount) rows.push(`${resource.slideCount} slides`);
	} else if (variant === 'summary-sheet') {
		rows.push(resource.module?.name || (resource.type === 'PDF' ? 'Whole Volume' : null));
		if (resource.pageCount) rows.push(`${resource.pageCount} pages`);
	} else if (resource.type === 'PDF' && resource.pageCount) {
		rows.push(`${resource.pageCount} pages`);
	}

	const seen = new Set([normalizeMetaLabel(resource.title)]);
	return rows.filter(row => {
		const key = normalizeMetaLabel(row);
		if (!key || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
