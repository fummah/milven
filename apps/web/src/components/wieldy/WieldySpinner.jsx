import { Spin } from 'antd';
import { Loader2 } from 'lucide-react';

export function WieldySpinner() {
	return (
		<div className="wieldy-spinner">
			<Spin indicator={<Loader2 size={18} />} size="small" />
		</div>
	);
}
