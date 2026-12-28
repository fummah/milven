import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';
import { requireRole } from '../middleware/requireRole.js';
import { blockDuringActiveSecureExam } from '../middleware/examLockdown.js';
import { LATEX_SYSTEM_RULES } from '../lib/openai.js';
import { getAIApiKey, getActiveProvider, getActiveModel, getDefaultModel, chatCompletion } from '../lib/aiProvider.js';
import {
	classifyExamPolicyCategory,
	getExamPolicyByCategory,
	getExamSecurityConfig
} from '../lib/examSecurityPolicy.js';
import {
	determineIntegrityAction,
	isTechnicalEvent,
	sanitizeSecureAttemptForStudent,
	summarizeIntegrity
} from '../lib/examIntegrity.js';
import { buildVolumePerformance } from '../lib/academicPerformance.js';
import {
	ATTEMPT_STATUS,
	MOCK_STATUS,
	SUBMISSION_REASON,
	activeConflictResponse,
	attemptDeadlineDate,
	cancelMockAssignment,
	closeOrCancelMasterSchedule,
	completeMockSession,
	findActiveExamConflict,
	findMockContextForExam,
	forceSubmitMockAssignment,
	isTerminalAttemptStatus,
	isTerminalMockStatus,
	masterLifecycleStatus,
	masterStatusLabel,
	reconcileMockState,
	serializeMockLifecycle,
	startExamAttempt,
	startMockSession,
	sweepExamLifecycle,
	sweepUserExamLifecycle,
	submitAttempt,
	finalizeExpiredAttempt as finalizeExpiredAttemptService,
	withUserExamLock
} from '../lib/examLifecycle.js';

