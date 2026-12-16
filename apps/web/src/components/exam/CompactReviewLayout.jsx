import React from 'react';
import { Empty, Spin, Tabs, Tag } from 'antd';
import { BookOutlined } from '@ant-design/icons';
import { formatProseWithMath } from '../../lib/formatFormula';
import './compact-review.css';

export function CompactReviewHeader({ icon, tone = 'red', title, description, actions }) {
	return (
		<header className="compact-review-header">
			<div className="compact-review-header-copy">
				<span className={`compact-review-header-icon is-${tone}`} aria-hidden="true">{icon}</span>
				<div className="compact-review-heading-copy">
					<h2 className="compact-review-title">{title}</h2>
					{description && <p className="compact-review-description">{description}</p>}
				</div>
			</div>
			{actions && <div className="compact-review-header-actions">{actions}</div>}
		</header>
	);
}

export function CompactReviewStats({ items = [] }) {
	return (
		<div className="compact-review-stats" data-count={items.length} role="list" aria-label="Review statistics">
			{items.map(item => (
				<div className="compact-review-stat" role="listitem" key={item.key}>
					<span className={`compact-review-stat-icon is-${item.tone || 'blue'}`} aria-hidden="true">{item.icon}</span>
					<span className="compact-review-stat-copy">
						<span className="compact-review-stat-label">{item.label}</span>
						<span className="compact-review-stat-value">{item.value}</span>
					</span>
				</div>
			))}
		</div>
	);
}

export function CompactReviewTabs({ activeKey, onChange, items = [] }) {
	return (
		<Tabs
			className="compact-review-tabs"
			activeKey={activeKey}
			onChange={onChange}
			items={items}
		/>
	);
}

export function CompactReviewCaseStudy({ text }) {
	if (!text) return null;
	return (
		<section className="compact-review-case-study" aria-label="Case Study">
			<span className="compact-review-case-label">Case Study</span>
			<div
				className="compact-review-case-content exam-rich-text prose max-w-none question-preview-content"
				dangerouslySetInnerHTML={{ __html: formatProseWithMath(text) }}
			/>
		</section>
	);
}

export function CompactReviewQuestionHeader({
	difficulty,
	difficultyStyle,
	academicLabel,
	extra,
	actions,
	muted = false
}) {
	const style = difficultyStyle || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
	return (
		<div className={`exam-question-card-header compact-question-header${muted ? ' is-muted' : ''}`}>
			<div className="compact-question-header-left">
				<Tag
					className="compact-question-tag"
					style={{
						background: style.bg,
						color: style.text,
						border: `1px solid ${style.border}`,
						margin: 0
					}}
				>
					{difficulty || 'UNKNOWN'}
				</Tag>
				{academicLabel && (
					<span className="compact-question-academic" title={academicLabel}>
						<BookOutlined />
						<span>{academicLabel}</span>
					</span>
				)}
				{extra}
			</div>
			{actions && <div className="compact-question-header-actions">{actions}</div>}
		</div>
	);
}

export function CompactReviewEmpty({ description }) {
	return (
		<div className="compact-review-empty">
			<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={description} />
		</div>
	);
}

export function CompactReviewLoading() {
	return (
		<div className="compact-review-loading">
			<Spin size="large" />
		</div>
	);
}
