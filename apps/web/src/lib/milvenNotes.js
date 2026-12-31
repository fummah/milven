export const MILVEN_NOTES_UNAVAILABLE_MESSAGE = 'Milven Notes are not yet available for this volume.';

const hierarchyCache = new Map();

const byId = items => new Map((items || []).filter(item => item?.id).map(item => [item.id, item]));

export function clearMilvenNotesHierarchyCache() {
	hierarchyCache.clear();
}

function collectConceptIds(question) {
	const ids = new Set();
	const append = value => {
		if (!value) return;
		if (typeof value === 'string') ids.add(value);
		else if (value.id) ids.add(value.id);
	};
	append(question?.conceptId);
	for (const concept of question?.concepts || []) append(concept);
	for (const concept of question?.questionConcepts || []) append(concept);
	append(question?.parent?.conceptId);
	for (const concept of question?.parent?.concepts || []) append(concept);
	return [...ids];
}

export function extractQuestionAcademicContext(questionInput = {}) {
	const question = questionInput && typeof questionInput === 'object' ? questionInput : {};
	const parent = question.parent || {};
	const topic = question.topic || {};
	const parentTopic = parent.topic || {};
	const parentModule = parentTopic.module || {};
	const courseId = question.courseId || topic.courseId || parent.courseId || parentTopic.courseId || null;
	const volumeId = question.volumeId || parent.volumeId || parentModule.volumeId || parentModule.volume?.id || null;
	const moduleId = question.moduleId || topic.moduleId || parent.moduleId || parentTopic.moduleId || null;
	const topicId = question.topicId || topic.id || parent.topicId || parentTopic.id || null;
	const level = question.level || topic.level || parent.level || parentTopic.level || null;
	const conceptIds = collectConceptIds(question);
	const topicName = topic.name || parentTopic.name || null;
	const volumeName = question.volumeName || parent.volumeName || parentModule.volume?.name || null;
	const curriculumReference = question.tracePage || parent.tracePage || null;
	const curriculumSection = question.traceSection || parent.traceSection || null;
	return {
		questionId: question.id || question.questionId || null,
		courseId,
		volumeId,
		moduleId,
		topicId,
		conceptIds,
		level,
		topicName,
		volumeName,
		curriculumReference,
		curriculumSection
	};
}

export function hasMilvenNotesAcademicContext(question) {
	const context = extractQuestionAcademicContext(question);
	return Boolean(context.courseId || context.volumeId || context.moduleId || context.topicId);
}

async function loadCourseHierarchy(apiClient, courseId) {
	const key = courseId || '__all__';
	if (!hierarchyCache.has(key)) {
		const params = courseId ? { courseId } : {};
		const promise = Promise.all([
			apiClient.get('/api/learning/volumes/public', { params }),
			apiClient.get('/api/learning/modules/public', { params }),
			apiClient.get('/api/learning/topics/public', { params })
		]).then(([volumesResponse, modulesResponse, topicsResponse]) => ({
			volumes: byId(volumesResponse?.data?.volumes),
			modules: byId(modulesResponse?.data?.modules),
			topics: byId(topicsResponse?.data?.topics)
		}));
		hierarchyCache.set(key, promise);
		promise.catch(() => {
			if (hierarchyCache.get(key) === promise) hierarchyCache.delete(key);
		});
	}
	return hierarchyCache.get(key);
}

export async function resolveQuestionAcademicContext(question, { apiClient } = {}) {
	const context = extractQuestionAcademicContext(question);
	if (!apiClient) return context;

	let lookupError = null;
	let lookup = null;
	try {
		lookup = await loadCourseHierarchy(apiClient, context.courseId);
	} catch (error) {
		lookupError = error;
	}

	if (lookup) {
		const topic = context.topicId ? lookup.topics.get(context.topicId) : null;
		if (topic) {
			context.topicName = context.topicName || topic.name || null;
			context.moduleId = context.moduleId || topic.moduleId || null;
			context.courseId = context.courseId || topic.courseId || null;
		}
		const module = context.moduleId ? lookup.modules.get(context.moduleId) : null;
		if (module) {
			context.volumeId = context.volumeId || module.volumeId || null;
			context.courseId = context.courseId || module.courseId || null;
		}
		const volume = context.volumeId ? lookup.volumes.get(context.volumeId) : null;
		if (volume) {
			context.volumeName = context.volumeName || volume.name || null;
		}
	}

	if (lookupError && (!context.courseId || !context.volumeId)) throw lookupError;
	return context;
}

