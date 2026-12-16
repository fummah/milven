import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
	DATE_FORMAT,
	DATE_TIME_FORMAT,
	DAYJS_DATE_FORMAT,
	DAYJS_DATE_TIME_FORMAT,
	TIME_FORMAT,
	formatDate,
	formatDateRange,
	formatDateTime,
	formatTime,
	parseDateValue
} from '../src/lib/dateFormat.js';
import { getAssignedByLabel } from '../src/lib/examAssignment.js';

const srcRoot = fileURLToPath(new URL('../src', import.meta.url));
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

function collectSourceFiles(dir) {
	return readdirSync(dir).flatMap(name => {
		const full = join(dir, name);
		return statSync(full).isDirectory() ? collectSourceFiles(full) : /\.(?:js|jsx)$/.test(name) ? [full] : [];
	});
}

test('shared date tokens use the correct date-fns and Day.js syntax', () => {
	assert.equal(DATE_FORMAT, 'dd/MM/yyyy');
	assert.equal(DATE_TIME_FORMAT, 'dd/MM/yyyy, HH:mm');
	assert.equal(TIME_FORMAT, 'HH:mm');
	assert.equal(DAYJS_DATE_FORMAT, 'DD/MM/YYYY');
	assert.equal(DAYJS_DATE_TIME_FORMAT, 'DD/MM/YYYY, HH:mm');
});

test('dates format as DD/MM/YYYY with leading zeros and preserve calendar days', () => {
	assert.equal(formatDate('2026-12-14'), '14/12/2026');
	assert.equal(formatDate('2026-12-06'), '06/12/2026');
	assert.equal(formatDate('2027-01-05'), '05/01/2027');
	assert.equal(formatDate('2026-12-31'), '31/12/2026');
	assert.equal(formatDate('2027-01-01'), '01/01/2027');
	assert.equal(formatDate('2024-02-29'), '29/02/2024');
	assert.equal(formatDate(new Date(2026, 11, 14, 23, 45)), '14/12/2026');

	const parsedDateOnly = parseDateValue('2026-01-05');
	assert.equal(parsedDateOnly.getFullYear(), 2026);
	assert.equal(parsedDateOnly.getMonth(), 0);
	assert.equal(parsedDateOnly.getDate(), 5);
});

test('date-times use a consistent 24-hour DD/MM/YYYY, HH:mm format', () => {
	assert.equal(formatDateTime('2026-12-14T14:30:00'), '14/12/2026, 14:30');
	assert.equal(formatDateTime('2027-01-05T09:05:00'), '05/01/2027, 09:05');
	assert.equal(formatDateTime('2026-12-14T23:45:00'), '14/12/2026, 23:45');
	assert.equal(formatDateTime(new Date(2026, 11, 6, 8, 7)), '06/12/2026, 08:07');
	assert.equal(formatTime(new Date(2026, 11, 14, 14, 5)), '14:05');

	const iso = '2026-12-14T12:30:45.000Z';
	const local = new Date(iso);
	const pad = value => String(value).padStart(2, '0');
	assert.equal(
		formatDateTime(iso),
		`${pad(local.getDate())}/${pad(local.getMonth() + 1)}/${local.getFullYear()}, ${pad(local.getHours())}:${pad(local.getMinutes())}`
	);
});

test('date ranges, missing values and invalid values are handled centrally', () => {
	assert.equal(formatDateRange('2026-12-14', '2026-12-20'), '14/12/2026 – 20/12/2026');
	assert.equal(formatDateRange('2027-01-05', null), '05/01/2027');
	assert.equal(formatDateRange(null, '2026-12-14'), '14/12/2026');
	assert.equal(formatDateRange(null, null), '—');
	assert.equal(formatDateRange('bad', 'bad', { fallback: 'N/A' }), 'N/A');

	assert.equal(formatDate(null), '—');
	assert.equal(formatDate(''), '—');
	assert.equal(formatDate('not-a-date', '-'), '-');
	assert.equal(formatDate(new Date('invalid'), 'N/A'), 'N/A');
	assert.equal(formatDate('2026-02-30'), '—');
	assert.equal(formatDate('2026-13-01'), '—');
	assert.equal(formatDateTime('2026-12-14T25:00:00'), '—');
	assert.equal(formatDateTime(null, 'Not scheduled'), 'Not scheduled');
	assert.equal(formatDateTime('bad', 'Not scheduled'), 'Not scheduled');
});

test('ambiguous display strings are not reparsed by rearranging their components', () => {
	assert.equal(parseDateValue('12/06/2026'), null);
	assert.equal(parseDateValue('12-06-2026'), null);
	assert.equal(formatDate('12/06/2026'), '—');
});