export function examsRouter(prisma) {
	const router = Router();

	const asyncRoute = (handler, fallbackMessage = 'Failed to process examination request') => async (req, res, next) => {
		try {
			return await handler(req, res, next);
		} catch (error) {
			console.error(`[exams] ${fallbackMessage}:`, error);
			if (res.headersSent) return next(error);
			const status = Number(error?.status || error?.statusCode) || 500;
			return res.status(status).json({
				error: fallbackMessage,
				code: error?.code && !String(error.code).startsWith('P') ? error.code : 'EXAM_REQUEST_FAILED'
			});
		}
	};

	const integrityLimiter = rateLimit({
		windowMs: 60 * 1000,
		max: Number(process.env.EXAM_INTEGRITY_RATE_LIMIT_MAX ?? 180),
		standardHeaders: true,
		legacyHeaders: false,
		keyGenerator: req => (req.user?.id ? `exam-integrity:${req.user.id}` : `exam-integrity-ip:${req.ip}`)
	});

	async function finalizeExpiredAttempt(attempt) {
		return finalizeExpiredAttemptService(prisma, attempt);
	}

	async function expireMockBreakIfNeeded(mockExam) {
		if (!mockExam?.id) return mockExam;
		if (mockExam.status !== 'BREAK' && !isTerminalMockStatus(mockExam.status)) {
			const updated = await reconcileMockState(prisma, mockExam.id).catch(() => null);
			return updated ? { ...mockExam, ...updated } : mockExam;
		}
		if (mockExam.status !== 'BREAK') return mockExam;
		const updated = await reconcileMockState(prisma, mockExam.id).catch(() => null);
		return updated ? { ...mockExam, ...updated } : mockExam;
	}

	async function safestUserSweep(userId) {
		if (!userId) return null;
		return sweepUserExamLifecycle(prisma, userId).catch(() => null);
	}

	async function buildIntegrityPayload(attempt, exam, parentMock, { includeEvents = false } = {}) {
		const category = classifyExamPolicyCategory({ attempt, exam, parentMock });
		const config = await getExamSecurityConfig(prisma);
		const policy = config[category];
		const events = await prisma.examIntegrityEvent.findMany({
			where: { attemptId: attempt.id },
			orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }]
		}).catch(() => []);
		const summary = summarizeIntegrity(attempt, events, policy);
		return {
			category,
			policy,
			integrity: {
				...summary,
				events: includeEvents ? summary.events : undefined
			},
			events
		};
	}

	async function recordIntegrityEvents({ attempt, exam, parentMock, events, policy, session }) {
		const existing = await prisma.examIntegrityEvent.findMany({
			where: { attemptId: attempt.id, clientEventId: { in: events.map(event => event.clientEventId).filter(Boolean) } },
			select: { clientEventId: true }
		}).catch(() => []);
		const seenIds = new Set(existing.map(row => row.clientEventId));
		let attemptState = attempt;
		const created = [];
		let lastAction = null;
		const effectivePolicy = policy || (await getExamPolicyByCategory(prisma, classifyExamPolicyCategory({ attempt, exam, parentMock }))).policy;
		const maxWarnings = Math.max(1, Number(effectivePolicy?.maxWarnings) || 3);

		for (const rawEvent of events) {
			if (rawEvent.clientEventId && seenIds.has(rawEvent.clientEventId)) continue;
			if (rawEvent.clientEventId) seenIds.add(rawEvent.clientEventId);
			const previousAttemptState = attemptState;
			const technical = isTechnicalEvent(rawEvent.eventType, rawEvent.classification);
			let warningNumber = null;
			let actionTaken = 'LOGGED';
			let reviewStatus = 'NOT_REQUIRED';

			if (!technical) {
				warningNumber = (Number(attemptState.integrityWarningCount) || 0) + 1;
				actionTaken = determineIntegrityAction({ warningNumber, policy: effectivePolicy });
				reviewStatus = ['FLAG_FOR_REVIEW', 'AUTO_SUBMIT', 'TERMINATION'].includes(actionTaken) ? 'PENDING_REVIEW' : 'NOT_REQUIRED';
				attemptState = {
					...attemptState,
					integrityWarningCount: warningNumber,
					integrityStatus: ['AUTO_SUBMIT', 'TERMINATION'].includes(actionTaken)
						? (actionTaken === 'TERMINATION' ? 'TERMINATED' : 'FLAGGED')
						: (['FLAG_FOR_REVIEW'].includes(actionTaken) || attemptState.integrityStatus === 'FLAGGED'
							? 'FLAGGED'
							: (attemptState.integrityStatus === 'REVIEWED' ? 'REVIEWED' : 'WARNING_ISSUED')),
					integrityFlagged: Boolean(attemptState.integrityFlagged || ['FLAG_FOR_REVIEW', 'AUTO_SUBMIT', 'TERMINATION'].includes(actionTaken))
				};
			}

			const eventData = {
				attemptId: attempt.id,
				userId: attempt.userId,
				session: rawEvent.session ?? session ?? null,
				eventType: rawEvent.eventType,
				classification: rawEvent.classification,
				occurredAt: rawEvent.occurredAt ? new Date(rawEvent.occurredAt) : new Date(),
				durationSec: rawEvent.durationSec ?? null,
				warningNumber,
				actionTaken,
				reviewStatus,
				clientEventId: rawEvent.clientEventId || null,
				metadata: rawEvent.metadata ?? null
			};
			try {
				const saved = await prisma.examIntegrityEvent.create({ data: eventData });
				created.push(saved);
			} catch (error) {
				if (error?.code === 'P2002') {
					attemptState = previousAttemptState;
					continue;
				}
				throw error;
			}
			if (!technical) lastAction = actionTaken;
		}

		if (created.some(event => event.warningNumber != null)) {
			attemptState = await prisma.examAttempt.update({
				where: { id: attempt.id },
				data: {
					integrityWarningCount: attemptState.integrityWarningCount,
					integrityStatus: attemptState.integrityStatus,
					integrityFlagged: attemptState.integrityFlagged
				}
			});
		}

		if (lastAction === 'AUTO_SUBMIT' && attemptState.status === 'IN_PROGRESS') {
			await applyL3MarkingExclusions(attemptState.id);
			const scorePercent = await computeAttemptScorePercent(attemptState.id);
			attemptState = await prisma.examAttempt.update({
				where: { id: attemptState.id },
				data: {
					status: 'SUBMITTED',
					submissionReason: 'AUTO_SUBMIT',
					submittedAt: new Date(),
					scorePercent,
					integrityStatus: 'FLAGGED',
					integrityFlagged: true,
					secureMode: false,
					activeSessionId: null,
					activeSessionSeenAt: null
				}
			});
		} else if (lastAction === 'TERMINATION' && attemptState.status === 'IN_PROGRESS') {
			await applyL3MarkingExclusions(attemptState.id);
			const scorePercent = await computeAttemptScorePercent(attemptState.id);
			attemptState = await prisma.examAttempt.update({
				where: { id: attemptState.id },
				data: {
					status: 'TERMINATED',
					submissionReason: 'TERMINATED',
					submittedAt: new Date(),
					terminatedAt: new Date(),
					scorePercent,
					integrityStatus: 'TERMINATED',
					integrityFlagged: true,
					secureMode: false,
					activeSessionId: null,
					activeSessionSeenAt: null
				}
			});
		}

		const summary = summarizeIntegrity(attemptState, await prisma.examIntegrityEvent.findMany({
			where: { attemptId: attempt.id },
			orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }]
		}).catch(() => []), effectivePolicy);
		return { created, attempt: attemptState, action: lastAction, summary };
	}

	// Compute score from marks: totalPossible = sum(question.marks), earned = MCQ/Vignette (marks if correct) + Constructed (marksAwarded ?? 0)
	async function computeAttemptScorePercent(attemptId) {
		const attempt = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: { answers: { include: { question: { select: { marks: true, type: true } } } } }
		});
		if (!attempt || !attempt.answers?.length) return 0;
		let totalPossible = 0;
		let earned = 0;
		for (const a of attempt.answers) {
			if (a.excludedFromMarking) continue; // Skip excluded questions (L3 secret exclusion)
			const q = a.question;
			const marks = q?.marks ?? 1;
			totalPossible += marks;
			if (q?.type === 'CONSTRUCTED_RESPONSE') {
				earned += a.marksAwarded ?? 0;
			} else {
				earned += (a.isCorrect === true) ? marks : 0;
			}
		}
		if (totalPossible <= 0) return 0;
		return Math.min(100, Math.round((earned / totalPossible) * 1000) / 10);
	}

	// Mark excluded answers for L3 mock exams (called after submission)
	async function applyL3MarkingExclusions(attemptId) {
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
		} catch { /* silent if parse fails */ }
	}

	function shuffleInPlace(arr) {
		for (let i = arr.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			const tmp = arr[i];
			arr[i] = arr[j];
			arr[j] = tmp;
		}
		return arr;
	}

	function stripHtml(input, maxLen = 1200) {
		const raw = typeof input === 'string' ? input : '';
		return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
	}

	function buildAiHelpPrompt({
		question,
		selectedOptionText,
		correctOptionText,
		textAnswer,
		mode,
		courseName,
		volumeName,
		topicName,
		moduleName,
		caseStudyText
	}) {
		const qType = question?.type === 'CONSTRUCTED_RESPONSE' ? 'constructed response' : 'multiple choice';
		const stem = stripHtml(question?.stem, 1600);
		const worked = stripHtml(question?.workedSolution, 700);
		const keyFormulas = stripHtml(question?.keyFormulas, 400);
		const los = stripHtml(question?.los, 250);
		const traceSection = stripHtml(question?.traceSection, 250);
		const cleanCaseStudy = stripHtml(caseStudyText, 1800);
		const optionsText = (question?.options || [])
			.map((opt, idx) => `${String.fromCharCode(65 + idx)}. ${stripHtml(opt?.text, 220)}${opt?.isCorrect ? ' (correct)' : ''}`)
			.join('\n');

		return [
			'You are a concise CFA study coach helping a student understand a question they got wrong or want help with.',
			'Give practical teaching help, not just the final answer.',
			'Adapt to the question type and use the vignette case study when present.',
			'If the student answer is wrong, explain why it is wrong in a respectful way.',
			'Keep the response structured and brief but useful.',
			'',
			`Request mode: ${mode || 'study_help'}`,
			`Question type: ${qType}`,
			courseName ? `Course: ${courseName}` : null,
			volumeName ? `Volume: ${volumeName}` : null,
			moduleName ? `Module: ${moduleName}` : null,
			topicName ? `Topic: ${topicName}` : null,
			question?.difficulty ? `Difficulty: ${question.difficulty}` : null,
			los ? `LOS: ${los}` : null,
			traceSection ? `Reference section: ${traceSection}` : null,
			cleanCaseStudy ? `Case study: ${cleanCaseStudy}` : null,
			`Question: ${stem}`,
			optionsText ? `Options:\n${optionsText}` : null,
			selectedOptionText ? `Student selected: ${stripHtml(selectedOptionText, 250)}` : null,
			correctOptionText ? `Correct answer: ${stripHtml(correctOptionText, 250)}` : null,
			textAnswer ? `Student written answer: ${stripHtml(textAnswer, 600)}` : null,
			keyFormulas ? `Key formulas: ${keyFormulas}` : null,
			worked ? `Worked solution excerpt: ${worked}` : null,
			'',
			'Respond in markdown with exactly these sections:',
			'1. **Core idea** - 1 short paragraph',
			'2. **Why this question works this way** - 2 to 4 bullets',
			'3. **How to solve or think about it** - 2 to 4 bullets',
			'4. **Common mistake to avoid** - 1 bullet',
			'5. **What to revise next** - 1 to 3 bullets tied to the course/topic/volume when possible',
			'',
			'Do not mention that you are an AI. Do not include a disclaimer. Keep it focused on learning.'
		].filter(Boolean).join('\n');
	}

	async function requireEnrollmentForCourseExam(userId, courseId) {
		if (!userId || !courseId) return false;
		const e = await prisma.enrollment.findFirst({ where: { userId: String(userId), courseId: String(courseId) }, select: { id: true } });
		return !!e;
	}

	// Dev-friendly subscription bypass
	const maybeRequireSubscription = (prisma) => (req, res, next) => {
		// If ALLOW_DEBUG=1 or the user is ADMIN, skip subscription requirement
		if ((process.env.ALLOW_DEBUG === '1') || (req.user && req.user.role === 'ADMIN')) {
			return next();
		}
		return requireActiveSubscription(prisma)(req, res, next);
	};

	// Custom exam builder: create quiz (topic) or course exam
	router.post('/custom', requireAuth(), maybeRequireSubscription(prisma), async (req, res) => {
    const isStudent = req.user.role !== 'ADMIN';
    const schema = z.object({
			name: z.string().min(3),
			level: z.enum(['LEVEL1', 'LEVEL2', 'LEVEL3', 'NONE']).optional(), // level may be derived server-side
			timeLimitMinutes: z.number().int().positive(),
			// topicIds not required for course exams
			topicIds: z.array(z.string()).optional(),
			questionCount: z.number().int().positive(),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
      difficulties: z.array(z.enum(['EASY', 'MEDIUM', 'HARD'])).optional(),
      examType: z.enum(['COURSE','QUIZ']).optional(),
      topicId: z.string().optional(),
      courseId: z.string().optional(),
      volumeId: z.string().optional(),
      moduleId: z.string().optional(),
      conceptIds: z.array(z.string()).optional(),
      questionType: z.enum(['ANY', 'MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']).optional(),
      startAt: z.coerce.date().optional().nullable(),
      endAt: z.coerce.date().optional().nullable()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const payload = parse.data;
    if (isStudent) {
      await safestUserSweep(req.user.id);
      const conflict = await findActiveExamConflict(prisma, req.user.id);
      if (conflict) return res.status(409).json(activeConflictResponse(conflict));
    }
    // For students, validate that endAt is after startAt
    if (isStudent && payload.startAt && payload.endAt) {
      if (new Date(payload.endAt) <= new Date(payload.startAt)) {
        return res.status(400).json({ error: 'End time must be after start time' });
      }
    }
    // Note: duplicate practice exam check is handled client-side via hasOpenCustomExam
    // Prioritize examType - if explicitly set, use it; otherwise infer from topicIds
    const isQuiz = payload.examType === 'QUIZ' || (payload.examType !== 'COURSE' && (!!payload.topicIds && payload.topicIds.length > 0) || (!!payload.topicId));
    // Derive level if not provided: for quiz from topic, for course from course
    let level = payload.level;
    try {
      const firstTopicId = payload.topicIds?.[0] || payload.topicId;
      if (!level && isQuiz && firstTopicId) {
        const t = await prisma.topic.findUnique({ where: { id: firstTopicId }, select: { level: true } });
        level = t?.level ?? 'LEVEL1';
      } else if (!level && payload.courseId) {
        const c = await prisma.course.findUnique({ where: { id: payload.courseId }, select: { level: true } });
        level = c?.level ?? 'LEVEL1';
      }
    } catch {}
    let selectedQuestionIds = [];
    if (isStudent) {
      const topicIdList = payload.topicIds || (payload.topicId ? [payload.topicId] : []);
      const difficulties = payload.difficulties || (payload.difficulty ? [payload.difficulty] : []);
      const questionType = payload.questionType === 'ANY' || !payload.questionType ? null : payload.questionType;
      
      // Build type filter: MCQ should include VIGNETTE_MCQ parents, CONSTRUCTED_RESPONSE should include bundles
      let typeFilter = {};
      if (questionType === 'MCQ') {
        typeFilter = { type: { in: ['MCQ', 'VIGNETTE_MCQ'] } };
      } else if (questionType === 'CONSTRUCTED_RESPONSE') {
        typeFilter = { type: 'CONSTRUCTED_RESPONSE' };
      } else if (questionType === 'VIGNETTE_MCQ') {
        typeFilter = { type: 'VIGNETTE_MCQ' };
      }
      
      const conceptIdList = Array.isArray(payload.conceptIds) ? payload.conceptIds.filter(Boolean) : [];
      const where = {
        AND: [
          payload.courseId ? { courseId: payload.courseId } : {},
          payload.volumeId ? { volumeId: payload.volumeId } : {},
          payload.moduleId ? { moduleId: payload.moduleId } : {},
          topicIdList.length > 0 ? { OR: [{ topicId: { in: topicIdList } }, { topics: { some: { id: { in: topicIdList } } } }] } : {},
          conceptIdList.length > 0 ? { concepts: { some: { id: { in: conceptIdList } } } } : {},
          difficulties.length > 0 ? { difficulty: { in: difficulties } } : {},
          level ? { level } : {},
          typeFilter
        ]
      };
      const pool = await prisma.question.findMany({
        where: { ...where, parentId: null },
        select: { id: true, children: { select: { id: true }, orderBy: [{ orderIndex: 'asc' }] } }
      });
      const logicalItems = pool.map((q) => {
        const childIds = (q.children || []).map((c) => c.id);
        if (childIds.length > 0) return { ids: childIds };
        return { ids: [q.id] };
      });
      const maxLogical = logicalItems.length;
      if (maxLogical < payload.questionCount) {
        return res.status(400).json({ error: `Not enough questions in pool. Requested ${payload.questionCount}, found ${maxLogical} (counting each vignette as one question).` });
      }
      shuffleInPlace(logicalItems);
      selectedQuestionIds = logicalItems.slice(0, payload.questionCount).flatMap((item) => item.ids);
    }
    const createdById = isStudent ? req.user.id : null;
		const exam = await prisma.$transaction(async (tx) => {
      const createdExam = await tx.exam.create({
        data: {
          name: payload.name,
          level: level ?? 'LEVEL1',
          timeLimitMinutes: payload.timeLimitMinutes,
          createdById: createdById,
          type: isQuiz ? 'QUIZ' : 'COURSE',
          topicId: isQuiz ? (payload.topicIds?.[0] ?? payload.topicId ?? null) : null,
          courseId: payload.courseId ?? null,
          active: isStudent ? true : false,
          startAt: payload.startAt ?? null,
          endAt: payload.endAt ?? null
        }
      });
      if (isStudent && selectedQuestionIds.length > 0) {
        await tx.examQuestion.createMany({
          data: selectedQuestionIds.map((questionId, idx) => ({
            examId: createdExam.id,
            questionId,
            order: idx + 1
          }))
        });
      }
      return createdExam;
    });
		return res.status(201).json({ exam });
	});

  // Student-friendly: list active exams (filtered); for COURSE exams only show during startAt–endAt window
  router.get('/public', requireAuth(), async (req, res) => {
    try {
      const courseId = req.query.courseId?.toString();
      const topicId = req.query.topicId?.toString();
      const type = req.query.type?.toString(); // 'COURSE' | 'QUIZ'
      const now = new Date();
      const isStudent = req.user.role !== 'ADMIN';
			// If requesting course exams for a course, require enrollment
			if (courseId && (!type || type === 'COURSE')) {
				const ok = await requireEnrollmentForCourseExam(req.user.id, courseId);
				if (!ok && req.user.role !== 'ADMIN') return res.json({ exams: [] });
			}
      // Build where clause with proper time window handling
      // Student-created exams: show regardless of time window
      // Admin-created exams: show all (active, pending, completed) - no time restrictions
      const where = {
        AND: [
          { active: true },
          courseId ? { courseId } : {},
          topicId ? { topicId } : {},
          type ? { type } : {},
          // For students: show public exams (createdById is null/admin) OR their own exams
          // For admins: show all active exams
          isStudent ? {
            OR: [
              { createdById: null }, // Admin-created public exams
              { createdById: req.user.id } // Student's own exams (show regardless of time)
            ]
          } : {}
          // Removed time window restrictions - show all active exams (pending, active, completed)
        ]
      };
      const exams = await prisma.exam.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, level: true, timeLimitMinutes: true, type: true, topicId: true, courseId: true, active: true, startAt: true, endAt: true, createdById: true }
      });
      return res.json({ exams });
    } catch (e) {
      return res.status(500).json({ error: 'Failed to list exams' });
    }
  });

	// Admin/Student: randomize questions for an existing exam from question pool
	router.post('/:examId/randomize', requireAuth(), async (req, res) => {
		const { examId } = req.params;
		// Check if user owns the exam (for students) or is admin
		if (req.user.role !== 'ADMIN') {
			const exam = await prisma.exam.findUnique({ where: { id: examId }, select: { createdById: true } });
			if (!exam || exam.createdById !== req.user.id) {
				return res.status(403).json({ error: 'Forbidden' });
			}
		}
		const schema = z.object({
			questionCount: z.number().int().positive(),
			difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
			difficulties: z.array(z.enum(['EASY', 'MEDIUM', 'HARD'])).optional(),
			courseId: z.string().optional(),
			volumeId: z.string().optional(),
			moduleId: z.string().optional(),
			topicId: z.string().optional(),
			topicIds: z.array(z.string()).optional(),
			replaceExisting: z.boolean().optional(),
			questionType: z.enum(['ANY', 'MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']).optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const payload = parse.data;
		const exam = await prisma.exam.findUnique({ where: { id: examId }, select: { id: true, level: true, courseId: true, topicId: true } });
		if (!exam) return res.status(404).json({ error: 'Exam not found' });

		const effectiveCourseId = payload.courseId ?? exam.courseId ?? undefined;
		const topicIdList = payload.topicIds || (payload.topicId ? [payload.topicId] : (exam.topicId ? [exam.topicId] : []));
		const difficulties = payload.difficulties || (payload.difficulty ? [payload.difficulty] : []);
		const questionType = payload.questionType === 'ANY' || !payload.questionType ? null : payload.questionType;
		
		// Build type filter: MCQ should include VIGNETTE_MCQ parents, CONSTRUCTED_RESPONSE should include bundles
		let typeFilter = {};
		if (questionType === 'MCQ') {
			typeFilter = { type: { in: ['MCQ', 'VIGNETTE_MCQ'] } };
		} else if (questionType === 'CONSTRUCTED_RESPONSE') {
			typeFilter = { type: 'CONSTRUCTED_RESPONSE' };
		} else if (questionType === 'VIGNETTE_MCQ') {
			typeFilter = { type: 'VIGNETTE_MCQ' };
		}
		
		const where = {
			AND: [
				effectiveCourseId ? { courseId: effectiveCourseId } : {},
				payload.volumeId ? { volumeId: payload.volumeId } : {},
				payload.moduleId ? { moduleId: payload.moduleId } : {},
				topicIdList.length > 0 ? { OR: [{ topicId: { in: topicIdList } }, { topics: { some: { id: { in: topicIdList } } } }] } : {},
				difficulties.length > 0 ? { difficulty: { in: difficulties } } : {},
				exam.level ? { level: exam.level } : {},
				typeFilter
			]
		};

		// Only pool top-level questions (parentId IS NULL)
		const pool = await prisma.question.findMany({
			where: { ...where, parentId: null },
			
			include: { children: { select: { id: true }, orderBy: [{ orderIndex: 'asc' }] } }
		});
		const logicalItems = pool.map(q => {
			const childIds = (q.children || []).map(c => c.id);
			if (childIds.length > 0) {
				return { kind: 'vignette', ids: childIds };
			}
			return { kind: 'single', ids: [q.id] };
		});
		const maxLogical = logicalItems.length;
		if (maxLogical < payload.questionCount) {
			return res.status(400).json({ error: `Not enough questions in pool. Requested ${payload.questionCount}, found ${maxLogical} (counting each vignette as one question).` });
		}
		shuffleInPlace(logicalItems);
		const selectedLogical = logicalItems.slice(0, payload.questionCount);
		const ids = selectedLogical.flatMap(item => item.ids);

		await prisma.$transaction(async (tx) => {
			if (payload.replaceExisting !== false) {
				await tx.examQuestion.deleteMany({ where: { examId } });
			}
			await tx.examQuestion.createMany({
				data: ids.map((qid, idx) => ({ examId, questionId: qid, order: idx + 1 }))
			});
		});

		return res.json({ ok: true, count: ids.length });
	});

	// Student: generate a practice exam from pool (materialized exam + randomized ExamQuestions)
	router.post('/practice', requireAuth(), maybeRequireSubscription(prisma), async (req, res) => {
		const schema = z.object({
			name: z.string().min(3).optional(),
			timeLimitMinutes: z.number().int().positive().optional(),
			questionCount: z.number().int().positive(),
			difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
			courseId: z.string().optional(),
			volumeId: z.string().optional(),
			moduleId: z.string().optional(),
			topicId: z.string().optional(),
			questionType: z.enum(['ANY', 'MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE']).optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const payload = parse.data;

		if (req.user.role !== 'ADMIN') {
			await safestUserSweep(req.user.id);
			const conflict = await findActiveExamConflict(prisma, req.user.id);
			if (conflict) return res.status(409).json(activeConflictResponse(conflict));
		}
		if (payload.courseId) {
			const ok = await requireEnrollmentForCourseExam(req.user.id, payload.courseId);
			if (!ok && req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Not enrolled in course' });
		}

		let level = req.user.level;
		if (payload.courseId) {
			const c = await prisma.course.findUnique({ where: { id: payload.courseId }, select: { level: true } });
			level = c?.level ?? level;
		} else if (payload.topicId) {
			const t = await prisma.topic.findUnique({ where: { id: payload.topicId }, select: { level: true } });
			level = t?.level ?? level;
		}

		const questionType = payload.questionType === 'ANY' || !payload.questionType ? null : payload.questionType;
		
		// Build type filter: MCQ should include VIGNETTE_MCQ parents, CONSTRUCTED_RESPONSE should include bundles
		let typeFilter = {};
		if (questionType === 'MCQ') {
			typeFilter = { type: { in: ['MCQ', 'VIGNETTE_MCQ'] } };
		} else if (questionType === 'CONSTRUCTED_RESPONSE') {
			typeFilter = { type: 'CONSTRUCTED_RESPONSE' };
		} else if (questionType === 'VIGNETTE_MCQ') {
			typeFilter = { type: 'VIGNETTE_MCQ' };
		}
		
		const where = {
			AND: [
				payload.courseId ? { courseId: payload.courseId } : {},
				payload.volumeId ? { volumeId: payload.volumeId } : {},
				payload.moduleId ? { moduleId: payload.moduleId } : {},
				payload.topicId ? { OR: [{ topicId: payload.topicId }, { topics: { some: { id: payload.topicId } } }] } : {},
				payload.difficulty ? { difficulty: payload.difficulty } : {},
				level ? { level } : {},
				typeFilter
			]
		};

		// Only pool top-level questions (parentId IS NULL)
		const pool = await prisma.question.findMany({
			where: { ...where, parentId: null },
			
			include: { children: { select: { id: true }, orderBy: [{ orderIndex: 'asc' }] } }
		});
		const logicalItems = pool.map(q => {
			const childIds = (q.children || []).map(c => c.id);
			if (childIds.length > 0) {
				return { kind: 'vignette', ids: childIds };
			}
			return { kind: 'single', ids: [q.id] };
		});
		const maxLogical = logicalItems.length;
		if (maxLogical < payload.questionCount) {
			return res.status(400).json({ error: `Not enough questions in pool. Requested ${payload.questionCount}, found ${maxLogical} (counting each vignette as one question).` });
		}
		shuffleInPlace(logicalItems);
		const selectedLogical = logicalItems.slice(0, payload.questionCount);
		const ids = selectedLogical.flatMap(item => item.ids);

		const exam = await prisma.exam.create({
			data: {
				name: payload.name ?? 'Practice Exam',
				level: level ?? 'LEVEL1',
				timeLimitMinutes: payload.timeLimitMinutes ?? 60,
				createdById: req.user.id,
				type: 'PRACTICE',
				courseId: payload.courseId ?? null,
				topicId: payload.topicId ?? null,
				active: true,
				startAt: null,
				endAt: null
			}
		});

		await prisma.examQuestion.createMany({
			data: ids.map((qid, idx) => ({ examId: exam.id, questionId: qid, order: idx + 1 }))
		});

		return res.status(201).json({ examId: exam.id });
	});

	// Get exam details
	router.get('/:examId', requireAuth(), async (req, res) => {
		const { examId } = req.params;
		const exam = await prisma.exam.findUnique({
			where: { id: examId },
			select: { id: true, name: true, level: true, timeLimitMinutes: true, createdAt: true, createdById: true, type: true, topicId: true, courseId: true, active: true, startAt: true, endAt: true }
		});
		if (!exam) return res.status(404).json({ error: 'Not found' });
		return res.json({ exam });
	});

  // List questions linked to an exam (admin: any exam; student: active exams only for taking quiz)
  router.get('/:examId/questions', requireAuth(), async (req, res) => {
    const { examId } = req.params;
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, active: true }
    });
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    if (req.user.role !== 'ADMIN' && !exam.active) return res.status(403).json({ error: 'Forbidden' });
    const links = await prisma.examQuestion.findMany({
      where: { examId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: { question: { include: { options: { orderBy: { position: 'asc' } }, parent: { select: { id: true, vignetteText: true, type: true } } } } }
    });
    const questions = links.map(l => ({ ...l.question, order: l.order }));
    return res.json({ questions });
  });

  // List attempts for an exam (admin only) – for grading constructed responses
  router.get('/:examId/attempts', requireAuth(), requireRole('ADMIN'), async (req, res) => {
    const { examId } = req.params;
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, name: true }
    });
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    const attempts = await prisma.examAttempt.findMany({
      where: { examId },
      orderBy: { submittedAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
        answers: {
          include: { question: { select: { topicId: true, topic: { select: { name: true } }, type: true, marks: true } } }
        }
      }
    });
    const list = attempts.map(a => {
      const byTopic = new Map();
      for (const ans of a.answers || []) {
        const topicName = ans.question?.topic?.name ?? 'Other';
        if (!byTopic.has(topicName)) byTopic.set(topicName, { correct: 0, total: 0 });
        const agg = byTopic.get(topicName);
        agg.total += 1;
        if (ans.question?.type === 'CONSTRUCTED_RESPONSE') {
          const maxM = ans.question?.marks ?? 1;
          if (ans.marksAwarded != null && ans.marksAwarded >= maxM) agg.correct += 1;
        } else if (ans.isCorrect === true) agg.correct += 1;
      }
      const areasToImprove = Array.from(byTopic.entries())
        .map(([topic, v]) => ({ topic, correct: v.correct, total: v.total, percent: v.total ? Math.round((v.correct / v.total) * 100) : 0 }))
        .filter(({ percent }) => percent < 70)
        .sort((x, y) => x.percent - y.percent)
        .map(({ topic }) => topic);
      return {
        id: a.id,
        userId: a.userId,
        user: a.user ? { id: a.user.id, email: a.user.email, name: [a.user.firstName, a.user.lastName].filter(Boolean).join(' ') || a.user.email } : null,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        status: a.status,
        scorePercent: a.scorePercent,
        secureMode: a.secureMode,
        integrityStatus: a.integrityStatus,
        integrityWarningCount: a.integrityWarningCount,
        integrityFlagged: a.integrityFlagged,
        areasToImprove
      };
    });
    return res.json({ attempts: list });
  });

  // Link an existing question to exam
  router.post('/:examId/questions', requireAuth(), async (req, res) => {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
    const { examId } = req.params;
    const schema = z.object({ questionId: z.string(), order: z.number().int().optional() });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const last = await prisma.examQuestion.findFirst({ where: { examId }, orderBy: { order: 'desc' }, select: { order: true } });
    const link = await prisma.examQuestion.create({
      data: { examId, questionId: parse.data.questionId, order: parse.data.order ?? ((last?.order ?? 0) + 1) }
    });
    return res.status(201).json({ link });
  });

  // Unlink a question from exam
  router.delete('/:examId/questions/:questionId', requireAuth(), async (req, res) => {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
    const { examId, questionId } = req.params;
    await prisma.examQuestion.delete({ where: { examId_questionId: { examId, questionId } } });
    return res.json({ ok: true });
  });
  // List exams (admin)
  router.get('/', requireAuth(), async (req, res) => {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
    const courseId = req.query.courseId?.toString();
    const topicId = req.query.topicId?.toString();
    const type = req.query.type?.toString();
    const where = {
      AND: [
        courseId ? { courseId } : {},
        topicId ? { topicId } : {},
        type ? { type } : {}
      ]
    };
    const exams = await prisma.exam.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            examQuestions: true,
            attempts: true
          }
        },
        createdBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true
          }
        }
      }
    });
    // Map exams with stats
    const examsWithStats = exams.map(exam => ({
      id: exam.id,
      name: exam.name,
      level: exam.level,
      timeLimitMinutes: exam.timeLimitMinutes,
      createdAt: exam.createdAt,
      type: exam.type,
      topicId: exam.topicId,
      courseId: exam.courseId,
      active: exam.active,
      startAt: exam.startAt,
      endAt: exam.endAt,
      createdById: exam.createdById,
      questionCount: exam._count.examQuestions || 0,
      attemptCount: exam._count.attempts || 0,
      createdBy: exam.createdBy ? {
        id: exam.createdBy.id,
        name: [exam.createdBy.firstName, exam.createdBy.lastName].filter(Boolean).join(' ') || exam.createdBy.email || 'Unknown',
        email: exam.createdBy.email
      } : null
    }));
    return res.json({ exams: examsWithStats });
  });

  // Update exam (admin or owner of student-created practice exam)
  router.put('/:examId', requireAuth(), async (req, res) => {
    const { examId } = req.params;
    const schema = z.object({
      name: z.string().min(1).optional(),
      timeLimitMinutes: z.number().int().positive().optional(),
      active: z.boolean().optional(),
      startAt: z.coerce.date().optional().nullable(),
      endAt: z.coerce.date().optional().nullable()
    });
    const parse = schema.safeParse(req.body);
    if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
    const existing = await prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        createdById: true,
        type: true,
        timeLimitMinutes: true
      }
    });
    if (!existing) return res.status(404).json({ error: 'Exam not found' });
    const isAdmin = req.user.role === 'ADMIN';
    const isOwnedPracticeExam = existing.createdById === req.user.id;
    if (!isAdmin && !isOwnedPracticeExam) return res.status(403).json({ error: 'Forbidden' });
    if (!isAdmin) {
      const nonScheduleFields = Object.keys(parse.data).filter((key) => !['startAt', 'endAt'].includes(key));
      if (nonScheduleFields.length > 0) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    const data = { ...parse.data };
    if (Object.prototype.hasOwnProperty.call(parse.data, 'startAt')) data.startAt = parse.data.startAt ?? null;
    if (Object.prototype.hasOwnProperty.call(parse.data, 'endAt')) data.endAt = parse.data.endAt ?? null;
    const updated = await prisma.exam.update({
      where: { id: examId },
      data,
      select: { id: true, name: true, level: true, timeLimitMinutes: true, createdAt: true, active: true, type: true, startAt: true, endAt: true }
    });
    return res.json({ exam: updated });
  });

  // Delete exam (admin)
  router.delete('/:examId', requireAuth(), async (req, res) => {
    const { examId } = req.params;
    // Check if user is admin OR if they created this exam (for students)
    if (req.user.role !== 'ADMIN') {
      const exam = await prisma.exam.findUnique({ where: { id: examId }, select: { createdById: true } });
      if (!exam || exam.createdById !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    // Cascade delete all related entities in correct order
    try {
      await prisma.$transaction(async (tx) => {
        // 1. Delete all answers for all attempts of this exam
        const attempts = await tx.examAttempt.findMany({ where: { examId }, select: { id: true } });
        const attemptIds = attempts.map(a => a.id);
        if (attemptIds.length > 0) {
          await tx.examAnswer.deleteMany({ where: { attemptId: { in: attemptIds } } });
        }
        // 2. Delete all attempts
        await tx.examAttempt.deleteMany({ where: { examId } });
        // 3. Delete exam-question links
        await tx.examQuestion.deleteMany({ where: { examId } });
        // 4. Nullify mock exam references
        await tx.mockExam.updateMany({ where: { session1ExamId: examId }, data: { session1ExamId: null } });
        await tx.mockExam.updateMany({ where: { session2ExamId: examId }, data: { session2ExamId: null } });
        // 5. Delete the exam itself
        await tx.exam.delete({ where: { id: examId } });
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[exam-delete] Failed:', err.message);
      return res.status(500).json({ error: 'Failed to delete exam. ' + (err.message || '') });
    }
  });
	// Create a simple exam (admin)
	router.post(
		'/',
		requireAuth(),
		async (req, res) => {
			if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
			const schema = z.object({
				name: z.string().min(3),
				level: z.enum(['LEVEL1', 'LEVEL2', 'LEVEL3']),
				timeLimitMinutes: z.number().int().positive()
			});
			const parse = schema.safeParse(req.body);
			if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
			const exam = await prisma.exam.create({
				data: { ...parse.data, createdById: req.user.id }
			});
			return res.status(201).json({ exam });
		}
	);

	// Start an attempt (timed); for COURSE exams enforce startAt/endAt window; create answer placeholders for each exam question
	router.post('/:examId/attempts', requireAuth(), maybeRequireSubscription(prisma), async (req, res) => {
		const { examId } = req.params;
		const exam = await prisma.exam.findUnique({ where: { id: examId }, select: { id: true, active: true, timeLimitMinutes: true, startAt: true, endAt: true, type: true, courseId: true, createdById: true } });
		if (!exam) return res.status(404).json({ error: 'Exam not found' });
		if (!exam.active) return res.status(403).json({ error: 'Exam is not active' });
		if (exam.type === 'COURSE' && exam.courseId && req.user.role !== 'ADMIN') {
			const ok = await requireEnrollmentForCourseExam(req.user.id, exam.courseId);
			if (!ok) return res.status(403).json({ error: 'Not enrolled in course' });
		}
		const result = await startExamAttempt(prisma, {
			examId,
			userId: req.user.id,
			allowStudentReschedule: true
		});
		if (result.notFound) return res.status(404).json({ error: 'Exam not found' });
		if (result.conflict) return res.status(409).json(activeConflictResponse(result.conflict));
		if (result.error) return res.status(result.status || 400).json({ error: result.error, code: result.code });
		return res.status(result.resumed ? 200 : 201).json({ attempt: result.attempt, resumed: Boolean(result.resumed) });
	});

	// Save/flag answer (autosave support)
	router.post('/attempts/:attemptId/answers', requireAuth(), async (req, res) => {
		const { attemptId } = req.params;
		const schema = z.object({
			questionId: z.string(),
			selectedOptionId: z.string().optional(),
			textAnswer: z.string().optional(),
			flagged: z.boolean().optional(),
			timeSpentSec: z.number().int().nonnegative().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const attempt = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: { exam: true }
		});
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		if (attempt.status !== 'IN_PROGRESS') {
			return res.status(409).json({ error: 'This examination attempt is no longer active.', code: 'ATTEMPT_NOT_ACTIVE' });
		}
		const activeAttempt = await finalizeExpiredAttempt(attempt);
		if (activeAttempt.status !== 'IN_PROGRESS') {
			return res.status(409).json({ error: 'Examination time has expired. Answers can no longer be saved.', code: 'ATTEMPT_EXPIRED' });
		}
		let isCorrect = null;
		if (parse.data.selectedOptionId) {
			const opt = await prisma.mcqOption.findUnique({ where: { id: parse.data.selectedOptionId } });
			isCorrect = opt ? opt.isCorrect : null;
		}
		const answer = await prisma.examAnswer.upsert({
			where: {
				attemptId_questionId: { attemptId, questionId: parse.data.questionId }
			},
			update: {
				selectedOptionId: parse.data.selectedOptionId ?? undefined,
				textAnswer: parse.data.textAnswer ?? undefined,
				flagged: parse.data.flagged ?? undefined,
				isCorrect: isCorrect ?? undefined,
				timeSpentSec: parse.data.timeSpentSec ?? undefined
			},
			create: {
				attemptId,
				questionId: parse.data.questionId,
				selectedOptionId: parse.data.selectedOptionId,
				textAnswer: parse.data.textAnswer,
				flagged: parse.data.flagged ?? false,
				isCorrect: isCorrect,
				timeSpentSec: parse.data.timeSpentSec ?? 0
			}
		});
		if (attempt.secureMode) {
			const { isCorrect: _hiddenCorrect, ...safeAnswer } = answer;
			return res.json({ answer: safeAnswer });
		}
		return res.json({ answer });
	});

	// Admin: set marks awarded for a constructed-response answer and recalc attempt score
	router.put('/attempts/:attemptId/answers/:answerId', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const { attemptId, answerId } = req.params;
		const schema = z.object({
			marksAwarded: z.number().int().min(0)
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });
		const answer = await prisma.examAnswer.findFirst({
			where: { id: answerId, attemptId },
			include: { question: { select: { type: true, marks: true } } }
		});
		if (!answer) return res.status(404).json({ error: 'Answer not found' });
		if (answer.question?.type !== 'CONSTRUCTED_RESPONSE') {
			return res.status(400).json({ error: 'Only constructed response answers can be awarded points' });
		}
		const maxMarks = answer.question?.marks ?? 1;
		const marksAwarded = Math.min(parse.data.marksAwarded, maxMarks);
		await prisma.examAnswer.update({
			where: { id: answerId },
			data: { marksAwarded }
		});
		const scorePercent = await computeAttemptScorePercent(attemptId);
		await prisma.examAttempt.update({
			where: { id: attemptId },
			data: { scorePercent }
		});
		const updated = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: {
				exam: true,
				user: { select: { id: true, email: true, firstName: true, lastName: true } },
				answers: { include: { question: { include: { options: { orderBy: { position: 'asc' } }, topic: true, parent: { select: { id: true, vignetteText: true, type: true } } } }, selectedOption: true } }
			}
		});
		let courseName = null;
		if (updated?.exam?.courseId) {
			const course = await prisma.course.findUnique({
				where: { id: updated.exam.courseId },
				select: { name: true }
			});
			courseName = course?.name ?? null;
		}
		const links = await prisma.examQuestion.findMany({
			where: { examId: updated?.examId },
			orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
			select: { questionId: true }
		});
		const orderMap = new Map(links.map((l, i) => [l.questionId, i]));
		const sortedAnswers = [...(updated?.answers || [])].sort(
			(x, y) => (orderMap.get(x.questionId) ?? 999) - (orderMap.get(y.questionId) ?? 999)
		);
		const userWithName = updated?.user ? {
			...updated.user,
			name: [updated.user.firstName, updated.user.lastName].filter(Boolean).join(' ').trim() || updated.user.email || updated.user.id
		} : null;
		return res.json({
			answer: { id: answerId, marksAwarded },
			attempt: updated ? { ...updated, user: userWithName, answers: sortedAnswers, courseName } : null
		});
	});

	// Submit attempt (compute score from marks; constructed use marksAwarded when set); if COURSE exam, mark enrollment as COMPLETED
	router.post('/attempts/:attemptId/submit', requireAuth(), async (req, res) => {
		const { attemptId } = req.params;
		const existing = await prisma.examAttempt.findUnique({ where: { id: attemptId }, select: { id: true, userId: true, status: true } });
		if (!existing || existing.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		if (isTerminalAttemptStatus(existing.status)) {
			const attempt = await prisma.examAttempt.findUnique({ where: { id: attemptId } });
			return res.json({ attempt, alreadyFinalized: true });
		}
		const result = await submitAttempt(prisma, attemptId, req.user.id);
		if (result.notFound) return res.status(404).json({ error: 'Attempt not found' });
		// NOTE: Auto-completion removed. Only admins can mark a course as completed via PUT /users/:id/enrollments/:courseId
		return res.json({ attempt: result.attempt, expired: Boolean(result.expired) });
	});

	// Set marking preference for an attempt (SELF or ADMIN)
	router.post('/attempts/:attemptId/marking-preference', requireAuth(), asyncRoute(async (req, res) => {
		const schema = z.object({ preference: z.enum(['SELF', 'ADMIN']) });
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: 'Invalid preference' });

		const attempt = await prisma.examAttempt.findUnique({ where: { id: req.params.attemptId } });
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		if (attempt.status === 'IN_PROGRESS') return res.status(400).json({ error: 'Attempt must be submitted first' });

		const updated = await prisma.examAttempt.update({
			where: { id: req.params.attemptId },
			data: { markingPreference: parse.data.preference }
		});

		// Also set marking preference for sibling mock exam session attempt
		const mockContext = await findMockContextForExam(prisma, attempt.examId, attempt.userId);
		const parentMock = mockContext?.mock || null;
		if (parentMock) {
			const siblingExamId = mockContext.session === 1 ? parentMock.session2ExamId : parentMock.session1ExamId;
			if (siblingExamId) {
				const sibAttempt = await prisma.examAttempt.findFirst({
					where: { examId: siblingExamId, userId: attempt.userId, status: { in: ['SUBMITTED', 'EXPIRED'] } },
					orderBy: { submittedAt: 'desc' }
				});
				if (sibAttempt) {
					await prisma.examAttempt.update({
						where: { id: sibAttempt.id },
						data: { markingPreference: parse.data.preference }
					});
				}
			}
		}

		return res.json({ attempt: updated });
	}, 'Failed to update marking preference'));

	// Student self-grade: award marks for constructed response answers
	router.post('/attempts/:attemptId/self-grade', requireAuth(), async (req, res) => {
		const schema = z.object({
			grades: z.array(z.object({
				answerId: z.string(),
				marksAwarded: z.number().int().min(0)
			}))
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: 'Invalid grades' });

		const attempt = await prisma.examAttempt.findUnique({
			where: { id: req.params.attemptId },
			include: { answers: { include: { question: { select: { type: true, marks: true } } } } }
		});
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		if (attempt.markingPreference !== 'SELF') return res.status(400).json({ error: 'This attempt is not set for self-marking' });

		// Apply grades
		for (const { answerId, marksAwarded } of parse.data.grades) {
			const answer = attempt.answers.find(a => a.id === answerId);
			if (!answer) continue;
			if (answer.question?.type !== 'CONSTRUCTED_RESPONSE') continue;
			const maxMarks = answer.question?.marks || 10;
			await prisma.examAnswer.update({
				where: { id: answerId },
				data: { marksAwarded: Math.min(marksAwarded, maxMarks) }
			});
		}

		// Recompute score
		const scorePercent = await computeAttemptScorePercent(req.params.attemptId);
		const updated = await prisma.examAttempt.update({
			where: { id: req.params.attemptId },
			data: { scorePercent }
		});
		return res.json({ attempt: updated });
	});

	// List attempts pending marking (admin): submitted attempts with ≥1 constructed answer where marksAwarded is null
	// Only show attempts where student chose admin marking (or legacy null preference)
	router.get('/attempts/pending-marking', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const attempts = await prisma.examAttempt.findMany({
			where: {
				status: 'SUBMITTED',
				OR: [{ markingPreference: 'ADMIN' }, { markingPreference: null }],
				answers: {
					some: {
						question: { type: 'CONSTRUCTED_RESPONSE' },
						marksAwarded: null
					}
				}
			},
			orderBy: { submittedAt: 'desc' },
			include: {
				exam: { select: { id: true, name: true } },
				user: { select: { id: true, email: true, firstName: true, lastName: true } },
				answers: {
					where: { question: { type: 'CONSTRUCTED_RESPONSE' } },
					select: { id: true, marksAwarded: true }
				}
			}
		});
		const list = attempts.map((a) => {
			const pendingCount = (a.answers || []).filter((ans) => ans.marksAwarded == null).length;
			return {
				id: a.id,
				examId: a.examId,
				examName: a.exam?.name,
				userId: a.userId,
				user: a.user ? { id: a.user.id, email: a.user.email, name: [a.user.firstName, a.user.lastName].filter(Boolean).join(' ') || a.user.email } : null,
				submittedAt: a.submittedAt,
				pendingCount
			};
		});
		return res.json({ attempts: list });
	});

	// List attempts with completed marking (admin): submitted, have constructed responses, all constructed have marksAwarded set
	router.get('/attempts/completed-marking', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const attempts = await prisma.examAttempt.findMany({
			where: {
				status: 'SUBMITTED',
				answers: {
					some: { question: { type: 'CONSTRUCTED_RESPONSE' } }
				}
			},
			orderBy: { submittedAt: 'desc' },
			include: {
				exam: { select: { id: true, name: true } },
				user: { select: { id: true, email: true, firstName: true, lastName: true } },
				answers: {
					where: { question: { type: 'CONSTRUCTED_RESPONSE' } },
					select: { id: true, marksAwarded: true }
				}
			}
		});
		const list = attempts.filter((a) => {
			const constructed = a.answers || [];
			return constructed.length > 0 && constructed.every((ans) => ans.marksAwarded != null);
		}).map((a) => ({
			id: a.id,
			examId: a.examId,
			examName: a.exam?.name,
			userId: a.userId,
			user: a.user ? { id: a.user.id, email: a.user.email, name: [a.user.firstName, a.user.lastName].filter(Boolean).join(' ') || a.user.email } : null,
			submittedAt: a.submittedAt,
			scorePercent: a.scorePercent
		}));
		return res.json({ attempts: list });
	});

	// List my attempts
	router.get('/attempts/me', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		await safestUserSweep(req.user.id);
		const attempts = await prisma.examAttempt.findMany({
			where: { userId: req.user.id },
			orderBy: { startedAt: 'desc' },
			select: { id: true, examId: true, status: true, startedAt: true, submittedAt: true, scorePercent: true }
		});
		return res.json({ attempts });
	});

	// Attempt details (include course name for exam platform header)
	router.get('/attempts/:attemptId', requireAuth(), asyncRoute(async (req, res) => {
		const { attemptId } = req.params;
		let attempt = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: {
				exam: true,
				user: { select: { id: true, email: true, firstName: true, lastName: true } },
				answers: {
					include: {
						question: {
							include: { options: { orderBy: { position: 'asc' } }, topic: true, parent: { select: { id: true, vignetteText: true, type: true } } }
						},
						selectedOption: true
					}
				}
			}
		});
		const isOwner = attempt?.userId === req.user.id;
		const isAdmin = req.user.role === 'ADMIN';
		if (!attempt || (!isOwner && !isAdmin)) return res.status(404).json({ error: 'Attempt not found' });
		if (attempt.status === 'IN_PROGRESS') {
			const finalized = await finalizeExpiredAttempt(attempt);
			if (finalized && finalized.status !== attempt.status) {
				attempt = { ...attempt, ...finalized, answers: attempt.answers, exam: attempt.exam, user: attempt.user };
			}
		}
		let courseName = null;
		if (attempt.exam?.courseId) {
			const course = await prisma.course.findUnique({
				where: { id: attempt.exam.courseId },
				select: { name: true }
			});
			courseName = course?.name ?? null;
		}
		// Order answers by exam question order so client sees questions in the right sequence
		const links = await prisma.examQuestion.findMany({
			where: { examId: attempt.examId },
			orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
			select: { questionId: true }
		});
		const orderMap = new Map(links.map((l, i) => [l.questionId, i]));
		const sortedAnswers = [...(attempt.answers || [])].sort(
			(x, y) => (orderMap.get(x.questionId) ?? 999) - (orderMap.get(y.questionId) ?? 999)
		);
		const userWithName = attempt.user ? {
			...attempt.user,
			name: [attempt.user.firstName, attempt.user.lastName].filter(Boolean).join(' ').trim() || attempt.user.email || attempt.user.id
		} : null;
		// For self-marking: find the sibling session attempt if this exam belongs to a mock exam
		let siblingAttempt = null;
		const mockContext = await findMockContextForExam(prisma, attempt.examId, attempt.userId);
		const parentMock = mockContext?.mock || null;
		const currentSession = mockContext?.session || null;
		const mockAsS1 = currentSession === 1 ? parentMock : null;
		if (parentMock) {
			const siblingExamId = currentSession === 1 ? parentMock.session2ExamId : parentMock.session1ExamId;
			if (siblingExamId) {
				const sibAttempt = await prisma.examAttempt.findFirst({
					where: { examId: siblingExamId, userId: attempt.userId, status: { in: ['SUBMITTED', 'EXPIRED', 'CLOSED', 'TERMINATED'] } },
					orderBy: { submittedAt: 'desc' },
					select: { id: true, examId: true, status: true, scorePercent: true }
				});
				if (sibAttempt) {
					siblingAttempt = { ...sibAttempt, session: currentSession === 1 ? 2 : 1 };
				}
			}
		}
		const integrityPayload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: isAdmin }).catch(() => null);
		let responseAttempt = {
			...attempt,
			user: userWithName,
			answers: sortedAnswers,
			courseName,
			mockExamId: parentMock?.id || null,
			currentSession,
			siblingAttempt,
			mockExamStatus: parentMock?.status || null,
			breakEndsAt: parentMock?.breakEndsAt || null,
			deadlineAt: attemptDeadlineDate(attempt),
			serverTime: new Date().toISOString(),
			integrity: integrityPayload?.integrity || null,
			integrityPolicy: integrityPayload?.policy || null,
			integrityCategory: integrityPayload?.category || null
		};
		const stripForSecure = !isAdmin
			&& attempt.status === 'IN_PROGRESS'
			&& (attempt.secureMode || Boolean(parentMock) || req.query.secure === '1');
		if (stripForSecure) {
			responseAttempt = sanitizeSecureAttemptForStudent(responseAttempt);
			if (responseAttempt.integrity) {
				responseAttempt.integrity = { ...responseAttempt.integrity, events: undefined };
			}
		}
		return res.json({ attempt: responseAttempt });
	}, 'Failed to load examination attempt'));

	// Attempt analytics (hierarchical Volume → Module → Topic breakdown)
	router.get('/attempts/:attemptId/analytics', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { attemptId } = req.params;
		const attempt = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: {
				answers: {
					include: {
						question: {
							include: {
								topic: {
									include: {
										module: {
											include: { volume: true }
										}
									}
								}
							}
						}
					}
				}
			}
		});
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });

		// Build hierarchical tree: Volume → Module → Topic
		// Use marks-based scoring: earned marks vs total possible marks (matching computeAttemptScorePercent logic)
		const volumeMap = new Map();

		for (const a of attempt.answers) {
			if (a.excludedFromMarking) continue;
			const topic = a.question?.topic;
			const mod = topic?.module;
			const vol = mod?.volume;

			const volumeId = vol?.id || 'unknown';
			const volumeName = vol?.name || 'Unknown Volume';
			const moduleId = mod?.id || 'unknown';
			const moduleName = mod?.name || 'Unknown Module';
			const topicName = topic?.name || 'Unknown Topic';
			const topicId = topic?.id || 'unknown';

			if (!volumeMap.has(volumeId)) {
				volumeMap.set(volumeId, { id: volumeId, name: volumeName, earned: 0, total: 0, modules: new Map() });
			}
			const volEntry = volumeMap.get(volumeId);

			if (!volEntry.modules.has(moduleId)) {
				volEntry.modules.set(moduleId, { id: moduleId, name: moduleName, earned: 0, total: 0, topics: new Map() });
			}
			const modEntry = volEntry.modules.get(moduleId);

			if (!modEntry.topics.has(topicId)) {
				modEntry.topics.set(topicId, { id: topicId, name: topicName, earned: 0, total: 0 });
			}
			const topicEntry = modEntry.topics.get(topicId);

			const qMarks = a.question?.marks ?? 1;
			let earnedMarks = 0;
			if (a.question?.type === 'CONSTRUCTED_RESPONSE') {
				earnedMarks = a.marksAwarded ?? 0;
			} else {
				earnedMarks = a.isCorrect ? qMarks : 0;
			}

			topicEntry.total += qMarks;
			topicEntry.earned += earnedMarks;
			modEntry.total += qMarks;
			modEntry.earned += earnedMarks;
			volEntry.total += qMarks;
			volEntry.earned += earnedMarks;
		}

		// Convert to serializable structure
		const tree = Array.from(volumeMap.values()).map(vol => ({
			id: vol.id,
			name: vol.name,
			correct: vol.earned,
			total: vol.total,
			percent: vol.total ? Math.round((vol.earned / vol.total) * 100) : 0,
			modules: Array.from(vol.modules.values()).map(mod => ({
				id: mod.id,
				name: mod.name,
				correct: mod.earned,
				total: mod.total,
				percent: mod.total ? Math.round((mod.earned / mod.total) * 100) : 0,
				topics: Array.from(mod.topics.values()).map(t => ({
					id: t.id,
					name: t.name,
					correct: t.earned,
					total: t.total,
					percent: t.total ? Math.round((t.earned / t.total) * 100) : 0
				}))
			}))
		}));

		// Also keep flat byTopic for backward compatibility
		const flatTopicMap = new Map();
		for (const a of attempt.answers) {
			if (a.excludedFromMarking) continue;
			const topicName = a.question.topic?.name ?? 'Unknown';
			if (!flatTopicMap.has(topicName)) flatTopicMap.set(topicName, { earned: 0, total: 0 });
			const agg = flatTopicMap.get(topicName);
			const qMarks = a.question?.marks ?? 1;
			agg.total += qMarks;
			if (a.question?.type === 'CONSTRUCTED_RESPONSE') {
				agg.earned += a.marksAwarded ?? 0;
			} else {
				agg.earned += a.isCorrect ? qMarks : 0;
			}
		}
		const byTopic = Array.from(flatTopicMap.entries()).map(([topic, v]) => ({
			topic, correct: v.earned, total: v.total, percent: v.total ? Math.round((v.earned / v.total) * 100) : 0
		}));

		return res.json({ byTopic, tree });
	});

	// AI-generated hints for failed questions in an attempt (student or admin)
	router.post('/attempts/:attemptId/hints', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { attemptId } = req.params;
		const attempt = await prisma.examAttempt.findUnique({
			where: { id: attemptId },
			include: {
				answers: {
					include: {
						question: { include: { options: { orderBy: { position: 'asc' } } } },
						selectedOption: true
					}
				}
			}
		});
		const isOwner = attempt?.userId === req.user.id;
		const isAdmin = req.user.role === 'ADMIN';
		if (!attempt || (!isOwner && !isAdmin)) return res.status(404).json({ error: 'Attempt not found' });
		if (!isAdmin && attempt.secureMode && isTerminalAttemptStatus(attempt.status) === false) {
			return res.status(423).json({ error: 'Hints and explanations are unavailable while the examination attempt is active.', code: 'EXAM_LOCKDOWN' });
		}

		const aiProvider = await getActiveProvider(prisma);
		const aiModel = await getActiveModel(prisma) || getDefaultModel(aiProvider);
		const apiKey = await getAIApiKey(prisma, aiProvider);
		if (!apiKey) return res.status(400).json({ error: `AI hints are not configured. Admin must set an API key for ${aiProvider}.` });

		// Failed: wrong MCQ/vignette, or constructed with partial/zero marks
		const failed = attempt.answers.filter((a) => {
			if (a.question?.type === 'CONSTRUCTED_RESPONSE') {
				const maxM = a.question?.marks ?? 1;
				return a.marksAwarded != null && a.marksAwarded < maxM;
			}
			return a.isCorrect === false;
		});
		if (failed.length === 0) return res.json({ hints: [] });

		const hints = [];
		for (const ans of failed) {
			const q = ans.question;
			const stem = (q?.stem || '').replace(/<[^>]+>/g, ' ').trim().slice(0, 800);
			const correctOpt = q?.options?.find(o => o.isCorrect);
			const correctText = correctOpt?.text?.replace(/<[^>]+>/g, ' ').trim().slice(0, 200) || '';
			const keyFormulas = (q?.keyFormulas || '').slice(0, 300);
			const worked = (q?.workedSolution || '').slice(0, 400);
			const prompt = `Exam question (student got it wrong). Give one short, brief study hint (1-2 sentences) to help them understand. Be concise.\n\nQuestion: ${stem}\n${correctText ? `Correct answer: ${correctText}\n` : ''}${keyFormulas ? `Key formula(s): ${keyFormulas}\n` : ''}${worked ? `Worked solution (excerpt): ${worked}\n` : ''}\nReply with only the hint, no preamble.`;
			try {
				const result = await chatCompletion({
					apiKey, provider: aiProvider, model: aiModel,
					messages: [
						{ role: 'system', content: `You are a concise CFA study coach. When mentioning formulas, use valid LaTeX: inline \\( ... \\), fractions \\frac{a}{b}, Greek \\alpha \\beta \\sigma, subscripts P_{0}, superscripts x^{2}. Never output broken LaTeX.` },
						{ role: 'user', content: prompt }
					],
					temperature: 0.5,
					maxTokens: 150
				});
				const hint = result.content || '';
				if (!hint) {
					hints.push({ answerId: ans.id, questionId: q?.id, hint: '', error: 'AI returned empty hint' });
				} else {
					hints.push({ answerId: ans.id, questionId: q?.id, hint });
				}
			} catch (err) {
				hints.push({ answerId: ans.id, questionId: q?.id, hint: '', error: err?.message || 'Failed to generate hint' });
			}
		}
		return res.json({ hints });
	});

	const integrityStartSchema = z.object({
		clientSessionId: z.string().min(8).max(160),
		tabId: z.string().min(4).max(160).optional(),
		mode: z.enum(['practice', 'exam', 'mock']).optional(),
		session: z.number().int().min(1).max(2).optional()
	});

	const integrityEventSchema = z.object({
		clientEventId: z.string().min(4).max(180),
		eventType: z.enum([
			'TAB_SWITCH',
			'FULLSCREEN_EXIT',
			'WINDOW_BLUR',
			'PAGE_LEAVE',
			'DUPLICATE_ATTEMPT',
			'COPY_BLOCKED',
			'PASTE_BLOCKED',
			'PRINT_BLOCKED',
			'NAVIGATION_ATTEMPT',
			'CONTEXT_MENU_BLOCKED',
			'CONNECTIVITY_OFFLINE',
			'CONNECTIVITY_RESTORED',
			'FULLSCREEN_UNSUPPORTED',
			'TECHNICAL_INTERRUPTION'
		]),
		classification: z.enum(['CONFIRMED_VISIBILITY', 'POSSIBLE_FOCUS', 'TECHNICAL']).default('CONFIRMED_VISIBILITY'),
		occurredAt: z.coerce.date().optional(),
		durationSec: z.number().int().min(0).max(86400).optional(),
		session: z.number().int().min(1).max(2).optional(),
		metadata: z.record(z.any()).optional()
	});

	const integrityEventsSchema = z.object({
		events: z.array(integrityEventSchema).min(1).max(25)
	});

	async function loadAttemptMockContext(attempt) {
		const context = await findMockContextForExam(prisma, attempt.examId, attempt.userId);
		const parentMock = context?.mock || null;
		return {
			mockAsS1: context?.session === 1 ? parentMock : null,
			mockAsS2: context?.session === 2 ? parentMock : null,
			parentMock,
			currentSession: context?.session || null
		};
	}

	function integrityStateResponse(attempt, payload, parentMock, currentSession, extra = {}) {
		return {
			policy: payload.policy,
			category: payload.category,
			integrity: payload.integrity,
			attempt: {
				id: attempt.id,
				status: attempt.status,
				secureMode: attempt.secureMode,
				submittedAt: attempt.submittedAt,
				scorePercent: attempt.scorePercent,
				deadlineAt: attemptDeadlineDate(attempt),
				mockExamId: parentMock?.id || null,
				mockExamStatus: parentMock?.status || null,
				fallbackSession: currentSession,
				breakEndsAt: parentMock?.breakEndsAt || null,
				...extra
			},
			serverTime: new Date().toISOString()
		};
	}

	router.post('/attempts/:attemptId/integrity/start', requireAuth(), integrityLimiter, asyncRoute(async (req, res) => {
		const parsed = integrityStartSchema.safeParse(req.body);
		if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
		const { clientSessionId, mode, session } = parsed.data;
		let attempt = await prisma.examAttempt.findUnique({
			where: { id: req.params.attemptId },
			include: { exam: true }
		});
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		const { parentMock, currentSession } = await loadAttemptMockContext(attempt);
		let payload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: false });
		const { policy } = payload;

		if (attempt.status === 'IN_PROGRESS') {
			const finalized = await finalizeExpiredAttempt(attempt);
			if (finalized.status !== 'IN_PROGRESS') {
				return res.status(409).json({
					error: 'Examination time has expired. Your answers have been submitted.',
					code: 'ATTEMPT_EXPIRED',
					...integrityStateResponse({ ...attempt, status: finalized.status, submittedAt: finalized.submittedAt, scorePercent: finalized.scorePercent }, payload, parentMock, currentSession)
				});
			}
		}
		const mockBreakActive = Boolean(parentMock && parentMock.status === 'BREAK' && parentMock.breakEndsAt && new Date(parentMock.breakEndsAt).getTime() > Date.now());
		if (attempt.status !== 'IN_PROGRESS' && !(mockBreakActive && policy.monitorSessionBreaks)) {
			return res.status(409).json({
				error: 'This examination attempt is not active.',
				code: 'ATTEMPT_NOT_ACTIVE',
				...integrityStateResponse(attempt, payload, parentMock, currentSession)
			});
		}

		const secureRequested = mode !== 'practice' && Boolean(policy.secureExamMode);
		if (secureRequested && policy.restrictSimultaneousAttempts) {
			const seenFresh = attempt.activeSessionSeenAt && (Date.now() - new Date(attempt.activeSessionSeenAt).getTime() < 30000);
			if (attempt.activeSessionId && attempt.activeSessionId !== clientSessionId && seenFresh) {
				const duplicate = await recordIntegrityEvents({
					attempt,
					exam: attempt.exam,
					parentMock,
					policy,
					session: session || currentSession,
					events: [{
						clientEventId: `${clientSessionId}:duplicate:${Date.now()}`,
						eventType: 'DUPLICATE_ATTEMPT',
						classification: 'CONFIRMED_VISIBILITY',
						occurredAt: new Date(),
						metadata: { mode: mode || null }
					}]
				}).catch(() => null);
				return res.status(409).json({
					error: 'This examination is already open in another tab or window.',
					code: 'DUPLICATE_ATTEMPT',
					integrity: duplicate?.summary || payload.integrity,
					policy
				});
			}
			const activeConflict = await findActiveExamConflict(prisma, req.user.id, {
				excludeExamId: attempt.examId
			}).catch(() => null);
			if (activeConflict) {
				return res.status(409).json(activeConflictResponse(activeConflict));
			}
		}

		const monitoringSecureSession = secureRequested && (attempt.status === 'IN_PROGRESS' || mockBreakActive);
		if (monitoringSecureSession && (attempt.secureMode !== secureRequested || attempt.activeSessionId !== clientSessionId || !attempt.activeSessionSeenAt)) {
			attempt = await prisma.examAttempt.update({
				where: { id: attempt.id },
				data: {
					secureMode: secureRequested,
					activeSessionId: clientSessionId,
					activeSessionSeenAt: new Date()
				}
			});
		} else if (monitoringSecureSession) {
			attempt = await prisma.examAttempt.update({
				where: { id: attempt.id },
				data: { activeSessionSeenAt: new Date() }
			});
		}
		payload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: false });
		return res.json({
			ok: true,
			secureMode: secureRequested,
			...integrityStateResponse(attempt, payload, parentMock, currentSession, { timeLimitMinutes: attempt.exam?.timeLimitMinutes || null })
		});
	}, 'Failed to start secure examination session'));

	router.post('/attempts/:attemptId/integrity/heartbeat', requireAuth(), integrityLimiter, asyncRoute(async (req, res) => {
		const parsed = z.object({ clientSessionId: z.string().min(8).max(160) }).safeParse(req.body);
		if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
		let attempt = await prisma.examAttempt.findUnique({ where: { id: req.params.attemptId }, include: { exam: true } });
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		const { parentMock, currentSession } = await loadAttemptMockContext(attempt);
		const payload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: false });
		if (attempt.secureMode && attempt.activeSessionId && attempt.activeSessionId !== parsed.data.clientSessionId) {
			const seenFresh = attempt.activeSessionSeenAt && (Date.now() - new Date(attempt.activeSessionSeenAt).getTime() < 30000);
			if (seenFresh) {
				return res.status(409).json({
					error: 'This examination is active in another tab or window.',
					code: 'DUPLICATE_ATTEMPT',
					...integrityStateResponse(attempt, payload, parentMock, currentSession)
				});
			}
		}
		if (attempt.status === 'IN_PROGRESS' && attempt.secureMode) {
			const finalized = await finalizeExpiredAttempt(attempt);
			if (finalized.status !== 'IN_PROGRESS') {
				attempt = { ...attempt, status: finalized.status, submittedAt: finalized.submittedAt, scorePercent: finalized.scorePercent };
			} else {
				attempt = await prisma.examAttempt.update({
					where: { id: attempt.id },
					data: { activeSessionSeenAt: new Date() }
				});
			}
		} else if (attempt.secureMode && parentMock?.status === 'BREAK' && payload.policy?.monitorSessionBreaks) {
			attempt = await prisma.examAttempt.update({
				where: { id: attempt.id },
				data: { activeSessionSeenAt: new Date() }
			});
		}
		const refreshed = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: false });
		return res.json({
			ok: true,
			...integrityStateResponse(attempt, refreshed, parentMock, currentSession)
		});
	}, 'Failed to refresh secure examination session'));

	router.post('/attempts/:attemptId/integrity/events', requireAuth(), integrityLimiter, asyncRoute(async (req, res) => {
		const parsed = integrityEventsSchema.safeParse(req.body);
		if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
		const attempt = await prisma.examAttempt.findUnique({ where: { id: req.params.attemptId }, include: { exam: true } });
		if (!attempt || attempt.userId !== req.user.id) return res.status(404).json({ error: 'Attempt not found' });
		const { parentMock, currentSession } = await loadAttemptMockContext(attempt);
		const payload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: false });
		const result = await recordIntegrityEvents({
			attempt,
			exam: attempt.exam,
			parentMock,
			events: parsed.data.events,
			policy: payload.policy,
			session: currentSession
		});
		return res.json({
			ok: true,
			action: result.action,
			created: result.created,
			summary: result.summary,
			policy: payload.policy,
			attempt: {
				id: result.attempt.id,
				status: result.attempt.status,
				submittedAt: result.attempt.submittedAt,
				scorePercent: result.attempt.scorePercent,
				deadlineAt: attemptDeadlineDate(result.attempt),
				integrityStatus: result.attempt.integrityStatus,
				integrityFlagged: result.attempt.integrityFlagged
			},
			serverTime: new Date().toISOString()
		});
	}, 'Failed to record examination integrity events'));

	router.get('/attempts/:attemptId/integrity', requireAuth(), integrityLimiter, asyncRoute(async (req, res) => {
		let attempt = await prisma.examAttempt.findUnique({ where: { id: req.params.attemptId }, include: { exam: true } });
		if (!attempt || (attempt.userId !== req.user.id && req.user.role !== 'ADMIN')) return res.status(404).json({ error: 'Attempt not found' });
		const { parentMock, currentSession } = await loadAttemptMockContext(attempt);
		if (attempt.status === 'IN_PROGRESS') {
			const finalized = await finalizeExpiredAttempt(attempt);
			if (finalized.status !== 'IN_PROGRESS') {
				attempt = { ...attempt, status: finalized.status, submittedAt: finalized.submittedAt, scorePercent: finalized.scorePercent };
			}
		}
		const payload = await buildIntegrityPayload(attempt, attempt.exam, parentMock, { includeEvents: req.user.role === 'ADMIN' });
		return res.json({
			ok: true,
			...integrityStateResponse(attempt, payload, parentMock, currentSession, { timeLimitMinutes: attempt.exam?.timeLimitMinutes || null })
		});
	}, 'Failed to load examination integrity state'));

	router.patch('/attempts/:attemptId/integrity/review', requireAuth(), requireRole('ADMIN'), asyncRoute(async (req, res) => {
		const schema = z.object({
			reviewStatus: z.enum(['REVIEWED', 'FLAGGED']),
			notes: z.string().max(4000).optional()
		});
		const parsed = schema.safeParse(req.body);
		if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
		const attempt = await prisma.examAttempt.findUnique({ where: { id: req.params.attemptId }, include: { exam: true } });
		if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
		const { parentMock } = await loadAttemptMockContext(attempt);
		const updated = await prisma.examAttempt.update({
			where: { id: attempt.id },
			data: {
				integrityStatus: parsed.data.reviewStatus === 'REVIEWED' ? 'REVIEWED' : 'FLAGGED',
				integrityFlagged: parsed.data.reviewStatus === 'FLAGGED' ? true : attempt.integrityFlagged,
				integrityReviewedAt: new Date(),
				integrityReviewedById: req.user.id,
				...(parsed.data.notes !== undefined ? { integrityReviewNotes: parsed.data.notes } : {})
			}
		});
		await prisma.examIntegrityEvent.updateMany({
			where: { attemptId: attempt.id, reviewStatus: 'PENDING_REVIEW' },
			data: { reviewStatus: parsed.data.reviewStatus === 'REVIEWED' ? 'REVIEWED' : 'PENDING_REVIEW' }
		}).catch(() => {});
		const payload = await buildIntegrityPayload(updated, attempt.exam, parentMock, { includeEvents: true });
		return res.json({
			ok: true,
			integrity: payload.integrity,
			attempt: {
				id: updated.id,
				status: updated.status,
				integrityStatus: updated.integrityStatus,
				integrityFlagged: updated.integrityFlagged,
				scorePercent: updated.scorePercent,
				integrityReviewNotes: updated.integrityReviewNotes || ''
			}
		});
	}, 'Failed to update examination integrity review'));

	// Rich AI help for a single question, including vignette/case-study context and syllabus metadata
	router.post('/questions/:questionId/ai-help', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { questionId } = req.params;
		const schema = z.object({
			selectedOptionId: z.string().optional().nullable(),
			selectedOptionText: z.string().optional().nullable(),
			textAnswer: z.string().optional().nullable(),
			mode: z.enum(['practice_failed', 'result_review', 'mistake_review', 'revision_review', 'study_help']).optional()
		});
		const parse = schema.safeParse(req.body || {});
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		const aiProvider2 = await getActiveProvider(prisma);
		const aiModel2 = await getActiveModel(prisma) || getDefaultModel(aiProvider2);
		const apiKey = await getAIApiKey(prisma, aiProvider2);
		if (!apiKey) return res.status(400).json({ error: `AI help is not configured. Admin must set an API key for ${aiProvider2}.` });

		const question = await prisma.question.findUnique({
			where: { id: questionId },
			include: {
				options: { orderBy: { position: 'asc' } },
				parent: {
					select: {
						id: true,
						vignetteText: true,
						stem: true
					}
				},
				topic: {
					include: {
						course: { select: { id: true, name: true } },
						module: {
							select: {
								id: true,
								name: true,
								volume: { select: { id: true, name: true } }
							}
						}
					}
				}
			}
		});
		if (!question) return res.status(404).json({ error: 'Question not found' });

		const correctOption = question.options?.find((opt) => opt.isCorrect);
		const selectedOption = parse.data.selectedOptionId
			? question.options?.find((opt) => opt.id === parse.data.selectedOptionId)
			: null;
		const selectedOptionText = parse.data.selectedOptionText || selectedOption?.text || '';
		const caseStudyText = question.parent?.vignetteText || question.vignetteText || '';
		const prompt = buildAiHelpPrompt({
			question,
			selectedOptionText,
			correctOptionText: correctOption?.text || '',
			textAnswer: parse.data.textAnswer || '',
			mode: parse.data.mode || 'study_help',
			courseName: question.topic?.course?.name || '',
			volumeName: question.topic?.module?.volume?.name || '',
			moduleName: question.topic?.module?.name || '',
			topicName: question.topic?.name || '',
			caseStudyText
		});

		try {
			const helpResult = await chatCompletion({
				apiKey, provider: aiProvider2, model: aiModel2,
				messages: [
					{ role: 'system', content: `You are a concise CFA study coach. When mentioning formulas, use valid LaTeX: inline \\( ... \\), fractions \\frac{a}{b}, Greek \\alpha \\beta \\sigma, subscripts P_{0}, superscripts x^{2}. Never output broken LaTeX.` },
					{ role: 'user', content: prompt }
				],
				temperature: 0.4,
				maxTokens: 500
			});
			const help = helpResult.content || '';
			if (!help) return res.status(502).json({ error: 'AI returned empty help' });
			return res.json({ help });
		} catch (err) {
			const msg = err?.error?.message || err?.response?.data?.error?.message || err?.message || 'Failed to generate AI help';
			return res.status(500).json({ error: msg });
		}
	});

	// ==========================================
	// MISTAKE BANK ROUTES
	// ==========================================

	// Get all mistakes for current user
	router.get('/mistakes/me', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const mistakes = await prisma.mistakeEntry.findMany({
				where: { userId: req.user.id },
				orderBy: { createdAt: 'desc' }
			});

			// Fetch question details for each mistake
			const questionIds = mistakes.map(m => m.questionId);
			const questions = await prisma.question.findMany({
				where: { id: { in: questionIds } },
				include: {
					options: { orderBy: { position: 'asc' } },
					topic: true,
					parent: { select: { id: true, vignetteText: true, type: true } }
				}
			});
			const questionMap = new Map(questions.map(q => [q.id, q]));

			const enrichedMistakes = mistakes.map(m => ({
				...m,
				question: questionMap.get(m.questionId) || null
			}));

			return res.json({ 
				mistakes: enrichedMistakes,
				total: mistakes.length,
				unreviewedCount: mistakes.filter(m => !m.retested).length
			});
		} catch (err) {
			console.error('Mistakes fetch error:', err);
			return res.status(500).json({ error: 'Failed to fetch mistakes' });
		}
	});

	// Add to mistake bank (called automatically when wrong answer submitted)
	router.post('/mistakes', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const schema = z.object({
			questionId: z.string(),
			attemptId: z.string().optional(),
			answerId: z.string().optional(),
			wrongOptionId: z.string().optional(),
			correctOptionId: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const mistake = await prisma.mistakeEntry.upsert({
				where: {
					userId_questionId: { userId: req.user.id, questionId: parse.data.questionId }
				},
				update: {
					attemptId: parse.data.attemptId,
					answerId: parse.data.answerId,
					wrongOptionId: parse.data.wrongOptionId,
					correctOptionId: parse.data.correctOptionId,
					retested: false,
					retestedAt: null,
					retestedCorrect: null
				},
				create: {
					userId: req.user.id,
					questionId: parse.data.questionId,
					attemptId: parse.data.attemptId,
					answerId: parse.data.answerId,
					wrongOptionId: parse.data.wrongOptionId,
					correctOptionId: parse.data.correctOptionId
				}
			});
			return res.status(201).json({ mistake });
		} catch (err) {
			console.error('Add mistake error:', err);
			return res.status(500).json({ error: 'Failed to add mistake' });
		}
	});

	// Mark mistake as retested
	router.put('/mistakes/:questionId/retest', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { questionId } = req.params;
		const schema = z.object({ correct: z.boolean() });
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const mistake = await prisma.mistakeEntry.update({
				where: {
					userId_questionId: { userId: req.user.id, questionId }
				},
				data: {
					retested: true,
					retestedAt: new Date(),
					retestedCorrect: parse.data.correct
				}
			});
			return res.json({ mistake });
		} catch (err) {
			return res.status(404).json({ error: 'Mistake not found' });
		}
	});

	// Remove from mistake bank
	router.delete('/mistakes/:questionId', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { questionId } = req.params;
		try {
			await prisma.mistakeEntry.delete({
				where: {
					userId_questionId: { userId: req.user.id, questionId }
				}
			});
			return res.json({ ok: true });
		} catch {
			return res.status(404).json({ error: 'Mistake not found' });
		}
	});

	// Generate a retest exam from mistakes
	router.post('/mistakes/retest', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const schema = z.object({
			questionCount: z.number().int().positive().optional(),
			timeLimitMinutes: z.number().int().positive().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			// Get unreviewed mistakes
			const mistakes = await prisma.mistakeEntry.findMany({
				where: { userId: req.user.id, retested: false },
				select: { questionId: true }
			});

			if (mistakes.length === 0) {
				return res.status(400).json({ error: 'No mistakes to retest' });
			}

			// Validate question IDs still exist and fetch parent info
			const mistakeQIds = mistakes.map(m => m.questionId);
			const existingQuestions = await prisma.question.findMany({
				where: { id: { in: mistakeQIds } },
				select: { id: true, parentId: true, type: true }
			});
			const validQIds = existingQuestions.map(q => q.id);
			if (validQIds.length === 0) {
				return res.status(400).json({ error: 'No valid questions found for retest' });
			}

			const questionCount = parse.data.questionCount || Math.min(validQIds.length, 20);
			const selectedIds = shuffleInPlace([...validQIds]).slice(0, questionCount);

			// For vignette/bundle children, also include sibling questions under the same parent
			const parentIds = new Set();
			const childIds = new Set(selectedIds);
			for (const q of existingQuestions) {
				if (selectedIds.includes(q.id) && q.parentId) {
					parentIds.add(q.parentId);
				}
			}
			// Include all children of selected parents for complete vignette rendering
			if (parentIds.size > 0) {
				const siblings = await prisma.question.findMany({
					where: { parentId: { in: Array.from(parentIds) } },
					select: { id: true },
					orderBy: { orderIndex: 'asc' }
				});
				for (const s of siblings) childIds.add(s.id);
			}
			const finalIds = Array.from(childIds);

			// Create exam
			const exam = await prisma.exam.create({
				data: {
					name: 'Mistake Retest',
					level: req.user.level || 'LEVEL1',
					timeLimitMinutes: parse.data.timeLimitMinutes || 30,
					createdById: req.user.id,
					type: 'RETEST',
					active: true
				}
			});

			// Link questions
			await prisma.examQuestion.createMany({
				data: finalIds.map((qid, idx) => ({ examId: exam.id, questionId: qid, order: idx + 1 }))
			});

			return res.status(201).json({ examId: exam.id, questionCount: finalIds.length });
		} catch (err) {
			console.error('Retest creation error:', err);
			return res.status(500).json({ error: 'Failed to create retest exam' });
		}
	});

	// ==========================================
	// REVISION LIST ROUTES
	// ==========================================

	// Get revision list
	router.get('/revision/me', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const entries = await prisma.revisionEntry.findMany({
				where: { userId: req.user.id },
				orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }]
			});

			// Fetch question details
			const questionIds = entries.map(e => e.questionId);
			const questions = await prisma.question.findMany({
				where: { id: { in: questionIds } },
				include: { options: { orderBy: { position: 'asc' } }, topic: true, parent: { select: { id: true, vignetteText: true, type: true } } }
			});
			const questionMap = new Map(questions.map(q => [q.id, q]));

			const enrichedEntries = entries.map(e => ({
				...e,
				question: questionMap.get(e.questionId) || null
			}));

			return res.json({
				entries: enrichedEntries,
				total: entries.length,
				unreviewedCount: entries.filter(e => !e.reviewed).length
			});
		} catch (err) {
			console.error('Revision fetch error:', err);
			return res.status(500).json({ error: 'Failed to fetch revision list' });
		}
	});

	// Add to revision list
	router.post('/revision', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const schema = z.object({
			questionId: z.string(),
			note: z.string().optional(),
			priority: z.number().int().min(1).max(3).optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const entry = await prisma.revisionEntry.upsert({
				where: {
					userId_questionId: { userId: req.user.id, questionId: parse.data.questionId }
				},
				update: {
					note: parse.data.note,
					priority: parse.data.priority ?? 1,
					reviewed: false,
					reviewedAt: null
				},
				create: {
					userId: req.user.id,
					questionId: parse.data.questionId,
					note: parse.data.note,
					priority: parse.data.priority ?? 1
				}
			});
			return res.status(201).json({ entry });
		} catch (err) {
			console.error('Add revision error:', err);
			return res.status(500).json({ error: 'Failed to add to revision list' });
		}
	});

	// Update revision entry
	router.put('/revision/:questionId', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { questionId } = req.params;
		const schema = z.object({
			note: z.string().optional(),
			priority: z.number().int().min(1).max(3).optional(),
			reviewed: z.boolean().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const data = { ...parse.data };
			if (parse.data.reviewed === true) data.reviewedAt = new Date();
			
			const entry = await prisma.revisionEntry.update({
				where: {
					userId_questionId: { userId: req.user.id, questionId }
				},
				data
			});
			return res.json({ entry });
		} catch {
			return res.status(404).json({ error: 'Entry not found' });
		}
	});

	// Remove from revision list
	router.delete('/revision/:questionId', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { questionId } = req.params;
		try {
			await prisma.revisionEntry.delete({
				where: {
					userId_questionId: { userId: req.user.id, questionId }
				}
			});
			return res.json({ ok: true });
		} catch {
			return res.status(404).json({ error: 'Entry not found' });
		}
	});

	// ==========================================
	// WEAK TOPICS ROUTES
	// ==========================================

	// Get weak topics
	router.get('/weak-topics/me', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		try {
			const weakTopics = await prisma.weakTopic.findMany({
				where: { userId: req.user.id },
				orderBy: { percent: 'asc' }
			});

			// Fetch topic details
			const topicIds = weakTopics.map(w => w.topicId);
			const topics = await prisma.topic.findMany({
				where: { id: { in: topicIds } },
				include: { module: true }
			});
			const topicMap = new Map(topics.map(t => [t.id, t]));

			const enrichedTopics = weakTopics.map(w => ({
				...w,
				topic: topicMap.get(w.topicId) || null
			}));

			return res.json({ weakTopics: enrichedTopics });
		} catch (err) {
			console.error('Weak topics fetch error:', err);
			return res.status(500).json({ error: 'Failed to fetch weak topics' });
		}
	});

	// Add to weak topics
	router.post('/weak-topics', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const schema = z.object({
			topicId: z.string(),
			wrongCount: z.number().int().optional(),
			totalCount: z.number().int().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const wrongCount = parse.data.wrongCount || 1;
			const totalCount = parse.data.totalCount || 1;
			const percent = totalCount > 0 ? ((totalCount - wrongCount) / totalCount) * 100 : 0;

			const entry = await prisma.weakTopic.upsert({
				where: {
					userId_topicId: { userId: req.user.id, topicId: parse.data.topicId }
				},
				update: {
					wrongCount: { increment: wrongCount },
					totalCount: { increment: totalCount },
					percent
				},
				create: {
					userId: req.user.id,
					topicId: parse.data.topicId,
					wrongCount,
					totalCount,
					percent
				}
			});
			return res.status(201).json({ entry });
		} catch (err) {
			console.error('Add weak topic error:', err);
			return res.status(500).json({ error: 'Failed to add weak topic' });
		}
	});

	// Remove from weak topics
	router.delete('/weak-topics/:topicId', requireAuth(), blockDuringActiveSecureExam(prisma), async (req, res) => {
		const { topicId } = req.params;
		try {
			await prisma.weakTopic.delete({
				where: {
					userId_topicId: { userId: req.user.id, topicId }
				}
			});
			return res.json({ ok: true });
		} catch {
			return res.status(404).json({ error: 'Entry not found' });
		}
	});

	// Student Performance Analytics (aggregated across all attempts)
	router.get('/analytics/me', requireAuth(), async (req, res) => {
		try {
			const userId = req.user.id;
			const userLevel = req.user.level;
			const enrollments = await prisma.enrollment.findMany({
				where: { userId },
				select: { courseId: true, course: { select: { id: true, name: true, level: true } } }
			});
			const enrolledCourseIds = enrollments.map((e) => e.courseId).filter(Boolean);
			const subscribedLevel = userLevel || enrollments.find((e) => e.course?.level)?.course?.level || null;
			const subscribedCourseIds = [...new Set(
				enrollments
					.filter((e) => e.course?.id && (!subscribedLevel || e.course.level === subscribedLevel))
					.map((e) => e.course.id)
			)];
			const [courseVolumeLinks, curriculumModules] = subscribedCourseIds.length > 0
				? await Promise.all([
					prisma.courseVolume.findMany({
						where: { courseId: { in: subscribedCourseIds } },
						include: { volume: true },
						orderBy: [{ order: 'asc' }, { createdAt: 'asc' }]
					}).catch(() => []),
					prisma.module.findMany({
						where: {
							courseId: { in: subscribedCourseIds },
							...(subscribedLevel ? { level: subscribedLevel } : {})
						},
						select: { id: true, name: true, volumeId: true, order: true },
						orderBy: [{ order: 'asc' }, { name: 'asc' }]
					}).catch(() => [])
				])
				: [[], []];
			const emptyVolumePerformance = buildVolumePerformance({
				volumeLinks: courseVolumeLinks,
				modules: curriculumModules,
				answers: []
			});
			
			// Get all submitted attempts for this user with answers and topic info
			const attempts = await prisma.examAttempt.findMany({
				where: { 
					userId,
					status: 'SUBMITTED',
					scorePercent: { not: null }
				},
				include: {
					exam: { select: { name: true, courseId: true } },
					answers: {
						include: {
							question: {
								include: {
									topic: {
										include: {
											module: { include: { volume: true } }
										}
									}
								}
							}
						}
					}
				},
				orderBy: { submittedAt: 'asc' }
			});

			if (attempts.length === 0) {
				return res.json({
					hasData: false,
					readinessScore: 0,
					passEstimate: 0,
					totalAttempts: 0,
					totalQuestions: 0,
					avgScore: 0,
					scoreTrend: [],
					topicPerformance: [],
					volumePerformance: emptyVolumePerformance,
					weeklyProgress: [],
					improvement: 0,
					peerComparison: null
				});
			}

			// Calculate score trend over time (by week)
			const weeklyScores = new Map();
			const scoreTrend = [];
			
			attempts.forEach(attempt => {
				if (attempt.submittedAt && attempt.scorePercent != null) {
					scoreTrend.push({
						date: attempt.submittedAt,
						score: Math.round(attempt.scorePercent),
						examName: attempt.exam?.name || 'Exam'
					});
					
					// Group by week for weekly progress
					const weekStart = new Date(attempt.submittedAt);
					weekStart.setHours(0, 0, 0, 0);
					weekStart.setDate(weekStart.getDate() - weekStart.getDay());
					const weekKey = weekStart.toISOString().split('T')[0];
					
					if (!weeklyScores.has(weekKey)) {
						weeklyScores.set(weekKey, { total: 0, count: 0 });
					}
					const ws = weeklyScores.get(weekKey);
					ws.total += attempt.scorePercent;
					ws.count += 1;
				}
			});

			// Convert weekly scores to array
			const weeklyProgress = Array.from(weeklyScores.entries())
				.sort((a, b) => a[0].localeCompare(b[0]))
				.slice(-8) // Last 8 weeks
				.map(([week, data], idx) => ({
					week: `Week ${idx + 1}`,
					weekDate: week,
					avgScore: Math.round(data.total / data.count)
				}));

			// Aggregate topic performance across all attempts
			const topicMap = new Map();
			let totalCorrect = 0;
			let totalQuestions = 0;

			attempts.forEach(attempt => {
				attempt.answers.forEach(answer => {
					const topicName = answer.question?.topic?.name || 'General';
					if (!topicMap.has(topicName)) {
						topicMap.set(topicName, { correct: 0, total: 0 });
					}
					const topic = topicMap.get(topicName);
					topic.total += 1;
					totalQuestions += 1;
					if (answer.isCorrect) {
						topic.correct += 1;
						totalCorrect += 1;
					}
				});
			});

			const topicPerformance = Array.from(topicMap.entries())
				.map(([topic, data]) => ({
					topic,
					correct: data.correct,
					total: data.total,
					percent: Math.round((data.correct / (data.total || 1)) * 100)
				}))
				.sort((a, b) => b.total - a.total) // Sort by most questions
				.slice(0, 10); // Top 10 topics

			const volumePerformance = buildVolumePerformance({
				volumeLinks: courseVolumeLinks,
				modules: curriculumModules,
				answers: attempts.flatMap((attempt) => attempt.answers || [])
			});

			// Calculate overall stats
			const avgScore = Math.round(attempts.reduce((sum, a) => sum + (a.scorePercent || 0), 0) / attempts.length);
			
			// Calculate improvement (first vs last attempt)
			const firstScore = attempts[0]?.scorePercent || 0;
			const lastScore = attempts[attempts.length - 1]?.scorePercent || 0;
			const improvement = Math.round(lastScore - firstScore);

			// Calculate readiness score (weighted average of recent performance)
			// Weights more recent attempts higher
			let weightedSum = 0;
			let weightTotal = 0;
			attempts.slice(-5).forEach((attempt, idx) => {
				const weight = idx + 1; // More recent = higher weight
				weightedSum += (attempt.scorePercent || 0) * weight;
				weightTotal += weight;
			});
			const readinessScore = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;

			// Estimate pass probability (simplified model based on readiness and trend)
			let passEstimate = readinessScore;
			if (improvement > 0) passEstimate = Math.min(95, passEstimate + Math.round(improvement / 2));
			if (readinessScore >= 70) passEstimate = Math.min(95, passEstimate + 5);
			passEstimate = Math.max(5, Math.min(95, passEstimate));

			const peerAttempts = await prisma.examAttempt.findMany({
				where: {
					status: 'SUBMITTED',
					scorePercent: { not: null },
					userId: { not: userId },
					user: { role: 'STUDENT', level: userLevel }
				},
				include: {
					user: { select: { id: true, level: true } },
					exam: { select: { id: true, courseId: true, level: true, name: true } },
					answers: {
						include: {
							question: { include: { topic: true } }
						}
					}
				}
			});

			const computeCohortSummary = (cohortAttempts) => {
				if (!cohortAttempts.length) {
					return {
						participants: 0,
						avgScore: null,
						avgAttempts: null,
						avgQuestions: null,
						avgTopicsCovered: null
					};
				}
				const byUser = new Map();
				cohortAttempts.forEach((attempt) => {
					const key = attempt.userId;
					if (!byUser.has(key)) {
						byUser.set(key, { attempts: [], topicSet: new Set(), questionCount: 0 });
					}
					const bucket = byUser.get(key);
					bucket.attempts.push(attempt);
					(attempt.answers || []).forEach((answer) => {
						bucket.questionCount += 1;
						const topicName = answer.question?.topic?.name;
						if (topicName) bucket.topicSet.add(topicName);
					});
				});
				const users = Array.from(byUser.values());
				const participants = users.length;
				const avgScore = Math.round(users.reduce((sum, user) => {
					const userAvg = user.attempts.reduce((s, a) => s + (a.scorePercent || 0), 0) / user.attempts.length;
					return sum + userAvg;
				}, 0) / participants);
				const avgAttempts = Math.round((users.reduce((sum, user) => sum + user.attempts.length, 0) / participants) * 10) / 10;
				const avgQuestions = Math.round(users.reduce((sum, user) => sum + user.questionCount, 0) / participants);
				const avgTopicsCovered = Math.round((users.reduce((sum, user) => sum + user.topicSet.size, 0) / participants) * 10) / 10;
				return { participants, avgScore, avgAttempts, avgQuestions, avgTopicsCovered };
			};

			const sameCoursePeerAttempts = peerAttempts.filter((attempt) => attempt.exam?.courseId && enrolledCourseIds.includes(attempt.exam.courseId));
			const userTopicSet = new Set(topicPerformance.map((item) => item.topic).filter(Boolean));
			const userCourseAttemptCount = attempts.filter((attempt) => attempt.exam?.courseId && enrolledCourseIds.includes(attempt.exam.courseId)).length;
			const userLevelAttemptCount = attempts.length;
			const userCourseQuestions = attempts
				.filter((attempt) => attempt.exam?.courseId && enrolledCourseIds.includes(attempt.exam.courseId))
				.reduce((sum, attempt) => sum + (attempt.answers?.length || 0), 0);

			const sameLevelSummary = computeCohortSummary(peerAttempts);
			const sameCourseSummary = computeCohortSummary(sameCoursePeerAttempts);
			const rankedScores = [
				...peerAttempts.reduce((acc, attempt) => {
					const idx = acc.findIndex((item) => item.userId === attempt.userId);
					if (idx === -1) {
						acc.push({ userId: attempt.userId, scores: [attempt.scorePercent || 0] });
					} else {
						acc[idx].scores.push(attempt.scorePercent || 0);
					}
					return acc;
				}, []),
				{ userId, scores: attempts.map((attempt) => attempt.scorePercent || 0) }
			].map((item) => ({ userId: item.userId, avg: item.scores.length ? item.scores.reduce((a, b) => a + b, 0) / item.scores.length : 0 }))
			.sort((a, b) => a.avg - b.avg);
			const userRankIndex = rankedScores.findIndex((item) => item.userId === userId);
			const percentile = rankedScores.length > 0 ? Math.round(((userRankIndex + 1) / rankedScores.length) * 100) : null;

			const commonPeerTopics = new Map();
			const peerTopicScores = new Map();
			peerAttempts.forEach((attempt) => {
				(attempt.answers || []).forEach((answer) => {
					const topicName = answer.question?.topic?.name;
					if (!topicName) return;
					if (!commonPeerTopics.has(topicName)) commonPeerTopics.set(topicName, new Set());
					commonPeerTopics.get(topicName).add(attempt.userId);
					if (!peerTopicScores.has(topicName)) peerTopicScores.set(topicName, { correct: 0, total: 0 });
					const bucket = peerTopicScores.get(topicName);
					bucket.total += 1;
					if (answer.isCorrect) bucket.correct += 1;
				});
			});
			const topicCoverageComparison = topicPerformance.slice(0, 6).map((item) => {
				const peerBucket = peerTopicScores.get(item.topic);
				const peerAvgScore = peerBucket && peerBucket.total > 0 ? Math.round((peerBucket.correct / peerBucket.total) * 100) : null;
				return {
					topic: item.topic,
					yourScore: item.percent,
					peerAvgScore,
					peerParticipation: commonPeerTopics.get(item.topic)?.size || 0
				};
			});

			// Score distribution buckets for level cohort
			const scoreDistribution = { below40: 0, range40to59: 0, range60to79: 0, above80: 0 };
			rankedScores.forEach((item) => {
				const avg = Math.round(item.avg);
				if (avg < 40) scoreDistribution.below40++;
				else if (avg < 60) scoreDistribution.range40to59++;
				else if (avg < 80) scoreDistribution.range60to79++;
				else scoreDistribution.above80++;
			});

			// Best streak of consecutive exams scoring >= 50%
			let bestStreak = 0;
			let currentStreak = 0;
			attempts.forEach((a) => {
				if ((a.scorePercent || 0) >= 50) { currentStreak++; bestStreak = Math.max(bestStreak, currentStreak); }
				else { currentStreak = 0; }
			});

			// Course-level score comparison
			const userCourseAttempts = attempts.filter((a) => a.exam?.courseId && enrolledCourseIds.includes(a.exam.courseId));
			const yourCourseAvgScore = userCourseAttempts.length > 0
				? Math.round(userCourseAttempts.reduce((s, a) => s + (a.scorePercent || 0), 0) / userCourseAttempts.length)
				: null;

			const strongestTopic = topicPerformance.length ? [...topicPerformance].sort((a, b) => b.percent - a.percent)[0] : null;
			const weakestTopic = topicPerformance.length ? [...topicPerformance].sort((a, b) => a.percent - b.percent)[0] : null;
			const peerComparison = {
				level: {
					label: userLevel,
					participants: sameLevelSummary.participants,
					avgScore: sameLevelSummary.avgScore,
					avgAttempts: sameLevelSummary.avgAttempts,
					avgQuestions: sameLevelSummary.avgQuestions,
					avgTopicsCovered: sameLevelSummary.avgTopicsCovered,
					yourAttempts: userLevelAttemptCount,
					yourQuestions: totalQuestions,
					yourTopicsCovered: userTopicSet.size,
					percentile,
					scoreDistribution
				},
				course: {
					participants: sameCourseSummary.participants,
					avgScore: sameCourseSummary.avgScore,
					avgAttempts: sameCourseSummary.avgAttempts,
					avgQuestions: sameCourseSummary.avgQuestions,
					avgTopicsCovered: sameCourseSummary.avgTopicsCovered,
					yourAttempts: userCourseAttemptCount,
					yourQuestions: userCourseQuestions,
					yourCourseAvgScore,
					courseNames: enrollments.map((item) => item.course?.name).filter(Boolean).slice(0, 3)
				},
				topics: {
					yourTopicsCovered: userTopicSet.size,
					coverageComparison: topicCoverageComparison,
					strongestTopic,
					weakestTopic
				},
				bestStreak
			};

			return res.json({
				hasData: true,
				readinessScore,
				passEstimate,
				totalAttempts: attempts.length,
				totalQuestions,
				avgScore,
				scoreTrend,
				topicPerformance,
				volumePerformance,
				weeklyProgress,
				improvement,
				lastAttemptDate: attempts[attempts.length - 1]?.submittedAt,
				peerComparison
			});
		} catch (err) {
			console.error('Analytics error:', err);
			return res.status(500).json({ error: 'Failed to compute analytics' });
		}
	});

	// ==========================================
	// MOCK EXAM ROUTES
	// ==========================================

	// CFA default session configs per level
	const MOCK_DEFAULTS = {
		LEVEL1: { sessions: 2, session1Minutes: 135, session2Minutes: 135, breakMinutes: 30, questionsPerSession: 90, questionType: 'MCQ' },
		LEVEL2: { sessions: 2, session1Minutes: 132, session2Minutes: 132, breakMinutes: 30, itemSetsPerSession: 11, questionType: 'VIGNETTE_MCQ' },
		LEVEL3: { sessions: 2, session1Minutes: 132, session2Minutes: 132, breakMinutes: 30, itemSetsPerSession: 11, totalItemSets: 22, marksPerItemSet: 12, questionType: 'MIXED_VIGNETTE', s1Vignette: 6, s1Constructed: 5, s2Vignette: 5, s2Constructed: 6, excludePerSession: 1 }
	};

	// Admin: Get topic weights for a course
	router.get('/mock/weights/:courseId', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const weights = await prisma.mockExamTopicWeight.findMany({
				where: { courseId: req.params.courseId },
				include: { volume: true },
				orderBy: [{ session: 'asc' }, { createdAt: 'asc' }]
			});
			return res.json({ weights });
		} catch (err) {
			return res.status(500).json({ error: 'Failed to fetch weights' });
		}
	});

	// Admin: Save/replace topic weights for a course
	router.put('/mock/weights/:courseId', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const weightSchema = z.object({
			weights: z.array(z.object({
				volumeId: z.string(),
				session: z.number().int().min(0).max(2),
				weightMin: z.number().min(0).max(100),
				weightMax: z.number().min(0).max(100)
			}))
		});
		const parse = weightSchema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const { courseId } = req.params;
			// Delete existing and recreate
			await prisma.mockExamTopicWeight.deleteMany({ where: { courseId } });
			if (parse.data.weights.length > 0) {
				await prisma.mockExamTopicWeight.createMany({
					data: parse.data.weights.map(w => ({
						courseId,
						volumeId: w.volumeId,
						session: w.session,
						weightMin: w.weightMin,
						weightMax: w.weightMax
					}))
				});
			}
			const weights = await prisma.mockExamTopicWeight.findMany({
				where: { courseId },
				include: { volume: true },
				orderBy: [{ session: 'asc' }, { createdAt: 'asc' }]
			});
			return res.json({ weights });
		} catch (err) {
			console.error('Save weights error:', err);
			return res.status(500).json({ error: 'Failed to save weights' });
		}
	});

	// Student: Get mock exam weight breakdown for a course (for instruction page)
	router.get('/mock/weight-breakdown/:courseId', requireAuth(), async (req, res) => {
		try {
			const { courseId } = req.params;
			const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, level: true, examConditions: true } });
			if (!course) return res.status(404).json({ error: 'Course not found' });

			const level = course.level || 'LEVEL1';
			const defaults = MOCK_DEFAULTS[level] || MOCK_DEFAULTS.LEVEL1;

			const allWeights = await prisma.mockExamTopicWeight.findMany({
				where: { courseId },
				include: { volume: { select: { id: true, name: true, description: true, isPathway: true } } },
				orderBy: [{ session: 'asc' }, { createdAt: 'asc' }]
			});

			// Pathway filtering: only include student's chosen pathway, exclude others
			const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { pathwayVolumeId: true } });
			const weights = allWeights.filter(w => {
				if (!w.volume?.isPathway) return true;
				if (!user?.pathwayVolumeId) return true;
				return w.volumeId === user.pathwayVolumeId;
			});

			let breakdown;
			if (defaults.sessions === 2 && (defaults.questionsPerSession || defaults.itemSetsPerSession || defaults.totalItemSets)) {
				// L1/L2/L3: weights are % of total. Compute per-session targets.
				// L1: 90 per session (180 total), L2: 11 per session (22 total), L3: 11 per session (22 total)
				const totalTarget = defaults.questionsPerSession ? defaults.questionsPerSession * 2
					: defaults.itemSetsPerSession ? defaults.itemSetsPerSession * 2
					: defaults.totalItemSets || 11;
				const perSession = Math.ceil(totalTarget / 2);

				// For each weight, compute raw target from the full total
				const raw = weights.map(w => {
					const mid = (w.weightMin + w.weightMax) / 2;
					return { ...w, rawTarget: Math.max(1, Math.round((mid / 100) * totalTarget)) };
				});

				// Group by session to normalize each session to exactly perSession
				const sessions = { 1: [], 2: [], 0: [] };
				for (const r of raw) sessions[r.session ?? 0]?.push(r) || sessions[0].push(r);

				// Unassigned (session=0) volumes split evenly: half to S1, half to S2
				for (const r of sessions[0]) {
					const s1Half = Math.ceil(r.rawTarget / 2);
					sessions[1].push({ ...r, rawTarget: s1Half, session: 1 });
					sessions[2].push({ ...r, rawTarget: r.rawTarget - s1Half, session: 2 });
				}

				// Normalize each session so targets sum to exactly perSession
				const normalizeSession = (items, target) => {
					const rawSum = items.reduce((s, i) => s + i.rawTarget, 0);
					if (rawSum === 0 || items.length === 0) return items;
					let assigned = items.map(i => ({ ...i, estQuestions: Math.max(1, Math.round((i.rawTarget / rawSum) * target)) }));
					let sum = assigned.reduce((s, i) => s + i.estQuestions, 0);
					// Adjust the largest bucket to hit exact target
					while (sum !== target && assigned.length > 0) {
						assigned.sort((a, b) => b.estQuestions - a.estQuestions);
						assigned[0].estQuestions += (target - sum > 0 ? 1 : -1);
						sum = assigned.reduce((s, i) => s + i.estQuestions, 0);
					}
					return assigned;
				};

				const s1Norm = normalizeSession(sessions[1], perSession);
				const s2Norm = normalizeSession(sessions[2], perSession);

				// For L1 and L3: return per-session breakdown (frontend shows separate session tables)
				// For L2: aggregate by volume to avoid duplicates (frontend shows single table)
				if (level === 'LEVEL1' || level === 'LEVEL3') {
					// Return per-session breakdown so frontend shows separate session tables
					breakdown = [...s1Norm, ...s2Norm].map(w => ({
						volumeId: w.volumeId,
						volumeName: w.volume?.description ? `${w.volume.description} (${w.volume.name})` : (w.volume?.name || 'Unknown'),
						session: w.session,
						weightMin: w.weightMin,
						weightMax: w.weightMax,
						estimatedQuestions: w.estQuestions
					}));
				} else {
					// Aggregate by volumeId for L2
					const volumeMap = new Map();
					for (const w of [...s1Norm, ...s2Norm]) {
						const vid = w.volumeId;
						if (!volumeMap.has(vid)) {
							volumeMap.set(vid, {
								volumeId: vid,
								volumeName: w.volume?.description ? `${w.volume.description} (${w.volume.name})` : (w.volume?.name || 'Unknown'),
								weightMin: w.weightMin,
								weightMax: w.weightMax,
								estimatedQuestions: 0
							});
						}
						volumeMap.get(vid).estimatedQuestions += w.estQuestions;
					}
					breakdown = Array.from(volumeMap.values());
				}
			} else {
				// L3 or single-session: simple calculation
				const totalQuestions = defaults.totalQuestions || 55;
				breakdown = weights.map(w => {
					const midWeight = (w.weightMin + w.weightMax) / 2 / 100;
					const estQuestions = Math.max(1, Math.round(totalQuestions * midWeight));
					return {
						volumeId: w.volumeId,
						volumeName: w.volume?.description ? `${w.volume.description} (${w.volume.name})` : (w.volume?.name || 'Unknown'),
						session: w.session,
						weightMin: w.weightMin,
						weightMax: w.weightMax,
						estimatedQuestions: estQuestions
					};
				});
			}

			return res.json({ course, defaults, breakdown });
		} catch (err) {
			console.error('Weight breakdown error:', err);
			return res.status(500).json({ error: 'Failed to fetch weight breakdown' });
		}
	});

	// Student: Get mock exam eligible courses (enrolled courses that have topic weights configured)
	router.get('/mock/eligible-courses', requireAuth(), async (req, res) => {
		try {
			// Step 1: Get all enrollments for this user (any status)
			const enrollments = await prisma.enrollment.findMany({
				where: {
					userId: req.user.id
				},
				include: { course: true },
				orderBy: { createdAt: 'desc' }
			});
			console.log(`[eligible-courses] User ${req.user.id}: ${enrollments.length} enrollments found`);

			// Step 2: Get all courses that have mock exam weights configured (regardless of enrollment)
			const allWeights = await prisma.mockExamTopicWeight.findMany({
				select: { courseId: true },
				distinct: ['courseId']
			});
			const allWeightCourseIds = new Set(allWeights.map(w => w.courseId));
			console.log(`[eligible-courses] Courses with weights: ${[...allWeightCourseIds].join(', ')}`);

			// Step 3: Filter enrolled courses that have weights
			const courses = enrollments
				.filter(e => allWeightCourseIds.has(e.courseId))
				.map(e => ({
					...e.course,
					enrollmentStatus: e.status,
					enrolledAt: e.createdAt
				}));

			if (courses.length === 0 && enrollments.length > 0) {
				const enrolledCourseIds = enrollments.map(e => e.courseId);
				console.log(`[eligible-courses] No match. Enrolled courseIds: ${enrolledCourseIds.join(', ')} | Weighted courseIds: ${[...allWeightCourseIds].join(', ')}`);
			}

			return res.json({ courses });
		} catch (err) {
			console.error('[eligible-courses] Error:', err);
			return res.status(500).json({ error: 'Failed to fetch eligible courses' });
		}
	});

	// Student: Create a mock exam
	router.post('/mock/create', requireAuth(), async (req, res) => {
		const schema = z.object({ courseId: z.string() });
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const { courseId } = parse.data;
			const course = await prisma.course.findUnique({ where: { id: courseId } });
			if (!course) return res.status(404).json({ error: 'Course not found', advice: 'Please go back and select a valid course.' });

			// Check enrollment (any status counts)
			const enrolled = await prisma.enrollment.findUnique({
				where: { userId_courseId: { userId: req.user.id, courseId } }
			});
			if (!enrolled) {
				return res.status(403).json({ error: 'You are not enrolled in this course.', advice: 'Please enrol in the course first, then try creating a mock exam again.' });
			}

			// Reconcile due lifecycle state immediately, then only block on a truly
			// active examination. Pending/scheduled/future/terminal mocks never block.
			await safestUserSweep(req.user.id);
			const activeConflict = await findActiveExamConflict(prisma, req.user.id);
			if (activeConflict) return res.status(409).json(activeConflictResponse(activeConflict));

			const level = course.level || 'LEVEL1';
			const defaults = MOCK_DEFAULTS[level] || MOCK_DEFAULTS.LEVEL1;

			// Get topic weights
			const allWeights = await prisma.mockExamTopicWeight.findMany({
				where: { courseId },
				include: { volume: { include: { modules: { include: { topics: true } } } } }
			});
			if (allWeights.length === 0) return res.status(400).json({ error: 'Mock exam topic weights have not been configured for this course yet.', advice: 'Please contact your course administrator to set up mock exam weights.' });

			// Pathway filtering: if student has a pathwayVolumeId, exclude other pathway volumes
			// For courses with pathway volumes, REQUIRE the student to have a pathway selected
			const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { pathwayVolumeId: true } });
			const hasPathwayVolumes = allWeights.some(w => w.volume?.isPathway);
			if (hasPathwayVolumes && !user?.pathwayVolumeId) {
				return res.status(400).json({
					error: 'You must select a pathway before creating a mock exam for this course.',
					advice: 'Please go to your Profile and choose your pathway, then try again.',
					code: 'PATHWAY_REQUIRED'
				});
			}
			const weights = allWeights.filter(w => {
				if (!w.volume?.isPathway) return true; // non-pathway volumes always included
				if (!user?.pathwayVolumeId) return true; // no preference set -> include all (shouldn't reach here with enforcement above)
				return w.volumeId === user.pathwayVolumeId; // only include student's chosen pathway
			});
			if (weights.length === 0) return res.status(400).json({ error: 'No topic weights match your pathway selection.', advice: 'Please check your pathway setting in your profile.' });

			// Build topic pool: map volumeId -> array of topic IDs
			const volumeTopicMap = {};
			for (const w of weights) {
				const topicIds = (w.volume?.modules || []).flatMap(m => (m.topics || []).map(t => t.id));
				volumeTopicMap[w.volumeId] = topicIds;
			}

			// Select questions based on weights, respecting target count and deduplicating
			async function selectWeightedQuestions(weightRows, totalQuestions, questionType, excludeIds = new Set(), { childrenPerItem = null } = {}) {
				if (weightRows.length === 0) return [];

				// Step 1: Calculate proportional target per weight row
				const totalWeight = weightRows.reduce((sum, sw) => sum + (sw.weightMin + sw.weightMax) / 2, 0);
				const weightTargets = weightRows.map(sw => {
					const midWeight = (sw.weightMin + sw.weightMax) / 2;
					const proportion = totalWeight > 0 ? midWeight / totalWeight : 1 / weightRows.length;
					return { ...sw, target: Math.max(1, Math.round(totalQuestions * proportion)) };
				});

				// Step 2: Fetch and select questions per weight row
				const usedIds = new Set(excludeIds);
				const selectedParents = []; // { id, type } for each selected parent question

				for (const sw of weightTargets) {
					const topicIds = volumeTopicMap[sw.volumeId] || [];
					if (topicIds.length === 0) continue;

					let where = { topicId: { in: topicIds }, parentId: null, id: { notIn: [...usedIds] } };
					if (questionType === 'MCQ') {
						where.type = 'MCQ';
					} else if (questionType === 'VIGNETTE_MCQ') {
						where.type = 'VIGNETTE_MCQ';
					} else if (questionType === 'CONSTRUCTED_RESPONSE') {
						where.type = 'CONSTRUCTED_RESPONSE';
					} else if (questionType === 'MIXED_VIGNETTE') {
						where.type = { in: ['VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE'] };
					}

					// If childrenPerItem is set, only select parents that have enough children
					const includeChildren = childrenPerItem ? { _count: { select: { children: true } } } : {};
					const available = await prisma.question.findMany({
						where,
						select: { id: true, type: true, ...includeChildren }
					});

					// Filter: only parents with at least childrenPerItem children
					const filtered = childrenPerItem
						? available.filter(q => (q._count?.children || 0) >= childrenPerItem)
						: available;

					shuffleInPlace(filtered);
					// Take up to target, or all available if fewer
					const picked = filtered.slice(0, sw.target);
					for (const q of picked) {
						usedIds.add(q.id);
						selectedParents.push(q);
					}
				}

				// Step 3: If we have more than totalQuestions, trim; if fewer, that's all we have
				shuffleInPlace(selectedParents);
				const finalParents = selectedParents.slice(0, totalQuestions);

				// Step 4: Build final ID list — for vignette/bundle parents, include ONLY children
				// (children reference parent via relation, so frontend gets vignetteText from question.parent)
				const allQuestionIds = [];
				for (const q of finalParents) {
					if (q.type === 'VIGNETTE_MCQ' || q.type === 'CONSTRUCTED_RESPONSE') {
						const children = await prisma.question.findMany({
							where: { parentId: q.id },
							select: { id: true },
							orderBy: { orderIndex: 'asc' }
						});
						// If childrenPerItem is set, take exactly that many; otherwise take all
						const childSlice = childrenPerItem ? children.slice(0, childrenPerItem) : children;
						for (const c of childSlice) allQuestionIds.push(c.id);
					} else {
						allQuestionIds.push(q.id);
					}
				}
				return allQuestionIds;
			}

			let s1Ids = [], s2Ids = [], s1Minutes = 0, s2Minutes = 0;

			if (level === 'LEVEL3') {
				// L3: Two sessions of 11 item sets each (22 total)
				// Session 1: 6 VIGNETTE_MCQ + 5 CONSTRUCTED_RESPONSE
				// Session 2: 5 VIGNETTE_MCQ + 6 CONSTRUCTED_RESPONSE
				// 1 item set per session is secretly excluded from marking after submission
				const s1V = defaults.s1Vignette || 6;
				const s1C = defaults.s1Constructed || 5;
				const s2V = defaults.s2Vignette || 5;
				const s2C = defaults.s2Constructed || 6;

				// Select vignette MCQ parents and constructed response parents separately
				const vignetteIds = await selectWeightedQuestions(weights, s1V + s2V, 'VIGNETTE_MCQ', new Set());
				const usedParentIds = new Set();
				// Track which parent IDs were used so constructed response doesn't duplicate
				const vigQs = await prisma.question.findMany({ where: { id: { in: vignetteIds } }, select: { id: true, parentId: true } });
				for (const q of vigQs) if (q.parentId) usedParentIds.add(q.parentId);

				const constructedIds = await selectWeightedQuestions(weights, s1C + s2C, 'CONSTRUCTED_RESPONSE', usedParentIds);

				// Group child IDs by parentId
				const groupByParent = async (childIds) => {
					const allQs = await prisma.question.findMany({ where: { id: { in: childIds } }, select: { id: true, parentId: true } });
					const qMap = new Map(allQs.map(q => [q.id, q]));
					const groupMap = new Map();
					const groupOrder = [];
					for (const id of childIds) {
						const q = qMap.get(id);
						const pid = q?.parentId;
						if (!pid) continue;
						if (!groupMap.has(pid)) { groupMap.set(pid, []); groupOrder.push(pid); }
						groupMap.get(pid).push(id);
					}
					return groupOrder.map(pid => ({ parentId: pid, childIds: groupMap.get(pid) }));
				};

				const vignetteGroups = await groupByParent(vignetteIds);
				const constructedGroups = await groupByParent(constructedIds);
				shuffleInPlace(vignetteGroups);
				shuffleInPlace(constructedGroups);

				// Split: S1 gets s1V vignettes + s1C constructed, S2 gets the rest
				const s1VigGroups = vignetteGroups.slice(0, s1V);
				const s2VigGroups = vignetteGroups.slice(s1V, s1V + s2V);
				const s1ConGroups = constructedGroups.slice(0, s1C);
				const s2ConGroups = constructedGroups.slice(s1C, s1C + s2C);

				const s1AllGroups = [...s1VigGroups, ...s1ConGroups];
				const s2AllGroups = [...s2VigGroups, ...s2ConGroups];
				shuffleInPlace(s1AllGroups);
				shuffleInPlace(s2AllGroups);

				s1Ids = s1AllGroups.flatMap(g => g.childIds);
				s2Ids = s2AllGroups.flatMap(g => g.childIds);
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;

				// Pick 1 random item set per session to exclude from marking
				const s1ExcludeGroup = s1AllGroups.length > 0 ? s1AllGroups[Math.floor(Math.random() * s1AllGroups.length)] : null;
				const s2ExcludeGroup = s2AllGroups.length > 0 ? s2AllGroups[Math.floor(Math.random() * s2AllGroups.length)] : null;
				// Store excluded parent IDs for later use in exam creation
				req._l3ExcludedParentIds = {
					s1: s1ExcludeGroup ? s1ExcludeGroup.parentId : null,
					s2: s2ExcludeGroup ? s2ExcludeGroup.parentId : null,
					s1ChildIds: s1ExcludeGroup ? s1ExcludeGroup.childIds : [],
					s2ChildIds: s2ExcludeGroup ? s2ExcludeGroup.childIds : []
				};

				console.log(`[mock-create] L3: S1=${s1AllGroups.length} item sets (${s1V}V+${s1C}C, ${s1Ids.length} Qs), S2=${s2AllGroups.length} item sets (${s2V}V+${s2C}C, ${s2Ids.length} Qs)`);
				console.log(`[mock-create] L3 excluded from marking: S1 parent=${s1ExcludeGroup?.parentId}, S2 parent=${s2ExcludeGroup?.parentId}`);
			} else if (level === 'LEVEL2') {
				// L2: Two sessions of 11 vignette item sets each (22 total), 132 min each
				// All topics can appear in either or both sessions
				// Each item set = 1 vignette parent + exactly 4 child sub-questions
				const totalItemSets = (defaults.itemSetsPerSession || 11) * 2;
				const allItemSetIds = await selectWeightedQuestions(weights, totalItemSets, defaults.questionType, new Set(), { childrenPerItem: 4 });

				// allItemSetIds contains only child question IDs (parents excluded)
				// Group children by their parentId to form item set groups
				const allQs = await prisma.question.findMany({
					where: { id: { in: allItemSetIds } },
					select: { id: true, parentId: true }
				});
				const qMap = new Map(allQs.map(q => [q.id, q]));

				// Group by parentId, preserving order within each group
				const groupMap = new Map(); // parentId -> [childId, ...]
				const groupOrder = []; // track insertion order of parentIds
				for (const id of allItemSetIds) {
					const q = qMap.get(id);
					const pid = q?.parentId;
					if (!pid) continue; // skip any orphan
					if (!groupMap.has(pid)) {
						groupMap.set(pid, []);
						groupOrder.push(pid);
					}
					groupMap.get(pid).push(id);
				}
				const itemSetGroups = groupOrder.map(pid => groupMap.get(pid));

				// Validate item set count
				console.log(`[mock-create] L2: Found ${itemSetGroups.length} item set groups from ${allItemSetIds.length} total IDs (target: ${totalItemSets} item sets)`);
				if (itemSetGroups.length < totalItemSets) {
					console.warn(`[mock-create] L2: Only ${itemSetGroups.length} vignette item sets available (need ${totalItemSets}). The question bank may not have enough qualifying vignettes with ${4} sub-questions each.`);
				}

				// Shuffle and split into 2 sessions of exactly perSession each
				shuffleInPlace(itemSetGroups);
				const perSession = defaults.itemSetsPerSession || 11;
				const s1Groups = itemSetGroups.slice(0, perSession);
				const s2Groups = itemSetGroups.slice(perSession, perSession * 2);

				s1Ids = s1Groups.flat();
				s2Ids = s2Groups.flat();
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;

				console.log(`[mock-create] L2 sessions: S1=${s1Groups.length} item sets (${s1Ids.length} Qs), S2=${s2Groups.length} item sets (${s2Ids.length} Qs)`);
			} else {
				// L1: Two sessions of 90 MCQs each (180 total), 135 min each
				// IMPORTANT: Volume weight percentages apply to the TOTAL of 180 questions.
				// We normalize per-session targets so each session sums to exactly 90.
				const perSession = defaults.questionsPerSession || 90;
				const totalTarget = perSession * 2; // 180
				const usedIds = new Set();

				// Helper: pick N MCQ parents from a volume's topics, excluding already-used IDs
				const pickFromVolume = async (volumeId, count) => {
					if (count <= 0) return [];
					const topicIds = volumeTopicMap[volumeId] || [];
					if (topicIds.length === 0) return [];
					const available = await prisma.question.findMany({
						where: { topicId: { in: topicIds }, parentId: null, type: 'MCQ', id: { notIn: [...usedIds] } },
						select: { id: true }
					});
					shuffleInPlace(available);
					const picked = available.slice(0, count).map(q => q.id);
					for (const id of picked) usedIds.add(id);
					return picked;
				};

				// Helper: pick N MCQ questions from ALL course topics (for padding)
				const allCourseTopicIds = Object.values(volumeTopicMap).flat();
				const pickFromPool = async (count) => {
					if (count <= 0) return [];
					const available = await prisma.question.findMany({
						where: { topicId: { in: allCourseTopicIds }, parentId: null, type: 'MCQ', id: { notIn: [...usedIds] } },
						select: { id: true }
					});
					shuffleInPlace(available);
					const picked = available.slice(0, count).map(q => q.id);
					for (const id of picked) usedIds.add(id);
					return picked;
				};

				// Compute raw volume targets from 180 total
				const rawTargets = weights.map(w => {
					const mid = (w.weightMin + w.weightMax) / 2;
					return { ...w, rawTarget: Math.max(1, Math.round((mid / 100) * totalTarget)) };
				});

				// Split by session and split unassigned volumes evenly
				const s1Weights = [], s2Weights = [];
				for (const vt of rawTargets) {
					if (vt.session === 1) {
						s1Weights.push({ ...vt });
					} else if (vt.session === 2) {
						s2Weights.push({ ...vt });
					} else {
						const s1Half = Math.ceil(vt.rawTarget / 2);
						s1Weights.push({ ...vt, rawTarget: s1Half });
						s2Weights.push({ ...vt, rawTarget: vt.rawTarget - s1Half });
					}
				}

				// Normalize each session's targets so they sum to exactly perSession (90)
				const normalizeTargets = (items, target) => {
					const rawSum = items.reduce((s, i) => s + i.rawTarget, 0);
					if (rawSum === 0 || items.length === 0) return items;
					let assigned = items.map(i => ({ ...i, normalizedTarget: Math.max(1, Math.round((i.rawTarget / rawSum) * target)) }));
					let sum = assigned.reduce((s, i) => s + i.normalizedTarget, 0);
					while (sum !== target && assigned.length > 0) {
						assigned.sort((a, b) => b.normalizedTarget - a.normalizedTarget);
						assigned[0].normalizedTarget += (target - sum > 0 ? 1 : -1);
						sum = assigned.reduce((s, i) => s + i.normalizedTarget, 0);
					}
					return assigned;
				};

				const s1Norm = normalizeTargets(s1Weights, perSession);
				const s2Norm = normalizeTargets(s2Weights, perSession);

				console.log(`[mock-create] L1 S1 normalized targets:`, s1Norm.map(v => `vol=${v.volumeId} target=${v.normalizedTarget}`));
				console.log(`[mock-create] L1 S2 normalized targets:`, s2Norm.map(v => `vol=${v.volumeId} target=${v.normalizedTarget}`));

				// Pick questions per volume for each session
				const s1Selected = [];
				for (const vt of s1Norm) {
					s1Selected.push(...await pickFromVolume(vt.volumeId, vt.normalizedTarget));
				}
				const s2Selected = [];
				for (const vt of s2Norm) {
					s2Selected.push(...await pickFromVolume(vt.volumeId, vt.normalizedTarget));
				}

				// Pad shortfall from general pool if a volume didn't have enough questions
				if (s1Selected.length < perSession) {
					console.log(`[mock-create] L1 S1 shortfall: ${perSession - s1Selected.length} — padding from pool`);
					s1Selected.push(...await pickFromPool(perSession - s1Selected.length));
				}
				if (s2Selected.length < perSession) {
					console.log(`[mock-create] L1 S2 shortfall: ${perSession - s2Selected.length} — padding from pool`);
					s2Selected.push(...await pickFromPool(perSession - s2Selected.length));
				}

				shuffleInPlace(s1Selected);
				shuffleInPlace(s2Selected);
				s1Ids = s1Selected.slice(0, perSession);
				s2Ids = s2Selected.slice(0, perSession);
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;

				console.log(`[mock-create] L1 final: S1=${s1Ids.length} Qs, S2=${s2Ids.length} Qs (target ${perSession} each)`);
			}

			if (s1Ids.length === 0 && s2Ids.length === 0) {
				return res.status(400).json({ error: 'No questions found in the question bank for this course.', advice: 'Please ask your administrator to add questions to this course, then try again.' });
			}

			// Log how many questions were selected
			const actualTotal = s1Ids.length + s2Ids.length;
			console.log(`[mock-create] Selected ${actualTotal} question IDs total for ${course.name} (${level}). S1=${s1Ids.length}, S2=${s2Ids.length}`);

			// For L3, store excluded question IDs (children of excluded item sets) on each session exam
			const l3Excluded = req._l3ExcludedParentIds || {};

			// Transactional re-check prevents two tabs from creating/starting around
			// the same time; terminal/expired records never block the new attempt.
			const creationResult = await withUserExamLock(prisma, req.user.id, async (tx) => {
				const conflict = await findActiveExamConflict(tx, req.user.id);
				if (conflict) return { conflict };
				const exam1 = s1Ids.length > 0 ? await tx.exam.create({
					data: {
						name: `${course.name} Mock - Session 1`,
						level: course.level,
						timeLimitMinutes: s1Minutes,
						type: 'MOCK',
						active: true,
						createdById: req.user.id,
						...(l3Excluded.s1ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s1ChildIds) } : {})
					}
				}) : null;
				if (exam1 && s1Ids.length > 0) {
					await tx.examQuestion.createMany({
						data: s1Ids.map((qid, idx) => ({ examId: exam1.id, questionId: qid, order: idx + 1 }))
					});
				}
				const exam2 = s2Ids.length > 0 ? await tx.exam.create({
					data: {
						name: `${course.name} Mock - Session 2`,
						level: course.level,
						timeLimitMinutes: s2Minutes,
						type: 'MOCK',
						active: true,
						createdById: req.user.id,
						...(l3Excluded.s2ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s2ChildIds) } : {})
					}
				}) : null;
				if (exam2 && s2Ids.length > 0) {
					await tx.examQuestion.createMany({
						data: s2Ids.map((qid, idx) => ({ examId: exam2.id, questionId: qid, order: idx + 1 }))
					});
				}
				const mockExamData = {
					user: { connect: { id: req.user.id } },
					course: { connect: { id: courseId } },
					breakMinutes: defaults.breakMinutes || 30,
					session1Minutes: s1Minutes,
					session2Minutes: s2Minutes || 0,
					status: 'PENDING',
					isScheduled: false
				};
				if (exam1) mockExamData.session1Exam = { connect: { id: exam1.id } };
				if (exam2) mockExamData.session2Exam = { connect: { id: exam2.id } };
				const mockExam = await tx.mockExam.create({ data: mockExamData });
				return { mockExam };
			});
			if (creationResult.conflict) {
				return res.status(409).json(activeConflictResponse(creationResult.conflict));
			}
			const mockExam = creationResult.mockExam;

			// Fetch the created mock exam with full details for the frontend
			const fullMockExam = await prisma.mockExam.findUnique({
				where: { id: mockExam.id },
				include: {
					course: { select: { id: true, name: true, level: true, examConditions: true } },
					session1Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } } } },
					session2Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } } } }
				}
			});

			return res.status(201).json({ mockExam: fullMockExam });
		} catch (err) {
			console.error('Mock exam creation error:', err);
			let userMessage = 'Failed to create mock exam. Please try again later.';
			let userAdvice = 'If this problem persists, please contact your course administrator.';
			if (err.code === 'P2003' || err.message?.includes('Foreign key')) {
				userMessage = 'Some questions referenced by the exam weights no longer exist.';
				userAdvice = 'Please ask your administrator to regenerate questions for this course, then try again.';
			} else if (err.code === 'P2002') {
				userMessage = 'A duplicate record was detected.';
				userAdvice = 'You may already have a mock exam in progress. Check your mock exams list and cancel any stale ones before trying again.';
			} else if (err.code === 'P2025') {
				userMessage = 'A required record was not found during creation.';
				userAdvice = 'Please refresh the page and try again. If the issue persists, contact your administrator.';
			}
			return res.status(500).json({ error: userMessage, advice: userAdvice });
		}
	});

	// ==========================================
	// ADMIN: Schedule mock exams for students
	// ==========================================
	router.post('/mock/schedule', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		const schema = z.object({
			courseId: z.string(),
			studentIds: z.array(z.string()).min(1),
			title: z.string().min(1).max(200),
			availableFrom: z.string().optional(),
			availableUntil: z.string().optional()
		});
		const parse = schema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const { courseId, studentIds, title, availableFrom, availableUntil } = parse.data;
			const fromDate = availableFrom ? new Date(availableFrom) : null;
			const untilDate = availableUntil ? new Date(availableUntil) : null;
			if ((availableFrom && Number.isNaN(fromDate.getTime())) || (availableUntil && Number.isNaN(untilDate.getTime()))) {
				return res.status(400).json({ error: 'Invalid availability date.' });
			}
			if (fromDate && untilDate && untilDate <= fromDate) {
				return res.status(400).json({ error: 'Availability end must be after the start date.' });
			}
			const course = await prisma.course.findUnique({ where: { id: courseId } });
			if (!course) return res.status(404).json({ error: 'Course not found' });

			const level = course.level || 'LEVEL1';
			const defaults = MOCK_DEFAULTS[level] || MOCK_DEFAULTS.LEVEL1;

			// Get topic weights
			const allWeights = await prisma.mockExamTopicWeight.findMany({
				where: { courseId },
				include: { volume: { include: { modules: { include: { topics: true } } } } }
			});
			if (allWeights.length === 0) return res.status(400).json({ error: 'Mock exam topic weights have not been configured for this course.' });

			// For admin-scheduled mocks, pathway filtering is not applied at this stage.
			// Admin mocks use a shared question set; per-student pathway filtering happens 
			// at the student-create level. For scheduled mocks we use all weights.
			const weights = allWeights;

			// Build topic pool
			const volumeTopicMap = {};
			for (const w of weights) {
				const topicIds = (w.volume?.modules || []).flatMap(m => (m.topics || []).map(t => t.id));
				volumeTopicMap[w.volumeId] = topicIds;
			}

			// Weighted question selector (same logic as student create)
			async function selectWeightedQuestions(weightRows, totalQuestions, questionType, excludeIds = new Set(), { childrenPerItem = null } = {}) {
				if (weightRows.length === 0) return [];
				const totalWeight = weightRows.reduce((sum, sw) => sum + (sw.weightMin + sw.weightMax) / 2, 0);
				const weightTargets = weightRows.map(sw => {
					const midWeight = (sw.weightMin + sw.weightMax) / 2;
					const proportion = totalWeight > 0 ? midWeight / totalWeight : 1 / weightRows.length;
					return { ...sw, target: Math.max(1, Math.round(totalQuestions * proportion)) };
				});
				const usedIds = new Set(excludeIds);
				const selectedParents = [];
				for (const sw of weightTargets) {
					const topicIds = volumeTopicMap[sw.volumeId] || [];
					if (topicIds.length === 0) continue;
					let where = { topicId: { in: topicIds }, parentId: null, id: { notIn: [...usedIds] } };
					if (questionType === 'MCQ') where.type = 'MCQ';
					else if (questionType === 'VIGNETTE_MCQ') where.type = 'VIGNETTE_MCQ';
					else if (questionType === 'CONSTRUCTED_RESPONSE') where.type = 'CONSTRUCTED_RESPONSE';
					else if (questionType === 'MIXED_VIGNETTE') where.type = { in: ['VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE'] };
					const includeChildren = childrenPerItem ? { _count: { select: { children: true } } } : {};
					const available = await prisma.question.findMany({ where, select: { id: true, type: true, ...includeChildren } });
					const filtered = childrenPerItem ? available.filter(q => (q._count?.children || 0) >= childrenPerItem) : available;
					shuffleInPlace(filtered);
					const picked = filtered.slice(0, sw.target);
					for (const q of picked) { usedIds.add(q.id); selectedParents.push(q); }
				}
				shuffleInPlace(selectedParents);
				const finalParents = selectedParents.slice(0, totalQuestions);
				const allQuestionIds = [];
				for (const q of finalParents) {
					if (q.type === 'VIGNETTE_MCQ' || q.type === 'CONSTRUCTED_RESPONSE') {
						const children = await prisma.question.findMany({ where: { parentId: q.id }, select: { id: true }, orderBy: { orderIndex: 'asc' } });
						const childSlice = childrenPerItem ? children.slice(0, childrenPerItem) : children;
						for (const c of childSlice) allQuestionIds.push(c.id);
					} else {
						allQuestionIds.push(q.id);
					}
				}
				return allQuestionIds;
			}

			// Select questions once — all students get the same exam
			let s1Ids = [], s2Ids = [], s1Minutes = 0, s2Minutes = 0;

			if (level === 'LEVEL3') {
				// L3: Two sessions of 11 item sets each (22 total)
				// Session 1: 6 VIGNETTE_MCQ + 5 CONSTRUCTED_RESPONSE
				// Session 2: 5 VIGNETTE_MCQ + 6 CONSTRUCTED_RESPONSE
				const s1V = defaults.s1Vignette || 6;
				const s1C = defaults.s1Constructed || 5;
				const s2V = defaults.s2Vignette || 5;
				const s2C = defaults.s2Constructed || 6;

				const groupByParent = async (childIds) => {
					const allQs = await prisma.question.findMany({ where: { id: { in: childIds } }, select: { id: true, parentId: true } });
					const qMap = new Map(allQs.map(q => [q.id, q]));
					const gMap = new Map(); const gOrder = [];
					for (const id of childIds) { const q = qMap.get(id); const pid = q?.parentId; if (!pid) continue; if (!gMap.has(pid)) { gMap.set(pid, []); gOrder.push(pid); } gMap.get(pid).push(id); }
					return gOrder.map(pid => ({ parentId: pid, childIds: gMap.get(pid) }));
				};

				const vignetteIds = await selectWeightedQuestions(weights, s1V + s2V, 'VIGNETTE_MCQ', new Set());
				const usedParentIds = new Set();
				const vigQs = await prisma.question.findMany({ where: { id: { in: vignetteIds } }, select: { id: true, parentId: true } });
				for (const q of vigQs) if (q.parentId) usedParentIds.add(q.parentId);
				const constructedIds = await selectWeightedQuestions(weights, s1C + s2C, 'CONSTRUCTED_RESPONSE', usedParentIds);

				const vignetteGroups = await groupByParent(vignetteIds);
				const constructedGroups = await groupByParent(constructedIds);
				shuffleInPlace(vignetteGroups);
				shuffleInPlace(constructedGroups);

				const s1AllGroups = [...vignetteGroups.slice(0, s1V), ...constructedGroups.slice(0, s1C)];
				const s2AllGroups = [...vignetteGroups.slice(s1V, s1V + s2V), ...constructedGroups.slice(s1C, s1C + s2C)];
				shuffleInPlace(s1AllGroups);
				shuffleInPlace(s2AllGroups);

				s1Ids = s1AllGroups.flatMap(g => g.childIds);
				s2Ids = s2AllGroups.flatMap(g => g.childIds);
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;

				// Pick 1 random item set per session to exclude from marking
				const s1ExcludeGroup = s1AllGroups.length > 0 ? s1AllGroups[Math.floor(Math.random() * s1AllGroups.length)] : null;
				const s2ExcludeGroup = s2AllGroups.length > 0 ? s2AllGroups[Math.floor(Math.random() * s2AllGroups.length)] : null;
				req._l3ExcludedParentIds = {
					s1ChildIds: s1ExcludeGroup ? s1ExcludeGroup.childIds : [],
					s2ChildIds: s2ExcludeGroup ? s2ExcludeGroup.childIds : []
				};
				console.log(`[mock-schedule] L3: S1=${s1AllGroups.length} (${s1V}V+${s1C}C), S2=${s2AllGroups.length} (${s2V}V+${s2C}C)`);
			} else if (level === 'LEVEL2') {
				const totalItemSets = (defaults.itemSetsPerSession || 11) * 2;
				const allItemSetIds = await selectWeightedQuestions(weights, totalItemSets, defaults.questionType, new Set(), { childrenPerItem: 4 });
				const allQs = await prisma.question.findMany({ where: { id: { in: allItemSetIds } }, select: { id: true, parentId: true } });
				const qMap = new Map(allQs.map(q => [q.id, q]));
				const groupMap = new Map();
				const groupOrder = [];
				for (const id of allItemSetIds) {
					const q = qMap.get(id);
					const pid = q?.parentId;
					if (!pid) continue;
					if (!groupMap.has(pid)) { groupMap.set(pid, []); groupOrder.push(pid); }
					groupMap.get(pid).push(id);
				}
				const itemSetGroups = groupOrder.map(pid => groupMap.get(pid));
				shuffleInPlace(itemSetGroups);
				const perSession = defaults.itemSetsPerSession || 11;
				s1Ids = itemSetGroups.slice(0, perSession).flat();
				s2Ids = itemSetGroups.slice(perSession, perSession * 2).flat();
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;
			} else {
				// L1 — normalize per-session targets to exactly 90
				const perSession = defaults.questionsPerSession || 90;
				const totalTarget = perSession * 2;
				const usedIds = new Set();
				const pickFromVolume = async (volumeId, count) => {
					if (count <= 0) return [];
					const topicIds = volumeTopicMap[volumeId] || [];
					if (topicIds.length === 0) return [];
					const available = await prisma.question.findMany({ where: { topicId: { in: topicIds }, parentId: null, type: 'MCQ', id: { notIn: [...usedIds] } }, select: { id: true } });
					shuffleInPlace(available);
					const picked = available.slice(0, count).map(q => q.id);
					for (const id of picked) usedIds.add(id);
					return picked;
				};
				const allCourseTopicIds = Object.values(volumeTopicMap).flat();
				const pickFromPool = async (count) => {
					if (count <= 0) return [];
					const available = await prisma.question.findMany({ where: { topicId: { in: allCourseTopicIds }, parentId: null, type: 'MCQ', id: { notIn: [...usedIds] } }, select: { id: true } });
					shuffleInPlace(available);
					const picked = available.slice(0, count).map(q => q.id);
					for (const id of picked) usedIds.add(id);
					return picked;
				};
				const rawTargets = weights.map(w => {
					const mid = (w.weightMin + w.weightMax) / 2;
					return { ...w, rawTarget: Math.max(1, Math.round((mid / 100) * totalTarget)) };
				});
				const s1Weights = [], s2Weights = [];
				for (const vt of rawTargets) {
					if (vt.session === 1) { s1Weights.push({ ...vt }); }
					else if (vt.session === 2) { s2Weights.push({ ...vt }); }
					else { const h = Math.ceil(vt.rawTarget / 2); s1Weights.push({ ...vt, rawTarget: h }); s2Weights.push({ ...vt, rawTarget: vt.rawTarget - h }); }
				}
				const normalizeTargets = (items, target) => {
					const rawSum = items.reduce((s, i) => s + i.rawTarget, 0);
					if (rawSum === 0 || items.length === 0) return items;
					let assigned = items.map(i => ({ ...i, normalizedTarget: Math.max(1, Math.round((i.rawTarget / rawSum) * target)) }));
					let sum = assigned.reduce((s, i) => s + i.normalizedTarget, 0);
					while (sum !== target && assigned.length > 0) {
						assigned.sort((a, b) => b.normalizedTarget - a.normalizedTarget);
						assigned[0].normalizedTarget += (target - sum > 0 ? 1 : -1);
						sum = assigned.reduce((s, i) => s + i.normalizedTarget, 0);
					}
					return assigned;
				};
				const s1Norm = normalizeTargets(s1Weights, perSession);
				const s2Norm = normalizeTargets(s2Weights, perSession);
				const s1Selected = [], s2Selected = [];
				for (const vt of s1Norm) s1Selected.push(...await pickFromVolume(vt.volumeId, vt.normalizedTarget));
				for (const vt of s2Norm) s2Selected.push(...await pickFromVolume(vt.volumeId, vt.normalizedTarget));
				if (s1Selected.length < perSession) s1Selected.push(...await pickFromPool(perSession - s1Selected.length));
				if (s2Selected.length < perSession) s2Selected.push(...await pickFromPool(perSession - s2Selected.length));
				shuffleInPlace(s1Selected); shuffleInPlace(s2Selected);
				s1Ids = s1Selected.slice(0, perSession);
				s2Ids = s2Selected.slice(0, perSession);
				s1Minutes = defaults.session1Minutes;
				s2Minutes = defaults.session2Minutes;
			}

			if (s1Ids.length === 0 && s2Ids.length === 0) {
				return res.status(400).json({ error: 'No questions found in the question bank for this course.' });
			}

			// Create the master scheduled examination with template session exams,
			// then give every student an independent cloned assignment. The clones
			// preserve the unique session-exam relation and isolate student lifecycle.
			const l3Excluded = req._l3ExcludedParentIds || {};
			const now = new Date();
			const initialStatus = fromDate && now < fromDate ? 'SCHEDULED' : 'PENDING';
			const scheduled = await withUserExamLock(prisma, req.user.id, async (tx) => {
				const exam1 = s1Ids.length > 0 ? await tx.exam.create({
					data: {
						name: `${title} (Master) - Session 1`,
						level: course.level,
						timeLimitMinutes: s1Minutes,
						type: 'MOCK',
						active: true,
						createdById: req.user.id,
						...(l3Excluded.s1ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s1ChildIds) } : {})
					}
				}) : null;
				if (exam1) await tx.examQuestion.createMany({
					data: s1Ids.map((qid, idx) => ({ examId: exam1.id, questionId: qid, order: idx + 1 }))
				});
				const exam2 = s2Ids.length > 0 ? await tx.exam.create({
					data: {
						name: `${title} (Master) - Session 2`,
						level: course.level,
						timeLimitMinutes: s2Minutes,
						type: 'MOCK',
						active: true,
						createdById: req.user.id,
						...(l3Excluded.s2ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s2ChildIds) } : {})
					}
				}) : null;
				if (exam2) await tx.examQuestion.createMany({
					data: s2Ids.map((qid, idx) => ({ examId: exam2.id, questionId: qid, order: idx + 1 }))
				});
				const schedule = await tx.mockExamSchedule.create({
					data: {
						title,
						courseId,
						scheduledById: req.user.id,
						status: fromDate && now < fromDate ? 'SCHEDULED' : 'ACTIVE',
						...(exam1 ? { session1ExamId: exam1.id } : {}),
						...(exam2 ? { session2ExamId: exam2.id } : {}),
						breakMinutes: defaults.breakMinutes || 30,
						session1Minutes: s1Minutes || 135,
						session2Minutes: s2Minutes || 0,
						...((fromDate || untilDate) ? { availableFrom: fromDate, availableUntil: untilDate } : {})
					}
				});
				const uniqueIds = [...new Set(studentIds)];
				const validStudents = await tx.user.findMany({
					where: { id: { in: uniqueIds } },
					select: { id: true }
				});
				const validIds = new Set(validStudents.map(student => student.id));
				const created = [];
				for (const studentId of uniqueIds) {
					if (!validIds.has(studentId)) continue;
					const clone1 = exam1 ? await tx.exam.create({
						data: {
							name: `${title} - Session 1`,
							level: course.level,
							timeLimitMinutes: s1Minutes,
							type: 'MOCK',
							active: true,
							createdById: req.user.id,
							...(l3Excluded.s1ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s1ChildIds) } : {})
						}
					}) : null;
					if (clone1) await tx.examQuestion.createMany({
						data: s1Ids.map((qid, idx) => ({ examId: clone1.id, questionId: qid, order: idx + 1 }))
					});
					const clone2 = exam2 ? await tx.exam.create({
						data: {
							name: `${title} - Session 2`,
							level: course.level,
							timeLimitMinutes: s2Minutes,
							type: 'MOCK',
							active: true,
							createdById: req.user.id,
							...(l3Excluded.s2ChildIds?.length > 0 ? { excludedQuestionIds: JSON.stringify(l3Excluded.s2ChildIds) } : {})
						}
					}) : null;
					if (clone2) await tx.examQuestion.createMany({
						data: s2Ids.map((qid, idx) => ({ examId: clone2.id, questionId: qid, order: idx + 1 }))
					});
					const mock = await tx.mockExam.create({
						data: {
							user: { connect: { id: studentId } },
							course: { connect: { id: courseId } },
							breakMinutes: defaults.breakMinutes || 30,
							session1Minutes: s1Minutes || 135,
							session2Minutes: s2Minutes || 0,
							status: initialStatus,
							isScheduled: true,
							scheduledBy: { connect: { id: req.user.id } },
							scheduledExam: { connect: { id: schedule.id } },
							title,
							...(fromDate ? { availableFrom: fromDate } : {}),
							...(untilDate ? { availableUntil: untilDate } : {}),
							...(clone1 ? { session1Exam: { connect: { id: clone1.id } } } : {}),
							...(clone2 ? { session2Exam: { connect: { id: clone2.id } } } : {})
						}
					});
					created.push(mock);
				}
				return { schedule, created, skipped: uniqueIds.length - created.length };
			});

			console.log(`[mock-schedule] Admin ${req.user.id} scheduled "${title}" for ${scheduled.created.length}/${studentIds.length} students on course ${courseId}`);
			return res.status(201).json({
				created: scheduled.created.length,
				skipped: scheduled.skipped,
				mockExams: scheduled.created,
				schedule: scheduled.schedule,
				scheduledExam: scheduled.schedule
			});
		} catch (err) {
			console.error('Mock exam schedule error:', err);
			return res.status(500).json({ error: 'Failed to schedule mock exams' });
		}
	});

	function activeAttemptForMock(mock) {
		const attempts = [
			...(mock?.session1Exam?.attempts || []),
			...(mock?.session2Exam?.attempts || [])
		];
		return attempts.find(attempt => attempt?.status === 'IN_PROGRESS')
			|| attempts.sort((a, b) => new Date(b?.startedAt || 0) - new Date(a?.startedAt || 0))[0]
			|| null;
	}

	function presentMock(mock, now = new Date()) {
		return serializeMockLifecycle(mock, { now, activeAttempt: activeAttemptForMock(mock) });
	}

	async function sweepMockUsers(mockExams) {
		const userIds = [...new Set((mockExams || []).map(mock => mock.userId).filter(Boolean))];
		for (const userId of userIds) {
			await sweepUserExamLifecycle(prisma, userId).catch(() => null);
		}
	}

	async function buildScheduleSummary(schedule, now = new Date()) {
		const assignments = schedule.assignments || [];
		const allStatuses = assignments.map(assignment => String(assignment.status || '').toUpperCase());
		const counts = {
			students: assignments.length,
			scheduled: allStatuses.filter(status => status === 'SCHEDULED').length,
			pending: allStatuses.filter(status => status === 'PENDING').length,
			inProgress: allStatuses.filter(status => ['SESSION1', 'BREAK', 'SESSION2'].includes(status)).length,
			completed: allStatuses.filter(status => status === 'COMPLETED').length,
			expired: allStatuses.filter(status => status === 'EXPIRED').length,
			cancelled: allStatuses.filter(status => status === 'CANCELLED').length,
			closed: allStatuses.filter(status => ['CLOSED', 'TERMINATED', 'FAILED'].includes(status)).length
		};
		const lifecycleStatus = masterLifecycleStatus(schedule, assignments, now);
		return {
			...schedule,
			studentCount: assignments.length,
			assignmentStatusCounts: counts,
			lifecycleStatus,
			status: lifecycleStatus,
			statusLabel: masterStatusLabel(lifecycleStatus)
		};
	}

	// Admin: List all scheduled mock exams (flat per-student assignments, legacy compatible)
	router.get('/mock/scheduled', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const { courseId } = req.query;
			const where = { isScheduled: true };
			if (courseId) where.courseId = courseId;

			await sweepExamLifecycle(prisma).catch(() => null);
			const mockExams = await prisma.mockExam.findMany({
				where,
				include: {
					user: { select: { id: true, email: true, firstName: true, lastName: true } },
					course: { select: { id: true, name: true, level: true } },
					scheduledBy: { select: { id: true, email: true, firstName: true, lastName: true } },
					session1Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } }, attempts: { select: { id: true, status: true, startedAt: true, submittedAt: true, deadlineAt: true, scorePercent: true } } } },
					session2Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } }, attempts: { select: { id: true, status: true, startedAt: true, submittedAt: true, deadlineAt: true, scorePercent: true } } } }
				},
				orderBy: { createdAt: 'desc' }
			});
			const now = new Date();
			return res.json({ mockExams: mockExams.map(mock => presentMock(mock, now)) });
		} catch (err) {
			console.error('Fetch scheduled mocks error:', err);
			return res.status(500).json({ error: 'Failed to fetch scheduled mock exams' });
		}
	});

	// Admin: Master-scheduled examinations with accurate status summaries
	router.get('/mock/scheduled/exams', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const { courseId } = req.query;
			await sweepExamLifecycle(prisma).catch(() => null);
			const schedules = await prisma.mockExamSchedule.findMany({
				where: courseId ? { courseId: String(courseId) } : {},
				include: {
					course: { select: { id: true, name: true, level: true } },
					scheduledBy: { select: { id: true, email: true, firstName: true, lastName: true } },
					session1Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } } } },
					session2Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true } } } },
					assignments: {
						select: {
							id: true, userId: true, status: true, title: true, startedAt: true,
							completedAt: true, totalScore: true, session1Score: true, session2Score: true
						}
					}
				},
				orderBy: { createdAt: 'desc' }
			});
			const now = new Date();
			const presented = schedules.map(schedule => {
				const status = masterLifecycleStatus(schedule, schedule.assignments, now);
				return {
					...schedule,
					lifecycleStatus: status,
					status,
					statusLabel: masterStatusLabel(status),
					questionCount: (schedule.session1Exam?.examQuestions?.length || 0) + (schedule.session2Exam?.examQuestions?.length || 0),
					studentCount: schedule.assignments.length
				};
			});
			const summary = {
				total: presented.length,
				scheduled: presented.filter(s => s.lifecycleStatus === 'SCHEDULED').length,
				pending: presented.filter(s => s.lifecycleStatus === 'PENDING').length,
				inProgress: presented.filter(s => s.lifecycleStatus === 'IN_PROGRESS').length,
				completed: presented.filter(s => s.lifecycleStatus === 'COMPLETED').length,
				closed: presented.filter(s => ['CLOSED', 'CANCELLED', 'EXPIRED'].includes(s.lifecycleStatus)).length
			};
			return res.json({ schedules: presented, summary });
		} catch (err) {
			console.error('Fetch scheduled exam masters error:', err);
			return res.status(500).json({ error: 'Failed to fetch scheduled mock exams' });
		}
	});

	// Admin: Scheduled examination detail with student assignments/attempts
	router.get('/mock/scheduled/exams/:scheduleId', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const assignmentUsers = await prisma.mockExam.findMany({
				where: { scheduledExamId: req.params.scheduleId },
				select: { userId: true }
			}).catch(() => []);
			for (const userId of [...new Set(assignmentUsers.map(row => row.userId))]) {
				await sweepUserExamLifecycle(prisma, userId).catch(() => null);
			}
			const schedule = await prisma.mockExamSchedule.findUnique({
				where: { id: req.params.scheduleId },
				include: {
					course: { select: { id: true, name: true, level: true } },
					scheduledBy: { select: { id: true, email: true, firstName: true, lastName: true } },
					session1Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { questionId: true, order: true, question: { select: { id: true, stem: true, type: true, difficulty: true, marks: true } } } }
						}
					},
					session2Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { questionId: true, order: true, question: { select: { id: true, stem: true, type: true, difficulty: true, marks: true } } } }
						}
					},
					assignments: {
						include: {
							user: { select: { id: true, email: true, firstName: true, lastName: true } },
							session1Exam: {
								select: {
									id: true, name: true, timeLimitMinutes: true,
									attempts: {
										orderBy: { startedAt: 'desc' },
										select: {
											id: true, status: true, startedAt: true, submittedAt: true, deadlineAt: true,
											scorePercent: true, submissionReason: true, secureMode: true,
											integrityStatus: true, integrityWarningCount: true, integrityFlagged: true,
											integrityReviewedAt: true, _count: { select: { integrityEvents: true } }
										}
									}
								}
							},
							session2Exam: {
								select: {
									id: true, name: true, timeLimitMinutes: true,
									attempts: {
										orderBy: { startedAt: 'desc' },
										select: {
											id: true, status: true, startedAt: true, submittedAt: true, deadlineAt: true,
											scorePercent: true, submissionReason: true, secureMode: true,
											integrityStatus: true, integrityWarningCount: true, integrityFlagged: true,
											integrityReviewedAt: true, _count: { select: { integrityEvents: true } }
										}
									}
								}
							}
						},
						orderBy: { createdAt: 'asc' }
					}
				}
			});
			if (!schedule) return res.status(404).json({ error: 'Scheduled mock exam not found' });
			const now = new Date();
			const assignments = (schedule.assignments || []).map(assignment => {
				const attempts = [
					...(assignment.session1Exam?.attempts || []).map(attempt => ({ ...attempt, session: 1 })),
					...(assignment.session2Exam?.attempts || []).map(attempt => ({ ...attempt, session: 2 }))
				].sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0));
				const activeAttempt = attempts.find(attempt => attempt.status === 'IN_PROGRESS') || null;
				const presented = serializeMockLifecycle(assignment, { now, activeAttempt });
				return {
					...presented,
					attempts,
					session1Attempt: attempts.find(attempt => attempt.session === 1) || null,
					session2Attempt: attempts.find(attempt => attempt.session === 2) || null
				};
			});
			const presentedSchedule = await buildScheduleSummary({ ...schedule, assignments }, now);
			return res.json({
				schedule: {
					...presentedSchedule,
					assignments
				}
			});
		} catch (err) {
			console.error('Fetch scheduled exam detail error:', err);
			return res.status(500).json({ error: 'Failed to fetch scheduled mock exam details' });
		}
	});

	// Admin: Master close/cancel of a scheduled examination
	router.post('/mock/scheduled/exams/:scheduleId/close', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const result = await closeOrCancelMasterSchedule(prisma, req.params.scheduleId, {
				action: 'CLOSE',
				actorId: req.user.id
			});
			if (result.notFound) return res.status(404).json({ error: 'Scheduled mock exam not found' });
			return res.json(result);
		} catch (err) {
			console.error('Close scheduled exam error:', err);
			return res.status(500).json({ error: 'Failed to close scheduled mock exam' });
		}
	});

	router.post('/mock/scheduled/exams/:scheduleId/cancel', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const result = await closeOrCancelMasterSchedule(prisma, req.params.scheduleId, {
				action: 'CANCEL',
				actorId: req.user.id
			});
			if (result.notFound) return res.status(404).json({ error: 'Scheduled mock exam not found' });
			return res.json(result);
		} catch (err) {
			console.error('Cancel scheduled exam error:', err);
			return res.status(500).json({ error: 'Failed to cancel scheduled mock exam' });
		}
	});

	// Admin: Individual student assignment actions
	router.post('/mock/scheduled/assignments/:id/close', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const result = await cancelMockAssignment(prisma, req.params.id, { action: 'CLOSE', actorId: req.user.id });
			if (result.notFound) return res.status(404).json({ error: 'Mock exam assignment not found' });
			return res.json({ success: true, ...result });
		} catch (err) {
			console.error('Close student assignment error:', err);
			return res.status(500).json({ error: 'Failed to close student mock assignment' });
		}
	});

	router.post('/mock/scheduled/assignments/:id/cancel', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const result = await cancelMockAssignment(prisma, req.params.id, { action: 'CANCEL', actorId: req.user.id });
			if (result.notFound) return res.status(404).json({ error: 'Mock exam assignment not found' });
			return res.json({ success: true, ...result });
		} catch (err) {
			console.error('Cancel student assignment error:', err);
			return res.status(500).json({ error: 'Failed to cancel student mock assignment' });
		}
	});

	router.post('/mock/scheduled/assignments/:id/force-submit', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const result = await forceSubmitMockAssignment(prisma, req.params.id, { actorId: req.user.id });
			if (result.notFound) return res.status(404).json({ error: 'Mock exam assignment not found' });
			return res.json({ success: true, ...result });
		} catch (err) {
			console.error('Force submit student assignment error:', err);
			return res.status(500).json({ error: 'Failed to force-submit student mock assignment' });
		}
	});

	// Admin: Cancel a scheduled mock exam assignment (legacy route)
	router.delete('/mock/scheduled/:id', requireAuth(), requireRole('ADMIN'), async (req, res) => {
		try {
			const mock = await prisma.mockExam.findUnique({ where: { id: req.params.id } });
			if (!mock) return res.status(404).json({ error: 'Mock exam not found' });
			if (!mock.isScheduled) return res.status(400).json({ error: 'This is not a scheduled mock exam' });
			const result = await cancelMockAssignment(prisma, req.params.id, { action: 'CANCEL', actorId: req.user.id });
			return res.json({ success: true, ...result });
		} catch (err) {
			console.error('Cancel scheduled mock error:', err);
			return res.status(500).json({ error: 'Failed to cancel scheduled mock exam' });
		}
	});

	// Student: Get my mock exams (student-created only)
	router.get('/mock/me', requireAuth(), async (req, res) => {
		try {
			await safestUserSweep(req.user.id);
			const mockExams = await prisma.mockExam.findMany({
				where: { userId: req.user.id, isScheduled: false },
				include: {
					course: { select: { id: true, name: true, level: true, examConditions: true } },
					session1Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } }, attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 } } },
					session2Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } }, attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 } } }
				},
				orderBy: { createdAt: 'desc' }
			});
			const now = new Date();
			return res.json({ mockExams: mockExams.map(mock => presentMock(mock, now)) });
		} catch (err) {
			console.error('Fetch my mock exams error:', err);
			return res.status(500).json({ error: 'Failed to fetch mock exams' });
		}
	});

	// Student: Get admin-scheduled (Milven) mock exams
	router.get('/mock/me/scheduled', requireAuth(), async (req, res) => {
		try {
			await safestUserSweep(req.user.id);
			const mockExams = await prisma.mockExam.findMany({
				where: { userId: req.user.id, isScheduled: true },
				include: {
					course: { select: { id: true, name: true, level: true, examConditions: true } },
					scheduledBy: { select: { id: true, email: true, firstName: true, lastName: true } },
					session1Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } }, attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 } } },
					session2Exam: { select: { id: true, name: true, timeLimitMinutes: true, examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } }, attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 } } }
				},
				orderBy: { createdAt: 'desc' }
			});
			const now = new Date();
			return res.json({ mockExams: mockExams.map(mock => presentMock(mock, now)) });
		} catch (err) {
			console.error('Fetch scheduled mock exams error:', err?.message, err);
			return res.status(500).json({ error: 'Failed to fetch scheduled mock exams', detail: err?.message });
		}
	});

	// Student: Get single mock exam detail
	router.get('/mock/:mockExamId', requireAuth(), async (req, res) => {
		try {
			await safestUserSweep(req.user.id);
			const mockExam = await prisma.mockExam.findUnique({
				where: { id: req.params.mockExamId },
				include: {
					course: { select: { id: true, name: true, level: true, examConditions: true } },
					session1Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } },
							attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 }
						}
					},
					session2Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } },
							attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 }
						}
					}
				}
			});
			if (!mockExam || mockExam.userId !== req.user.id) return res.status(404).json({ error: 'Mock exam not found' });
			const currentMock = await expireMockBreakIfNeeded(mockExam);
			const refreshed = await prisma.mockExam.findUnique({
				where: { id: req.params.mockExamId },
				include: {
					course: { select: { id: true, name: true, level: true, examConditions: true } },
					session1Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } },
							attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 }
						}
					},
					session2Exam: {
						select: {
							id: true, name: true, timeLimitMinutes: true,
							examQuestions: { select: { questionId: true, question: { select: { parentId: true, type: true } } } },
							attempts: { where: { userId: req.user.id }, select: { id: true, status: true, scorePercent: true, submittedAt: true, startedAt: true, deadlineAt: true, submissionReason: true }, orderBy: { startedAt: 'desc' }, take: 1 }
						}
					}
				}
			}).catch(() => null);
			return res.json({ mockExam: presentMock(refreshed || currentMock, new Date()) });
		} catch (err) {
			console.error('Fetch mock exam detail error:', err);
			return res.status(500).json({ error: 'Failed to fetch mock exam' });
		}
	});

	// Student: Start (or resume) a mock exam session through the central lock
	router.post('/mock/:mockExamId/start-session', requireAuth(), async (req, res) => {
		const sessionSchema = z.object({ session: z.number().int().min(1).max(2) });
		const parse = sessionSchema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const result = await startMockSession(prisma, {
				mockId: req.params.mockExamId,
				userId: req.user.id,
				session: parse.data.session
			});
			if (result.notFound) return res.status(404).json({ error: 'Mock exam not found' });
			if (result.conflict) return res.status(409).json(activeConflictResponse(result.conflict));
			if (result.error) {
				return res.status(result.status || 400).json({
					error: result.error,
					code: result.code,
					...(result.availableFrom ? { availableFrom: result.availableFrom } : {}),
					...(result.availableUntil ? { availableUntil: result.availableUntil } : {}),
					...(result.mock ? { mockExam: serializeMockLifecycle(result.mock) } : {})
				});
			}
			return res.json({
				attempt: result.attempt,
				examId: result.examId,
				policy: result.policy,
				resumed: Boolean(result.resumed)
			});
		} catch (err) {
			console.error('Start mock session error:', err);
			return res.status(500).json({ error: 'Failed to start session' });
		}
	});

	// Student: Complete a mock session (called after submitting the session exam)
	router.post('/mock/:mockExamId/complete-session', requireAuth(), async (req, res) => {
		const sessionSchema = z.object({
			session: z.number().int().min(1).max(2),
			score: z.number().optional()
		});
		const parse = sessionSchema.safeParse(req.body);
		if (!parse.success) return res.status(400).json({ error: parse.error.flatten() });

		try {
			const result = await completeMockSession(prisma, req.params.mockExamId, req.user.id, parse.data.session, {
				score: parse.data.score
			});
			if (result.notFound) return res.status(404).json({ error: 'Mock exam not found' });
			if (result.error) return res.status(409).json({ error: result.error, code: result.code, mockExam: result.mock });
			return res.json({ mockExam: serializeMockLifecycle(result.mock), serverTime: new Date().toISOString() });
		} catch (err) {
			console.error('Complete mock session error:', err);
			return res.status(500).json({ error: 'Failed to complete session' });
		}
	});

	// Student: Cancel a mock exam (releases active attempt locks)
	router.post('/mock/:mockExamId/cancel', requireAuth(), async (req, res) => {
		try {
			const mockExam = await prisma.mockExam.findUnique({ where: { id: req.params.mockExamId } });
			if (!mockExam || mockExam.userId !== req.user.id) return res.status(404).json({ error: 'Mock exam not found' });
			if (mockExam.status === 'COMPLETED') return res.status(400).json({ error: 'Cannot cancel completed mock exam' });
			if (isTerminalMockStatus(mockExam.status)) {
				return res.json({ ok: true, mockExam: serializeMockLifecycle(mockExam), alreadyTerminal: true });
			}
			const result = await cancelMockAssignment(prisma, mockExam.id, {
				action: 'CANCEL',
				reason: SUBMISSION_REASON.STUDENT_CANCELLED
			});
			if (result.notFound) return res.status(404).json({ error: 'Mock exam not found' });
			return res.json({ ok: true, mockExam: serializeMockLifecycle(result.mock) });
		} catch (err) {
			console.error('Cancel mock exam error:', err);
			return res.status(500).json({ error: 'Failed to cancel mock exam' });
		}
	});

	return router;
}


