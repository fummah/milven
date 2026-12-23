export const DOCUMENT_WATERMARK_SETTING_KEY = 'documents.watermark';

export const DEFAULT_DOCUMENT_WATERMARK_CONFIG = {
	enabled: true,
	includeSchool: true,
	includeStudentName: true,
	includeStudentId: true,
	includePersonalUse: true
};

export function mergeDocumentWatermarkConfig(saved) {
	const input = saved && typeof saved === 'object' ? saved : {};
	const merged = { ...DEFAULT_DOCUMENT_WATERMARK_CONFIG };
	for (const key of Object.keys(DEFAULT_DOCUMENT_WATERMARK_CONFIG)) {
		if (typeof input[key] === 'boolean') merged[key] = input[key];
	}
	return merged;
}
