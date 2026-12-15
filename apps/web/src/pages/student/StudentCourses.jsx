import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, message } from 'antd';
import {
	AlertCircle,
	ArrowUpRight,
	Award,
	BookOpen,
	Compass,
	GraduationCap,
	RefreshCw,
	Search,
	X
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import MilvenCourseCover from '../../components/courses/MilvenCourseCover.jsx';
import {
	buildCourseStatusBadges,
	buildUnifiedCourses,
	filterAvailableCourses,
	formatBillingInterval,
	formatCoursePrice
} from '../../lib/studentCourses.js';
import './student-courses.css';

function CourseCardSkeleton({ count = 3 }) {
	return (
		<div className="student-courses-grid" aria-hidden="true">
			{Array.from({ length: count }).map((_, index) => (
				<div key={index} className="student-course-skeleton">
					<div className="student-course-skeleton-cover" />
					<div className="student-course-skeleton-body">
						<div className="student-course-skeleton-line is-title" />
						<div className="student-course-skeleton-line is-meta" />
						<div className="student-course-skeleton-line is-short" />
					</div>
				</div>
			))}
		</div>
	);
}

function CoursesErrorState({ title, message: detail, onRetry }) {
	return (
		<div className="student-courses-empty is-error" role="alert">
			<div className="student-courses-empty-icon" aria-hidden="true">
				<AlertCircle size={20} />
			</div>
			<div className="student-courses-empty-copy">
				<h3>{title}</h3>
				<p>{detail || 'Please try again in a moment.'}</p>
			</div>
			<button type="button" className="student-courses-link-btn" onClick={onRetry}>
				<RefreshCw size={14} aria-hidden="true" />
				Retry
			</button>
		</div>
	);
}

function LearningCourseCard({ course }) {
	const badges = buildCourseStatusBadges(course);
	return (
		<Link
			to={`/student/learn/${course.id}`}
			className="student-course-card student-course-card--learning"
		>
			<MilvenCourseCover courseName={course.name} level={course.level} />
			<div className="student-course-card-body">
				<div className="student-course-card-header">
					<h3 className="student-course-title">{course.name}</h3>
					<span className="student-course-arrow" aria-hidden="true">
						<ArrowUpRight size={16} />
					</span>
				</div>
				{badges.length > 0 && (
					<div className="student-course-badges" aria-label="Course status">
						{badges.map(badge => (
							<span
								key={badge.key}
								className={`student-course-badge is-${badge.tone}`}
								title={badge.description}
							>
								{badge.key === 'passed' && <Award size={11} aria-hidden="true" />}
								{badge.label}
							</span>
						))}
					</div>
				)}
			</div>
		</Link>
	);
}

function ExploreCourseCard({ course, subscribing, onSubscribe }) {
	const price = formatCoursePrice(course.product, course.isFree);
	const interval = formatBillingInterval(course.product?.interval);
	return (
		<article className="student-course-card student-course-card--explore">
			<MilvenCourseCover courseName={course.name} level={course.level} />
			<div className="student-course-card-body">
				<div className="student-course-card-header">
					<h3 className="student-course-title">{course.name}</h3>
				</div>
				{course.description && (
					<p className="student-course-description">{course.description}</p>
				)}
				<div className="student-course-price-row">
					{price && (
						<span className={`student-course-price ${price === 'Free' ? 'is-free' : ''}`}>
							{price}
						</span>
					)}
					{interval && <span className="student-course-billing">{interval}</span>}
				</div>
				<div className="student-course-action">
					<Button
						type="primary"
						block
						loading={subscribing}
						onClick={onSubscribe}
						className="student-course-subscribe-btn"
					>
						{course.isFree ? 'Enroll for Free' : 'Subscribe'}
					</Button>
				</div>
			</div>
		</article>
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
			<header className="student-courses-header">
				<div className="student-courses-header-icon" aria-hidden="true">
					<GraduationCap size={22} />
				</div>
				<div className="student-courses-header-copy">
					<p className="student-courses-eyebrow">YOUR LEARNING JOURNEY</p>
					<h1 className="student-courses-title">My Courses</h1>
					<p className="student-courses-subtitle">
						Access your courses and explore new learning opportunities.
					</p>
				</div>
			</header>

			<section className="student-courses-section" aria-labelledby="my-learning-heading">
				<div className="student-courses-section-head">
					<div className="student-courses-section-heading">
						<span className="student-courses-section-icon" aria-hidden="true">
							<BookOpen size={17} />
						</span>
						<div>
							<h2 id="my-learning-heading" className="student-courses-section-title">
								My Learning
							</h2>
						</div>
					</div>
				</div>

				{myLoading ? (
					<CourseCardSkeleton count={3} />
				) : myError ? (
					<CoursesErrorState
						title="Unable to load your courses"
						message={myError}
						onRetry={loadMyCourses}
					/>
				) : unifiedCourses.length === 0 ? (
					<div className="student-courses-empty">
						<div className="student-courses-empty-icon" aria-hidden="true">
							<GraduationCap size={20} />
						</div>
						<div className="student-courses-empty-copy">
							<h3>Start your learning journey</h3>
							<p>Explore the courses below to enrol and unlock your learning materials.</p>
						</div>
						<a href="#explore-courses" className="student-courses-link-btn">
							Explore Courses
						</a>
					</div>
				) : (
					<div className="student-courses-grid student-courses-grid--learning">
						{unifiedCourses.map(course => (
							<LearningCourseCard key={course.id} course={course} />
						))}
					</div>
				)}
			</section>

			<section
				id="explore-courses"
				className="student-courses-section"
				aria-labelledby="explore-courses-heading"
			>
				<div className="student-courses-section-head student-courses-section-head--explore">
					<div className="student-courses-section-heading">
						<span className="student-courses-section-icon student-courses-section-icon--explore" aria-hidden="true">
							<Compass size={17} />
						</span>
						<div>
							<h2 id="explore-courses-heading" className="student-courses-section-title">
								Explore Other Courses
							</h2>
							<p className="student-courses-section-desc">
								Take the next step in your professional development.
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
					<CourseCardSkeleton count={2} />
				) : browseError ? (
					<CoursesErrorState
						title="Unable to load available courses"
						message={browseError}
						onRetry={() => loadBrowseCourses(appliedSearch)}
					/>
				) : availableCourses.length === 0 ? (
					<div className="student-courses-empty">
						<div className="student-courses-empty-icon" aria-hidden="true">
							{appliedSearch ? <Search size={20} /> : <Compass size={20} />}
						</div>
						<div className="student-courses-empty-copy">
							<h3>{appliedSearch ? 'No courses match your search' : 'No other courses available'}</h3>
							<p>
								{appliedSearch
									? 'Try a different search term or clear the search to see all available courses.'
									: 'You already have access to every course currently available.'}
							</p>
						</div>
						{appliedSearch && (
							<button type="button" className="student-courses-link-btn is-secondary" onClick={handleClearSearch}>
								Clear search
							</button>
						)}
					</div>
				) : (
					<div className="student-courses-grid student-courses-grid--explore">
						{availableCourses.map(course => (
							<ExploreCourseCard
								key={course.id}
								course={course}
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
