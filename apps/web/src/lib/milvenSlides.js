import { extractQuestionAcademicContext, resolveQuestionAcademicContext } from './milvenNotes.js';

export const MILVEN_SLIDES_UNAVAILABLE_MESSAGE = 'Milven Slides are not yet available for this topic.';

function safeOriginPath(from) {
	const origin = String(from || '').trim().slice(0, 500);
	if (!origin.startsWith('/') || origin.startsWith('//') || origin.startsWith('/\\')) return '';
	if (/[\u0000-\u001f]/.test(origin)) return '';
	return origin;
}

export function buildSlidesViewerUrl(presentationId, slideNumber, { from } = {}) {
	const params = new URLSearchParams();
	const slide = Number(slideNumber);
	if (Number.isInteger(slide) && slide >= 1) params.set('slide', String(slide));
	const origin = safeOriginPath(from);
	if (origin) params.set('from', origin);
	const query = params.toString();
	return `/learning/slides/${encodeURIComponent(presentationId)}${query ? `?${query}` : ''}`;
}

export function selectMilvenSlidesOptions(results, { from } = {}) {
	if (!Array.isArray(results)) return [];
	return results
		.filter(item => item && item.presentationId)
		.slice(0, 8)
		.map(item => ({
			...item,
			slideNumber: Number.isInteger(Number(item.slideNumber)) && Number(item.slideNumber) >= 1 ? Number(item.slideNumber) : 1,
			url: buildSlidesViewerUrl(item.presentationId, item.slideNumber, { from })
		}));
}

export async function resolveMilvenSlidesForQuestion(question, { apiClient, from } = {}) {
	if (!apiClient) throw new Error('Milven Slides lookup is unavailable.');
	const context = await resolveQuestionAcademicContext(question, { apiClient });
	const hasContext = Boolean(
		context.courseId
		|| context.volumeId
		|| context.moduleId
		|| context.topicId
		|| context.topicName
		|| context.curriculumSection
	);
	if (!hasContext) return { status: 'no-academic-context', context };

	const response = await apiClient.get('/api/slides/resolve', {
		params: {
			...(context.courseId ? { courseId: context.courseId } : {}),
			...(context.volumeId ? { volumeId: context.volumeId } : {}),
			...(context.moduleId ? { moduleId: context.moduleId } : {}),
			...(context.topicId ? { topicId: context.topicId } : {}),
			...(context.conceptIds?.length ? { conceptIds: context.conceptIds.join(',') } : {}),
			...(context.curriculumSection ? { section: context.curriculumSection } : {}),
			...(context.topicName || context.curriculumSection ? { q: context.topicName || context.curriculumSection } : {}),
			limit: 5
		}
	});
	const documents = selectMilvenSlidesOptions(response?.data?.results, { from });
	if (documents.length === 0) return { status: 'unavailable', context };
	if (documents.length === 1) return { status: 'ready', context, document: documents[0], documents };
	return { status: 'choose', context, documents };
}

export { extractQuestionAcademicContext };
