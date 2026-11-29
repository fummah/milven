import { Card, theme } from 'antd';
import { ArrowRight, MoreHorizontal } from 'lucide-react';

const { useToken } = theme;

export function WieldyUserCard({ name, description, avatar, action, className = '' }) {
	const { token } = useToken();
	return (
		<Card
			classNames={{ body: 'wieldy-user-card-body' }}
			className={`wieldy-user-card group ${className}`.trim()}
			bordered={false}
		>
			<div className="wieldy-user-card-layout">
				<div className="wieldy-user-card-avatar">{avatar}</div>
				<div className="wieldy-user-card-copy">
					<Card.Meta title={name} description={description} />
					{action ? <div className="wieldy-user-card-action">{action}</div> : null}
				</div>
				<div className="wieldy-user-card-rail" style={{ color: token.colorPrimary }}>
					<MoreHorizontal size={18} />
					<div
						className="wieldy-user-card-arrow"
						style={{ backgroundColor: token.colorPrimary, color: token.colorWhite }}
					>
						<ArrowRight size={18} />
					</div>
				</div>
			</div>
		</Card>
	);
}
