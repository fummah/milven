import React from 'react';
import { getCourseThemeMeta } from '../../lib/studentCourses.js';
import './milven-course-cover.css';

function LevelOneArt() {
	return (
		<svg viewBox="0 0 190 130" aria-hidden="true" className="milven-course-cover-art">
			<g opacity="0.28" stroke="#fff" strokeWidth="1" fill="none">
				<path d="M28 102h138" />
				<path d="M42 100V78M66 100V68M90 100V58M114 100V48M138 100V38" />
			</g>
			<path d="M35 88 C55 78 75 80 95 90 C115 80 135 78 155 88 L155 106 C135 96 115 98 95 108 C75 98 55 96 35 106 Z" fill="rgba(255,255,255,0.13)" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
			<path d="M95 90V108" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
			<path d="M45 93 C59 88 72 88 84 94 M45 99 C59 94 72 94 84 100 M106 94 C119 88 132 88 145 93 M106 100 C119 94 132 94 145 99" fill="none" stroke="rgba(255,255,255,0.32)" strokeLinecap="round" />
			<path d="M42 58 L68 45 L92 52 L122 30 L148 38" fill="none" stroke="#d4a72c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
			{[['42', '58'], ['68', '45'], ['92', '52'], ['122', '30'], ['148', '38']].map(([cx, cy]) => (
				<circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.4" fill="#f5d37a" />
			))}
			<circle cx="158" cy="25" r="8" fill="none" stroke="rgba(212,167,44,0.55)" strokeWidth="1.2" />
			<path d="M154 25l3 3 5-6" fill="none" stroke="#f5d37a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

function LevelTwoArt() {
	return (
		<svg viewBox="0 0 190 130" aria-hidden="true" className="milven-course-cover-art">
			<g opacity="0.2" stroke="#fff" strokeWidth="1">
				<path d="M26 30h136M26 52h136M26 74h136M26 96h136M44 22v86M76 22v86M108 22v86M140 22v86M172 22v86" />
			</g>
			<rect x="35" y="48" width="104" height="55" rx="5" fill="rgba(7,20,39,0.38)" stroke="rgba(255,255,255,0.25)" />
			{[['52', '64', '18', '18', '#e5edf8'], ['72', '55', '30', '9', '#d4a72c'], ['94', '62', '20', '20', '#b9d2ff'], ['116', '46', '34', '10', '#d4a72c']].map(([x, y, h, y2, color], index) => {
				const top = Number(y);
				const bottom = Number(y2);
				const height = Number(h);
				return (
					<g key={index}>
						<path d={`M${Number(x) + 4} ${top - 6}V${top + height + 6}`} stroke="rgba(255,255,255,0.32)" strokeWidth="1" />
						<rect x={x} y={top} width="8" height={height} rx="1.6" fill={color} opacity="0.85" />
					</g>
				);
			})}
			<path d="M38 90 L68 76 L88 80 L116 58 L144 66" fill="none" stroke="#d4a72c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
			<circle cx="138" cy="62" r="22" fill="rgba(255,255,255,0.08)" stroke="#f5d37a" strokeWidth="1.5" />
			<path d="M154 78l12 12" stroke="#f5d37a" strokeWidth="2.4" strokeLinecap="round" />
			<path d="M128 62h20M130 68l6-12 4 12 4-8" fill="none" stroke="rgba(255,255,255,0.68)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

function LevelThreeArt() {
	return (
		<svg viewBox="0 0 190 130" aria-hidden="true" className="milven-course-cover-art">
			<circle cx="75" cy="63" r="33" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="10" />
			<path d="M75 30a33 33 0 0 1 31.6 42" fill="none" stroke="#d4a72c" strokeWidth="10" strokeLinecap="round" />
			<path d="M70 95a33 33 0 0 1-26-16" fill="none" stroke="#8bb8ff" strokeWidth="10" strokeLinecap="round" opacity="0.85" />
			<circle cx="75" cy="63" r="14" fill="rgba(7,20,39,0.55)" stroke="rgba(255,255,255,0.24)" />
			<path d="M75 55v16M67 63h16" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" strokeLinecap="round" />
			{[['126', '38', '#f5d37a'], ['154', '62', '#b9d2ff'], ['132', '92', '#f5d37a'], ['164', '32', 'rgba(255,255,255,0.52)'], ['170', '84', 'rgba(255,255,255,0.38)']].map(([cx, cy, color], index) => (
				<g key={index}>
					<circle cx={cx} cy={cy} r="5.5" fill="rgba(255,255,255,0.08)" stroke={color} strokeWidth="1.4" />
					<circle cx={cx} cy={cy} r="1.8" fill={color} />
				</g>
			))}
			<path d="M111 79 C130 82 148 72 162 50" fill="none" stroke="rgba(212,167,44,0.65)" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="3 4" />
			<path d="M116 54 C130 46 142 42 158 38" fill="none" stroke="rgba(185,210,255,0.55)" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="3 4" />
			<path d="M145 36l13-2-1 13" fill="none" stroke="#f5d37a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

function CoverArt({ theme }) {
	if (theme === 'LEVEL2') return <LevelTwoArt />;
	if (theme === 'LEVEL3') return <LevelThreeArt />;
	return <LevelOneArt />;
}

export default function MilvenCourseCover({ courseName = 'Course', level, className = '' }) {
	const { theme, label } = getCourseThemeMeta(level);
	return (
		<div className={`milven-course-cover is-${theme.toLowerCase()} ${className}`.trim()} aria-hidden="true">
			<div className="milven-course-cover-glow" />
			<div className="milven-course-cover-top">
				<img src="/brand/logo-dark.svg" alt="" className="milven-course-cover-logo" loading="lazy" />
				<span className="milven-course-cover-theme">{label}</span>
			</div>
			<div className="milven-course-cover-main">
				<div className="milven-course-cover-copy">
					<span className="milven-course-cover-kicker">Milven Academic Course</span>
					<div className="milven-course-cover-title">{courseName}</div>
				</div>
				<div className="milven-course-cover-visual">
					<CoverArt theme={theme} />
				</div>
			</div>
			<svg className="milven-course-cover-lines" viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden="true">
				<path d="M0 74 C68 32 148 98 300 34" fill="none" stroke="#d4a72c" strokeWidth="1.4" opacity="0.52" />
				<path d="M0 88 C88 50 174 104 300 56" fill="none" stroke="#8bb8ff" strokeWidth="1" opacity="0.3" />
			</svg>
		</div>
	);
}
