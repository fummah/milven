import { Button, Card } from 'antd';
import { BarChart3, X } from 'lucide-react';
import { useState } from 'react';

function classNames(...values) {
	return values.filter(Boolean).join(' ');
}

export function WieldySmartStatsCard({
	title,
	bgContent,
	icon = <BarChart3 size={14} />,
	stats = {},
	className,
	style,
	classNames: cardClassNames,
	loading,
	...restProps
}) {
	const [isHidden, setIsHidden] = useState(false);

	return (
		<Card
			loading={loading}
			classNames={{
				body: classNames('wieldy-smart-stats-body', cardClassNames?.body),
				header: cardClassNames?.header,
				actions: cardClassNames?.actions
			}}
			className={classNames('wieldy-smart-stats', className)}
			style={style}
			{...restProps}
			bordered={false}
		>
			{isHidden ? (
				<div className="wieldy-smart-stats-panel">
					<div className="wieldy-smart-stats-label">{title}</div>
					<Button
						className="wieldy-smart-stats-toggle"
						size="small"
						shape="circle"
						icon={<X size={14} />}
						onClick={() => setIsHidden(false)}
						aria-label="Show statistic"
					/>
				</div>
			) : (
				<div className="wieldy-smart-stats-panel">
					<div className="wieldy-smart-stats-label">{title}</div>
					<div className="wieldy-smart-stats-value-row">
						<div className="wieldy-smart-stats-copy">
							<div className="wieldy-smart-stats-value">{stats.value ?? 0}</div>
							<span className="wieldy-smart-stats-description">{stats.description}</span>
						</div>
						<Button
							ghost
							color="primary"
							size="small"
							shape="circle"
							icon={icon}
							className="wieldy-smart-stats-toggle"
							onClick={() => setIsHidden(true)}
							aria-label="Hide statistic"
						/>
					</div>
				</div>
			)}
			{bgContent ? <div className="mt-auto">{bgContent}</div> : null}
		</Card>
	);
}
