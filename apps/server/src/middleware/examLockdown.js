import { hasActiveSecureExamAttempt } from '../lib/examIntegrity.js';

/**
 * Server-side enforcement for secure examination attempts. Hiding navigation in
 * the browser is not sufficient; protected learning resources must also reject
 * requests while a candidate has an active secure attempt or approved break.
 */
export function blockDuringActiveSecureExam(prisma) {
	return async (req, res, next) => {
		if (!req.user?.id || req.user.role === 'ADMIN') return next();
		try {
			const active = await hasActiveSecureExamAttempt(prisma, req.user.id);
			if (active) {
				return res.status(423).json({
					error: 'This resource is unavailable during an active secure examination.',
					code: 'EXAM_LOCKDOWN'
				});
			}
			return next();
		} catch {
			// Do not take down learning access if the lockdown check itself errors.
			return next();
		}
	};
}

export function ensureStudyAccessAllowed(prisma) {
	return async (req, res, next) => {
		if (!req.user?.id || req.user.role === 'ADMIN') return next();
		try {
			const active = await hasActiveSecureExamAttempt(prisma, req.user.id);
			if (active) {
				return res.status(423).json({
					error: 'This action is unavailable during an active secure examination.',
					code: 'EXAM_LOCKDOWN'
				});
			}
			return next();
		} catch {
			return next();
		}
	};
}
