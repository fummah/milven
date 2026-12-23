export const DOCUMENT_WATERMARK_DEFAULTS = {
	enabled: true,
	includeSchool: true,
	includeStudentName: true,
	includeStudentId: true,
	includePersonalUse: true
};

export function mergeDocumentWatermarkConfig(saved) {
	const input = saved && typeof saved === 'object' ? saved : {};
	const merged = { ...DOCUMENT_WATERMARK_DEFAULTS };
	for (const key of Object.keys(DOCUMENT_WATERMARK_DEFAULTS)) {
		if (typeof input[key] === 'boolean') merged[key] = input[key];
	}
	return merged;
}
