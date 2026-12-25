import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatPoints } from '../src/lib/points.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const gradeDrawer = read('../src/components/GradeAttemptDrawer.jsx');
const performanceBreakdown = read('../src/components/exam/PerformanceBreakdown.jsx');
const examInstructions = read('../src/components/exam/ExamInstructions.jsx');
const wholeExamResult = read('../src/pages/student/WholeExamResult.jsx');
const adminQuestions = read('../src/pages/admin/AdminQuestions.jsx');
const adminQuestionEdit = read('../src/pages/admin/AdminQuestionEdit.jsx');
const adminCourseView = read('../src/pages/admin/AdminCourseView.jsx');
const adminMcpImports = read('../src/pages/admin/AdminMcpImports.jsx');
const adminMockExamDetails = read('../src/pages/admin/AdminMockExamDetails.jsx');

test('formatPoints uses correct singular and plural terminology', () => {
	assert.equal(formatPoints(1), '1 point');
	assert.equal(formatPoints(2), '2 points');
	assert.equal(formatPoints(12), '12 points');
	assert.equal(formatPoints('1'), '1 point');
	assert.equal(formatPoints('3'), '3 points');
});

test('examination, question bank and results surfaces display Points terminology', () => {
	assert.match(gradeDrawer, /Points saved; score updated\./);
	assert.match(gradeDrawer, /Failed to save points/);
	assert.match(gradeDrawer, /does not automatically change academic points/);
	assert.match(gradeDrawer, /\(max points\)/);
	assert.match(gradeDrawer, /\(zero points\)/);
	assert.match(gradeDrawer, /title="Award points"/);
	assert.match(gradeDrawer, /<Typography\.Text>Points:<\/Typography\.Text>/);
	assert.doesNotMatch(gradeDrawer, />Marks[:\s<]/);

	assert.match(performanceBreakdown, />Points</);
	assert.match(performanceBreakdown, /of \$\{formatPoints\(total\)\}/);
	assert.match(examInstructions, /Total available points/);
	assert.match(examInstructions, /formatPoints\(session\.pointsPerItem\)/);
	assert.match(wholeExamResult, /Total Earned Points/);
	assert.match(wholeExamResult, /Total Available Points/);
	assert.match(wholeExamResult, /Pending points are not shown as zero/);

	for (const source of [adminQuestions, adminQuestionEdit, adminCourseView]) {
		assert.match(source, /label="Points"/);
		assert.doesNotMatch(source, /label="Marks"/);
	}
	assert.match(adminQuestions, /header: 'Points'/);
	assert.match(adminQuestions, /'Difficulty', 'Points'/);
	assert.match(adminQuestions, /formatPoints\(q\.marks\)/);
	assert.match(adminQuestionEdit, /name="marks" label="Points"/);
	assert.match(adminCourseView, /name="marks" label="Points"/);
	assert.match(adminMcpImports, /formatPoints\(payload\.marks\)/);
	assert.match(adminMcpImports, /formatPoints\(child\.marks\)/);
	assert.match(adminMockExamDetails, /title: 'Points', dataIndex: 'marks'/);
});
