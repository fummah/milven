import { Typography } from 'antd';

export function WieldyPageTitle({ title, level = 1, className = '', ...restProps }) {
	return (
		<Typography.Title level={level} className={className} {...restProps}>
			{title}
		</Typography.Title>
	);
}
