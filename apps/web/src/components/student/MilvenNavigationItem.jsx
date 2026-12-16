import React from 'react';
import { Link } from 'react-router-dom';

export default function MilvenNavigationItem({ to, children, title, ...rest }) {
	return (
		<Link to={to} className="milven-navigation-label" title={title} {...rest}>
			{children}
		</Link>
	);
}
