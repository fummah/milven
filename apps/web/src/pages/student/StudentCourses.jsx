import React, { useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import {
	AlertCircle,
	BookOpen,
	Compass,
	LibraryBig,
	RefreshCw,
	Search,
	X
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import MilvenPageHero from '../../components/student/MilvenPageHero.jsx';
import MilvenFeaturedCourseCard from '../../components/student/MilvenFeaturedCourseCard.jsx';
import MilvenCatalogueCourseCard from '../../components/student/MilvenCatalogueCourseCard.jsx';
import {
	buildUnifiedCourses,
	filterAvailableCourses,
	loadCoursesAcademicMetrics
} from '../../lib/studentCourses.js';
import './student-courses.css';

function FeaturedCourseSkeleton({ count = 1 }) {
	return (
		<div className="milven-featured-course-list" aria-hidden="true">
			{Array.from({ length: count }).map((_, index) => (
				<div key={index} className="milven-featured-course-card is-skeleton">
					<div className="milven-featured-skeleton-cover" />
					<div className="milven-featured-skeleton-body">
						<div className="milven-skeleton-line is-title" />
						<div className="milven-skeleton-line is-text" />
						<div className="milven-skeleton-line is-text is-short" />
						<div className="milven-featured-skeleton-metrics">
							<div className="milven-skeleton-pill" />
							<div className="milven-skeleton-pill" />
						</div>
					</div>
				</div>
			))}
		</div>
	);
}

function CatalogueSkeleton({ count = 3 }) {
	return (
		<div className="student-courses-grid student-courses-grid--explore" aria-hidden="true">
			{Array.from({ length: count }).map((_, index) => (
				<div key={index} className="milven-catalogue-card is-skeleton">
					<div className="milven-catalogue-skeleton-cover" />
					<div className="milven-catalogue-skeleton-body">
						<div className="milven-skeleton-line is-title" />
						<div className="milven-skeleton-line is-short" />
						<div className="milven-skeleton-line is-meta" />
						<div className="milven-skeleton-button" />
					</div>
				</div>
			))}
		</div>
	);
}

function CoursesErrorState({ title, message: detail, onRetry }) {
	return (
		<div className="milven-courses-empty is-error" role="alert">
			<div className="milven-courses-empty-icon" aria-hidden="true">
				<AlertCircle size={20} />
			</div>
			<div className="milven-courses-empty-copy">
				<h3>{title}</h3>
				<p>{detail || 'Please try again in a moment.'}</p>
			</div>
			<button type="button" className="milven-courses-link-btn" onClick={onRetry}>
				<RefreshCw size={14} aria-hidden="true" />
				Retry
			</button>
		</div>
	);
}

export function StudentCourses() {
	const [enrolled, setEnrolled] = useState([]);
	const [subscriptions, setSubscriptions] = useState([]);
	const [myLoading, setMyLoading] = useState(true);
	const [myError, setMyError] = useState(null);
	const [browseCourses, setBrowseCourses] = useState([]);
	const [browseLoading, setBrowseLoading] = useState(true);
	const [browseError, setBrowseError] = useState(null);
	const [searchQuery, setSearchQuery] = useState('');
	const [appliedSearch, setAppliedSearch] = useState('');
	const [subscribingId, setSubscribingId] = useState(null);
	const [courseMetrics, setCourseMetrics] = useState({});
	const [searchParams, setSearchParams] = useSearchParams();
	const browseRequestRef = useRef(0);
	const searchInputRef = useRef(null);
	const stripeSessionId = searchParams.get('session_id');

	const loadMyCourses = async () => {
		setMyLoading(true);
		setMyError(null);
		try {
			const [enrollmentsResult, subscriptionsResult] = await Promise.allSettled([
				api.get('/api/learning/me/courses'),
				api.get('/api/billing/subscriptions')
			]);
			if (enrollmentsResult.status === 'rejected') throw enrollmentsResult.reason;
			const enrollmentData = enrollmentsResult.value?.data?.courses;
			setEnrolled(Array.isArray(enrollmentData) ? enrollmentData : []);
			if (subscriptionsResult.status === 'fulfilled') {
				const subscriptionData = subscriptionsResult.value?.data?.subscriptions;
				setSubscriptions(
					(Array.isArray(subscriptionData) ? subscriptionData : []).filter(
						subscription => subscription.status === 'ACTIVE' || subscription.status === 'active'
					)
				);
			} else {
				setSubscriptions([]);
			}
		} catch (err) {
			setMyError(err?.response?.data?.error || err?.message || 'Unable to load your courses. Please try again.');
		} finally {
			setMyLoading(false);
		}
	};

	const loadBrowseCourses = async (q = '') => {
		const requestId = browseRequestRef.current + 1;
		browseRequestRef.current = requestId;
		setBrowseLoading(true);
		setBrowseError(null);
		try {
			const res = await api.get('/api/learning/courses/browse', { params: q ? { q } : {} });
			if (browseRequestRef.current !== requestId) return;
			setBrowseCourses(Array.isArray(res.data?.courses) ? res.data.courses : []);
		} catch (err) {
			if (browseRequestRef.current !== requestId) return;
			setBrowseCourses([]);
			setBrowseError(err?.response?.data?.error || err?.message || 'Unable to load available courses. Please try again.');
		} finally {
			if (browseRequestRef.current === requestId) setBrowseLoading(false);
		}
	};

	useEffect(() => {
		loadMyCourses();
		loadBrowseCourses('');
		return () => {
			browseRequestRef.current += 1;
		};
	}, []);

	// After login: if user had clicked Start Learning while logged out, run enroll/checkout for that course
	useEffect(() => {
		const pendingCourseId = localStorage.getItem('pendingCourseId');
		if (!pendingCourseId || stripeSessionId) return;
		localStorage.removeItem('pendingCourseId');
		const runPending = async () => {
			setSubscribingId(pendingCourseId);
			try {
				const res = await api.post(`/api/learning/courses/${pendingCourseId}/enroll`);
				if (res.data.enrolled) {
					message.success('You are enrolled.');
					loadMyCourses();
					loadBrowseCourses('');
					return;
				}
				if (res.data.requiresPayment && res.data.productId) {
					const checkout = await api.post('/api/billing/checkout-session', {
						productId: res.data.productId,
						successUrl: `${window.location.origin}/student/courses?session_id={CHECKOUT_SESSION_ID}`,
						cancelUrl: `${window.location.origin}/student/courses`
					});
					if (checkout.data?.url) {
						window.location.href = checkout.data.url;
						return;
					}
					message.error('Unable to start checkout');
				}
			} catch (err) {
				message.error(err.response?.data?.error || 'Failed to enroll');
			} finally {
				setSubscribingId(null);
			}
		};
		runPending();
	}, [stripeSessionId]);

	// When returning from Stripe: process session_id so enrollment + invoice are created
	useEffect(() => {
		if (!stripeSessionId) return;
		let cancelled = false;
		(async () => {
			try {
				await api.post('/api/billing/checkout-success', { session_id: stripeSessionId });
				if (!cancelled) {
					message.success('Payment recorded. You are now enrolled.');
					setSearchParams({}, { replace: true });
					loadMyCourses();
					loadBrowseCourses('');
				}
			} catch (err) {
				if (!cancelled) {
					const msg = err.response?.data?.error || err.message || 'Failed to record payment';
					message.error(msg);
					setSearchParams({}, { replace: true });
				}
			}
		})();
		return () => { cancelled = true; };
	}, [stripeSessionId]);

	const unifiedCourses = useMemo(
		() => buildUnifiedCourses({ enrolled, subscriptions }),
		[enrolled, subscriptions]
	);
	const availableCourses = useMemo(
		() => filterAvailableCourses(browseCourses, unifiedCourses),
		[browseCourses, unifiedCourses]
	);

	const metricCourseIds = useMemo(
		() => [...new Set([...unifiedCourses, ...availableCourses].map(course => course.id).filter(Boolean))],
		[unifiedCourses, availableCourses]
	);
	const metricCourseKey = metricCourseIds.join('|');

	useEffect(() => {
		if (!metricCourseIds.length) return undefined;
		let cancelled = false;
		loadCoursesAcademicMetrics(api, metricCourseIds).then(metrics => {
			if (cancelled) return;
			setCourseMetrics(previous => ({ ...previous, ...metrics }));
		});
		return () => { cancelled = true; };
	}, [metricCourseKey]);

	const handleSubscribe = async (course) => {
		setSubscribingId(course.id);
		try {
			const res = await api.post(`/api/learning/courses/${course.id}/enroll`);
			if (res.data.enrolled) {
				message.success(`Enrolled in ${course.name}`);
				loadMyCourses();
				setBrowseCourses(prev => prev.filter(item => item.id !== course.id));
				return;
			}
			if (res.data.requiresPayment && res.data.productId) {
				const checkout = await api.post('/api/billing/checkout-session', {
					productId: res.data.productId,
					successUrl: `${window.location.origin}/student/courses?session_id={CHECKOUT_SESSION_ID}`,
					cancelUrl: `${window.location.origin}/student/courses`
				});
				if (checkout.data?.url) {
					window.location.href = checkout.data.url;
					return;
				}
				message.error('Unable to start checkout');
			}
		} catch (err) {
			message.error(err.response?.data?.error || 'Failed to subscribe');
		} finally {
			setSubscribingId(null);
		}
	};

	const handleSearchSubmit = (event) => {
		event.preventDefault();
		const query = searchQuery.trim();
		setAppliedSearch(query);
		loadBrowseCourses(query);
	};

	const handleClearSearch = () => {
		setSearchQuery('');
		setAppliedSearch('');
		loadBrowseCourses('');
		searchInputRef.current?.focus();
	};

	return (
		<div className="student-courses-page">
			<MilvenPageHero
				eyebrow="YOUR LEARNING JOURNEY"
				title="My Courses"
				description="Access your courses and explore new learning opportunities."
				icon={<BookOpen size={22} strokeWidth={1.75} />}
			/>

			<section className="student-courses-section" aria-labelledby="my-learning-heading">
				<div className="student-courses-section-head">
					<div className="student-courses-section-heading">
						<span className="student-courses-section-icon" aria-hidden="true">
							<LibraryBig size={16} strokeWidth={1.75} />
						</span>
						<h2 id="my-learning-heading" className="student-courses-section-title">
							My Learning
						</h2>
					</div>
				</div>

				{myLoading ? (
					<FeaturedCourseSkeleton count={1} />
				) : myError ? (
					<CoursesErrorState
						title="Unable to load your courses"
						message={myError}
						onRetry={loadMyCourses}
					/>
				) : unifiedCourses.length === 0 ? (
					<div className="milven-courses-empty">
						<div className="milven-courses-empty-icon" aria-hidden="true">
							<BookOpen size={20} />
						</div>
						<div className="milven-courses-empty-copy">
							<h3>Start your learning journey</h3>
							<p>Explore the courses below to enrol and unlock your learning materials.</p>
						</div>
						<a href="#explore-courses" className="milven-courses-link-btn">
							Explore Courses
						</a>
					</div>
				) : (
					<div className="milven-featured-course-list">
						{unifiedCourses.map(course => (
							<MilvenFeaturedCourseCard
								key={course.id}
								course={course}
								metrics={courseMetrics[course.id]}
								metricsLoading={!Object.prototype.hasOwnProperty.call(courseMetrics, course.id)}
							/>
						))}
					</div>
				)}
			</section>

			<section
				id="explore-courses"
				className="student-courses-section student-courses-section--explore"
				aria-labelledby="explore-courses-heading"
			>
				<div className="student-courses-section-head student-courses-section-head--explore">
					<div className="student-courses-section-heading">
						<span className="student-courses-section-icon is-explore" aria-hidden="true">
							<Compass size={16} strokeWidth={1.75} />
						</span>
						<div>
							<h2 id="explore-courses-heading" className="student-courses-section-title">
								Explore Other Courses
							</h2>
							<p className="student-courses-section-desc">
								Take the next step in your professional development with Milven&apos;s academic courses.
							</p>
						</div>
					</div>
					<form className="student-courses-search" role="search" onSubmit={handleSearchSubmit}>
						<Search size={16} aria-hidden="true" />
						<input
							ref={searchInputRef}
							type="text"
							value={searchQuery}
							onChange={event => setSearchQuery(event.target.value)}
							placeholder="Search courses..."
							aria-label="Search courses"
							autoComplete="off"
						/>
						{searchQuery && (
							<button
								type="button"
								className="student-courses-search-clear"
								aria-label="Clear search"
								onClick={handleClearSearch}
							>
								<X size={14} aria-hidden="true" />
							</button>
						)}
					</form>
				</div>

				{browseLoading ? (
					<CatalogueSkeleton count={3} />
				) : browseError ? (
					<CoursesErrorState
						title="Unable to load available courses"
						message={browseError}
						onRetry={() => loadBrowseCourses(appliedSearch)}
					/>
				) : availableCourses.length === 0 ? (
					<div className="milven-courses-empty">
						<div className="milven-courses-empty-icon" aria-hidden="true">
							{appliedSearch ? <Search size={20} /> : <Compass size={20} />}
						</div>
						<div className="milven-courses-empty-copy">
							<h3>{appliedSearch ? 'No courses match your search' : 'No other courses available'}</h3>
							<p>
								{appliedSearch
									? 'Try a different search term or clear the search to see all available courses.'
									: 'You already have access to every course currently available.'}
							</p>
						</div>
						{appliedSearch && (
							<button type="button" className="milven-courses-link-btn is-secondary" onClick={handleClearSearch}>
								Clear search
							</button>
						)}
					</div>
				) : (
					<div className="student-courses-grid student-courses-grid--explore">
						{availableCourses.map(course => (
							<MilvenCatalogueCourseCard
								key={course.id}
								course={course}
								metrics={courseMetrics[course.id]}
								metricsLoading={!Object.prototype.hasOwnProperty.call(courseMetrics, course.id)}
								subscribing={subscribingId === course.id}
								onSubscribe={() => handleSubscribe(course)}
							/>
						))}
					</div>
				)}
			</section>
		</div>
	);
}
