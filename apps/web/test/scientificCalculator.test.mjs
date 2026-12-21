import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	CalculatorError,
	evaluateScientificExpression,
	formatCalculatorNumber
} from '../src/lib/scientificCalculator.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const calculator = read('../src/components/exam/ScientificCalculator.jsx');
const calculatorCss = read('../src/components/exam/scientific-calculator.css');
const evaluator = read('../src/lib/scientificCalculator.js');
const examTake = read('../src/pages/ExamTake.jsx');
const examSpacing = read('../src/components/exam/exam-spacing.css');

const closeTo = (actual, expected, tolerance = 1e-10) => {
	assert.ok(
		Math.abs(actual - expected) <= tolerance,
		`expected ${actual} to be within ${tolerance} of ${expected}`
	);
};

test('scientific evaluator supports arithmetic precedence, nesting and multi-step expressions', () => {
	assert.equal(evaluateScientificExpression('2+3*4'), 14);
	assert.equal(evaluateScientificExpression('(2+3)*4'), 20);
	assert.equal(evaluateScientificExpression('2*(3+(4-1)^2)'), 24);
	assert.equal(evaluateScientificExpression('((2+3)*(4-1))'), 15);
	assert.equal(evaluateScientificExpression('2+3*4^2-6/2'), 47);
	assert.equal(evaluateScientificExpression('2(3+4)'), 14);
	assert.equal(evaluateScientificExpression('2^3^2'), 512);
	assert.equal(evaluateScientificExpression(''), 0);
	assert.equal(evaluateScientificExpression('ans+5', { ans: 10 }), 15);
});

test('scientific evaluator handles decimals, negatives and scientific notation', () => {
	assert.equal(evaluateScientificExpression('1.5+2.25'), 3.75);
	assert.equal(evaluateScientificExpression('5-8'), -3);
	assert.equal(evaluateScientificExpression('-2^2'), -4);
	assert.equal(evaluateScientificExpression('(-2)^2'), 4);
	assert.ok(Math.abs(evaluateScientificExpression('2^-3') - 0.125) < 1e-12);
	assert.equal(evaluateScientificExpression('1.5e3+250'), 1750);
	closeTo(evaluateScientificExpression('2.5E-3*4'), 0.01);
	closeTo(evaluateScientificExpression('2e3+1.5e-1'), 2000.15);
});

test('scientific evaluator implements trig functions in degree and radian modes', () => {
	closeTo(evaluateScientificExpression('sin(30)'), 0.5);
	closeTo(evaluateScientificExpression('cos(60)'), 0.5);
	closeTo(evaluateScientificExpression('tan(45)'), 1);
	closeTo(evaluateScientificExpression('asin(0.5)'), 30);
	closeTo(evaluateScientificExpression('acos(0.5)'), 60);
	closeTo(evaluateScientificExpression('atan(1)'), 45);
	closeTo(evaluateScientificExpression('sin(pi/2)', { angleMode: 'RAD' }), 1);
	closeTo(evaluateScientificExpression('cos(pi)', { angleMode: 'RAD' }), -1);
	closeTo(evaluateScientificExpression('asin(1)', { angleMode: 'RAD' }), Math.PI / 2);
	closeTo(evaluateScientificExpression('atan(1)', { angleMode: 'RAD' }), Math.PI / 4);
	assert.throws(() => evaluateScientificExpression('tan(90)'), { name: 'CalculatorError', message: 'Math error' });
	assert.throws(() => evaluateScientificExpression('tan(pi/2)', { angleMode: 'RAD' }), { name: 'CalculatorError', message: 'Math error' });
});

test('scientific evaluator implements logs, roots, powers, reciprocal, factorial, constants and percent', () => {
	closeTo(evaluateScientificExpression('log(100)'), 2);
	closeTo(evaluateScientificExpression('ln(e)'), 1);
	closeTo(evaluateScientificExpression('sqrt(9)'), 3);
	closeTo(evaluateScientificExpression('2^3'), 8);
	closeTo(evaluateScientificExpression('2^3!'), 64);
	closeTo(evaluateScientificExpression('3!^2'), 36);
	closeTo(evaluateScientificExpression('(2+3)!'), 120);
	closeTo(evaluateScientificExpression('5!'), 120);
	closeTo(evaluateScientificExpression('1/(4)'), 0.25);
	closeTo(evaluateScientificExpression('50%'), 0.5);
	closeTo(evaluateScientificExpression('200*10%'), 20);
	closeTo(evaluateScientificExpression('π'), Math.PI);
	closeTo(evaluateScientificExpression('e'), Math.E);
	closeTo(evaluateScientificExpression('2π'), 2 * Math.PI);
	closeTo(evaluateScientificExpression('2sin(30)'), 1);
});

