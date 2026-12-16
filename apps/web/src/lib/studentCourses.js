export const COURSE_TONES = {
	enrolled: 'enrolled',
	subscribed: 'subscribed',
	progress: 'progress',
	completed: 'completed',
	passed: 'passed',
	other: 'other'
};

function normalizeStatus(status) {
	return String(status || '').trim().toUpperCase();
}

function humanizeStatus(status) {
	const normalized = String(status || '').trim();
	if (!normalized) return '';
	if (normalized === normalized.toUpperCase()) {
		return normalized
			.toLowerCase()
			.split(/[_\s-]+/)
			.filter(Boolean)
			.map(word => word.charAt(0).toUpperCase() + word.slice(1))
			.join(' ');
	}
	return normalized;
}

export function getCanonicalCourseId(entry) {
	return entry?.courseId || entry?.id || entry?.course?.id || entry?.course?.courseId || null;
}

export function buildUnifiedCourses({ enrolled = [], subscriptions = [] } = {}) {
	const courses = new Map();

	const ensureCourse = id => {
		if (!courses.has(id)) {
			courses.set(id, {
				id,
				name: '',
				level: null,
				description: '',
				isEnrolled: false,
				isSubscribed: false,
				enrollmentStatus: null,
				enrolledAt: null,
				examResult: null,
				subscriptionStatuses: [],
				subscriptionProductNames: [],
				subscriptionIds: []
			});
		}
		return courses.get(id);
	};

	for (const entry of Array.isArray(enrolled) ? enrolled : []) {
		const id = entry?.courseId || entry?.course?.id;
		if (!id) continue;
		const course = ensureCourse(id);
		course.name = entry.name || entry.course?.name || course.name;
		course.level = entry.level || entry.course?.level || course.level;
		course.description = entry.description || entry.course?.description || course.description;
		course.isEnrolled = true;
		course.enrollmentStatus = entry.enrollmentStatus || course.enrollmentStatus || 'IN_PROGRESS';
		course.enrolledAt = entry.enrolledAt || entry.createdAt || course.enrolledAt;
		course.examResult = entry.examResult || course.examResult;
	}

	for (const subscription of Array.isArray(subscriptions) ? subscriptions : []) {
		for (const entry of Array.isArray(subscription?.courses) ? subscription.courses : []) {
			const id = getCanonicalCourseId(entry);
			if (!id) continue;
			const course = ensureCourse(id);
			course.name = course.name || entry.name || 'Course';
			course.level = course.level || entry.level || null;
			course.description = course.description || entry.description || '';
			course.isSubscribed = true;
			const productName = subscription.productName || subscription.plan || null;
			if (productName && !course.subscriptionProductNames.includes(productName)) {
				course.subscriptionProductNames.push(productName);
			}
			const status = normalizeStatus(subscription.status);
			if (status && !course.subscriptionStatuses.includes(status)) {
				course.subscriptionStatuses.push(status);
			}
			if (subscription.id) course.subscriptionIds.push(subscription.id);
		}
	}

	return Array.from(courses.values()).map(course => ({
		...course,
		name: course.name || 'Course'
	}));
}

export function buildCourseStatusBadges(course) {
	const badges = [];
	if (course?.isEnrolled) {
		badges.push({
			key: 'enrolled',
			label: 'Enrolled',
			tone: COURSE_TONES.enrolled,
			description: 'Enrolled in this course'
		});
	}
	if (course?.isSubscribed) {
		badges.push({
			key: 'subscribed',
			label: 'Subscribed',
			tone: COURSE_TONES.subscribed,
			description: 'Active course subscription'
		});
	}
	const enrollmentStatus = normalizeStatus(course?.enrollmentStatus);
	if (enrollmentStatus === 'IN_PROGRESS') {
		badges.push({
			key: 'in-progress',
			label: 'In progress',
			tone: COURSE_TONES.progress,
			description: 'Course learning status: in progress'
		});
	} else if (enrollmentStatus === 'COMPLETED') {
		badges.push({
			key: 'completed',
			label: 'Completed',
			tone: COURSE_TONES.completed,
			description: 'Course enrolment status: completed'
		});
	} else if (enrollmentStatus === 'CANCELLED') {
		badges.push({
			key: 'cancelled',
			label: 'Cancelled',
			tone: COURSE_TONES.other,
			description: 'Course enrolment status: cancelled'
		});
	} else if (enrollmentStatus) {
		badges.push({
			key: `status-${enrollmentStatus.toLowerCase()}`,
			label: humanizeStatus(enrollmentStatus),
			tone: COURSE_TONES.other,
			description: `Course enrolment status: ${humanizeStatus(enrollmentStatus)}`
		});
	}
	if (course?.examResult?.passed === true) {
		badges.push({
			key: 'passed',
			label: 'Passed',
			tone: COURSE_TONES.passed,
			description: 'Course examination achievement: passed'
		});
	}
	return badges;
}

