export const EXAM_SECURITY_SETTING_KEY = 'exam.security';

export const SECURITY_ACTION_OPTIONS = ['WARN_ONLY', 'FLAG_REVIEW', 'AUTO_SUBMIT', 'TERMINATE'];

const BASE_POLICY = {
	secureExamMode: true,
	requireFullscreen: true,
	detectTabSwitch: true,
	detectFocusLoss: true,
	restrictCopy: true,
	restrictPaste: true,
	restrictLearningMaterials: true,
	restrictSimultaneousAttempts: true,
	maxWarnings: 3,
	monitorSessionBreaks: true,
	autoSubmitOnViolations: false,
	flagRepeatedViolations: true,
	actionOnMaxWarnings: 'FLAG_REVIEW',
	allowEarlySession2: true,
	webcamMonitoring: false,
	screenRecording: false
};

export const DEFAULT_EXAM_SECURITY_POLICY = {
	formal: { ...BASE_POLICY },
	mock: { ...BASE_POLICY },
	practice: { ...BASE_POLICY, monitorSessionBreaks: false }
};

const BOOLEAN_KEYS = [
	'secureExamMode',
	'requireFullscreen',
	'detectTabSwitch',
	'detectFocusLoss',
	'restrictCopy',
	'restrictPaste',
	'restrictLearningMaterials',
	'restrictSimultaneousAttempts',
	'monitorSessionBreaks',
	'autoSubmitOnViolations',
	'flagRepeatedViolations',
	'allowEarlySession2'
];

export function sanitizeExamPolicy(raw, fallback = BASE_POLICY) {
	const input = raw && typeof raw === 'object' ? raw : {};
	const policy = { ...fallback };
	for (const key of BOOLEAN_KEYS) {
		if (typeof input[key] === 'boolean') policy[key] = input[key];
	}
	const maxWarnings = Number(input.maxWarnings);
	policy.maxWarnings = Number.isFinite(maxWarnings) ? Math.max(1, Math.min(10, Math.round(maxWarnings))) : fallback.maxWarnings;
	policy.actionOnMaxWarnings = SECURITY_ACTION_OPTIONS.includes(input.actionOnMaxWarnings)
		? input.actionOnMaxWarnings
		: fallback.actionOnMaxWarnings;
	// These monitoring modes are intentionally not implemented in this release.
	policy.webcamMonitoring = false;
	policy.screenRecording = false;
	return policy;
}

export function mergeExamSecurityConfig(saved) {
	const input = saved && typeof saved === 'object' ? saved : {};
	return {
		practice: sanitizeExamPolicy(input.practice, DEFAULT_EXAM_SECURITY_POLICY.practice),
		mock: sanitizeExamPolicy(input.mock, DEFAULT_EXAM_SECURITY_POLICY.mock),
		formal: sanitizeExamPolicy(input.formal, DEFAULT_EXAM_SECURITY_POLICY.formal)
	};
}

export async function getExamSecurityConfig(prisma) {
	try {
		const row = await prisma.systemSetting.findUnique({ where: { key: EXAM_SECURITY_SETTING_KEY } });
		return mergeExamSecurityConfig(row?.value);
	} catch {
		return mergeExamSecurityConfig(null);
	}
}

export function classifyExamPolicyCategory({ attempt, exam, parentMock }) {
	if (parentMock) return 'mock';
	if (!exam) return 'formal';
	if (exam.type === 'PRACTICE') return 'practice';
	if (exam.createdById && attempt?.userId && exam.createdById === attempt.userId) return 'practice';
	return 'formal';
}

export async function resolveExamPolicyForAttempt(prisma, attempt) {
	if (!attempt) {
		const config = mergeExamSecurityConfig(null);
		return { category: 'formal', policy: config.formal, config };
	}
	let exam = attempt.exam || null;
	if (!exam && attempt.examId) {
		exam = await prisma.exam.findUnique({
			where: { id: attempt.examId },
			select: { id: true, type: true, createdById: true, timeLimitMinutes: true, name: true, level: true }
		}).catch(() => null);
	}
	const mockAsS1 = await prisma.mockExam.findFirst({
		where: { session1ExamId: attempt.examId, ...(attempt.userId ? { userId: attempt.userId } : {}) }
	}).catch(() => null);
	const parentMock = mockAsS1 || await prisma.mockExam.findFirst({
		where: { session2ExamId: attempt.examId, ...(attempt.userId ? { userId: attempt.userId } : {}) }
	}).catch(() => null);
	const category = classifyExamPolicyCategory({ attempt, exam, parentMock });
	const config = await getExamSecurityConfig(prisma);
	return { category, policy: config[category], config, exam, parentMock };
}

export async function getExamPolicyByCategory(prisma, category) {
	const config = await getExamSecurityConfig(prisma);
	const resolved = ['practice', 'mock', 'formal'].includes(category) ? category : 'formal';
	return { category: resolved, policy: config[resolved], config };
}
