import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildVolumePerformance,
	calculateAnswerPoints
} from '../src/lib/academicPerformance.js';

test('answer points include objective and constructed-response questions without zeroing pending essays', () => {
	assert.deepEqual(calculateAnswerPoints({ isCorrect: true, question: { type: 'MCQ', marks: 2 } }), { earned: 2, total: 2, excluded: false, pending: false });
	assert.deepEqual(calculateAnswerPoints({ isCorrect: false, question: { type: 'VIGNETTE_MCQ', marks: 3 } }), { earned: 0, total: 3, excluded: false, pending: false });
	assert.deepEqual(calculateAnswerPoints({ marksAwarded: 4, textAnswer: 'Answer', question: { type: 'CONSTRUCTED_RESPONSE', marks: 6 } }), { earned: 4, total: 6, excluded: false, pending: false });
	assert.deepEqual(calculateAnswerPoints({ marksAwarded: null, textAnswer: 'Pending essay', question: { type: 'CONSTRUCTED_RESPONSE', marks: 5 } }), { earned: 0, total: 0, excluded: false, pending: true });
	assert.deepEqual(calculateAnswerPoints({ marksAwarded: null, textAnswer: '', question: { type: 'CONSTRUCTED_RESPONSE', marks: 5 } }), { earned: 0, total: 5, excluded: false, pending: false });
	assert.deepEqual(calculateAnswerPoints({ isCorrect: true, excludedFromMarking: true, question: { type: 'MCQ', marks: 10 } }), { earned: 0, total: 0, excluded: true, pending: false });
});

test('volume performance aggregates module points against available points without averaging percentages', () => {
	const answers = [
		// Module One: 8 of 10 one-point MCQs correct => 80%
		...Array.from({ length: 10 }, (_, index) => ({
			isCorrect: index < 8,
			selectedOptionId: `opt-${index}`,
			question: { type: 'MCQ', marks: 1, moduleId: 'm1' }
		})),
		// Module Two: 5 of 10 two-point MCQs correct => 50%; 1 pending essay ignored
		...Array.from({ length: 10 }, (_, index) => ({
			isCorrect: index < 5,
			selectedOptionId: `opt-m2-${index}`,
			question: { type: 'MCQ', marks: 2, moduleId: 'm2' }
		})),
		{ marksAwarded: null, textAnswer: 'Pending constructed answer', question: { type: 'CONSTRUCTED_RESPONSE', marks: 10, moduleId: 'm2' } },
		{ isCorrect: true, excludedFromMarking: true, question: { type: 'MCQ', marks: 10, moduleId: 'm2' } },
		{ isCorrect: true, selectedOptionId: 'opt-x', question: { type: 'MCQ', marks: 10, moduleId: 'not-in-curriculum' } }
	];
	const volumes = buildVolumePerformance({
		volumeLinks: [
			{ order: 1, volume: { id: 'v1', name: 'Volume One' } },
			{ order: 2, volume: { id: 'v2', name: 'Volume Two' } }
		],
		modules: [
			{ id: 'm1', name: 'Module One', volumeId: 'v1', order: 1, courseId: 'c1' },
			{ id: 'm2', name: 'Module Two', volumeId: 'v1', order: 2, courseId: 'c1' },
			{ id: 'm3', name: 'Module Three', volumeId: 'v1', order: 3, courseId: 'c1' },
			{ id: 'm4', name: 'Module Four', volumeId: 'v2', order: 1, courseId: 'c1' }
		],
		answers
	});

	assert.equal(volumes.length, 2);
	const [v1, v2] = volumes;
	assert.equal(v1.name, 'Volume One');
	assert.equal(v1.attempted, true);
	assert.equal(v1.earned, 18);
	assert.equal(v1.total, 30);
	assert.equal(v1.percent, 60, 'volume must be points-weighted (18/30), not average module percentages (65%)');
	assert.equal(v1.status, 'actual');
	assert.equal(v1.pendingCount, 1);

	assert.equal(v1.modules[0].name, 'Module One');
	assert.equal(v1.modules[0].percent, 80);
	assert.equal(v1.modules[0].status, 'actual');
	assert.equal(v1.modules[1].name, 'Module Two');
	assert.equal(v1.modules[1].percent, 50);
	assert.equal(v1.modules[1].status, 'actual');
	assert.equal(v1.modules[2].name, 'Module Three');
	assert.equal(v1.modules[2].percent, null);
	assert.equal(v1.modules[2].status, 'not_attempted');
	assert.equal(v1.modules[2].attempted, false);

	assert.equal(v2.name, 'Volume Two');
	assert.equal(v2.percent, null);
	assert.equal(v2.status, 'not_attempted');
	assert.equal(v2.attempted, false);
	assert.equal(v2.modules[0].status, 'not_attempted');
});

