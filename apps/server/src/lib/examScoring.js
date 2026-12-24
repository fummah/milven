/**
 * Shared examination scoring helpers used by both route handlers and the
 * lifecycle/reconciliation services. Keeping these in one module avoids
 * circular imports and guarantees expired, force-submitted and manual
 * submissions use the same marking rules.
 */

export async function computeAttemptScorePercent(prisma, attemptId) {
	const attempt = await prisma.examAttempt.findUnique({
		where: { id: attemptId },
		include: { answers: { include: { question: { select: { marks: true, type: true } } } } }
	});
	if (!attempt || !attempt.answers?.length) return 0;
	let totalPossible = 0;
	let earned = 0;
	for (const answer of attempt.answers) {
		if (answer.excludedFromMarking) continue;
		const question = answer.question;
		const marks = question?.marks ?? 1;
		totalPossible += marks;
		if (question?.type === 'CONSTRUCTED_RESPONSE') {
			earned += answer.marksAwarded ?? 0;
		} else {
			earned += answer.isCorrect === true ? marks : 0;
		}
	}
	if (totalPossible <= 0) return 0;
	return Math.min(100, Math.round((earned / totalPossible) * 1000) / 10);
}

export async function applyL3MarkingExclusions(prisma, attemptId) {
	const attempt = await prisma.examAttempt.findUnique({
		where: { id: attemptId },
		include: { exam: { select: { excludedQuestionIds: true } } }
	});
	if (!attempt?.exam?.excludedQuestionIds) return;
	try {
		const excludedIds = JSON.parse(attempt.exam.excludedQuestionIds);
		if (!Array.isArray(excludedIds) || excludedIds.length === 0) return;
		await prisma.examAnswer.updateMany({
			where: { attemptId, questionId: { in: excludedIds } },
			data: { excludedFromMarking: true }
		});
	} catch {
		// Invalid legacy metadata must not break submission/finalisation.
	}
}
