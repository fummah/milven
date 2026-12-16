import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const studentLayout = readFileSync(new URL('../src/pages/student/StudentLayout.jsx', import.meta.url), 'utf8');
const summaryPage = readFileSync(new URL('../src/pages/student/StudentSummarySheets.jsx', import.meta.url), 'utf8');

test('global header keeps the Milven logo and compact mobile controls', () => {
	assert.match(app, /milven-global-header/);
	assert.match(app, /milven-header-logo/);
	assert.match(app, /src=\{logoUrl\}/);
	assert.match(app, /milven-header-actions/);
	assert.match(app, /IconMenu2/);
	assert.match(app, /IconDeviceMobile/);
	assert.match(app, /milven-account-button/);
	assert.match(app, /aria-label="Get Mobile App"/);
	assert.match(app, /aria-label="Open navigation menu"/);
	assert.match(app, /aria-label="Account menu"/);
});

test('mobile header preserves every global navigation destination', () => {
	assert.match(app, /My Home/);
	assert.match(app, /Claim Your Certificates/);
	assert.match(app, /Find Jobs &amp; Careers/);
	assert.match(app, /Get Mobile App/);
	assert.match(app, /explore-courses/);
	assert.doesNotMatch(app, /Continue Learning/);
	assert.doesNotMatch(app, /milven-continue-learning/);
	assert.match(app, /handleMobileMenuClick/);
});

test('mobile header typography and spacing are responsive', () => {
	assert.match(indexCss, /\.ant-layout-header\.milven-global-header/);
	assert.match(indexCss, /padding: 0 14px/);
	assert.match(indexCss, /width: clamp\(100px, 31vw, 125px\)/);
	assert.match(indexCss, /\.milven-app-label[\s\S]*?display: none !important/);
	assert.match(indexCss, /\.milven-account-label[\s\S]*?display: none !important/);
	assert.match(indexCss, /max-width: calc\(100vw - 16px\)/);
	assert.match(indexCss, /@media \(max-width: 767\.98px\)/);
});

test('student sidebar uses the shorter Milven Summary label without changing its route', () => {
	assert.match(studentLayout, /to="\/student\/summary-sheets">Milven Summary<\/Link>/);
	assert.doesNotMatch(studentLayout, /to="\/student\/summary-sheets">Milven Summary Sheets<\/Link>/);
	assert.match(studentLayout, /key: 'student-summary-sheets'[\s\S]*?title: 'Milven Summary'[\s\S]*?to="\/student\/summary-sheets">Milven Summary<\/Link>/);
	assert.doesNotMatch(studentLayout, /title: 'Milven Summary Sheets'/);
	assert.match(summaryPage, /title="Milven Summary Sheets"/);
});

test('student portal uses the drawer navigation below the desktop breakpoint', () => {
	assert.match(studentLayout, /const isMobile = !screens\.lg;/);
	assert.match(studentLayout, /const \[mobileOpen, setMobileOpen\]/);
	assert.match(studentLayout, /Candidate Menu/);
});
