import { Input } from 'antd';
import { Search } from 'lucide-react';

export function WieldySearchInput({
	value,
	onChange,
	placeholder = 'Search...',
	className = '',
	style,
	onPressEnter,
	allowClear = true,
	...restProps
}) {
	return (
		<div className={`wieldy-search-input ${className}`.trim()} style={style}>
			<Input
				prefix={<Search size={16} />}
				allowClear={allowClear}
				value={value}
				onChange={onChange}
				onPressEnter={onPressEnter}
				placeholder={placeholder}
				{...restProps}
			/>
		</div>
	);
}
