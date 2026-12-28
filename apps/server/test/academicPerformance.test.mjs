import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildVolumePerformance,
	calculateAnswerPoints
} from '../src/lib/academicPerformance.js';

test('answer points include objective and constructed-response questions and skip excluded answers', () => {
	assert.deepEqual(calculateAnswerPoints({ isCorrect: true, question: { type: 'MCQ', marks: 2 } }), { earned: 2, total: 2, excluded: false });
	assert.deepEqual(calculateAnswerPoints({ isCorrect: false, question: { type: 'VIGNETTE_MCQ', marks: 3 } }), { earned: 0, total: 3, excluded: false });
	assert.deepEqual(calculateAnswerPoints({ marksAwarded: 4, question: { type: 'CONSTRUCTED_RESPONSE', marks: 6 } }), { earned: 4, total: 6, excluded: false });
	assert.deepEqual(calculateAnswerPoints({ marksAwarded: null, question: { type: 'CONSTRUCTED_RESPONSE', marks: 5 } }), { earned: 0, total: 5, excluded: false });
	assert.deepEqual(calculateAnswerPoints({ isCorrect: true, excludedFromMarking: true, question: { type: 'MCQ', marks: 10 } }), { earned: 0, total: 0, excluded: true });
});

test('volume performance aggregates module points against available points without averaging percentages', () => {
	const volumes = buildVolumePerformance({
		volumeLinks: [
			{ order: 1, volume: { id: 'v1', name: 'Volume One' } },
			{ order: 2, volume: { id: 'v2', name: 'Volume Two' } }
		],
		modules: [
			{ id: 'm1', name: 'Module One', volumeId: 'v1', order: 1 },
			{ id: 'm2', name: 'Module Two', volumeId: 'v1', order: 2 },
			{ id: 'm3', name: 'Module Three', volumeId: 'v1', order: 3 },
			{ id: 'm4', name: 'Module Four', volumeId: 'v2', order: 1 }
		],
		answers: [
			{ isCorrect: true, question: { type: 'MCQ', marks: 1, moduleId: 'm1' } },
			{ isCorrect: false, question: { type: 'VIGNETTE_MCQ', marks: 3, moduleId: 'm1' } },
			{ marksAwarded: 6, question: { type: 'CONSTRUCTED_RESPONSE', marks: 8, moduleId: 'm2' } },
			{ isCorrect: true, excludedFromMarking: true, question: { type: 'MCQ', marks: 10, moduleId: 'm2' } },
			{ isCorrect: true, question: { type: 'MCQ', marks: 10, moduleId: 'not-in-curriculum' } }
		]
	});

	assert.equal(volumes.length, 2);
	const [v1, v2] = volumes;
	assert.equal(v1.name, 'Volume One');
	assert.equal(v1.attempted, true);
	assert.equal(v1.earned, 7);
	assert.equal(v1.total, 12);
	assert.equal(v1.percent, 58, 'volume must be weighted by points (7/12), not average module percentages (50%)');

	assert.equal(v1.modules[0].name, 'Module One');
	assert.equal(v1.modules[0].percent, 25);
	assert.equal(v1.modules[0].attempted, true);
	assert.equal(v1.modules[1].name, 'Module Two');
	assert.equal(v1.modules[1].percent, 75);
	assert.equal(v1.modules[2].name, 'Module Three');
	assert.equal(v1.modules[2].percent, null);
	assert.equal(v1.modules[2].attempted, false);
	assert.equal(v1.modules[2].total, 0);

	assert.equal(v2.name, 'Volume Two');
	assert.equal(v2.percent, null);
	assert.equal(v2.attempted, false);
	assert.equal(v2.modules[0].attempted, false);
	assert.equal(v2.modules[0].percent, null);
});

test('vignette subquestions resolve through topic module relations when denormalized IDs are absent', () => {
	const volumes = buildVolumePerformance({
		volumeLinks: [{ order: 1, volume: { id: 'v-topic', name: 'Topic Volume' } }],
		modules: [{ id: 'm-topic', name: 'Topic Module', volumeId: 'v-topic', order: 1 }],
		answers: [{
			isCorrect: true,
			question: {
				type: 'VIGNETTE_MCQ',
				marks: 3,
				topic: { moduleId: 'm-topic', module: { id: 'm-topic', volumeId: 'v-topic', volume: { id: 'v-topic' } } }
			}
		}]
	});
	assert.equal(volumes[0].attempted, true);
	assert.equal(volumes[0].earned, 3);
	assert.equal(volumes[0].total, 3);
	assert.equal(volumes[0].percent, 100);
});
