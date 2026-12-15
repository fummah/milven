const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'sqrt']);
const CONSTANTS = new Set(['pi', 'e', 'ans']);

export class CalculatorError extends Error {
	constructor(message) {
		super(message);
		this.name = 'CalculatorError';
	}
}

const fail = (message = 'Syntax error') => {
	throw new CalculatorError(message);
};

function checkFinite(value) {
	if (typeof value !== 'number' || Number.isNaN(value)) fail('Math error');
	if (!Number.isFinite(value)) fail('Result too large');
	return value;
}

function tokenize(expression) {
	const tokens = [];
	let index = 0;

	while (index < expression.length) {
		const char = expression[index];

		if (/\s/.test(char)) {
			index += 1;
			continue;
		}

		if (char === '×' || char === '·') {
			tokens.push({ type: 'operator', value: '*' });
			index += 1;
			continue;
		}
		if (char === '÷') {
			tokens.push({ type: 'operator', value: '/' });
			index += 1;
			continue;
		}
		if (char === '−' || char === '–' || char === '—') {
			tokens.push({ type: 'operator', value: '-' });
			index += 1;
			continue;
		}
		if (char === 'π') {
			tokens.push({ type: 'constant', value: 'pi' });
			index += 1;
			continue;
		}
		if (char === '√') {
			tokens.push({ type: 'function', value: 'sqrt' });
			index += 1;
			continue;
		}
		if (char === '²') {
			tokens.push({ type: 'operator', value: '^' });
			tokens.push({ type: 'number', value: 2 });
			index += 1;
			continue;
		}
		if (char === '³') {
			tokens.push({ type: 'operator', value: '^' });
			tokens.push({ type: 'number', value: 3 });
			index += 1;
			continue;
		}

		if (/[0-9.]/.test(char)) {
			const match = expression.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
			if (!match) fail('Syntax error');
			const raw = match[0];
			const value = Number(raw);
			if (!Number.isFinite(value)) fail('Number out of range');
			tokens.push({ type: 'number', value, raw });
			index += raw.length;
			continue;
		}

		if (/[a-zA-Z]/.test(char)) {
			const match = expression.slice(index).match(/^[a-zA-Z]+/);
			const word = match[0].toLowerCase();
			const aliases = { arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
			const name = aliases[word] || word;
			if (FUNCTIONS.has(name)) {
				tokens.push({ type: 'function', value: name });
			} else if (CONSTANTS.has(name)) {
				tokens.push({ type: 'constant', value: name });
			} else {
				fail('Syntax error');
			}
			index += match[0].length;
			continue;
		}

		if ('+-*/^'.includes(char)) {
			tokens.push({ type: 'operator', value: char });
			index += 1;
			continue;
		}

		if (char === '(' || char === ')') {
			tokens.push({ type: 'paren', value: char });
			index += 1;
			continue;
		}

		if (char === '!' || char === '%') {
			tokens.push({ type: 'postfix', value: char });
			index += 1;
			continue;
		}

		fail('Syntax error');
	}

	return tokens;
}

function factorial(value) {
	if (!Number.isInteger(value) || value < 0) fail('Math error');
	if (value > 170) fail('Result too large');
	let result = 1;
	for (let index = 2; index <= value; index += 1) {
		result *= index;
	}
	return checkFinite(result);
}

function cleanTrigValue(value) {
	if (Math.abs(value) < 1e-12) return 0;
	if (Math.abs(value - 1) < 1e-12) return 1;
	if (Math.abs(value + 1) < 1e-12) return -1;
	return value;
}

function applyFunction(name, argument, angleMode) {
	const mode = String(angleMode || 'DEG').toUpperCase() === 'RAD' ? 'RAD' : 'DEG';
	const toRadians = value => (mode === 'DEG' ? value * Math.PI / 180 : value);
	const fromRadians = value => (mode === 'DEG' ? value * 180 / Math.PI : value);

	if (name === 'sin') return checkFinite(cleanTrigValue(Math.sin(toRadians(argument))));
	if (name === 'cos') return checkFinite(cleanTrigValue(Math.cos(toRadians(argument))));
	if (name === 'tan') {
		const radians = toRadians(argument);
		if (Math.abs(Math.cos(radians)) < 1e-12) fail('Math error');
		return checkFinite(cleanTrigValue(Math.sin(radians) / Math.cos(radians)));
	}
	if (name === 'asin') {
		if (argument < -1 || argument > 1) fail('Math error');
		return checkFinite(fromRadians(Math.asin(argument)));
	}
	if (name === 'acos') {
		if (argument < -1 || argument > 1) fail('Math error');
		return checkFinite(fromRadians(Math.acos(argument)));
	}
	if (name === 'atan') return checkFinite(fromRadians(Math.atan(argument)));
	if (name === 'log') {
		if (argument <= 0) fail('Math error');
		return checkFinite(Math.log10(argument));
	}
	if (name === 'ln') {
		if (argument <= 0) fail('Math error');
		return checkFinite(Math.log(argument));
	}
	if (name === 'sqrt') {
		if (argument < 0) fail('Math error');
		return checkFinite(Math.sqrt(argument));
	}
	fail('Syntax error');
}

export function evaluateScientificExpression(expression, options = {}) {
	const source = typeof expression === 'string' ? expression.trim() : '';
	const ans = Number(options.ans ?? 0);
	const angleMode = options.angleMode || 'DEG';
	if (!source) return 0;

	const tokens = tokenize(source);
	let position = 0;

	const peek = () => tokens[position];
	const isParen = (token, value) => token && token.type === 'paren' && token.value === value;
	const startsImplicitFactor = token => {
		if (!token) return false;
		const previous = tokens[position - 1];
		if (token.type === 'number' && previous?.type === 'number') return false;
		return token.type === 'number'
			|| token.type === 'constant'
			|| token.type === 'function'
			|| isParen(token, '(');
	};

	function parsePrimary() {
		const token = peek();
		if (!token) fail('Syntax error');

		if (token.type === 'number') {
			position += 1;
			return token.value;
		}

		if (token.type === 'constant') {
			position += 1;
			if (token.value === 'pi') return Math.PI;
			if (token.value === 'e') return Math.E;
			if (token.value === 'ans') {
				if (!Number.isFinite(ans)) fail('Math error');
				return ans;
			}
			fail('Syntax error');
		}

		if (token.type === 'function') {
			position += 1;
			if (!isParen(peek(), '(')) fail('Syntax error');
			position += 1;
			const argument = parseAdditive();
			if (!isParen(peek(), ')')) fail('Syntax error');
			position += 1;
			return applyFunction(token.value, argument, angleMode);
		}

		if (isParen(token, '(')) {
			position += 1;
			const value = parseAdditive();
			if (!isParen(peek(), ')')) fail('Syntax error');
			position += 1;
			return value;
		}

		fail('Syntax error');
	}

	function parsePostfix() {
		let value = parsePrimary();
		while (peek()?.type === 'postfix') {
			const postfix = tokens[position].value;
			position += 1;
			if (postfix === '!') value = factorial(value);
			else if (postfix === '%') value = value / 100;
			checkFinite(value);
		}
		return value;
	}

	function parsePower() {
		let base = parsePostfix();
		const token = peek();
		if (token && token.type === 'operator' && token.value === '^') {
			position += 1;
			const exponent = parseUnary();
			if (base === 0 && exponent < 0) fail('Cannot divide by zero');
			const result = Math.pow(base, exponent);
			if (Number.isNaN(result)) fail('Math error');
			return checkFinite(result);
		}
		return base;
	}

	function parseUnary() {
		const token = peek();
		if (token && token.type === 'operator' && (token.value === '+' || token.value === '-')) {
			position += 1;
			const value = parseUnary();
			return token.value === '-' ? -value : value;
		}
		return parsePower();
	}

	function parseMultiplicative() {
		let left = parseUnary();
		while (true) {
			const token = peek();
			if (token && token.type === 'operator' && (token.value === '*' || token.value === '/')) {
				position += 1;
				const right = parseUnary();
				if (token.value === '/' && right === 0) fail('Cannot divide by zero');
				left = token.value === '*' ? left * right : left / right;
				checkFinite(left);
			} else if (startsImplicitFactor(token)) {
				const right = parseUnary();
				left *= right;
				checkFinite(left);
			} else {
				break;
			}
		}
		return left;
	}

	function parseAdditive() {
		let left = parseMultiplicative();
		while (true) {
			const token = peek();
			if (token && token.type === 'operator' && (token.value === '+' || token.value === '-')) {
				position += 1;
				const right = parseMultiplicative();
				left = token.value === '+' ? left + right : left - right;
				checkFinite(left);
			} else {
				break;
			}
		}
		return left;
	}

	const result = parseAdditive();
	if (position !== tokens.length) fail('Syntax error');
	return checkFinite(result);
}

export function formatCalculatorNumber(value) {
	if (!Number.isFinite(value)) throw new CalculatorError('Result too large');
	if (value === 0) return '0';
	const rounded = Number(value.toPrecision(12));
	if (rounded === 0) return '0';
	const absolute = Math.abs(rounded);
	if (absolute >= 1e12 || absolute < 1e-9) {
		const [mantissa, exponent] = rounded.toExponential(11).split('e');
		return `${mantissa.replace(/\.?0+$/, '')}e${exponent}`;
	}
	return String(rounded);
}
