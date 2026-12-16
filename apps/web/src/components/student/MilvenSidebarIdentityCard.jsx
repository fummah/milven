import React from 'react';
import { BookOpen, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

function InstitutionArchitecture() {
	return (
		<svg className="milven-identity-architecture" viewBox="0 0 128 78" aria-hidden="true">
			<g fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
				<path d="M20 32 64 12l44 20" />
				<path d="M28 32h72" />
				<path d="M34 32v27M48 32v27M62 32v27M76 32v27M90 32v27" />
				<path d="M24 59h80M18 65h92" />
				<path d="M10 72h108" opacity="0.7" />
				<circle cx="64" cy="23" r="4" opacity="0.65" />
				<path d="M52 42h24M64 34v17" opacity="0.55" />
			</g>
			<path d="M4 70C32 58 92 64 124 42" fill="none" stroke="#d9aa3d" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
			<path d="M16 76C46 66 98 70 128 52" fill="none" stroke="#f3d58a" strokeWidth="0.9" strokeLinecap="round" opacity="0.28" />
		</svg>
	);
}

export default function MilvenSidebarIdentityCard({
	collapsed = false,
	onToggleCollapse,
	collapseLabel = 'Collapse sidebar',
	expandLabel = 'Expand sidebar',
	className = ''
}) {
	return (
		<div className={`milven-identity-card${collapsed ? ' is-collapsed' : ''}${className ? ` ${className}` : ''}`}>
			<div className="milven-identity-mark" aria-hidden="true">
				<BookOpen size={19} strokeWidth={1.75} />
			</div>
			{!collapsed && (
				<div className="milven-identity-copy">
					<span className="milven-identity-title">Student Portal</span>
					<span className="milven-identity-subtitle">Milven Finance School</span>
				</div>
			)}
			{!collapsed && <InstitutionArchitecture />}
			{!collapsed && (
				<svg className="milven-identity-curve" viewBox="0 0 220 64" preserveAspectRatio="none" aria-hidden="true">
					<path d="M-12 58C40 26 112 66 232 16" fill="none" stroke="#d9aa3d" strokeWidth="1.1" opacity="0.42" />
					<path d="M-8 66C54 40 138 72 236 30" fill="none" stroke="#f3d58a" strokeWidth="0.8" opacity="0.2" />
				</svg>
			)}
			{onToggleCollapse && (
				<button
					type="button"
					className={`milven-identity-toggle${collapsed ? ' is-collapsed' : ''}`}
					aria-label={collapsed ? expandLabel : collapseLabel}
					title={collapsed ? expandLabel : collapseLabel}
					onClick={onToggleCollapse}
				>
					{collapsed
						? <PanelLeftOpen size={15} strokeWidth={1.75} aria-hidden="true" />
						: <PanelLeftClose size={15} strokeWidth={1.75} aria-hidden="true" />}
				</button>
			)}
		</div>
	);
}