test('scientific evaluator reports errors for invalid operations and syntax', () => {
	const expectError = (expression, message, options) => {
		assert.throws(
			() => evaluateScientificExpression(expression, options),
			error => error instanceof CalculatorError && error.message === message,
			`${expression} should fail with ${message}`
		);
	};
	expectError('1/0', 'Cannot divide by zero');
	expectError('0^(-1)', 'Cannot divide by zero');
	expectError('sqrt(-1)', 'Math error');
	expectError('log(0)', 'Math error');
	expectError('ln(-1)', 'Math error');
	expectError('asin(2)', 'Math error');
	expectError('acos(-2)', 'Math error');
	expectError('(-3)!', 'Math error');
	expectError('3.5!', 'Math error');
	expectError('171!', 'Result too large');
	expectError('2+', 'Syntax error');
	expectError('(2+3', 'Syntax error');
	expectError('2..3', 'Syntax error');
	expectError('2+*3', 'Syntax error');
	expectError('sqrt 9', 'Syntax error');
	expectError('1+unknown', 'Syntax error');
});

test('calculator number formatting cleans floating noise and uses scientific notation when appropriate', () => {
	assert.equal(formatCalculatorNumber(0.30000000000000004), '0.3');
	assert.equal(formatCalculatorNumber(1 / 3), '0.333333333333');
	assert.equal(formatCalculatorNumber(0), '0');
	assert.equal(formatCalculatorNumber(-0), '0');
	assert.equal(formatCalculatorNumber(1e12), '1e+12');
	assert.equal(formatCalculatorNumber(1e-10), '1e-10');
	assert.equal(formatCalculatorNumber(-1250.5), '-1250.5');
});

test('calculator component exposes every required scientific control and keeps the existing visual styling', () => {
	for (const label of [
		'sin', 'cos', 'tan', 'sin⁻¹', 'cos⁻¹', 'tan⁻¹',
		'log', 'ln', '√x', 'x²', 'x³', 'xʸ', '10ˣ', 'eˣ',
		'1/x', 'x!', 'π', 'e', '%', '+/−', '(', ')', 'Ans', '⌫'
	]) {
		assert.ok(calculator.includes(label), `missing control ${label}`);
	}
	assert.match(calculator, /mode === 'DEG' \? 'RAD' : 'DEG'/);
	assert.match(calculator, /aria-pressed=\{angleMode === 'RAD'\}/);
	assert.match(calculator, /aria-label="Backspace"/);
	assert.match(calculator, /aria-label="Previous answer"/);
	assert.match(calculator, /window\.addEventListener\('keydown'/);
	assert.match(calculator, /key === 'Backspace'/);
	assert.match(calculator, /key === 'Enter'/);
	assert.match(calculator, /evaluateScientificExpression/);
	assert.match(calculator, /formatCalculatorNumber/);
	assert.match(calculator, /background: 'linear-gradient\(135deg, #1e3a5f 0%, #102540 100%\)'/);
	assert.match(calculator, /bg-red-500\/80 text-white/);
	assert.match(calculator, /bg-amber-500\/80 text-white/);
	assert.match(calculator, /bg-emerald-500 text-white/);
	assert.match(calculator, /bg-white\/20 text-white/);
	assert.match(calculator, /className="exam-calculator-panel"/);
	assert.doesNotMatch(calculator, /TVM|NPV|IRR|financial calculator/i);
});

test('expression evaluator is safe and never uses dynamic code execution', () => {
	assert.doesNotMatch(evaluator, /\beval\s*\(/);
	assert.doesNotMatch(evaluator, /\bnew\s+Function\b/);
	assert.doesNotMatch(evaluator, /\bFunction\s*\(/);
	assert.doesNotMatch(calculator, /\beval\s*\(/);
	assert.doesNotMatch(calculator, /\bnew\s+Function\b/);
	assert.doesNotMatch(calculator, /\bFunction\s*\(/);
	assert.match(evaluator, /parseAdditive/);
	assert.match(evaluator, /parseMultiplicative/);
	assert.match(evaluator, /parsePower/);
	assert.match(evaluator, /parsePostfix/);
});

test('scientific calculator is responsive, compact and replaces only the inline exam calculator', () => {
	assert.match(calculatorCss, /\.exam-calculator-panel \.exam-calculator-card\s*\{[^}]*width:\s*300px;[^}]*max-width:\s*calc\(100vw - 24px\);[^}]*max-height:\s*calc\(100dvh - var\(--milven-global-header-height, 64px\) - 140px\)/s);
	assert.match(calculatorCss, /\.exam-calculator-panel \.exam-calculator-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\);[^}]*gap:\s*4px/s);
	assert.match(calculatorCss, /\.exam-calculator-panel \.exam-calc-btn\s*\{[^}]*height:\s*32px/s);
	assert.match(calculatorCss, /@media \(max-height: 760px\)/);
	assert.match(examTake, /import ScientificCalculator from '\.\.\/components\/exam\/ScientificCalculator\.jsx';/);
	assert.match(examTake, /<ScientificCalculator visible=\{showCalc\}/);
	assert.doesNotMatch(examTake, /function Calculator\(/);
	assert.doesNotMatch(examTake, /performOp/);
	assert.match(examTake, /aria-label="Calculator"/);
	assert.match(examTake, /onClick=\{\(\) => setShowCalc\(!showCalc\)\}/);
	assert.match(examSpacing, /\.exam-calculator-panel\s*\{[^}]*position:\s*absolute;[^}]*top:\s*100%;[^}]*right:\s*12px;[^}]*z-index:\s*var\(--z-sticky-panel\);/s);
});
