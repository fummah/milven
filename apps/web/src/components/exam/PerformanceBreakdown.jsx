import { useId, useState } from 'react';
import { ChartColumnIncreasing, ChevronRight } from 'lucide-react';
import { clampPerformancePercent, getPerformanceTone } from '../../lib/performanceBreakdown.js';
import { formatPoints } from '../../lib/points.js';
import './performance-breakdown.css';

function toggleExpanded(setter, key) {
	setter((previous) => {
		const next = new Set(previous);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		return next;
	});
}

function PerformanceBreakdownRow({
	item,
	level,
	expandable = false,
	expanded = false,
	onToggle,
	controlsId
}) {
	const name = item?.name || 'Unknown';
	const percent = item?.percent ?? 0;
	const tone = getPerformanceTone(percent);
	const fillWidth = clampPerformancePercent(percent);
	const earned = item?.correct ?? 0;
	const total = item?.total ?? 0;
	const RowTag = expandable ? 'button' : 'div';

	return (
		<RowTag
			type={expandable ? 'button' : undefined}
			className={`performance-breakdown-row performance-breakdown-grid performance-breakdown-row--${level} performance-breakdown-tone--${tone}`}
			onClick={expandable ? onToggle : undefined}
			aria-expanded={expandable ? expanded : undefined}
			aria-controls={expandable ? controlsId : undefined}
		>
			<span className="performance-breakdown-name">
				{expandable ? (
					<ChevronRight
						className={`performance-breakdown-chevron${expanded ? ' is-expanded' : ''}`}
						size={15}
						strokeWidth={2.2}
						aria-hidden="true"
					/>
				) : null}
				<span className="performance-breakdown-name-text">{name}</span>
			</span>
			<span className="performance-breakdown-performance" aria-hidden="true">
				<span className="performance-breakdown-track">
					<span className="performance-breakdown-fill" style={{ width: `${fillWidth}%` }} />
				</span>
			</span>
			<span className="performance-breakdown-score">{percent}%</span>
			<span className="performance-breakdown-marks" aria-label={`${earned} of ${formatPoints(total)}`}>
				{earned} / {total}
			</span>
		</RowTag>
	);
}

export function PerformanceBreakdown({ tree = [] }) {
	const [expandedVolumes, setExpandedVolumes] = useState(() => new Set());
	const [expandedModules, setExpandedModules] = useState(() => new Set());
	const [expandedTopics, setExpandedTopics] = useState(() => new Set());
	const titleId = useId().replace(/:/g, '');

	if (!Array.isArray(tree) || tree.length === 0) return null;

	return (
		<section className="performance-breakdown" aria-labelledby={titleId}>
			<div className="performance-breakdown-header">
				<span className="performance-breakdown-header-icon" aria-hidden="true">
					<ChartColumnIncreasing size={16} strokeWidth={2.2} />
				</span>
				<h3 id={titleId} className="performance-breakdown-title">Performance Breakdown</h3>
			</div>

			<div className="performance-breakdown-columns performance-breakdown-grid" aria-hidden="true">
				<span>Academic Area</span>
				<span>Performance</span>
				<span className="performance-breakdown-number">Score</span>
				<span className="performance-breakdown-number">Points</span>
			</div>

			<div className="performance-breakdown-list">
				{tree.map((volume, volumeIndex) => {
					const volumeKey = `volume:${volume?.id ?? volumeIndex}`;
					const volumeExpanded = expandedVolumes.has(volumeKey);
					const volumeContentId = `${titleId}-volume-${volumeIndex}`;

					return (
						<div key={volumeKey} className="performance-breakdown-group">
							<PerformanceBreakdownRow
								item={volume}
								level="volume"
								expandable
								expanded={volumeExpanded}
								onToggle={() => toggleExpanded(setExpandedVolumes, volumeKey)}
								controlsId={volumeContentId}
							/>
							{volumeExpanded && (
								<div id={volumeContentId} className="performance-breakdown-children performance-breakdown-children--volumes">
									{(volume?.modules || []).map((module, moduleIndex) => {
										const moduleKey = `${volumeKey}:module:${module?.id ?? moduleIndex}`;
										const moduleExpanded = expandedModules.has(moduleKey);
										const moduleContentId = `${volumeContentId}-module-${moduleIndex}`;

										return (
											<div key={moduleKey} className="performance-breakdown-group">
												<PerformanceBreakdownRow
													item={module}
													level="module"
													expandable
													expanded={moduleExpanded}
													onToggle={() => toggleExpanded(setExpandedModules, moduleKey)}
													controlsId={moduleContentId}
												/>
												{moduleExpanded && (
													<div id={moduleContentId} className="performance-breakdown-children performance-breakdown-children--modules">
														{(module?.topics || []).map((topic, topicIndex) => {
															const topicKey = `${moduleKey}:topic:${topic?.id ?? topicIndex}`;
															const topicConcepts = Array.isArray(topic?.concepts) ? topic.concepts : [];
															const topicExpanded = expandedTopics.has(topicKey);
															const topicContentId = `${moduleContentId}-topic-${topicIndex}`;

															return (
																<div key={topicKey} className="performance-breakdown-group">
																	<PerformanceBreakdownRow
																		item={topic}
																		level="topic"
																		expandable={topicConcepts.length > 0}
																		expanded={topicExpanded}
																		onToggle={() => toggleExpanded(setExpandedTopics, topicKey)}
																		controlsId={topicContentId}
																	/>
																	{topicConcepts.length > 0 && topicExpanded && (
																		<div id={topicContentId} className="performance-breakdown-children performance-breakdown-children--concepts">
																			{topicConcepts.map((concept, conceptIndex) => (
																				<PerformanceBreakdownRow
																					key={`${topicKey}:concept:${concept?.id ?? conceptIndex}`}
																					item={concept}
																					level="concept"
																				/>
																			))}
																		</div>
																	)}
																</div>
															);
														})}
													</div>
												)}
											</div>
										);
									})}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</section>
	);
}
