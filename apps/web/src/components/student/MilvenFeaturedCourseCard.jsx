import React from 'react';
import { Layers, LibraryBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import MilvenCourseCover from '../courses/MilvenCourseCover.jsx';
import MilvenAcademicMetric from './MilvenAcademicMetric.jsx';

export default function MilvenFeaturedCourseCard({ course, metrics, metricsLoading = false }) {
	return (
		<Link to={`/student/learn/${course.id}`} className="milven-featured-course-card">
			<div className="milven-featured-course-cover">
				<MilvenCourseCover courseName={course.name} level={course.level} />
			</div>
			<div className="milven-featured-course-info">
				<div className="milven-featured-course-copy">
					<h3 className="milven-featured-course-title">{course.name}</h3>
					{course.description && (
						<p className="milven-featured-course-description">{course.description}</p>
					)}
				</div>
				<div className="milven-featured-course-metrics" aria-label="Course academic structure">
					<MilvenAcademicMetric
						icon={<Layers size={17} strokeWidth={1.75} />}
						label="Modules"
						value={metrics?.modules}
						loading={metricsLoading}
					/>
					<MilvenAcademicMetric
						icon={<LibraryBig size={17} strokeWidth={1.75} />}
						label="Volumes"
						value={metrics?.volumes}
						loading={metricsLoading}
					/>
				</div>
			</div>
		</Link>
	);
}
