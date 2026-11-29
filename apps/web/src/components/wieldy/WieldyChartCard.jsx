import { CaretDownOutlined, CaretUpOutlined } from '@ant-design/icons';
import { Card, Space, theme } from 'antd';
import { useMemo } from 'react';

const { useToken } = theme;

export function WieldyChartCard({
	status = 'profit',
	heading,
	extra,
	title,
	desc,
	style,
	children,
	loading,
	darkMode = false,
	size = 'medium',
	className = '',
	...restProps
}) {
	const { token } = useToken();

	const sizeStyles = useMemo(() => {
		switch (size) {
			case 'large':
				return {
					title: { fontSize: token.fontSizeHeading1, lineHeight: token.lineHeightHeading1 },
					description: { fontSize: token.fontSizeLG }
				};
			case 'medium':
				return {
					title: { fontSize: token.fontSizeHeading2, lineHeight: token.lineHeightHeading2 },
					description: { fontSize: token.fontSize }
				};
			default:
				return {
					title: { fontSize: token.fontSizeHeading4, lineHeight: token.lineHeightHeading4 },
					description: { fontSize: token.fontSizeSM }
				};
		}
	}, [size, token]);

	return (
		<Card
			bordered={false}
			loading={loading}
			className={`wieldy-chart-card ${className}`.trim()}
			classNames={{ body: 'wieldy-chart-card-body' }}
			style={style}
			{...restProps}
		>
			{heading || extra ? (
				<div className="wieldy-chart-card-heading">
					<div className="wieldy-chart-card-heading-copy">{heading}</div>
					{extra ? <div className="wieldy-chart-card-heading-extra">{extra}</div> : null}
				</div>
			) : null}
			{(title !== undefined || desc) && (
				<div className="wieldy-chart-card-summary">
					<Space
						size={10}
						align="baseline"
						style={{
							color: darkMode
								? token.colorWhite
								: status === 'loss'
									? token.colorError
									: token.colorSuccess
						}}
					>
						<div style={sizeStyles.title}>{title}</div>
						{status === 'loss' ? <CaretDownOutlined /> : <CaretUpOutlined />}
					</Space>
					<div
						style={{
							color: darkMode ? token.colorWhite : token.colorTextSecondary,
							...sizeStyles.description
						}}
					>
						{desc}
					</div>
				</div>
			)}
			{children}
		</Card>
	);
}
