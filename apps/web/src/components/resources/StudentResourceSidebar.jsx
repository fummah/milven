import React from 'react';
import { Button, Skeleton } from 'antd';
import { CloseOutlined, FolderOutlined } from '@ant-design/icons';
import { ChevronDown, LineChart } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button as ShadcnButton } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { MilvenSearchInput } from '@/components/ui/MilvenUI';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue
} from '@/components/ui/select';
import {
	AcademicModuleIcon,
	AcademicVolumeIcon,
	AcademicWholeVolumeIcon
} from './AcademicVolumeIcon';

const LEVEL_LABELS = { LEVEL1: 'Level I', LEVEL2: 'Level II', LEVEL3: 'Level III' };

function StopPropagation({ children }) {
	return <span onClick={event => event.stopPropagation()}>{children}</span>;
}

export default function StudentResourceSidebar({
	title,
	icon,
	allLabel,
	courses = [],
	courseId,
	onCourseChange,
	volumes = [],
	totalCount,
	selectedVolumeId,
	selectedModuleId,
	wholeVolumeSelected = false,
	expandedVolumes = new Set(),
	onToggleVolume,
	onSelectAll,
	onSelectVolume,
	onSelectModule,
	onSelectWholeVolume,
	wholeVolumeLabel = 'Whole Volume Review',
	activeLabel,
	onClearFilter,
	treeSearch,
	onTreeSearch,
	isMobile,
	open,
	onClose,
	loading,
	error,
	showModules = true
}) {
	const courseOptions = courses.map(course => ({
		value: course.id,
		label: `${course.name} (${LEVEL_LABELS[course.level] || course.level || 'Course'})`
	}));

	return (
		<>
			{isMobile && open && (
				<div className="learning-sidebar-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(2,8,23,0.44)', zIndex: 'var(--z-modal-backdrop)' }} onClick={onClose} />
			)}

			<aside
				aria-label={`${title} navigation`}
				className="learning-sidebar"
				style={isMobile ? {
					position: 'fixed',
					left: open ? 0 : '-110%',
					top: 0,
					bottom: 0,
					zIndex: 'var(--z-modal)',
					width: 'min(340px, 88vw)',
					maxHeight: '100vh',
					borderRadius: 0,
					transition: 'left 240ms ease',
					boxShadow: open ? '18px 0 48px rgba(2,8,23,0.28)' : undefined
				} : undefined}
			>
				<div className="learning-sidebar-header">
					<span className="learning-sidebar-header-icon">{icon}</span>
					<div className="learning-sidebar-header-copy">
						<span className="learning-sidebar-header-title">{title}</span>
						<span className="learning-sidebar-header-subtitle">Browse by volume</span>
					</div>
					{isMobile && <Button type="text" className="learning-sidebar-mobile-close" aria-label={`Close ${title} navigation`} icon={<CloseOutlined />} size="small" onClick={onClose} />}
				</div>

				<div className="learning-sidebar-course">
					<Select
						value={courseId || undefined}
						onValueChange={onCourseChange}
						disabled={!courses.length}
					>
						<SelectTrigger className="learning-sidebar-course-trigger" aria-label="Select course">
							<span className="learning-sidebar-course-value">
								<LineChart />
								<SelectValue placeholder={courses.length ? 'Select Course' : 'No accessible courses'} />
							</span>
						</SelectTrigger>
						<SelectContent position="popper" className="learning-sidebar-course-content">
							{courseOptions.map(option => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="learning-sidebar-search">
					<MilvenSearchInput
						className="learning-sidebar-search-input"
						placeholder="Search..."
						value={treeSearch}
						onChange={event => onTreeSearch(event.target.value)}
						allowClear
					/>
				</div>

				{activeLabel && (
					<div className="learning-sidebar-active-filter">
						<span className="learning-sidebar-filter-text">{activeLabel}</span>
						<ShadcnButton type="button" variant="ghost" size="sm" className="learning-sidebar-clear-filter" onClick={onClearFilter}>
							Clear
						</ShadcnButton>
					</div>
				)}

				<div className="learning-sidebar-scroll">
					{loading ? (
						<div className="learning-sidebar-state"><Skeleton active paragraph={{ rows: 6 }} /></div>
					) : error ? (
						<div className="learning-sidebar-state is-error">{error}</div>
					) : (
						<>
							<div
								className={`learning-sidebar-row learning-sidebar-all ${!selectedVolumeId ? 'is-active' : ''}`}
								role="button"
								tabIndex={0}
								onClick={onSelectAll}
								onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectAll(); } }}
								aria-current={!selectedVolumeId ? 'true' : undefined}
							>
								<AcademicVolumeIcon name={allLabel} />
								<span className="learning-sidebar-row-content">
									<span className="learning-sidebar-row-title">{allLabel}</span>
								</span>
								<Badge variant="secondary" className="learning-sidebar-count">{totalCount || 0}</Badge>
							</div>

							{volumes.length === 0 ? (
								<div className="learning-sidebar-empty">
									<FolderOutlined style={{ fontSize: 24, opacity: 0.35 }} />
									<div style={{ marginTop: 7 }}>No curriculum items</div>
								</div>
							) : volumes.map(volume => {
								const volumeActive = showModules
									? selectedVolumeId === volume.id && !selectedModuleId && !wholeVolumeSelected
									: selectedVolumeId === volume.id;
								const expanded = showModules && expandedVolumes?.has(volume.id);
								const wholeVolumeCount = volume.wholeVolumeCount || 0;

								if (!showModules) {
									return (
										<div
											key={volume.id}
											className={`learning-sidebar-row ${volumeActive ? 'is-active' : ''}`}
											role="button"
											tabIndex={0}
											onClick={() => onSelectVolume(volume)}
											onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectVolume(volume); } }}
											aria-current={volumeActive ? 'true' : undefined}
										>
											<AcademicVolumeIcon name={volume.name} />
											<span className="learning-sidebar-row-content">
												<span className="learning-sidebar-row-title">{volume.name}</span>
											</span>
											<Badge variant="secondary" className="learning-sidebar-count">{volume.resourceCount || 0}</Badge>
										</div>
									);
								}

								return (
									<Collapsible key={volume.id} open={expanded} onOpenChange={() => onToggleVolume?.(volume.id)}>
										<div
											className={`learning-sidebar-row ${volumeActive ? 'is-active' : ''}`}
											role="button"
											tabIndex={0}
											onClick={() => onToggleVolume?.(volume.id)}
											onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggleVolume?.(volume.id); } }}
											aria-expanded={expanded}
										>
											<AcademicVolumeIcon name={volume.name} />
											<span className="learning-sidebar-row-content">
												<span className="learning-sidebar-row-title">{volume.name}</span>
												<span className="learning-sidebar-row-meta">
													{(volume.resourceCount || 0) > 0 && (
														<StopPropagation>
															<ShadcnButton
																type="button"
																variant="ghost"
																size="sm"
																className="learning-sidebar-filter-action"
																aria-label={`Filter by ${volume.name}`}
																onClick={() => onSelectVolume(volume)}
															>
																Filter
															</ShadcnButton>
														</StopPropagation>
													)}
												</span>
											</span>
											<span className="learning-sidebar-row-tail">
												<Badge variant="secondary" className="learning-sidebar-count">{volume.resourceCount || 0}</Badge>
												<ChevronDown className={`learning-sidebar-chevron ${expanded ? 'is-open' : ''}`} aria-hidden="true" />
											</span>
										</div>
										<CollapsibleContent>
											<div className="learning-sidebar-modules">
												{(volume.modules || []).map(module => {
													const moduleActive = selectedModuleId === module.id;
													return (
														<div
															key={module.id}
															className={`learning-sidebar-row learning-sidebar-module ${moduleActive ? 'is-active' : ''}`}
															role="button"
															tabIndex={0}
															onClick={() => onSelectModule?.(module, volume)}
															onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectModule?.(module, volume); } }}
															aria-current={moduleActive ? 'true' : undefined}
														>
															<AcademicModuleIcon />
															<span className="learning-sidebar-row-content">
																<span className="learning-sidebar-row-title">{module.name}</span>
															</span>
															<Badge variant="secondary" className="learning-sidebar-count">{module.resourceCount || 0}</Badge>
														</div>
													);
												})}
												{wholeVolumeCount > 0 && (
													<div
														className={`learning-sidebar-row learning-sidebar-module ${wholeVolumeSelected && selectedVolumeId === volume.id ? 'is-active' : ''}`}
														role="button"
														tabIndex={0}
														onClick={() => onSelectWholeVolume?.(volume)}
														onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectWholeVolume?.(volume); } }}
													>
														<AcademicWholeVolumeIcon />
														<span className="learning-sidebar-row-content">
															<span className="learning-sidebar-row-title">{wholeVolumeLabel}</span>
														</span>
														<Badge variant="secondary" className="learning-sidebar-count">{wholeVolumeCount}</Badge>
													</div>
												)}
											</div>
										</CollapsibleContent>
									</Collapsible>
								);
							})}
						</>
					)}
				</div>
			</aside>
		</>
	);
}
