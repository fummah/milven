import React from 'react';
import { Layers, LibraryBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import MilvenCourseCover from '../courses/MilvenCourseCover.jsx';
import MilvenAcademicMetric from './MilvenAcademicMetric.jsx';

function summarySheetsHref(courseId, focus) {
	if (!courseId) return undefined;
	return `/student/summary-sheets?courseId=${encodeURIComponent(courseId)}&focus=${focus}`;
}

export default function MilvenFeaturedCourseCard({ course, metrics, metricsLoading = false }) {
	const modulesHref = summarySheetsHref(course.id, 'modules');
	const volumesHref = summarySheetsHref(course.id, 'volumes');

	return (
		<article className="milven-featured-course-card">
			<Link
				to={`/student/learning?courseId=${encodeURIComponent(course.id)}`}
				className="milven-featured-course-cover"
				aria-label={`Open ${course.name}`}
			>
				<MilvenCourseCover courseName={course.name} level={course.level} />
			</Link>
			<div className="milven-featured-course-info">
				<div className="milven-featured-course-copy">
					<h3 className="milven-featured-course-title">
						<Link to={`/student/learning?courseId=${encodeURIComponent(course.id)}`} className="milven-featured-course-title-link">
							{course.name}
						</Link>
					</h3>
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
						to={modulesHref}
						ariaLabel={`Browse modules for ${course.name}`}
					/>
					<MilvenAcademicMetric
						icon={<LibraryBig size={17} strokeWidth={1.75} />}
						label="Volumes"
						value={metrics?.volumes}
						loading={metricsLoading}
						to={volumesHref}
						ariaLabel={`Browse volumes for ${course.name}`}
					/>
				</div>
			</div>
		</article>
	);
}
