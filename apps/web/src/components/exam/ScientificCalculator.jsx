import React, { useEffect, useState } from 'react';
import { Card, Typography } from 'antd';
import { motion } from 'framer-motion';
import { evaluateScientificExpression, formatCalculatorNumber } from '../../lib/scientificCalculator.js';
import './scientific-calculator.css';

const MAX_EXPRESSION_LENGTH = 240;

function getTrailingNumber(expression) {
	const match = expression.match(/((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/);
	return match ? match[0] : '';
}

function hasValueAtEnd(expression) {
	if (!expression) return false;
	if (getTrailingNumber(expression)) return true;
	if (/[)π!%]$/.test(expression)) return true;
	if (/Ans$/.test(expression)) return true;
	return /(^|[+\-*/^(])e$/.test(expression);
}

function completeParentheses(expression) {
	let open = 0;
	let close = 0;
	for (const char of expression) {
		if (char === '(') open += 1;
		if (char === ')') close += 1;
	}
	return open > close ? expression + ')'.repeat(open - close) : expression;
}

function formatExpressionForDisplay(expression) {
	return expression
		.replace(/asin\(/g, 'sin⁻¹(')
		.replace(/acos\(/g, 'cos⁻¹(')
		.replace(/atan\(/g, 'tan⁻¹(')
		.replace(/sqrt\(/g, '√(')
		.replace(/\*/g, '×')
		.replace(/\//g, '÷')
		.replace(/-/g, '−');
}

const BACKSPACE_TOKENS = [
	'asin(',
	'acos(',
	'atan(',
	'sqrt(',
	'10^(',
	'sin(',
	'cos(',
	'tan(',
	'log(',
	'ln(',
	'e^(',
	'1/(',
	'Ans'
];

export default function ScientificCalculator({ visible }) {
	const [expression, setExpression] = useState('');
	const [ans, setAns] = useState(0);
	const [angleMode, setAngleMode] = useState('DEG');
	const [error, setError] = useState(null);
	const [justEvaluated, setJustEvaluated] = useState(false);

	const commit = next => {
		if (next.length > MAX_EXPRESSION_LENGTH) return;
		setExpression(next);
		setError(null);
	};

	const inputDigit = digit => {
		if (error) {
			setError(null);
			setExpression(String(digit));
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression(String(digit));
			setJustEvaluated(false);
			return;
		}
		const trailing = getTrailingNumber(expression);
		if (trailing === '0') {
			commit(expression.slice(0, -1) + String(digit));
			return;
		}
		commit(expression + String(digit));
	};

	const inputDot = () => {
		if (error) {
			setError(null);
			setExpression('0.');
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression('0.');
			setJustEvaluated(false);
			return;
		}
		const trailing = getTrailingNumber(expression);
		if (trailing) {
			if (trailing.includes('.') || /[eE]/.test(trailing)) return;
			commit(expression + '.');
			return;
		}
		if (!expression || /[+\-*/^(]$/.test(expression)) commit(expression + '0.');
		else commit(expression + '*0.');
	};

	const inputOperator = operator => {
		if (error) {
			setError(null);
			setExpression(operator === '-' ? '-' : '');
			setJustEvaluated(false);
			return;
		}
		if (!expression) {
			if (operator === '-') commit('-');
			return;
		}
		if (justEvaluated) setJustEvaluated(false);
		const last = expression[expression.length - 1];
		if ('+-*/^'.includes(last)) {
			if (operator === '-' && '*/^'.includes(last)) commit(expression + operator);
			else commit(expression.slice(0, -1) + operator);
			return;
		}
		if (last === '(') {
			if (operator === '-') commit(expression + operator);
			return;
		}
		commit(expression + operator);
	};

	const inputFunction = name => {
		if (error) {
			setError(null);
			setExpression(`${name}(`);
			setJustEvaluated(false);
			return;
		}
		const trailingNumber = getTrailingNumber(expression);
		if (trailingNumber) {
			const prefix = expression.slice(0, -trailingNumber.length);
			commit(`${prefix}${name}(${trailingNumber})`);
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression(`${name}(`);
			setJustEvaluated(false);
			return;
		}
		const prefix = hasValueAtEnd(expression) ? `${expression}*` : expression;
		commit(`${prefix}${name}(`);
		setJustEvaluated(false);
	};

	const inputPowerBase = token => {
		if (error) {
			setError(null);
			setExpression(token);
			setJustEvaluated(false);
			return;
		}
		const trailingNumber = getTrailingNumber(expression);
		if (trailingNumber) {
			const prefix = expression.slice(0, -trailingNumber.length);
			commit(`${prefix}${token}${trailingNumber})`);
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression(token);
			setJustEvaluated(false);
			return;
		}
		const prefix = hasValueAtEnd(expression) ? `${expression}*` : expression;
		commit(`${prefix}${token}`);
		setJustEvaluated(false);
	};

	const inputPostfix = postfix => {
		if (error || !hasValueAtEnd(expression)) return;
		if (justEvaluated) setJustEvaluated(false);
		commit(expression + postfix);
	};

	const inputSquare = exponent => {
		if (error || !hasValueAtEnd(expression)) return;
		if (justEvaluated) setJustEvaluated(false);
		commit(`${expression}^${exponent}`);
	};

	const inputReciprocal = () => {
		if (error) {
			setError(null);
			setExpression('1/(');
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression(`${expression}^(-1)`);
			setJustEvaluated(false);
			return;
		}
		if (hasValueAtEnd(expression)) {
			commit(`${expression}^(-1)`);
			return;
		}
		const prefix = expression;
		commit(`${prefix}1/(`);
	};

	const inputConstant = symbol => {
		if (error) {
			setError(null);
			setExpression(symbol);
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression(symbol);
			setJustEvaluated(false);
			return;
		}
		const prefix = hasValueAtEnd(expression) ? `${expression}*` : expression;
		commit(prefix + symbol);
	};

	const inputOpenParen = () => {
		if (error) {
			setError(null);
			setExpression('(');
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) {
			setExpression('(');
			setJustEvaluated(false);
			return;
		}
		const prefix = hasValueAtEnd(expression) ? `${expression}*` : expression;
		commit(prefix + '(');
	};

	const inputCloseParen = () => {
		if (error || justEvaluated) return;
		const open = (expression.match(/\(/g) || []).length;
		const close = (expression.match(/\)/g) || []).length;
		if (open > close) commit(expression + ')');
	};

	const toggleSign = () => {
		if (error) {
			setError(null);
			setExpression('-');
			setJustEvaluated(false);
			return;
		}
		if (justEvaluated) setJustEvaluated(false);
		if (!expression) {
			commit('-');
			return;
		}
		if (/[+\-*/^(]$/.test(expression)) {
			if (expression.endsWith('-')) {
				const before = expression.slice(0, -1);
				if (!before || /[+\-*/^(]$/.test(before)) {
					commit(before);
					return;
				}
			}
			commit(expression + '-');
			return;
		}

		const numberMatch = expression.match(/((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/);
		if (numberMatch) {
			const start = expression.length - numberMatch[0].length;
			const prefix = expression.slice(0, start);
			if (prefix.endsWith('-')) {
				const before = prefix.slice(0, -1);
				if (!before || /[+\-*/^(]$/.test(before)) {
					commit(before + numberMatch[0]);
					return;
				}
			}
			if (!prefix || /[+\-*/^(]$/.test(prefix)) {
				commit(`${prefix}-${numberMatch[0]}`);
				return;
			}
		}

		const constantMatch = expression.match(/(Ans|π|e)$/);
		if (constantMatch) {
			const start = expression.length - constantMatch[0].length;
			const prefix = expression.slice(0, start);
			if (prefix.endsWith('-')) {
				const before = prefix.slice(0, -1);
				if (!before || /[+\-*/^(]$/.test(before)) {
					commit(before + constantMatch[0]);
					return;
				}
			}
			if (!prefix || /[+\-*/^(]$/.test(prefix)) {
				commit(`${prefix}-${constantMatch[0]}`);
				return;
			}
		}
	};

	const clear = () => {
		setExpression('');
		setError(null);
		setJustEvaluated(false);
	};

	const backspace = () => {
		if (error) setError(null);
		if (!expression) return;
		if (justEvaluated) setJustEvaluated(false);
		const token = BACKSPACE_TOKENS.find(item => expression.endsWith(item));
		if (token) {
			commit(expression.slice(0, -token.length));
			return;
		}
		commit(expression.slice(0, -1));
	};

	const toggleAngleMode = () => {
		setAngleMode(mode => (mode === 'DEG' ? 'RAD' : 'DEG'));
	};

	const calculate = () => {
		if (error) {
			setError(null);
			return;
		}
		if (!expression) return;
		try {
			const value = evaluateScientificExpression(completeParentheses(expression), { angleMode, ans });
			const formatted = formatCalculatorNumber(value);
			setAns(value);
			setExpression(formatted);
			setJustEvaluated(true);
			setError(null);
		} catch (calculationError) {
			setError(calculationError?.message || 'Math error');
		}
	};

	useEffect(() => {
		if (!visible) return undefined;
		const handleKeyDown = event => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			const target = event.target;
			const tagName = target?.tagName?.toLowerCase();
			if (tagName === 'input' || tagName === 'textarea' || tagName === 'select' || target?.isContentEditable) return;
			if (
				tagName === 'button'
				&& target.closest?.('.exam-calculator-panel')
				&& (event.key === 'Enter' || event.key === ' ')
			) return;

			const { key } = event;
			if (/^[0-9]$/.test(key)) {
				event.preventDefault();
				inputDigit(Number(key));
				return;
			}
			if (key === '.') {
				event.preventDefault();
				inputDot();
				return;
			}
			if (key === '+' || key === '-' || key === '*' || key === '/' || key === '^') {
				event.preventDefault();
				inputOperator(key);
				return;
			}
			if (key === '(') {
				event.preventDefault();
				inputOpenParen();
				return;
			}
			if (key === ')') {
				event.preventDefault();
				inputCloseParen();
				return;
			}
			if (key === '!') {
				event.preventDefault();
				inputPostfix('!');
				return;
			}
			if (key === '%') {
				event.preventDefault();
				inputPostfix('%');
				return;
			}
			if (key === 'Backspace') {
				event.preventDefault();
				backspace();
				return;
			}
			if (key === 'Enter' || key === '=') {
				event.preventDefault();
				calculate();
				return;
			}
			if (key === 'e' || key === 'E') {
				event.preventDefault();
				const trailing = getTrailingNumber(expression);
				if (!justEvaluated && !error && trailing && !/[eE]/.test(trailing)) {
					commit(expression + 'e');
					setJustEvaluated(false);
				} else {
					inputConstant('e');
				}
			}
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	});

	if (!visible) return null;

	const baseButton = 'exam-calc-btn rounded-lg font-semibold transition-all hover:scale-105 active:scale-95';
	const numberButton = `${baseButton} exam-calc-btn--number bg-white/20 text-white`;
	const operatorButton = `${baseButton} bg-amber-500/80 text-white`;
	const functionButton = `${baseButton} exam-calc-btn--sci bg-white/10 text-white`;
	const utilityButton = `${baseButton} exam-calc-btn--sci bg-white/15 text-white`;

	const scientificRows = [
		[
			{ label: 'sin', onClick: () => inputFunction('sin') },
			{ label: 'cos', onClick: () => inputFunction('cos') },
			{ label: 'tan', onClick: () => inputFunction('tan') },
			{ label: 'sin⁻¹', onClick: () => inputFunction('asin'), ariaLabel: 'Inverse sine' }
		],
		[
			{ label: 'cos⁻¹', onClick: () => inputFunction('acos'), ariaLabel: 'Inverse cosine' },
			{ label: 'tan⁻¹', onClick: () => inputFunction('atan'), ariaLabel: 'Inverse tangent' },
			{ label: 'log', onClick: () => inputFunction('log'), ariaLabel: 'Logarithm base 10' },
			{ label: 'ln', onClick: () => inputFunction('ln'), ariaLabel: 'Natural logarithm' }
		],
		[
			{ label: '√x', onClick: () => inputFunction('sqrt'), ariaLabel: 'Square root' },
			{ label: 'x²', onClick: () => inputSquare(2), ariaLabel: 'Square' },
			{ label: 'x³', onClick: () => inputSquare(3), ariaLabel: 'Cube' },
			{ label: 'xʸ', onClick: () => inputOperator('^'), ariaLabel: 'Power' }
		],
		[
			{ label: '10ˣ', onClick: () => inputPowerBase('10^('), ariaLabel: '10 to the power of x' },
			{ label: 'eˣ', onClick: () => inputPowerBase('e^('), ariaLabel: 'e to the power of x' },
			{ label: '1/x', onClick: inputReciprocal, ariaLabel: 'Reciprocal' },
			{ label: 'x!', onClick: () => inputPostfix('!'), ariaLabel: 'Factorial' }
		],
		[
			{ label: 'π', onClick: () => inputConstant('π'), ariaLabel: 'Pi' },
			{ label: 'e', onClick: () => inputConstant('e'), ariaLabel: 'Euler number' },
			{ label: '(', onClick: inputOpenParen, ariaLabel: 'Open parenthesis' },
			{ label: ')', onClick: inputCloseParen, ariaLabel: 'Close parenthesis' }
		],
		[
			{ label: '%', onClick: () => inputPostfix('%'), ariaLabel: 'Percentage', wide: true },
			{ label: '+/−', onClick: toggleSign, ariaLabel: 'Positive or negative', wide: true }
		]
	];

	return (
		<motion.div
			initial={{ opacity: 0, y: -10, scale: 0.95 }}
			animate={{ opacity: 1, y: 0, scale: 1 }}
			exit={{ opacity: 0, y: -10, scale: 0.95 }}
			className="exam-calculator-panel"
		>
			<Card
				size="small"
				className="exam-calculator-card shadow-2xl border-0"
				style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #102540 100%)', borderRadius: 16 }}
				styles={{ body: { padding: 10 } }}
			>
				<div className="exam-calculator-display bg-white/10 rounded-lg p-3 mb-3 text-right" aria-live="polite">
					<Typography.Text
						className={`exam-calculator-display-text block max-w-full overflow-x-auto whitespace-nowrap font-mono ${
							error ? 'text-red-200 text-sm font-semibold' : 'text-2xl text-white'
						}`}
					>
						{error || (expression ? formatExpressionForDisplay(expression) : '0')}
					</Typography.Text>
				</div>

				<div className="exam-calculator-grid exam-calculator-utility-row">
					<button
						type="button"
						onClick={toggleAngleMode}
						className={`${utilityButton} col-span-2`}
						aria-label={`Angle mode: ${angleMode === 'DEG' ? 'degrees' : 'radians'}. Toggle angle mode`}
						aria-pressed={angleMode === 'RAD'}
					>
						{angleMode}
					</button>
					<button
						type="button"
						onClick={() => inputConstant('Ans')}
						className={utilityButton}
						aria-label="Previous answer"
					>
						Ans
					</button>
					<button
						type="button"
						onClick={backspace}
						className={utilityButton}
						aria-label="Backspace"
					>
						⌫
					</button>
				</div>

				<div className="exam-calculator-grid exam-calculator-scientific-keys">
					{scientificRows.flatMap((row, rowIndex) =>
						row.map(button => (
							<button
								key={`${rowIndex}-${button.label}`}
								type="button"
								onClick={button.onClick}
								className={`${functionButton}${button.wide ? ' col-span-2' : ''}`}
								aria-label={button.ariaLabel || button.label}
							>
								{button.label}
							</button>
						))
					)}
				</div>

				<div className="exam-calculator-grid exam-calculator-keypad">
					<button type="button" onClick={clear} className={`${baseButton} bg-red-500/80 text-white col-span-2`} aria-label="Clear">
						AC
					</button>
					<button type="button" onClick={() => inputOperator('/')} className={operatorButton} aria-label="Divide">÷</button>
					<button type="button" onClick={() => inputOperator('*')} className={operatorButton} aria-label="Multiply">×</button>
					{[7, 8, 9].map(number => (
						<button key={number} type="button" onClick={() => inputDigit(number)} className={numberButton}>
							{number}
						</button>
					))}
					<button type="button" onClick={() => inputOperator('-')} className={operatorButton} aria-label="Subtract">−</button>
					{[4, 5, 6].map(number => (
						<button key={number} type="button" onClick={() => inputDigit(number)} className={numberButton}>
							{number}
						</button>
					))}
					<button type="button" onClick={() => inputOperator('+')} className={operatorButton} aria-label="Add">+</button>
					{[1, 2, 3].map(number => (
						<button key={number} type="button" onClick={() => inputDigit(number)} className={numberButton}>
							{number}
						</button>
					))}
					<button type="button" onClick={calculate} className={`${baseButton} bg-emerald-500 text-white row-span-2`} aria-label="Equals">
						=
					</button>
					<button type="button" onClick={() => inputDigit(0)} className={`${numberButton} col-span-2`}>
						0
					</button>
					<button type="button" onClick={inputDot} className={numberButton}>
						.
					</button>
				</div>
			</Card>
		</motion.div>
	);
}
