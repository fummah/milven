import React from 'react';
import { Card } from 'antd';
import { WieldyPageTitle } from '../wieldy/WieldyPageTitle';
import './milven-ui.css';

export function MilvenPageHeader({ title, subtitle, eyebrow = 'MILVEN ADMINISTRATION', icon, extra }) {
	return (
		<header className="milven-page-header">
			<div className="milven-page-header-main">
				{icon && <div className="milven-page-header-icon">{icon}</div>}
				<div className="milven-page-header-copy">
					{eyebrow && <div className="milven-page-header-eyebrow">{eyebrow}</div>}
					<WieldyPageTitle level={1} title={title} className="milven-page-header-title" />
					{subtitle && <p className="milven-page-header-subtitle">{subtitle}</p>}
				</div>
			</div>
			{extra && <div className="milven-page-header-extra">{extra}</div>}
		</header>
	);
}

export function MilvenMetricCard({ title, value, icon, iconBg, loading, trend, suffix }) {
	return (
		<Card className="milven-metric-card" loading={loading} styles={{ body: { padding: 0 } }}>
			<div className="milven-metric-body">
				<div className="milven-metric-copy">
					<span className="milven-metric-label">{title}</span>
					<strong className="milven-metric-value">
						{value?.toLocaleString?.() ?? value ?? 0}
						{suffix && <span className="milven-metric-suffix">{suffix}</span>}
					</strong>
					{trend && <span className="milven-metric-trend">{trend}</span>}
				</div>
				{icon && (
					<div className="milven-metric-icon" style={{ background: iconBg }}>
						{icon}
					</div>
				)}
			</div>
		</Card>
	);
}

export function MilvenCard({ className = '', ...props }) {
	return <Card className={`milven-card ${className}`.trim()} {...props} />;
}

export function MilvenStatusBadge({ tone = 'neutral', children }) {
	return <span className={`milven-status-badge milven-status-${tone}`}>{children}</span>;
}

export function MilvenEmptyState({ title = 'Nothing here yet', description, action }) {
	return (
		<div className="milven-empty-state">
			<div className="milven-empty-mark" aria-hidden="true">M</div>
			<strong>{title}</strong>
			{description && <p>{description}</p>}
			{action}
		</div>
	);
}
