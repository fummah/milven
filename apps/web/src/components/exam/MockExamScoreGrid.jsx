import { Button } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { ChartColumnIncreasing } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { clampPerformancePercent, getPerformanceTone } from '../../lib/performanceBreakdown';
import {
	canShowWholeExamResults,
	formatScoreValue,
	getWholeExamResultsPath,
	isSingleSessionMock,
	resolveMockExamScores
} from '../../lib/mockExamResults';

function ScoreColumn({ label, score, action }) {
	const numeric = score != null && Number.isFinite(Number(score)) ? Number(score) : null;
	const tone = getPerformanceTone(numeric ?? 0);
	const fillWidth = numeric != null ? clampPerformancePercent(numeric) : 0;
	const display = numeric != null ? `${formatScoreValue(numeric)}%` : '—';

	return (
		<div className={`mock-score-column mock-score-tone--${tone}`}>
			<span className="mock-score-label">{label}</span>
			<strong className="mock-score-value">{display}</strong>
			<div
				className="mock-score-bar"
				role="progressbar"
				aria-label={`${label} score`}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={numeric != null ? Math.max(0, Math.min(100, numeric)) : 0}
				aria-valuetext={display}
			>
				<span className="mock-score-bar-fill" style={{ width: `${fillWidth}%` }} />
			</div>
			<div className="mock-score-action">{action}</div>
		</div>
	);
}

function ResultButton({ children, onClick, disabled = false, whole = false, icon }) {
	return (
		<Button
			type={whole ? 'primary' : 'default'}
			size="small"
			disabled={disabled}
			onClick={disabled ? undefined : onClick}
			icon={icon}
			className={`mock-score-btn${whole ? ' mock-score-btn--whole' : ''}`}
		>
			{children}
		</Button>
	);
}

export function MockExamScoreGrid({ mock, isSingleSession = isSingleSessionMock(mock) }) {
	const navigate = useNavigate();
	const scores = resolveMockExamScores(mock);
	const attempt1 = mock?.session1Exam?.attempts?.[0];
	const attempt2 = mock?.session2Exam?.attempts?.[0];
	const showWhole = canShowWholeExamResults(mock);

	const session1Action = attempt1?.id ? (
		<ResultButton
			icon={<RightOutlined />}
			onClick={() => navigate(`/student/exams/result/${attempt1.id}`)}
		>
			{isSingleSession ? 'View Results' : 'Session 1 Results'}
		</ResultButton>
	) : (
		<ResultButton disabled>Not attempted</ResultButton>
	);

	const session2Action = attempt2?.id ? (
		<ResultButton
			icon={<RightOutlined />}
			onClick={() => navigate(`/student/exams/result/${attempt2.id}`)}
		>
			Session 2 Results
		</ResultButton>
	) : (
		<ResultButton disabled>Not attempted</ResultButton>
	);

	const overallAction = showWhole ? (
		<ResultButton
			whole
			icon={<ChartColumnIncreasing size={15} strokeWidth={2.2} aria-hidden="true" />}
			onClick={() => navigate(getWholeExamResultsPath(mock.id))}
		>
			Whole Exam Results
		</ResultButton>
	) : (
		<span className="mock-score-action-placeholder" aria-hidden="true" />
	);

	return (
		<div className={`mock-score-grid${isSingleSession ? ' mock-score-grid--single' : ''}`}>
			<ScoreColumn label="Session 1" score={scores.session1Score} action={session1Action} />
			{!isSingleSession && (
				<ScoreColumn label="Session 2" score={scores.session2Score} action={session2Action} />
			)}
			<ScoreColumn label="Overall Score" score={scores.totalScore} action={overallAction} />
		</div>
	);
}
