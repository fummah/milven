import React from 'react';
import { Button } from 'antd';
import { Layers, LibraryBig } from 'lucide-react';
import MilvenCourseCover from '../courses/MilvenCourseCover.jsx';
import MilvenAcademicMetric from './MilvenAcademicMetric.jsx';
import { formatBillingInterval, formatCoursePrice } from '../../lib/studentCourses.js';

export default function MilvenCatalogueCourseCard({
	course,
	metrics,
	metricsLoading = false,
	subscribing = false,
	onSubscribe
}) {
	const price = formatCoursePrice(course.product, course.isFree);
	const interval = formatBillingInterval(course.product?.interval);
	return (
		<article className="milven-catalogue-card">
			<div className="milven-catalogue-cover">
				<MilvenCourseCover courseName={course.name} level={course.level} />
			</div>
			<div className="milven-catalogue-body">
				<h3 className="milven-catalogue-title">{course.name}</h3>
				<div className="milven-catalogue-metrics" aria-label="Course academic structure">
					<MilvenAcademicMetric
						compact
						icon={<Layers size={15} strokeWidth={1.75} />}
						label="Modules"
						value={metrics?.modules}
						loading={metricsLoading}
					/>
					<MilvenAcademicMetric
						compact
						icon={<LibraryBig size={15} strokeWidth={1.75} />}
						label="Volumes"
						value={metrics?.volumes}
						loading={metricsLoading}
					/>
				</div>
				{(price || interval) && (
					<div className="milven-catalogue-price-row">
						{price && (
							<span className={`milven-catalogue-price${price === 'Free' ? ' is-free' : ''}`}>{price}</span>
						)}
						{interval && <span className="milven-catalogue-billing">{interval}</span>}
					</div>
				)}
				<div className="milven-catalogue-action">
					<Button
						type="primary"
						block
						loading={subscribing}
						onClick={onSubscribe}
						className="milven-catalogue-subscribe-btn"
					>
						{course.isFree ? 'Enroll for Free' : 'Subscribe'}
					</Button>
				</div>
			</div>
		</article>
	);
}
