import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileText, FunctionSquare, LibraryBig, Presentation, StickyNote } from 'lucide-react';
import { Card } from '../ui/card';

const LEARNING_RESOURCES = [
	{ label: 'Milven Slides', path: '/student/slides', icon: Presentation, tone: 'amber' },
	{ label: 'Milven Notes', path: '/student/module-notes', icon: StickyNote, tone: 'green' },
	{ label: 'Milven Summary', path: '/student/summary-sheets', icon: FileText, tone: 'cyan' },
	{ label: 'Formula Book', path: '/student/formula-book', icon: FunctionSquare, tone: 'navy' }
];

export function LearningResourcesCard({ courseId }) {
	const suffix = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
	return (
		<Card
			className="group relative h-full min-h-[184px] overflow-hidden rounded-[14px] border border-[#e4eaf2] bg-white text-card-foreground shadow-[0_1px_2px_rgba(16,37,64,0.04)] transition-[transform,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#d4dfec] hover:shadow-[0_12px_28px_-18px_rgba(16,37,64,0.32)]"
			data-testid="learning-resources-card"
		>
			<div className="flex h-full min-h-[184px] w-full flex-col p-[18px]">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="text-[13px] font-medium leading-5 text-[#64748b]">Learning Resources</p>
						<p className="mt-1 text-[11px] leading-4 text-[#94a3b8]">Milven study materials</p>
					</div>
					<span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-[#fff7e6] text-[#92400e]">
						<LibraryBig className="h-5 w-5" aria-hidden="true" />
					</span>
				</div>

				<div className="student-dashboard-resource-grid mt-2.5" aria-label="Learning resources">
					{LEARNING_RESOURCES.map(resource => {
						const Icon = resource.icon;
						return (
							<Link
								key={resource.path}
								to={`${resource.path}${suffix}`}
								className="student-dashboard-resource-link"
								aria-label={`Open ${resource.label}`}
							>
								<span className={`student-dashboard-resource-icon is-${resource.tone}`} aria-hidden="true">
									<Icon className="h-3.5 w-3.5" />
								</span>
								<span className="student-dashboard-resource-label">{resource.label}</span>
							</Link>
						);
					})}
				</div>

				<div className="mt-auto pt-2">
					<Link to={`/student/learning${suffix}`} className="student-dashboard-resources-footer">
						<span>Explore learning resources</span>
						<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
					</Link>
				</div>
			</div>
		</Card>
	);
}

export default LearningResourcesCard;