export function filterAvailableCourses(browseCourses = [], accessibleCourses = []) {
	const accessibleIds = new Set(
		(Array.isArray(accessibleCourses) ? accessibleCourses : [])
			.map(course => getCanonicalCourseId(course))
			.filter(Boolean)
	);
	return (Array.isArray(browseCourses) ? browseCourses : []).filter(course => {
		const id = getCanonicalCourseId(course);
		return Boolean(id) && !accessibleIds.has(id);
	});
}

export function formatCoursePrice(product, isFree = false) {
	if (!product) return isFree ? 'Free' : null;
	const priceCents = Number(product.priceCents ?? product.priceC ?? 0);
	if (!Number.isFinite(priceCents) || priceCents <= 0) return 'Free';
	const currency = String(product.currency || 'USD').toUpperCase();
	try {
		return new Intl.NumberFormat('en-US', {
			style: 'currency',
			currency,
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		}).format(priceCents / 100);
	} catch {
		return `${(priceCents / 100).toFixed(2)} ${currency}`;
	}
}

export function formatBillingInterval(interval) {
	if (!interval) return null;
	const map = { ONE_TIME: 'One-off', MONTHLY: 'Monthly', YEARLY: 'Yearly' };
	return map[String(interval).toUpperCase()] || String(interval);
}

export function normalizeCourseTheme(level) {
	const normalized = String(level || '').trim().toUpperCase().replace(/[^0-9]/g, '');
	if (normalized.includes('3')) return 'LEVEL3';
	if (normalized.includes('2')) return 'LEVEL2';
	if (normalized.includes('1')) return 'LEVEL1';
	return 'LEVEL1';
}

export function getCourseThemeMeta(level) {
	const theme = normalizeCourseTheme(level);
	if (theme === 'LEVEL2') return { theme, label: 'Valuation' };
	if (theme === 'LEVEL3') return { theme, label: 'Portfolio Strategy' };
	return { theme, label: 'Foundations' };
}

// Module and volume counts are not included in the existing /learning/me/courses
// or /learning/courses/browse payloads. They are read from the existing public
// academic hierarchy endpoints per canonical course ID instead of fabricating
// values. Failed lookups stay null so the UI can show an unavailable state.
const academicMetricsCache = new Map();

export function clearCourseAcademicMetricsCache() {
	academicMetricsCache.clear();
}

export function extractAcademicMetrics(volumesResponse, modulesResponse) {
	const volumes = Array.isArray(volumesResponse?.data?.volumes) ? volumesResponse.data.volumes.length : null;
	const modules = Array.isArray(modulesResponse?.data?.modules) ? modulesResponse.data.modules.length : null;
	return { volumes, modules };
}

export function loadCourseAcademicMetrics(apiClient, courseId) {
	const id = String(courseId || '').trim();
	if (!id || !apiClient?.get) return Promise.resolve({ volumes: null, modules: null });
	if (!academicMetricsCache.has(id)) {
		const params = { courseId: id };
		const request = Promise.allSettled([
			apiClient.get('/api/learning/volumes/public', { params }),
			apiClient.get('/api/learning/modules/public', { params })
		]).then(([volumesResult, modulesResult]) => {
			const metrics = extractAcademicMetrics(
				volumesResult.status === 'fulfilled' ? volumesResult.value : null,
				modulesResult.status === 'fulfilled' ? modulesResult.value : null
			);
			if (metrics.volumes == null && metrics.modules == null) {
				academicMetricsCache.delete(id);
			}
			return metrics;
		});
		academicMetricsCache.set(id, request);
	}
	return academicMetricsCache.get(id);
}

export async function loadCoursesAcademicMetrics(apiClient, courseIds = []) {
	const uniqueIds = [...new Set((Array.isArray(courseIds) ? courseIds : []).filter(Boolean))];
	const entries = await Promise.all(
		uniqueIds.map(async id => [id, await loadCourseAcademicMetrics(apiClient, id)])
	);
	return Object.fromEntries(entries);
}
