import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	countAnswerableQuestions,
	formatQuestionNumber,
	formatQuestionRange,
	getGroupQuestionRange,
	getMockSessionQuestionRange,
	getMockSessionStartNumber,
	numberAnswers,
	numberQuestionEntries,
	numberReviewGroups,
	prepareQuestionStem,
	stripQuestionNumberPrefix
} from '../src/lib/questionNumbering.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const examTake = read('../src/pages/ExamTake.jsx');
const examResult = read('../src/pages/ExamResult.jsx');
const wholeExamResult = read('../src/pages/student/WholeExamResult.jsx');
const examReviewList = read('../src/components/exam/ExamReviewList.jsx');
const examInstructions = read('../src/components/exam/ExamInstructions.jsx');
const adminExams = read('../src/pages/admin/AdminExams.jsx');
const adminCourseView = read('../src/pages/admin/AdminCourseView.jsx');
const adminTopics = read('../src/pages/admin/AdminTopics.jsx');
const adminCoursePreview = read('../src/pages/admin/AdminCoursePreview.jsx');
const adminMockDetails = read('../src/pages/admin/AdminMockExamDetails.jsx');
const adminExamEditor = read('../src/pages/admin/AdminExamEditor.jsx');
const gradeDrawer = read('../src/components/GradeAttemptDrawer.jsx');

test('question numbering utility numbers mixed standalone, vignette and constructed-response questions continuously', () => {
	const questions = [
		{ id: 'single-1', questionId: 'single-1', question: { id: 'single-1', parentId: null, type: 'MCQ', stem: 'Standalone one' } },
		{
			id: 'parent-1', questionId: 'parent-1', question: { id: 'parent-1', parentId: null, type: 'VIGNETTE_MCQ', stem: 'Non-answerable vignette shell' }
		},
		{ id: 'child-1', questionId: 'child-1', question: { id: 'child-1', parentId: 'parent-1', type: 'VIGNETTE_MCQ', stem: 'Vignette child 1' } },
		{ id: 'child-2', questionId: 'child-2', question: { id: 'child-2', parentId: 'parent-1', type: 'VIGNETTE_MCQ', stem: 'Vignette child 2' } },
		{ id: 'essay-1', questionId: 'essay-1', question: { id: 'essay-1', parentId: 'parent-2', type: 'CONSTRUCTED_RESPONSE', stem: 'Constructed response 1' } },
		{ id: 'single-2', questionId: 'single-2', question: { id: 'single-2', parentId: null, type: 'MCQ', stem: 'Standalone two' } }
	];
	const numbered = numberQuestionEntries(questions);
	assert.deepEqual(numbered.map(entry => entry.questionNumber), [1, 2, 3, 4, 5]);
	assert.deepEqual(numbered.map(entry => entry.questionId), ['single-1', 'child-1', 'child-2', 'essay-1', 'single-2']);
	assert.equal(countAnswerableQuestions(questions), 5);
	// Duplicate question entries never consume extra numbers.
	const deduped = numberQuestionEntries([questions[0], questions[0], questions[1]]);
	assert.deepEqual(deduped.map(entry => entry.questionNumber), [1, 2]);
});

test('mock session numbering is calculated from actual allocated Session 1 questions', () => {
	const makeSessionExam = count => ({
		examQuestions: Array.from({ length: count }, (_, index) => ({
			questionId: `q-${index + 1}`,
			question: { id: `q-${index + 1}`, parentId: index < 4 ? 'vignette-1' : null, type: 'MCQ' }
		}))
	});
	const mock44 = { session1Exam: makeSessionExam(44), session2Exam: makeSessionExam(44) };
	assert.equal(getMockSessionStartNumber(mock44, 1), 1);
	assert.equal(getMockSessionStartNumber(mock44, 2), 45);
	assert.deepEqual(getMockSessionQuestionRange(mock44, 1), { start: 1, end: 44, label: '1–44' });
	assert.deepEqual(getMockSessionQuestionRange(mock44, 2), { start: 45, end: 88, label: '45–88' });

	const mock90 = { session1Exam: makeSessionExam(90), session2Exam: makeSessionExam(90) };
	assert.equal(getMockSessionStartNumber(mock90, 2), 91);
	assert.deepEqual(getMockSessionQuestionRange(mock90, 2), { start: 91, end: 180, label: '91–180' });
	// Legacy mock exams that also include the non-answerable vignette parent row.
	const legacyMock = {
		session1Exam: {
			examQuestions: [
				{ questionId: 'v1', question: { parentId: null, type: 'VIGNETTE_MCQ' } },
				...Array.from({ length: 5 }, (_, index) => ({ questionId: `v1-${index}`, question: { parentId: 'v1', type: 'VIGNETTE_MCQ' } }))
			]
		}
	};
	assert.equal(getMockSessionStartNumber(legacyMock, 2), 6);
});

