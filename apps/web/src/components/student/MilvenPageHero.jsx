import React from 'react';

function HeroArchitectureArt() {
	return (
		<svg className="milven-page-hero-art" viewBox="0 0 560 160" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
			<defs>
				<linearGradient id="milven-hero-gold" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stopColor="#f5d98f" />
					<stop offset="1" stopColor="#c8961e" />
				</linearGradient>
				<linearGradient id="milven-hero-stone" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="rgba(255,255,255,0.16)" />
					<stop offset="1" stopColor="rgba(255,255,255,0.03)" />
				</linearGradient>
			</defs>

			{/* Layered navy depth shapes */}
			<path d="M350 160C378 106 430 80 498 72C525 69 548 58 566 42V160Z" fill="rgba(5,17,35,0.5)" />
			<path d="M394 160C416 114 462 92 520 86C540 84 556 76 568 64V160Z" fill="rgba(20,49,86,0.62)" />
			<circle cx="472" cy="62" r="94" fill="none" stroke="rgba(226,190,104,0.13)" strokeWidth="1" />
			<circle cx="472" cy="62" r="64" fill="rgba(255,255,255,0.025)" stroke="rgba(226,190,104,0.12)" strokeWidth="1" />

			{/* Financial institution facade */}
			<g transform="translate(362 20)" fill="none" stroke="url(#milven-hero-gold)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.78">
				<path d="M12 48 92 8l80 40" fill="url(#milven-hero-stone)" />
				<path d="M22 48h140" />
				<path d="M36 54v56M62 54v56M88 54v56M114 54v56M140 54v56" />
				<path d="M27 66h130M27 78h130M27 90h130" opacity="0.32" />
				<path d="M20 112h144M12 121h160" />
				<circle cx="92" cy="30" r="6" fill="rgba(212,167,44,0.2)" />
			</g>

			{/* Financial analysis ledger card */}
			<g transform="translate(292 64)" opacity="0.66">
				<rect x="0" y="0" width="86" height="62" rx="6" fill="rgba(6,20,40,0.62)" stroke="rgba(226,190,104,0.36)" strokeWidth="1" />
				<path d="M12 16h34M12 26h24" stroke="rgba(255,255,255,0.36)" strokeWidth="1.6" strokeLinecap="round" />
				<path d="M12 48 28 38 40 43 56 29 72 34" fill="none" stroke="url(#milven-hero-gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
				<circle cx="56" cy="29" r="2.4" fill="#f5d98f" />
			</g>

			{/* Laurel leaves */}
			<g fill="none" stroke="rgba(226,190,104,0.46)" strokeWidth="1.15" strokeLinecap="round">
				<path d="M300 128C320 108 344 102 370 110" />
				<path d="M314 118c4-8 12-12 21-12-5 7-12 11-21 12Z" fill="rgba(226,190,104,0.16)" />
				<path d="M326 110c3-8 10-13 19-14-4 8-10 13-19 14Z" fill="rgba(226,190,104,0.12)" />
				<path d="M308 126c-1-8 2-15 8-20 1 8-2 15-8 20Z" fill="rgba(226,190,104,0.12)" />
				<path d="M336 106c5-6 13-8 21-6-6 5-13 8-21 6Z" fill="rgba(226,190,104,0.1)" />
				<path d="M534 128c-18-22-44-30-72-22" opacity="0.8" />
				<path d="M522 118c-3-8-10-14-20-15 4 8 11 14 20 15Z" fill="rgba(226,190,104,0.14)" />
				<path d="M508 111c-3-8-9-14-18-16 3 8 9 14 18 16Z" fill="rgba(226,190,104,0.1)" />
			</g>

			{/* Gold sweeping curves */}
			<path d="M236 144C338 104 452 152 572 82" fill="none" stroke="url(#milven-hero-gold)" strokeWidth="1.5" strokeLinecap="round" opacity="0.62" />
			<path d="M268 158C364 122 462 160 574 104" fill="none" stroke="rgba(245,217,143,0.75)" strokeWidth="1" strokeLinecap="round" opacity="0.28" />
			<path d="M418 40C448 28 484 28 512 44" fill="none" stroke="rgba(245,217,143,0.75)" strokeWidth="1.1" strokeLinecap="round" opacity="0.4" />
		</svg>
	);
}

export default function MilvenPageHero({
	eyebrow,
	title,
	description,
	icon,
	variant = 'navy',
	className = ''
}) {
	return (
		<section className={`milven-page-hero is-${variant}${className ? ` ${className}` : ''}`}>
			<div className="milven-page-hero-backdrop" aria-hidden="true">
				<HeroArchitectureArt />
			</div>
			<div className="milven-page-hero-icon" aria-hidden="true">{icon}</div>
			<div className="milven-page-hero-copy">
				{eyebrow && <p className="milven-page-hero-eyebrow">{eyebrow}</p>}
				<h1 className="milven-page-hero-title">{title}</h1>
				{description && <p className="milven-page-hero-description">{description}</p>}
			</div>
		</section>
	);
}
