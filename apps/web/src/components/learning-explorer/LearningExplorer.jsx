import React, { useState } from 'react';
import { Empty, Skeleton } from 'antd';
import {
	AppstoreOutlined, FilterOutlined, SearchOutlined, TableOutlined
} from '@ant-design/icons';
import { Search, X } from 'lucide-react';
import { Button as ShadcnButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input as ShadcnInput } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip as ShadcnTooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import './learning-explorer.css';

function HeroArtwork({ variant }) {
	const line = '#d4a72c';
	const pale = 'rgba(255,255,255,0.16)';
	const soft = 'rgba(255,255,255,0.28)';
	return (
		<svg className="learning-hero-art" viewBox="0 0 280 150" aria-hidden="true">
			<defs>
				<linearGradient id="hero-card" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stopColor="rgba(255,255,255,0.3)" />
					<stop offset="1" stopColor="rgba(255,255,255,0.06)" />
				</linearGradient>
			</defs>
			{variant === 'slides' && (
				<g transform="translate(30 12)">
					<rect x="56" y="4" width="150" height="92" rx="10" fill={pale} transform="rotate(4 131 50)" />
					<rect x="38" y="15" width="156" height="96" rx="10" fill="url(#hero-card)" transform="rotate(-3 116 63)" />
					<rect x="20" y="25" width="164" height="101" rx="11" fill="rgba(8,23,44,0.72)" stroke={soft} />
					<path d="M42 103 L72 78 L96 88 L126 58 L160 70" fill="none" stroke={line} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
					<circle cx="72" cy="78" r="3" fill="#fff" />
					<circle cx="126" cy="58" r="3" fill="#fff" />
					<rect x="42" y="43" width="63" height="5" rx="2.5" fill={pale} />
					<rect x="42" y="56" width="40" height="4" rx="2" fill={pale} />
					<rect x="142" y="112" width="8" height="18" rx="3" fill={line} opacity="0.8" />
				</g>
			)}
			{variant === 'notes' && (
				<g transform="translate(35 7)">
					<rect x="62" y="12" width="132" height="118" rx="10" fill={pale} transform="rotate(5 128 71)" />
					<rect x="34" y="17" width="138" height="122" rx="10" fill="url(#hero-card)" transform="rotate(-4 103 78)" />
					<rect x="20" y="23" width="138" height="118" rx="10" fill="rgba(8,23,44,0.8)" stroke={soft} />
					<rect x="38" y="43" width="72" height="6" rx="3" fill={line} />
					{[64, 78, 92, 106, 120].map((y, i) => (
						<rect key={y} x="38" y={y} width={i === 4 ? 57 : 94} height="4" rx="2" fill={pale} />
					))}
					<path d="M170 88 L199 59 L208 68 L179 97 L166 100 Z" fill={line} opacity="0.9" />
					<path d="M166 100 L179 97 L170 88 Z" fill="#fff" opacity="0.7" />
				</g>
			)}
			{variant === 'formula' && (
				<g transform="translate(34 12)">
					<rect x="84" y="11" width="124" height="118" rx="10" fill={pale} transform="rotate(4 146 70)" />
					<rect x="54" y="16" width="148" height="121" rx="11" fill="url(#hero-card)" transform="rotate(-3 128 76)" />
					<rect x="37" y="21" width="150" height="120" rx="11" fill="rgba(8,23,44,0.82)" stroke={soft} />
					<rect x="57" y="40" width="54" height="20" rx="5" fill={pale} />
					<text x="84" y="55" fill="#fff" fontSize="13" textAnchor="middle" fontFamily="Georgia, serif">x²</text>
					<rect x="57" y="69" width="108" height="1" fill={soft} />
					<path d="M61 102 L84 84 L105 94 L136 65 L167 77" fill="none" stroke={line} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
					<circle cx="136" cy="65" r="3" fill="#fff" />
				</g>
			)}
			{variant === 'summary' && (
				<g transform="translate(38 8)">
					<rect x="76" y="11" width="130" height="120" rx="10" fill={pale} transform="rotate(5 141 71)" />
					<rect x="48" y="17" width="140" height="122" rx="10" fill="url(#hero-card)" transform="rotate(-3 118 78)" />
					<rect x="33" y="22" width="142" height="120" rx="10" fill="rgba(8,23,44,0.82)" stroke={soft} />
					{[
						[54, 45, 13, 91],
						[54, 68, 13, 95],
						[54, 91, 13, 78],
						[54, 114, 13, 86]
					].map(([x, y, size, width]) => (
						<g key={y}>
							<rect x={x} y={y - size + 2} width={size} height={size} rx="3" fill="none" stroke={line} strokeWidth="2" />
							<path d={`M${x + 3} ${y - size / 2 + 1} l3 3 l5 -6`} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
							<rect x={x + 22} y={y - 9} width={width} height="5" rx="2.5" fill={pale} />
						</g>
					))}
					<circle cx="193" cy="112" r="17" fill={line} opacity="0.9" />
					<path d="M185 112 l5 5 l11 -13" fill="none" stroke="#0b1930" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
				</g>
			)}
		</svg>
	);
}