test('fewer than 10 answers returns insufficient data instead of a misleading percentage', () => {
	const volumes = buildVolumePerformance({
		volumeLinks: [{ order: 1, volume: { id: 'v-small', name: 'Small Volume' } }],
		modules: [{ id: 'm-small', name: 'Small Module', volumeId: 'v-small', order: 1 }],
		answers: Array.from({ length: 9 }, (_, index) => ({
			isCorrect: index < 9,
			selectedOptionId: 'opt',
			question: { type: 'MCQ', marks: 1, moduleId: 'm-small' }
		}))
	});
	assert.equal(volumes[0].status, 'insufficient_data');
	assert.equal(volumes[0].percent, null);
	assert.equal(volumes[0].answerCount, 9);
	assert.equal(volumes[0].modules[0].status, 'insufficient_data');
	assert.equal(volumes[0].modules[0].percent, null);
});

test('exactly 10 answers unlocks a performance percentage and all-wrong answers produce 0% actual performance', () => {
	const volumes = buildVolumePerformance({
		volumeLinks: [{ order: 1, volume: { id: 'v-zero', name: 'Zero Volume' } }],
		modules: [{ id: 'm-zero', name: 'Zero Module', volumeId: 'v-zero', order: 1 }],
		answers: Array.from({ length: 10 }, () => ({
			isCorrect: false,
			selectedOptionId: 'wrong',
			question: { type: 'MCQ', marks: 2, moduleId: 'm-zero' }
		}))
	});
	assert.equal(volumes[0].status, 'actual');
	assert.equal(volumes[0].percent, 0);
	assert.equal(volumes[0].answerCount, 10);
	assert.equal(volumes[0].total, 20);
});

test('vignette subquestions resolve through topic module relations and 100% accuracy is reported after 10 answers', () => {
	const volumes = buildVolumePerformance({
		volumeLinks: [{ order: 1, volume: { id: 'v-topic', name: 'Topic Volume' } }],
		modules: [{ id: 'm-topic', name: 'Topic Module', volumeId: 'v-topic', order: 1 }],
		answers: Array.from({ length: 10 }, () => ({
			isCorrect: true,
			selectedOptionId: 'correct',
			question: {
				type: 'VIGNETTE_MCQ',
				marks: 3,
				topic: { moduleId: 'm-topic', module: { id: 'm-topic', volumeId: 'v-topic', volume: { id: 'v-topic' } } }
			}
		}))
	});
	assert.equal(volumes[0].status, 'actual');
	assert.equal(volumes[0].earned, 30);
	assert.equal(volumes[0].total, 30);
	assert.equal(volumes[0].percent, 100);
});

test('peer module performance is included only when the peer sample has at least 10 answers', () => {
	const peerAnswers = Array.from({ length: 10 }, (_, index) => ({
		isCorrect: index < 6,
		selectedOptionId: 'peer-opt',
		question: { type: 'MCQ', marks: 1, moduleId: 'm-peer' }
	}));
	const volumes = buildVolumePerformance({
		volumeLinks: [{ order: 1, volume: { id: 'v-peer', name: 'Peer Volume' } }],
		modules: [{ id: 'm-peer', name: 'Peer Module', volumeId: 'v-peer', order: 1 }],
		answers: [],
		peerAnswers
	});
	assert.equal(volumes[0].peerPercent, 60);
	assert.equal(volumes[0].peerStatus, 'actual');
	assert.equal(volumes[0].modules[0].peerPercent, 60);
});
