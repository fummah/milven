import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/pages/student/StudentExams.jsx', import.meta.url), 'utf8');

test('student Create Practice Exam hides module and topic selectors', () => {
	assert.doesNotMatch(source, /Learning Module\(s\)/);
	assert.doesNotMatch(source, /Topics \(optional filter\)/);
	assert.doesNotMatch(source, /name="moduleIds"/);
	assert.doesNotMatch(source, /name="topicIds"/);
});

test('student Create Practice Exam uses the simplified field layout and labels', () => {
	assert.match(source, /<Form\.Item name="courseId" label="Course" rules=\{\[\{ required: true \}\]\}>/);
	assert.match(source, /<Form\.Item name="volumeIds" label="Volume\(s\)">/);
	assert.match(source, /<Form\.Item name="questionCount" label="Number of Questions"/);
	assert.match(source, /<Form\.Item name="timeLimitMinutes" label="Time Limit \(min\)"/);
	assert.match(source, /<Form\.Item\s+name="startAt"\s+label="Exam Start Time"/);
	assert.match(source, /width=\{560\}/);
});

test('volume selections still derive all eligible topic filters for the API', () => {
	assert.match(source, /const derivedTopicIds = selectedVolumeIds\.length > 0/);
	assert.match(source, /\.filter\(t => selectedVolumeIds\.map\(String\)\.includes\(String\(t\.volumeId \|\| ''\)\)\)/);
	assert.match(source, /const topicIds = derivedTopicIds\.length > 0 \? derivedTopicIds : undefined;/);
	assert.match(source, /topicIds: topicIds,/);
	assert.doesNotMatch(source, /values\.moduleIds|values\.topicIds/);
});
