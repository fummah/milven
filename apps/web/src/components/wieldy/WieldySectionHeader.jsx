import { theme } from 'antd';

const { useToken } = theme;

export function WieldySectionHeader({ title, actions, className = '', style, ...restProps }) {
	const { token } = useToken();
	return (
		<div
			style={{ borderBottomColor: token.colorBorder, ...style }}
			className={`wieldy-section-header ${className}`.trim()}
			{...restProps}
		>
			<div className="wieldy-section-header-title" style={{ color: token.colorTextHeading }}>
				{title}
			</div>
			{actions ? <div className="wieldy-section-header-actions">{actions}</div> : null}
		</div>
	);
}