export function LearningExplorerHero({ eyebrow, title, description, variant = 'slides', actions }) {
	return (
		<section className={`learning-explorer-hero learning-explorer-hero-${variant}${actions ? ' has-actions' : ''}`} aria-labelledby={`hero-${variant}`}>
			<div className="learning-hero-glow" aria-hidden="true" />
			<div className="learning-hero-copy">
				<div className="learning-hero-eyebrow">{eyebrow}</div>
				<h1 id={`hero-${variant}`}>{title}</h1>
				<p>{description}</p>
			</div>
			{actions ? <div className="learning-hero-actions">{actions}</div> : null}
			<HeroArtwork variant={variant} />
		</section>
	);
}

export function LearningExplorerLayout({ hero, sidebar, children }) {
	return (
		<div className="learning-explorer-page">
			{hero}
			<div className="learning-explorer-layout">
				<div className="learning-explorer-sidebar-column">{sidebar}</div>
				<main className="learning-explorer-main">{children}</main>
			</div>
		</div>
	);
}

export function LearningResourceStats({ items = [] }) {
	return (
		<div className={`learning-stats-grid learning-stats-count-${items.length}`} aria-label="Resource statistics">
			{items.map((item) => (
				<Card className={`learning-stat-card learning-stat-${item.tone || 'blue'}`} key={item.label}>
					<div className="learning-stat-icon" aria-hidden="true">{item.icon}</div>
					<div className="learning-stat-copy">
						<div className="learning-stat-label">{item.label}</div>
						<div className="learning-stat-value">{Number(item.value || 0).toLocaleString('en-US')}</div>
					</div>
				</Card>
			))}
		</div>
	);
}

export function LearningResourceViewToggle({ value, onChange }) {
	return (
		<TooltipProvider delayDuration={220}>
			<ToggleGroup
				type="single"
				value={value}
				onValueChange={next => { if (next) onChange(next); }}
				className="learning-view-toggle"
				aria-label="Resource view"
			>
				<ShadcnTooltip>
					<TooltipTrigger asChild>
						<ToggleGroupItem value="table" aria-label="Table View">
							<TableOutlined />
						</ToggleGroupItem>
					</TooltipTrigger>
					<TooltipContent side="bottom">Table View</TooltipContent>
				</ShadcnTooltip>
				<ShadcnTooltip>
					<TooltipTrigger asChild>
						<ToggleGroupItem value="cards" aria-label="Grid View">
							<AppstoreOutlined />
						</ToggleGroupItem>
					</TooltipTrigger>
					<TooltipContent side="bottom">Grid View</TooltipContent>
				</ShadcnTooltip>
			</ToggleGroup>
		</TooltipProvider>
	);
}

export function LearningResourceHeroControls({
	searchValue,
	onSearchChange,
	searchPlaceholder,
	viewMode,
	onViewChange,
	isMobile,
	onOpenFilters,
	actions
}) {
	return (
		<div className="learning-hero-controls">
			<div className="learning-hero-search">
				<Search className="learning-hero-search-icon" aria-hidden="true" />
				<ShadcnInput
					value={searchValue}
					onChange={event => onSearchChange(event.target.value)}
					placeholder={searchPlaceholder}
					aria-label={searchPlaceholder}
					className="learning-hero-search-input pl-9 pr-8"
				/>
				{searchValue ? (
					<button
						type="button"
						className="learning-hero-search-clear"
						aria-label="Clear search"
						onClick={() => onSearchChange('')}
					>
						<X />
					</button>
				) : null}
			</div>
			<LearningResourceViewToggle value={viewMode} onChange={onViewChange} />
			{isMobile && (
				<ShadcnButton type="button" variant="outline" className="learning-hero-filter !border-white/25 !bg-white/10 !text-white hover:!bg-white/15 hover:!text-white" onClick={onOpenFilters}>
					<FilterOutlined />
					Filters
				</ShadcnButton>
			)}
			{actions ? <div className="learning-hero-extra">{actions}</div> : null}
		</div>
	);
}

export function LearningResourceSkeleton({ viewMode = 'table', count = 6 }) {
	if (viewMode === 'cards') {
		return (
			<div className="learning-resource-grid" aria-hidden="true">
				{Array.from({ length: count }).map((_, index) => (
					<div className="learning-resource-skeleton-card" key={index}>
						<Skeleton.Node active className="learning-resource-skeleton-thumb" />
						<div className="learning-resource-skeleton-body">
							<Skeleton active title={{ width: '75%' }} paragraph={{ rows: 3 }} />
						</div>
					</div>
				))}
			</div>
		);
	}
	return (
		<div className="learning-resource-skeleton-table" aria-hidden="true">
			{Array.from({ length: Math.min(count, 8) }).map((_, index) => (
				<div className="learning-resource-skeleton-row" key={index}>
					<Skeleton.Node active className="learning-resource-skeleton-thumb compact" />
					<Skeleton active title={{ width: '58%' }} paragraph={{ rows: 1, width: '84%' }} />
				</div>
			))}
		</div>
	);
}

export function LearningResourceEmptyState({ title, description, action }) {
	return (
		<div className="learning-resource-empty">
			<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={null}>
				<div className="learning-resource-empty-title">{title}</div>
				{description && <p className="learning-resource-empty-description">{description}</p>}
				{action}
			</Empty>
		</div>
	);
}

export function LearningTypeBadge({ children, tone = 'blue' }) {
	return <span className={`learning-type-badge learning-type-${tone}`}>{children}</span>;
}

export { HeroArtwork };
