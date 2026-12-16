import { format } from 'date-fns';

// date-fns tokens use lowercase year; Day.js/Ant Design tokens use uppercase year.
export const DATE_FORMAT = 'dd/MM/yyyy';
export const DATE_TIME_FORMAT = 'dd/MM/yyyy, HH:mm';
export const TIME_FORMAT = 'HH:mm';
export const DAYJS_DATE_FORMAT = 'DD/MM/YYYY';
export const DAYJS_DATE_TIME_FORMAT = 'DD/MM/YYYY, HH:mm';
export const DEFAULT_DATE_FALLBACK = '—';

function isValidCalendarDate(year, monthIndex, day) {
	const date = new Date(year, monthIndex, day);
	return date.getFullYear() === year
		&& date.getMonth() === monthIndex
		&& date.getDate() === day;
}

/**
 * Normalise API/display values to a Date without shifting plain date-only values
 * through UTC. Full ISO timestamps preserve their existing local-time rendering.
 */
export function parseDateValue(value) {
	if (value == null || value === '') return null;
	if (value instanceof Date) {
		return Number.isNaN(value.getTime()) ? null : value;
	}
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) return null;
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? null : date;
	}

	const raw = String(value).trim();
	if (!raw) return null;

	// Never reinterpret ambiguous display strings (for example 12/06/2026).
	if (/^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(raw)) return null;

	const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
	if (dateOnly) {
		const year = Number(dateOnly[1]);
		const monthIndex = Number(dateOnly[2]) - 1;
		const day = Number(dateOnly[3]);
		if (!isValidCalendarDate(year, monthIndex, day)) return null;
		return new Date(year, monthIndex, day);
	}

	// Local ISO-like timestamps without an offset should be read as local wall time.
	const localDateTime = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/.exec(raw);
	if (localDateTime) {
		const year = Number(localDateTime[1]);
		const monthIndex = Number(localDateTime[2]) - 1;
		const day = Number(localDateTime[3]);
		const hours = Number(localDateTime[4]);
		const minutes = Number(localDateTime[5]);
		const seconds = Number(localDateTime[6] || 0);
		if (!isValidCalendarDate(year, monthIndex, day) || hours > 23 || minutes > 59 || seconds > 59) return null;
		return new Date(year, monthIndex, day, hours, minutes, seconds);
	}

	const parsed = new Date(raw);
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(value, fallback = DEFAULT_DATE_FALLBACK) {
	const date = parseDateValue(value);
	return date ? format(date, DATE_FORMAT) : fallback;
}

export function formatDateTime(value, fallback = DEFAULT_DATE_FALLBACK) {
	const date = parseDateValue(value);
	return date ? format(date, DATE_TIME_FORMAT) : fallback;
}

export function formatTime(value, fallback = DEFAULT_DATE_FALLBACK) {
	const date = parseDateValue(value);
	return date ? format(date, TIME_FORMAT) : fallback;
}

export function formatDateRange(start, end, { fallback = DEFAULT_DATE_FALLBACK, separator = ' – ' } = {}) {
	const startDate = parseDateValue(start);
	const endDate = parseDateValue(end);
	if (!startDate && !endDate) return fallback;
	if (startDate && endDate) {
		return `${format(startDate, DATE_FORMAT)}${separator}${format(endDate, DATE_FORMAT)}`;
	}
	return formatDate(startDate || endDate, fallback);
}
