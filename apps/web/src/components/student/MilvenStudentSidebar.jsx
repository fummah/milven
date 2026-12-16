import React from 'react';
import { Layout } from 'antd';

const { Sider } = Layout;

export function SidebarGoldCurves() {
	return (
		<svg className="milven-sidebar-curves" viewBox="0 0 260 190" preserveAspectRatio="none" aria-hidden="true">
			<path d="M-22 150C42 90 146 164 286 76" fill="none" stroke="#d9aa3d" strokeWidth="1.2" opacity="0.34" />
			<path d="M-16 172C58 118 168 184 288 106" fill="none" stroke="#f3d58a" strokeWidth="1" opacity="0.2" />
			<path d="M14 196C82 146 184 196 272 138" fill="none" stroke="#8fb8f5" strokeWidth="0.9" opacity="0.13" />
		</svg>
	);
}

export default function MilvenStudentSidebar({
	collapsed = false,
	width = 260,
	collapsedWidth = 68,
	onCollapse,
	children,
	className = '',
	...rest
}) {
	return (
		<Sider
			collapsible
			collapsed={collapsed}
			onCollapse={onCollapse}
			trigger={null}
			theme="dark"
			width={width}
			collapsedWidth={collapsedWidth}
			className={`student-sider milven-student-sider milven-student-surface${className ? ` ${className}` : ''}`}
			{...rest}
		>
			<div className="milven-student-sidebar-inner">{children}</div>
			<SidebarGoldCurves />
		</Sider>
	);
}