export function selectMatchingMilvenNotePdfs(books, context) {
	if (!context?.courseId || !context?.volumeId) return [];
	return (Array.isArray(books) ? books : [])
		.filter(book => (
			book
			&& book.courseId === context.courseId
			&& book.volumeId === context.volumeId
			&& (!book.publicationStatus || book.publicationStatus === 'PUBLISHED')
		))
		.sort((left, right) => (Number(right.year) || 0) - (Number(left.year) || 0));
}

export function selectMilvenNotesPage(book, context) {
	const pageCount = Number(book?.pageCount) || null;
	const maps = (Array.isArray(book?.pageMaps) ? book.pageMaps : [])
		.map(map => ({
			...map,
			pageStart: Number(map.pageStart),
			pageEnd: Number(map.pageEnd ?? map.pageStart)
		}))
		.filter(map => (
			Number.isInteger(map.pageStart)
			&& Number.isInteger(map.pageEnd)
			&& map.pageStart >= 1
			&& map.pageEnd >= map.pageStart
			&& (!pageCount || map.pageEnd <= pageCount)
		))
		.sort((left, right) => left.pageStart - right.pageStart);

	if (!maps.length) return null;

	const conceptIds = new Set(context?.conceptIds || []);
	if (conceptIds.size > 0) {
		const conceptMap = maps.find(map => conceptIds.has(map.conceptId || map.concept?.id));
		if (conceptMap) return { page: conceptMap.pageStart, matchedBy: 'concept', mapping: conceptMap };
	}

	if (context?.topicId) {
		const topicMap = maps.find(map => (map.topicId || map.topic?.id) === context.topicId);
		if (topicMap) return { page: topicMap.pageStart, matchedBy: 'topic', mapping: topicMap };
	}

	if (context?.moduleId) {
		const moduleMap = maps.find(map => (map.moduleId || map.module?.id) === context.moduleId);
		if (moduleMap) return { page: moduleMap.pageStart, matchedBy: 'module', mapping: moduleMap };
	}

	return null;
}

export function buildMilvenNotesViewerUrl(bookId, { page, searchQuery, from } = {}) {
	const params = new URLSearchParams();
	if (Number.isInteger(page) && page >= 1) params.set('page', String(page));
	const query = String(searchQuery || '').trim().slice(0, 120);
	if (query.length >= 2) params.set('q', query);
	const origin = String(from || '').trim().slice(0, 500);
	if (origin.startsWith('/') && !origin.startsWith('//') && !/[\u0000-\u001f]/.test(origin)) params.set('from', origin);
	const suffix = params.toString();
	return `/learning/module-notes-pdf/${encodeURIComponent(bookId)}${suffix ? `?${suffix}` : ''}`;
}

export async function resolveMilvenNotesForQuestion(question, { apiClient, from } = {}) {
	if (!apiClient) throw new Error('Milven Notes lookup is unavailable.');
	const context = await resolveQuestionAcademicContext(question, { apiClient });
	if (!context.courseId || !context.volumeId) {
		return { status: 'no-academic-context', context };
	}

	const response = await apiClient.get('/api/module-note-pdfs', {
		params: {
			courseId: context.courseId,
			volumeId: context.volumeId,
			page: 1,
			limit: 60
		}
	});
	const documents = selectMatchingMilvenNotePdfs(response?.data?.books, context);
	if (documents.length === 0) {
		return { status: 'unavailable', context };
	}

	const options = documents.map(book => {
		const pageMapping = selectMilvenNotesPage(book, context);
		const searchQuery = pageMapping ? null : (context.topicName || context.curriculumSection || null);
		return {
			book,
			pageMapping,
			searchQuery,
			url: buildMilvenNotesViewerUrl(book.id, {
				page: pageMapping?.page,
				searchQuery,
				from
			})
		};
	});

	if (options.length === 1) {
		return { status: 'ready', context, document: options[0], documents: options };
	}
	return { status: 'choose', context, documents: options };
}