test('prefix cleanup removes duplicate Roman/Arabic numbering without touching academic Roman numerals', () => {
	const cases = [
		['i) First question', 'First question'],
		['ii. Second question', 'Second question'],
		['(iii) Third question', 'Third question'],
		['Question 4: Fourth question', 'Fourth question'],
		['Q5. Fifth question', 'Fifth question'],
		['<p>iv) <strong>Fourth question</strong></p>', '<p><strong>Fourth question</strong></p>'],
		['Question 2: i) Duplicate prefixes', 'Duplicate prefixes'],
		['I. Uppercase Roman prefix', 'Uppercase Roman prefix']
	];
	for (const [input, expected] of cases) {
		assert.equal(stripQuestionNumberPrefix(input), expected, input);
	}
	for (const academic of [
		'Which statement about a Type II error is correct?',
		'A Type I error occurs when the null hypothesis is rejected incorrectly.',
		'Using Tier I capital, calculate the ratio.',
		'Payments begin immediately (i.e., an annuity due).',
		'Explain the effect of a shift in the yield curve.'
	]) {
		assert.equal(stripQuestionNumberPrefix(academic), academic, academic);
		assert.equal(prepareQuestionStem(academic), academic, academic);
	}
	// Nested lowercase Roman list markers still receive distinct letter markers.
	assert.equal(prepareQuestionStem('i) What is your name? ii. Your surname'), 'What is your name?<br/>b) Your surname');
	assert.equal(formatQuestionNumber(7), '7.');
	assert.equal(formatQuestionRange(7, 7), '7');
	assert.equal(formatQuestionRange(7, 9), '7–9');
});

test('answers and review groups keep continuous numbering across questions and sessions', () => {
	const session1Answers = [
		{ id: 'a1', question: { id: 'q1', stem: 'i) First' } },
		{ id: 'a2', question: { id: 'q2', stem: 'ii. Second' } }
	];
	const session2Answers = numberAnswers([
		{ id: 'a3', question: { id: 'q3', stem: 'iii) Third' } },
		{ id: 'a4', question: { id: 'q4', stem: 'iv. Fourth' } }
	], 45);
	assert.deepEqual(session2Answers.map(answer => answer.questionNumber), [45, 46]);
	const numbered = [...numberAnswers(session1Answers), ...session2Answers];
	const groups = numberReviewGroups([
		{ type: 'vignette', caseStudyNum: 1, answers: numbered.slice(0, 2) },
		{ type: 'single', caseStudyNum: 2, answers: [numbered[2]] },
		{ type: 'vignette', caseStudyNum: 3, answers: [numbered[3]] }
	]);
	assert.deepEqual(groups.map(group => [group.firstQuestionNumber, group.lastQuestionNumber]), [[1, 2], [45, 45], [46, 46]]);
	assert.deepEqual(getGroupQuestionRange(groups[0]), { start: 1, end: 2, label: '1–2' });
	assert.deepEqual(getGroupQuestionRange(groups[1]), { start: 45, end: 45, label: '45' });
});

test('all examination and administrator surfaces use the shared continuous numbering utility', () => {
	assert.match(examTake, /from '\.\.\/lib\/questionNumbering\.js'/);
	assert.match(examTake, /getMockSessionStartNumber\(mockExamData, activeSessionNumber\)/);
	assert.match(examTake, /questionNumber: sessionStartNumber \+ idx/);
	assert.match(examTake, /formatQuestionRange\(questionStart, questionEnd\)/);
	assert.match(examTake, /formatQuestionNumber\(subQuestionNumber\)/);
	assert.match(examTake, /prepareQuestionStem/);
	assert.doesNotMatch(examTake, /toRoman/);

	assert.match(examResult, /getMockSessionStartNumber\(parentMock, 2\)/);
	assert.match(examResult, /formatQuestionNumber\(a\.questionNumber\)/);
	assert.match(examResult, /prepareQuestionStem/);
	assert.doesNotMatch(examResult, /toRoman/);

	assert.match(examReviewList, /numberReviewGroups/);
	assert.match(examReviewList, /formatQuestionNumber\(a\.questionNumber\)/);
	assert.match(examReviewList, /prepareQuestionStem/);
	assert.doesNotMatch(examReviewList, /toRoman/);

	assert.match(wholeExamResult, /getMockSessionStartNumber\(mock, 2\)/);
	assert.match(wholeExamResult, /numberAnswers\([\s\S]*?section\.session === 2 \? session2QuestionStart : 1/);
	assert.match(wholeExamResult, /<ExamReviewList answers=\{answers\} aiHints=\{aiHints\} \/>/);

	assert.match(examInstructions, /getMockSessionQuestionRange\(mock, session\.number\)/);
	assert.match(examInstructions, /Question numbers/);

	for (const source of [adminExams, adminCourseView, adminTopics, adminCoursePreview, adminMockDetails, adminExamEditor, gradeDrawer]) {
		assert.match(source, /questionNumbering\.js/);
	}
	assert.match(adminExams, /numberQuestionEntries\(previewQuestions\)/);
	assert.match(adminExams, /formatQuestionNumber\(q\.questionNumber\)/);
	assert.match(adminCourseView, /numberQuestionEntries\(examViewQuestions\)/);
	assert.match(adminTopics, /numberQuestionEntries\(examViewQuestions\)/);
	assert.match(adminCoursePreview, /numberQuestionEntries\(inlineQuestions\)/);
	assert.match(adminMockDetails, /numberQuestionEntries\(exam\?\.examQuestions \|\| \[\], nextNumber\)/);
	assert.match(adminMockDetails, /questionNumber: link\.questionNumber/);
	assert.match(adminMockDetails, /title: 'No\.'/);
	assert.match(adminExamEditor, /numberQuestionEntries\(questions \|\| \[\]\)/);
	assert.match(gradeDrawer, /formatQuestionNumber\(idx \+ 1\)/);
});