test('actual production examination scheduling and subscription date values format correctly', () => {
	const scheduledMock = {
		createdAt: '2026-12-15T20:54:53.593Z',
		availableFrom: '2026-12-15T20:57:00.000Z',
		availableUntil: '2026-12-15T22:00:00.000Z'
	};
	const localDate = iso => {
		const date = new Date(iso);
		const pad = value => String(value).padStart(2, '0');
		return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
	};
	assert.equal(formatDate(scheduledMock.createdAt), localDate(scheduledMock.createdAt));
	assert.equal(
		formatDateRange(scheduledMock.availableFrom, scheduledMock.availableUntil),
		`${localDate(scheduledMock.availableFrom)} – ${localDate(scheduledMock.availableUntil)}`
	);
	assert.match(formatDateTime(scheduledMock.availableFrom), /^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/);

	const expiry = new Date(2027, 0, 5, 9, 5).getTime();
	assert.equal(formatDateTime(expiry), '05/01/2027, 09:05');
	assert.equal(formatDate(expiry), '05/01/2027');
});

test('student Milven Mock assignments display Admin instead of administrator email addresses', () => {
	assert.equal(getAssignedByLabel({ scheduledBy: { email: 'admin@milven.finance' } }), 'Admin');
	assert.equal(getAssignedByLabel({
		scheduledBy: { firstName: 'Another', lastName: 'Administrator', email: 'another.admin@milven.finance' }
	}), 'Admin');
	assert.equal(getAssignedByLabel({ scheduledById: 'admin-id' }), 'Admin');
	assert.equal(getAssignedByLabel({ isScheduled: true }), 'Admin');
	assert.equal(getAssignedByLabel({ isScheduled: false }), null);
	assert.equal(getAssignedByLabel(null), null);

	const milvenMocks = read('../src/pages/student/StudentMilvenMocks.jsx');
	assert.match(milvenMocks, /from '\.\.\/\.\.\/lib\/examAssignment'/);
	assert.match(milvenMocks, /const metaDate = `Assigned \$\{formatDate\(mock\.createdAt\)\}/);
	assert.match(milvenMocks, /by \$\{assignedBy\}/);
	assert.doesNotMatch(milvenMocks, /getScheduledByName|person\.email|scheduledBy\.email/);
});

test('all application date displays use the shared DD/MM/YYYY formatter', () => {
	const files = collectSourceFiles(srcRoot);
	const sources = new Map(files.map(file => [file, readFileSync(file, 'utf8')]));
	const relative = file => file.slice(srcRoot.length + 1).replace(/\\/g, '/');

	for (const [file, source] of sources) {
		const name = relative(file);
		assert.doesNotMatch(source, /toLocaleDateString|toLocaleTimeString/, name);
		assert.doesNotMatch(source, /\bdayjs\([^)]*\)\.format/, name);
		assert.doesNotMatch(source, /\.fromNow\(/, name);
		assert.doesNotMatch(source, /format=["'](?:YYYY-MM-DD|DD MMM YYYY|dd MMM yyyy)/, name);
		assert.doesNotMatch(source, /type=["']date["']/, name);
		assert.doesNotMatch(source, /new Date\([^)]*\)\.toLocaleString\(\)/, name);
	}

	const directDateFormatter = sources.get(join(srcRoot, 'lib', 'dateFormat.js'));
	assert.match(directDateFormatter, /import \{ format \} from 'date-fns';/);
	for (const [file, source] of sources) {
		const name = relative(file);
		if (name === 'lib/dateFormat.js') continue;
		assert.doesNotMatch(source, /import \{[^}]*\bformat\b[^}]*\} from 'date-fns'/, name);
	}
});

test('every student, admin, public and certificate date surface uses the shared helpers', () => {
	const required = [
		'components/GradeAttemptDrawer.jsx',
		'components/resources/ModuleNoteResourceCard.jsx',
		'components/ui/date-picker.jsx',
		'lib/certificatePdf.js',
		'pages/admin/AdminCourseView.jsx',
		'pages/admin/AdminDocuments.jsx',
		'pages/admin/AdminExamEditor.jsx',
		'pages/admin/AdminExams.jsx',
		'pages/admin/AdminInvoices.jsx',
		'pages/admin/AdminMaterials.jsx',
		'pages/admin/AdminMcpImports.jsx',
		'pages/admin/AdminMockExams.jsx',
		'pages/admin/AdminPdfMapping.jsx',
		'pages/admin/AdminPurchases.jsx',
		'pages/admin/AdminQuestions.jsx',
		'pages/admin/AdminStudentView.jsx',
		'pages/admin/AdminStudents.jsx',
		'pages/admin/AdminSubscriptions.jsx',
		'pages/admin/AdminTopics.jsx',
		'pages/admin/AdminUsers.jsx',
		'pages/student/StudentBilling.jsx',
		'pages/student/StudentComparison.jsx',
		'pages/student/StudentDashboard.jsx',
		'pages/student/StudentExams.jsx',
		'pages/student/StudentInvoices.jsx',
		'pages/student/StudentMilvenMocks.jsx',
		'pages/student/StudentMockExams.jsx'
	];

	for (const file of required) {
		const source = read(`../src/${file}`);
		assert.match(source, /dateFormat|examAssignment/, `${file} must use shared formatting utilities`);
		assert.doesNotMatch(source, /toLocaleDateString|toLocaleTimeString|new Date\([^)]*\)\.toLocaleString\(\)/, file);
	}

	const certificate = read('../src/lib/certificatePdf.js');
	assert.match(certificate, /formatDate\(completedAt, ''\)/);
	const picker = read('../src/components/ui/date-picker.jsx');
	assert.match(picker, /parseDateValue/);
	assert.match(picker, /formatDate\(selected\)/);
});

test('date and date-time pickers display DD/MM/YYYY while preserving restrictions and submission values', () => {
	const studentExams = read('../src/pages/student/StudentExams.jsx');
	assert.match(studentExams, /<DatePicker[\s\S]*showTime=\{\{ format: 'HH:mm' \}\}[\s\S]*format=\{DAYJS_DATE_TIME_FORMAT\}/);
	assert.match(studentExams, /disabledDate=\{\(current\) => current && current < dayjs\(\)\.startOf\('day'\)\}/);
	assert.match(studentExams, /startAt: startAt\.toISOString\(\)/);
	assert.match(studentExams, /formatDateTime\(value, 'Not scheduled'\)/);
	assert.match(studentExams, /<MilvenDatePicker/);

	const examEditor = read('../src/pages/admin/AdminExamEditor.jsx');
	assert.equal((examEditor.match(/format=\{DAYJS_DATE_TIME_FORMAT\}/g) || []).length, 2);
	assert.equal((examEditor.match(/showTime=\{\{ format: 'HH:mm' \}\}/g) || []).length, 2);
	assert.match(examEditor, /placeholder="No start limit" allowClear/);
	assert.match(examEditor, /placeholder="No end limit" allowClear/);

	const mockExams = read('../src/pages/admin/AdminMockExams.jsx');
	assert.match(mockExams, /<RangePicker[\s\S]*showTime=\{\{ format: 'HH:mm' \}\}[\s\S]*format=\{DAYJS_DATE_TIME_FORMAT\}/);
	assert.match(mockExams, /payload\.availableFrom = values\.dateRange\[0\]\.toISOString\(\)/);
	assert.match(mockExams, /payload\.availableUntil = values\.dateRange\[1\]\.toISOString\(\)/);
	assert.match(mockExams, /sorter: \(a, b\) => new Date\(b\.createdAt\) - new Date\(a\.createdAt\)/);
	assert.doesNotMatch(mockExams, /Tooltip|relativeTime|dayjs/);

	const invoices = read('../src/pages/admin/AdminInvoices.jsx');
	assert.match(invoices, /<RangePicker[\s\S]*format=\{DAYJS_DATE_FORMAT\}/);
	assert.match(invoices, /<DatePicker showTime=\{\{ format: 'HH:mm' \}\} format=\{DAYJS_DATE_TIME_FORMAT\}/);
	assert.match(invoices, /dueDate: vals\.dueDate \? vals\.dueDate\.toISOString\(\) : null/);
	assert.match(invoices, /dateRange\[0\]\.startOf\('day'\)\.valueOf\(\)/);
	assert.match(invoices, /dateRange\[1\]\.endOf\('day'\)\.valueOf\(\)/);
	assert.match(invoices, /createdTs >= startTs && createdTs <= endTs/);

	const purchases = read('../src/pages/admin/AdminPurchases.jsx');
	assert.match(purchases, /<DatePicker format=\{DAYJS_DATE_FORMAT\}/);
	assert.doesNotMatch(purchases, /type="date"/);
	assert.match(purchases, /dueDate: vals\.dueDate\.toISOString\(\)/);

	const subscriptions = read('../src/pages/admin/AdminSubscriptions.jsx');
	assert.match(subscriptions, /currentPeriodEnd \|\| \(r\.current_period_end \? r\.current_period_end \* 1000 : null\)/);
	assert.match(subscriptions, /formatDateTime\(epoch, '-'\)/);
	const adminUsers = read('../src/pages/admin/AdminUsers.jsx');
	assert.match(adminUsers, /formatDate\(s\.currentPeriodEnd\)/);
	const studentView = read('../src/pages/admin/AdminStudentView.jsx');
	assert.match(studentView, /dataIndex: 'currentPeriodEnd', render: v => formatDateTime\(v, '-'\)/);
});
