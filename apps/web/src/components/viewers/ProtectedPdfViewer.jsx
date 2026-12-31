import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Drawer, Empty, Grid, Input, Modal, Spin, Tag, Tooltip, message } from 'antd';
import {
	ArrowLeft,
	BookOpen,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronUp,
	Download,
	ExternalLink,
	Image as ImageIcon,
	List,
	Maximize,
	Minimize,
	PanelLeftClose,
	PanelLeftOpen,
	PanelRightClose,
	PanelRightOpen,
	Pencil,
	Redo2,
	Search,
	ShieldCheck,
	Undo2,
	ZoomIn,
	ZoomOut
} from 'lucide-react';
import { api } from '../../lib/api';
import { highlightParts, levelLabel } from '../../lib/slideUrls';
import { getResourceProcessingInfo } from '../../lib/resourceProcessing.js';
import { DocumentWatermark } from './DocumentWatermark.jsx';
import { useProtectedImageUrl } from './ProtectedImage.jsx';
import SmartReaderMappingModal from './SmartReaderMappingModal.jsx';
import {
	appendFromToUrl,
	buildOriginPath,
	clamp,
	flattenOutline,
	isSafeHttpsUrl,
	pageGeometry,
	positionKey,
	prefsKey,
	readStoredJson,
	resolveSectionTarget,
	safeInternalPath,
	sectionForPage,
	writeStoredJson
} from './smartReaderUtils.js';
import './document-viewer.css';

const { useBreakpoint } = Grid;

function previewErrorInfo(error, fallback = 'This page could not be rendered. Please retry.') {
	const status = Number(error?.response?.status);
	if (status === 423) return { message: error?.response?.data?.error || 'Learning materials are unavailable during an active secure examination.', code: 'EXAM_LOCKDOWN' };
	if (status === 401) return { message: 'Your session has expired. Please sign in again.', code: 'HTTP_401' };
	if (status === 403) return { message: error?.response?.data?.error || 'You do not have permission to view this document.', code: 'HTTP_403' };
	if (status === 404) return { message: error?.response?.data?.error || 'This document is no longer available.', code: 'HTTP_404' };
	if (status === 503) return { message: 'Protected document preview rendering is temporarily unavailable.', code: 'HTTP_503' };
	if (Number.isFinite(status) && status > 0) return { message: error?.response?.data?.error || fallback, code: `HTTP_${status}` };
	if (error instanceof TypeError) return { message: 'The document service could not be reached. Please check your connection and retry.', code: 'NETWORK_ERROR' };
	return { message: fallback, code: 'PREVIEW_FAILED' };
}

function LazyPageThumbnail({ apiBase, id, pageNumber, active, onSelect }) {
	const ref = useRef(null);
	const [visible, setVisible] = useState(Boolean(active));
	useEffect(() => { if (active) setVisible(true); }, [active]);
	useEffect(() => {
		if (visible || !ref.current) return undefined;
		if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
		const observer = new IntersectionObserver(entries => {
			if (entries.some(entry => entry.isIntersecting)) {
				setVisible(true);
				observer.disconnect();
			}
		}, { root: null, rootMargin: '320px 0px', threshold: 0.01 });
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [visible]);
	useEffect(() => {
		if (active && ref.current?.scrollIntoView) {
			ref.current.scrollIntoView({ block: 'nearest' });
		}
	}, [active]);
	const imageUrl = `${apiBase}/${encodeURIComponent(id)}/pages/${pageNumber}?width=280`;
	const { url, loading, error } = useProtectedImageUrl(imageUrl, { enabled: visible });
	return (
		<button
			ref={ref}
			type="button"
			onClick={onSelect}
			className={`sr-thumb${active ? ' is-active' : ''}`}
			aria-label={`Page ${pageNumber}`}
			aria-current={active ? 'page' : undefined}
		>
			<div className="sr-thumb-frame">
				{(!url || loading) && !error && <Spin size="small" />}
				{error && <ImageIcon size={20} aria-hidden="true" />}
				{url && <img src={url} alt="" draggable={false} />}
				<span className="sr-thumb-number">{pageNumber}</span>
			</div>
		</button>
	);
}

function ReaderPage({
	pageNumber,
	widthPx,
	zoom = 1,
	ratio = 595 / 842,
	apiBase,
	id,
	watermark,
	links = [],
	highlights = null,
	isAdmin,
	lazy = false,
	stageRef,
	onNear,
	onLinkClick
}) {
	const wrapperRef = useRef(null);
	const [visible, setVisible] = useState(!lazy);
	const [localReload, setLocalReload] = useState(0);
	const [imageLoaded, setImageLoaded] = useState(false);
	useEffect(() => {
		if (!lazy) { setVisible(true); return undefined; }
		if (visible || !wrapperRef.current) return undefined;
		if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
		const observer = new IntersectionObserver(entries => {
			if (entries.some(entry => entry.isIntersecting)) {
				setVisible(true);
				observer.disconnect();
			}
		}, { root: stageRef?.current || null, rootMargin: '700px 0px', threshold: 0.01 });
		observer.observe(wrapperRef.current);
		return () => observer.disconnect();
	}, [lazy, visible, stageRef]);
	useEffect(() => {
		if (!visible) return;
		onNear?.(pageNumber);
	}, [visible, pageNumber, onNear]);
	const dpr = typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1;
	const page = pageNumber;
	const baseWidthPx = Math.max(1, widthPx / Math.max(0.5, zoom || 1));
	// Fast preview while reading, then a high-resolution render based on the
	// current CSS width, device pixel ratio and zoom. Preview width stays stable
	// across zoom steps so zooming only requests the final high-resolution image.
	const previewRequestWidth = clamp(Math.round((baseWidthPx * Math.min(dpr, 1.5)) / 100) * 100, 600, 1200);
	const requestWidth = previewRequestWidth;
	const previewImageUrl = `${apiBase}/${encodeURIComponent(id)}/pages/${page}?width=${requestWidth}`;
	const highResolutionTarget = clamp(
		Math.round(Math.max(2400, widthPx * dpr * 2) / 100) * 100,
		2400,
		3200
	);
	const [stableHighWidth, setStableHighWidth] = useState(highResolutionTarget);
	useEffect(() => {
		if (stableHighWidth === highResolutionTarget) return undefined;
		const timer = setTimeout(() => setStableHighWidth(highResolutionTarget), 320);
		return () => clearTimeout(timer);
	}, [highResolutionTarget, stableHighWidth]);
	const highResolutionImageUrl = `${apiBase}/${encodeURIComponent(id)}/pages/${page}?width=${stableHighWidth}`;
	const previewImage = useProtectedImageUrl(previewImageUrl, {
		enabled: visible && Boolean(previewImageUrl),
		reloadKey: localReload,
		priority: true,
		keepPrevious: true
	});
	const highResolutionImage = useProtectedImageUrl(highResolutionImageUrl, {
		enabled: visible && Boolean(highResolutionImageUrl),
		reloadKey: localReload,
		priority: true,
		keepPrevious: true
	});
	const displayUrl = highResolutionImage.url || previewImage.url;
	const displayIsPreview = Boolean(previewImage.url && !highResolutionImage.url);
	const loading = !displayUrl && (previewImage.loading || highResolutionImage.loading);
	const imageError = !displayUrl ? (previewImage.error || highResolutionImage.error) : null;
	const errorInfo = imageError ? previewErrorInfo(imageError, 'This page could not be rendered.') : null;
	return (
		<div
			ref={wrapperRef}
			className="sr-page"
			data-page-number={pageNumber}
			style={{ width: `${widthPx}px`, aspectRatio: String(ratio) }}
			onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}
		>
			{displayUrl && (
				<img
					src={displayUrl}
					alt={`Document page ${pageNumber}`}
					className="sr-page-image"
					data-render-quality={displayIsPreview ? 'preview' : 'high'}
					data-render-width={displayIsPreview ? previewRequestWidth : stableHighWidth}
					draggable={false}
					onLoad={() => setImageLoaded(true)}
				/>
			)}
			{watermark && <DocumentWatermark watermark={watermark} />}
			{displayUrl && imageLoaded && (
				<div className="sr-page-overlays">
					{Array.isArray(highlights) && highlights.map((rect, index) => (
						<div
							key={`highlight-${index}`}
							className="sr-search-highlight"
							style={{
								left: `${rect.x * 100}%`,
								top: `${rect.y * 100}%`,
								width: `${rect.w * 100}%`,
								height: `${rect.h * 100}%`
							}}
						/>
					))}
					{links.map((link, index) => (
						<button
							key={`link-${index}`}
							type="button"
							className={`sr-link-annotation${link.type === 'external' ? ' is-external' : ' is-internal'}`}
							style={{
								left: `${link.rect.x * 100}%`,
								top: `${link.rect.y * 100}%`,
								width: `${link.rect.w * 100}%`,
								height: `${link.rect.h * 100}%`
							}}
							title={link.type === 'external' ? link.url : `Go to page ${link.pageNumber}`}
							aria-label={link.type === 'external' ? `Open external link ${link.url}` : `Go to page ${link.pageNumber}`}
							onClick={event => {
								event.preventDefault();
								event.stopPropagation();
								onLinkClick?.(link);
							}}
						/>
					))}
				</div>
			)}
			{loading && (
				<div className="sr-page-loader"><Spin size="small" /></div>
			)}
			{errorInfo && !loading && !displayUrl && (
				<div className="sr-page-error">
					<div>{errorInfo.message}</div>
					<Button size="small" onClick={() => setLocalReload(value => value + 1)}>Retry</Button>
				</div>
			)}
		</div>
	);
}

function OutlineTree({ nodes, depth = 0, activeId, onSelect }) {
	if (!Array.isArray(nodes) || !nodes.length) return null;
	return (
		<ul className="sr-outline-list" style={{ paddingLeft: depth ? 12 : 0 }}>
			{nodes.map(node => (
				<li key={node.id || `${depth}-${node.title}`}>
					<button
						type="button"
						className={`sr-outline-item${activeId && activeId === node.id ? ' is-active' : ''}`}
						onClick={() => onSelect(node)}
						disabled={!node.pageNumber}
					>
						<span className="sr-outline-title">{node.title}</span>
						{node.pageNumber ? <span className="sr-outline-page">{node.pageNumber}</span> : null}
					</button>
					<OutlineTree nodes={node.children || []} depth={depth + 1} activeId={activeId} onSelect={onSelect} />
				</li>
			))}
		</ul>
	);
}

/**
 * Milven Smart Reader: protected server-rendered PDF pages with text/word
 * coordinate overlays, hierarchical contents, lazy thumbnails, exact search
 * highlights, related learning and deep links. Students never receive the raw
 * PDF; administrators retain download access and can correct section mappings.
 */
export default function ProtectedPdfViewer({
	id,
	apiBase,
	backPathStudent,
	backPathAdmin,
	entityKey = 'book',
	windowTitleSuffix = 'Milven',
	searchPlaceholder = 'Search in this document'
}) {
	const [searchParams, setSearchParams] = useSearchParams();
	const searchParamsRef = useRef(searchParams);
	searchParamsRef.current = searchParams;
	const setSearchParamsRef = useRef(setSearchParams);
	setSearchParamsRef.current = setSearchParams;
	const navigate = useNavigate();
	const location = useLocation();
	const screens = useBreakpoint();
	const isMobile = !screens.md;
	const user = useMemo(() => {
		try { return JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch { return null; }
	}, []);
	const isAdmin = user?.role === 'ADMIN';
	const backPath = isAdmin ? backPathAdmin : backPathStudent;
	const fromParam = safeInternalPath(searchParams.get('from'), '');
	const backTarget = fromParam || backPath;
	const prefKey = useMemo(() => prefsKey(apiBase, id), [apiBase, id]);
	const posKey = useMemo(() => positionKey(apiBase, id), [apiBase, id]);

	const [meta, setMeta] = useState(null);
	const [navigation, setNavigation] = useState(null);
	const [navigationLoading, setNavigationLoading] = useState(true);
	const [numPages, setNumPages] = useState(0);
	const [page, setPage] = useState(1);
	const [pageInput, setPageInput] = useState('1');
	const [metaLoading, setMetaLoading] = useState(true);
	const [error, setError] = useState('');
	const [errorCode, setErrorCode] = useState('');
	const [reloadKey, setReloadKey] = useState(0);
	const [zoom, setZoom] = useState(1);
	const [fitMode, setFitMode] = useState('width');
	const [layout, setLayout] = useState('single');
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
	const [leftWidth, setLeftWidth] = useState(300);
	const [rightCollapsed, setRightCollapsed] = useState(false);
	const [sidebarTab, setSidebarTab] = useState(() => {
		const initialQuery = (searchParams.get('q') || '').trim();
		if (initialQuery.length >= 2) return 'results';
		if (searchParams.get('section')) return 'contents';
		return 'pages';
	});
	const [navigationActionBusy, setNavigationActionBusy] = useState('');
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const [mobileRelatedOpen, setMobileRelatedOpen] = useState(false);
	const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
	const [searchTerm, setSearchTerm] = useState(() => (searchParams.get('q') || '').trim());
	const [searchResults, setSearchResults] = useState([]);
	const [searching, setSearching] = useState(false);
	const [searchError, setSearchError] = useState('');
	const [activeResultIndex, setActiveResultIndex] = useState(-1);
	const [linksState, setLinksState] = useState({});
	const [related, setRelated] = useState([]);
	const [relatedLoading, setRelatedLoading] = useState(false);
	const [relatedError, setRelatedError] = useState('');
	const [mappingModalOpen, setMappingModalOpen] = useState(false);
	const [historyState, setHistoryState] = useState({ stack: [], index: -1 });
	const [containerSize, setContainerSize] = useState({ width: 900, height: 700 });
	const [downloading, setDownloading] = useState(false);

	const viewerRef = useRef(null);
	const stageRef = useRef(null);
	const pageRefs = useRef(new Map());
	const linksCacheRef = useRef(new Map());
	const loadingLinksRef = useRef(new Set());
	const pendingScrollRef = useRef(null);
	const currentPageRef = useRef(1);
	const scrollRafRef = useRef(null);
	const dragStateRef = useRef(null);
	const touchStartRef = useRef(null);
	const historyRef = useRef(historyState);
	historyRef.current = historyState;
	currentPageRef.current = page;

	const totalPages = numPages;

	// Restore per-document preferences.
	useEffect(() => {
		const prefs = readStoredJson(prefKey, {});
		setZoom(clamp(Number(prefs.zoom) || 1, 0.5, 3));
		setFitMode(prefs.fitMode === 'page' ? 'page' : 'width');
		setLayout(prefs.layout === 'continuous' ? 'continuous' : 'single');
		setSidebarCollapsed(Boolean(prefs.sidebarCollapsed));
		setRightCollapsed(Boolean(prefs.rightCollapsed));
		setLeftWidth(clamp(Number(prefs.leftWidth) || 300, 260, 380));
	}, [prefKey]);

	useEffect(() => {
		writeStoredJson(prefKey, { zoom, fitMode, layout, sidebarCollapsed, rightCollapsed, leftWidth });
	}, [prefKey, zoom, fitMode, layout, sidebarCollapsed, rightCollapsed, leftWidth]);

	// Load protected access first. Navigation metadata is optional and must
	// never block the page renderer from mounting or requesting page 1.
	useEffect(() => {
		let cancelled = false;
		const controller = new AbortController();
		const params = new URLSearchParams(searchParamsRef.current);
		const pageParam = parseInt(params.get('page'), 10);
		const sectionParam = params.get('section');
		setMetaLoading(true);
		setNavigationLoading(true);
		setError('');
		setErrorCode('');
		setMeta(null);
		setNavigation(null);
		setNumPages(0);
		setLinksState({});
		setSearchResults([]);
		setActiveResultIndex(-1);
		setRelated([]);
		setRelatedError('');
		linksCacheRef.current = new Map();
		loadingLinksRef.current = new Set();
		pageRefs.current = new Map();
		const initialQ = params.get('q') || '';
		setSearchInput(initialQ);
		setSearchTerm(initialQ.trim());

		let accessResolved = false;
		let accessTotal = 0;
		let explicitPage = false;
		let navSettled = false;
		let navData = null;

		const applySectionWhenReady = () => {
			if (cancelled || !accessResolved || !navSettled || !sectionParam) return;
			const targetSection = resolveSectionTarget(navData, sectionParam);
			if (!targetSection) {
				setSearchParamsRef.current(prev => {
					const next = new URLSearchParams(prev);
					next.delete('section');
					return next;
				}, { replace: true });
				return;
			}
			if (!explicitPage && accessTotal > 0) {
				const target = clamp(targetSection.page, 1, accessTotal);
				setSidebarTab('contents');
				setPage(target);
				setPageInput(String(target));
				currentPageRef.current = target;
				setHistoryState({ stack: [{ page: target, section: sectionParam }], index: 0 });
				pendingScrollRef.current = { page: target, y: targetSection.y ?? null };
				setSearchParamsRef.current(prev => {
					const next = new URLSearchParams(prev);
					next.set('page', String(target));
					next.set('section', sectionParam);
					return next;
				}, { replace: true });
			} else {
				setSidebarTab('contents');
				if (targetSection.page === currentPageRef.current && targetSection.y != null) {
					pendingScrollRef.current = { page: currentPageRef.current, y: targetSection.y };
				}
			}
		};

		api.get(`${apiBase}/${encodeURIComponent(id)}/pdf-access`, { signal: controller.signal })
			.then(res => {
				if (cancelled) return;
				const metaData = res.data;
				setMeta(metaData);
				const total = Math.max(0, Number(metaData?.pageCount) || 0);
				accessTotal = total;
				accessResolved = true;
				setNumPages(total);
				const entity = metaData?.[entityKey];
				if (entity?.title) document.title = `${entity.title} - ${windowTitleSuffix}`;

				explicitPage = Number.isFinite(pageParam) && pageParam >= 1 && pageParam <= total;
				let target = null;
				if (explicitPage) target = clamp(pageParam, 1, total);
				else {
					const saved = readStoredJson(posKey, {});
					const savedPage = parseInt(saved.page, 10);
					if (Number.isFinite(savedPage) && savedPage >= 1 && savedPage <= total) target = savedPage;
				}
				if (!target) target = 1;
				setPage(target);
				setPageInput(String(target));
				currentPageRef.current = target;

				let scrollY = null;
				if (!explicitPage && !sectionParam) {
					const saved = readStoredJson(posKey, {});
					const savedPage = parseInt(saved.page, 10);
					if (Number.isFinite(Number(saved.y)) && savedPage === target) scrollY = Number(saved.y);
				}
				pendingScrollRef.current = { page: target, y: scrollY };
				setHistoryState({ stack: [{ page: target, section: null }], index: 0 });
				setSearchParamsRef.current(prev => {
					const next = new URLSearchParams(prev);
					if (!explicitPage && !sectionParam) next.set('page', String(target));
					return next;
				}, { replace: true });
				setMetaLoading(false);
				applySectionWhenReady();
			})
			.catch(err => {
				if (cancelled) return;
				const info = previewErrorInfo(err, 'Could not open this document.');
				setError(info.message);
				setErrorCode(info.code);
				accessResolved = true;
				setMetaLoading(false);
			});

		api.get(`${apiBase}/${encodeURIComponent(id)}/navigation`, { signal: controller.signal })
			.then(res => {
				if (cancelled) return;
				navData = res.data?.navigation || null;
				setNavigation(navData);
			})
			.catch(() => {
				if (cancelled) return;
				setNavigation(null);
			})
			.finally(() => {
				if (cancelled) return;
				navSettled = true;
				setNavigationLoading(false);
				applySectionWhenReady();
			});

		return () => {
			cancelled = true;
			controller.abort();
		};
	}, [apiBase, id, entityKey, reloadKey, posKey, windowTitleSuffix]);

	// Containers and page image sizing.
	useEffect(() => {
		const element = stageRef.current;
		if (!element) return undefined;
		const update = box => {
			const style = window.getComputedStyle(element);
			const paddingX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
			const paddingY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
			const width = box?.width ?? Math.max(0, element.clientWidth - paddingX);
			const height = box?.height ?? Math.max(0, element.clientHeight - paddingY);
			setContainerSize(prev => (
				Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
					? prev
					: { width: width || 900, height: height || 700 }
			));
		};
		update();
		if (typeof ResizeObserver === 'undefined') return undefined;
		const observer = new ResizeObserver(entries => update(entries[0]?.contentRect));
		observer.observe(element);
		return () => observer.disconnect();
	}, [meta, layout]);

	useEffect(() => {
		const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
		document.addEventListener('fullscreenchange', handler);
		return () => document.removeEventListener('fullscreenchange', handler);
	}, []);

	useEffect(() => {
		const onMouseMove = event => {
			const drag = dragStateRef.current;
			if (!drag) return;
			const next = clamp(drag.width + (event.clientX - drag.startX), 260, 380);
			setLeftWidth(next);
		};
		const onMouseUp = () => {
			if (dragStateRef.current) {
				dragStateRef.current = null;
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
			}
		};
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mouseup', onMouseUp);
		return () => {
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('mouseup', onMouseUp);
		};
	}, []);

	const toggleFullscreen = useCallback(() => {
		const element = viewerRef.current;
		if (!element) return;
		if (!document.fullscreenElement) element.requestFullscreen?.().catch(() => {});
		else document.exitFullscreen?.().catch(() => {});
	}, []);

	const pushHistory = useCallback((nextPage, section) => {
		setHistoryState(prev => {
			const stack = prev.stack.slice(0, prev.index + 1);
			const last = stack[stack.length - 1];
			if (last && last.page === nextPage && (last.section || null) === (section || null)) return prev;
			stack.push({ page: nextPage, section: section || null });
			if (stack.length > 80) stack.shift();
			return { stack, index: stack.length - 1 };
		});
	}, []);

	const navigateToPage = useCallback((next, options = {}) => {
		if (!totalPages) return;
		const { section = null, push = true, y = null, preserveMatch = false, updateUrl = true } = options;
		const target = clamp(Number(next) || 1, 1, totalPages);
		if (!preserveMatch) setActiveResultIndex(-1);
		setPage(target);
		setPageInput(String(target));
		currentPageRef.current = target;
		setMobileNavOpen(false);
		if (push) pushHistory(target, section);
		writeStoredJson(posKey, { page: target, y: y != null ? clamp(Number(y), 0, 1) : 0 });
		if (updateUrl) {
			setSearchParamsRef.current(prev => {
				const params = new URLSearchParams(prev);
				params.set('page', String(target));
				if (section) params.set('section', section);
				else params.delete('section');
				return params;
			}, { replace: true });
		}
		pendingScrollRef.current = { page: target, y };
	}, [totalPages, pushHistory, posKey]);

	const goToHistory = useCallback((direction) => {
		const current = historyRef.current;
		const nextIndex = current.index + direction;
		if (nextIndex < 0 || nextIndex >= current.stack.length) return;
		const entry = current.stack[nextIndex];
		setHistoryState(prev => ({ ...prev, index: nextIndex }));
		navigateToPage(entry.page, { section: entry.section, push: false });
	}, [navigateToPage]);

	// Scroll restoration after navigation or layout changes.
	useEffect(() => {
		if (!totalPages) return undefined;
		const pending = pendingScrollRef.current;
		if (!pending || pending.page !== page) return undefined;
		pendingScrollRef.current = null;
		const frame = requestAnimationFrame(() => {
			const stage = stageRef.current;
			const element = pageRefs.current.get(page);
			if (!stage || !element) return;
			const stageRect = stage.getBoundingClientRect();
			const pageRect = element.getBoundingClientRect();
			const pageTop = pageRect.top - stageRect.top + stage.scrollTop;
			const targetTop = pageTop - 12 + (pending.y != null ? Math.max(0, Math.min(1, pending.y)) * pageRect.height : 0);
			stage.scrollTop = Math.max(0, targetTop);
		});
		return () => cancelAnimationFrame(frame);
	}, [page, layout, totalPages, navigation, containerSize.width, containerSize.height]);

	const pageSizes = useMemo(() => {
		// containerSize comes from the stage content box (padding/scrollbar
		// excluded). Keep a small safety margin so Fit Width never overflows.
		const availableWidth = Math.max(180, Math.floor(containerSize.width - 2));
		const availableHeight = Math.max(180, Math.floor(containerSize.height - 2));
		const computed = new Map();
		for (let number = 1; number <= totalPages; number += 1) {
			const geometry = pageGeometry(navigation, number);
			const ratio = geometry.width > 0 && geometry.height > 0 ? geometry.width / geometry.height : 595 / 842;
			const base = fitMode === 'width' ? availableWidth : Math.min(availableWidth, availableHeight * ratio);
			computed.set(number, Math.max(160, Math.round(base * zoom)));
		}
		return computed;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [navigation, totalPages, containerSize.width, containerSize.height, fitMode, zoom]);

	const widthForPage = useCallback(number => pageSizes.get(number) || Math.max(200, containerSize.width - 36), [pageSizes, containerSize.width]);
	const ratioForPage = useCallback(number => {
		const geometry = pageGeometry(navigation, number);
		return geometry.width > 0 && geometry.height > 0 ? geometry.width / geometry.height : 595 / 842;
	}, [navigation]);

	const sectionParam = searchParams.get('section') || '';
	const sectionTarget = useMemo(() => resolveSectionTarget(navigation, sectionParam), [navigation, sectionParam]);
	const contentTarget = useMemo(() => resolveSectionTarget({ contents: Array.isArray(navigation?.contents) ? navigation.contents : [] }, sectionParam), [navigation?.contents, sectionParam]);
	const activeContentTarget = contentTarget || sectionTarget;
	const activeSectionId = activeContentTarget?.id || sectionForPage(navigation, page)?.id || null;
	const activeSectionTitle = activeContentTarget?.title || sectionForPage(navigation, page)?.title || '';

	const loadPageLinks = useCallback(pageNumber => {
		if (!navigation?.hasMetadata) return;
		if (!Number.isInteger(pageNumber) || pageNumber < 1) return;
		if (linksCacheRef.current.has(pageNumber) || loadingLinksRef.current.has(pageNumber)) return;
		loadingLinksRef.current.add(pageNumber);
		api.get(`${apiBase}/${encodeURIComponent(id)}/navigation/pages/${pageNumber}`)
			.then(res => {
				const links = Array.isArray(res.data?.page?.links) ? res.data.page.links : [];
				linksCacheRef.current.set(pageNumber, links);
				setLinksState(prev => ({ ...prev, [pageNumber]: links }));
			})
			.catch(() => {
				linksCacheRef.current.set(pageNumber, []);
				setLinksState(prev => ({ ...prev, [pageNumber]: [] }));
			})
			.finally(() => loadingLinksRef.current.delete(pageNumber));
	}, [apiBase, id, navigation?.hasMetadata]);

	useEffect(() => {
		if (!totalPages || !navigation?.hasMetadata) return;
		loadPageLinks(page);
	}, [page, totalPages, navigation?.hasMetadata, loadPageLinks]);

	useEffect(() => {
		if (layout !== 'continuous' || !totalPages) return undefined;
		const stage = stageRef.current;
		if (!stage) return undefined;
		const handleScroll = () => {
			if (scrollRafRef.current) return;
			scrollRafRef.current = requestAnimationFrame(() => {
				scrollRafRef.current = null;
				const stageRect = stage.getBoundingClientRect();
				const probe = stageRect.top + Math.min(stageRect.height * 0.35, 240);
				let best = currentPageRef.current;
				let activeElement = pageRefs.current.get(best);
				for (const [number, element] of pageRefs.current.entries()) {
					const rect = element.getBoundingClientRect();
					if (rect.top <= probe && rect.bottom >= probe) {
						best = number;
						activeElement = element;
						break;
					}
				}
				if (activeElement) {
					const rect = activeElement.getBoundingClientRect();
					const y = clamp((probe - rect.top) / Math.max(1, rect.height), 0, 1);
					writeStoredJson(posKey, { page: best, y });
				}
				if (best !== currentPageRef.current) {
					currentPageRef.current = best;
					setPage(best);
					setPageInput(String(best));
					setActiveResultIndex(-1);
					setSearchParamsRef.current(prev => {
						const params = new URLSearchParams(prev);
						params.set('page', String(best));
						params.delete('section');
						return params;
					}, { replace: true });
				}
			});
		};
		stage.addEventListener('scroll', handleScroll, { passive: true });
		return () => {
			stage.removeEventListener('scroll', handleScroll);
			if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
			scrollRafRef.current = null;
		};
	}, [layout, totalPages, posKey]);

	// Debounced, cancellable within-document search.
	useEffect(() => {
		const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 280);
		return () => clearTimeout(timer);
	}, [searchInput]);

	useEffect(() => {
		const term = searchTerm;
		setSearchParamsRef.current(prev => {
			const params = new URLSearchParams(prev);
			if (term.length >= 2) params.set('q', term);
			else params.delete('q');
			return params;
		}, { replace: true });
		if (term.length < 2) {
			setSearchResults([]);
			setSearching(false);
			setSearchError('');
			setActiveResultIndex(-1);
			return undefined;
		}
		const controller = new AbortController();
		let cancelled = false;
		setSearching(true);
		setSearchError('');
		setSidebarTab('results');
		api.get(`${apiBase}/${encodeURIComponent(id)}/search`, { params: { q: term }, signal: controller.signal })
			.then(res => {
				if (cancelled) return;
				setSearchResults(Array.isArray(res.data?.results) ? res.data.results : []);
				setActiveResultIndex(-1);
			})
			.catch(err => {
				if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
				setSearchResults([]);
				setSearchError(err?.response?.data?.error || 'Search is temporarily unavailable.');
			})
			.finally(() => { if (!cancelled) setSearching(false); });
		return () => {
			cancelled = true;
			controller.abort();
		};
	}, [apiBase, id, searchTerm]);

	// Related learning for the current page/section.
	useEffect(() => {
		if (!meta || !id) return undefined;
		let cancelled = false;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			setRelatedLoading(true);
			setRelatedError('');
			api.get(`${apiBase}/${encodeURIComponent(id)}/related`, {
				params: { page, ...(activeSectionTitle ? { section: activeSectionTitle } : {}) },
				signal: controller.signal
			})
				.then(res => { if (!cancelled) setRelated(Array.isArray(res.data?.related) ? res.data.related : []); })
				.catch(err => {
					if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
					setRelated([]);
					setRelatedError(err?.response?.data?.error || 'Related learning is unavailable.');
				})
				.finally(() => { if (!cancelled) setRelatedLoading(false); });
		}, 180);
		return () => {
			cancelled = true;
			clearTimeout(timer);
			controller.abort();
		};
	}, [apiBase, id, meta, page, activeSectionTitle]);

	const selectSearchResult = useCallback(index => {
		const result = searchResults[index];
		if (!result) return;
		setActiveResultIndex(index);
		navigateToPage(result.pageNumber, { section: null, preserveMatch: true });
	}, [navigateToPage, searchResults]);

	const stepMatch = useCallback(direction => {
		if (!searchResults.length) return;
		const nextIndex = activeResultIndex < 0
			? (direction > 0 ? 0 : searchResults.length - 1)
			: (activeResultIndex + direction + searchResults.length) % searchResults.length;
		selectSearchResult(nextIndex);
	}, [activeResultIndex, searchResults, selectSearchResult]);

	const stepPage = useCallback(delta => {
		if (!totalPages) return;
		navigateToPage(clamp(currentPageRef.current + delta, 1, totalPages));
	}, [navigateToPage, totalPages]);

	useEffect(() => {
		const onKey = event => {
			const tag = String(event.target?.tagName || '').toLowerCase();
			if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return;
			if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); stepPage(1); }
			else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); stepPage(-1); }
			else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(value => clamp(Number((value + 0.15).toFixed(2)), 0.5, 3)); }
			else if (event.key === '-') { event.preventDefault(); setZoom(value => clamp(Number((value - 0.15).toFixed(2)), 0.5, 3)); }
			else if (event.key === '0') { event.preventDefault(); setFitMode('page'); setZoom(1); }
			else if (event.key.toLowerCase() === 'f') { event.preventDefault(); toggleFullscreen(); }
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [stepPage, toggleFullscreen]);

	const handleLinkClick = useCallback(link => {
		if (!link) return;
		if (link.type === 'internal' && Number.isInteger(link.pageNumber)) {
			navigateToPage(link.pageNumber, { y: Number.isFinite(link.y) ? link.y : null });
			return;
		}
		if (link.type === 'external' && isSafeHttpsUrl(link.url)) {
			Modal.confirm({
				title: 'Open external link?',
				icon: <ExternalLink size={18} aria-hidden="true" />,
				content: (
					<div>
						<div>This link leaves Milven Smart Reader and opens an external HTTPS website:</div>
						<div style={{ marginTop: 8, wordBreak: 'break-all', color: '#334155' }}>{link.url}</div>
					</div>
				),
				okText: 'Open external link',
				cancelText: 'Cancel',
				onOk: () => {
					window.open(link.url, '_blank', 'noopener,noreferrer');
				}
			});
		}
	}, [navigateToPage]);

	const selectSection = useCallback(item => {
		if (!item?.pageNumber) return;
		navigateToPage(item.pageNumber, { section: item.id || null, y: Number.isFinite(Number(item.y)) ? Number(item.y) : null });
	}, [navigateToPage]);

	const selectSectionMapping = useCallback(section => {
		if (!section?.page) return;
		navigateToPage(section.page, { section: section.id || null, y: Number.isFinite(Number(section.y)) ? Number(section.y) : null });
	}, [navigateToPage]);

	const downloadOriginalForAdmin = async () => {
		if (!isAdmin || !meta?.canDownload) return;
		setDownloading(true);
		try {
			const res = await api.get(`${apiBase}/${encodeURIComponent(id)}/download`, { responseType: 'blob' });
			const entity = meta?.[entityKey] || {};
			const url = URL.createObjectURL(res.data);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = entity.originalFilename || 'document.pdf';
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			setTimeout(() => URL.revokeObjectURL(url), 30000);
		} catch {
			message.error('Could not download the original document.');
		} finally {
			setDownloading(false);
		}
	};

	const commitPageInput = () => {
		const parsed = parseInt(pageInput, 10);
		if (Number.isFinite(parsed) && parsed >= 1 && parsed <= totalPages) {
			if (parsed !== page) navigateToPage(parsed);
			else setPageInput(String(page));
		} else {
			setPageInput(String(page));
		}
	};

	const handleStageTouchStart = event => {
		if (event.touches.length !== 1) { touchStartRef.current = null; return; }
		touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
	};
	const handleStageTouchEnd = event => {
		if (!touchStartRef.current || event.changedTouches.length !== 1) return;
		if (layout !== 'single' || fitMode !== 'width' || zoom !== 1) return;
		const dx = event.changedTouches[0].clientX - touchStartRef.current.x;
		const dy = event.changedTouches[0].clientY - touchStartRef.current.y;
		touchStartRef.current = null;
		if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return;
		stepPage(dx < 0 ? 1 : -1);
	};

	const activeResult = activeResultIndex >= 0 ? searchResults[activeResultIndex] : null;
	const highlightsForPage = activeResult && Number(activeResult.pageNumber) === Number(page) && Array.isArray(activeResult.rects)
		? activeResult.rects
		: null;

	const refreshNavigation = useCallback(() => {
		return api.get(`${apiBase}/${encodeURIComponent(id)}/navigation`)
			.then(res => { if (res.data?.navigation) setNavigation(res.data.navigation); })
			.catch(() => {});
	}, [apiBase, id]);

	const rebuildContents = async () => {
		if (navigationActionBusy) return;
		setNavigationActionBusy('rebuild');
		try {
			const res = await api.post(`${apiBase}/${encodeURIComponent(id)}/rebuild-navigation`);
			message.success(res.data?.message || 'Contents rebuilt.');
			await refreshNavigation();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Could not rebuild contents from the original PDF.');
		} finally {
			setNavigationActionBusy('');
		}
	};

	const autoMapLearningModules = async () => {
		if (navigationActionBusy) return;
		setNavigationActionBusy('auto-map');
		try {
			const res = await api.post(`${apiBase}/${encodeURIComponent(id)}/auto-map`);
			message.success(res.data?.message || 'Learning module mapping complete.');
			await refreshNavigation();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Could not auto-map learning modules.');
		} finally {
			setNavigationActionBusy('');
		}
	};

	const entity = meta?.[entityKey] || null;
	const watermark = meta?.watermark || null;
	const statusValue = entity?.publicationStatus || entity?.status;
	const processingInfo = meta ? getResourceProcessingInfo({ ...meta, ...(entity || {}) }) : null;
	const originForRelated = fromParam || buildOriginPath(location);

	const outlineNodes = Array.isArray(navigation?.contents) ? navigation.contents : (Array.isArray(navigation?.outline) ? navigation.outline : []);
	const sections = Array.isArray(navigation?.sections) ? navigation.sections : [];
	const flattenNavOutline = useMemo(() => flattenOutline(outlineNodes), [outlineNodes]);

	const searchPanel = (
		<div className="sr-search-box">
			<Input
				allowClear
				value={searchInput}
				onChange={event => setSearchInput(event.target.value)}
				onPressEnter={() => { if (searchInput.trim().length >= 2) setSearchTerm(searchInput.trim()); }}
				prefix={<Search size={15} aria-hidden="true" />}
				placeholder={searchPlaceholder}
				aria-label={searchPlaceholder}
			/>
			{searchTerm.length >= 2 && (
				<div className="sr-search-status">
					<span>{searching ? 'Searching...' : `${searchResults.length} match${searchResults.length === 1 ? '' : 'es'}`}</span>
					{searchResults.length > 0 && (
						<span className="sr-match-nav">
							<button type="button" onClick={() => stepMatch(-1)} aria-label="Previous match"><ChevronUp size={15} /></button>
							<span>{activeResultIndex >= 0 ? activeResultIndex + 1 : 0} / {searchResults.length}</span>
							<button type="button" onClick={() => stepMatch(1)} aria-label="Next match"><ChevronDown size={15} /></button>
						</span>
					)}
					<button type="button" className="sr-clear-search" onClick={() => { setSearchInput(''); setSearchTerm(''); }}>Clear</button>
				</div>
			)}
			{searchError && <div className="sr-inline-error" role="alert">{searchError}</div>}
		</div>
	);

	const leftPanel = (
		<div className="sr-sidebar-inner">
			{searchPanel}
			<div className="sr-tabs" role="tablist" aria-label="Document navigator">
				<button type="button" role="tab" aria-selected={sidebarTab === 'pages'} className={sidebarTab === 'pages' ? 'is-active' : ''} onClick={() => setSidebarTab('pages')}>
					<ImageIcon size={14} aria-hidden="true" /> Pages
				</button>
				<button type="button" role="tab" aria-selected={sidebarTab === 'contents'} className={sidebarTab === 'contents' ? 'is-active' : ''} onClick={() => setSidebarTab('contents')}>
					<List size={14} aria-hidden="true" /> Contents
				</button>
				<button type="button" role="tab" aria-selected={sidebarTab === 'results'} className={sidebarTab === 'results' ? 'is-active' : ''} onClick={() => setSidebarTab('results')}>
					<Search size={14} aria-hidden="true" /> Results{searchResults.length > 0 ? <span className="sr-tab-count">{searchResults.length}</span> : null}
				</button>
			</div>
			<div className="sr-sidebar-scroll">
				{sidebarTab === 'contents' && (
					<div className="sr-contents-panel">
						{isAdmin && (navigation?.autoMappings || []).some(mapping => mapping.reviewRequired) && (
							<div className="sr-review-note">
								{(navigation.autoMappings || []).filter(mapping => mapping.reviewRequired).length} automatic mapping(s) need review.
							</div>
						)}
						{isAdmin && (
							<div className="sr-admin-actions">
								<Button size="small" icon={<Pencil size={13} />} onClick={() => setMappingModalOpen(true)}>Edit mappings</Button>
								<Button size="small" loading={navigationActionBusy === 'rebuild'} disabled={Boolean(navigationActionBusy)} onClick={rebuildContents}>Rebuild contents</Button>
								<Button size="small" loading={navigationActionBusy === 'auto-map'} disabled={Boolean(navigationActionBusy)} onClick={autoMapLearningModules}>Auto-map modules</Button>
							</div>
						)}
						{outlineNodes.length > 0 ? (
							<OutlineTree nodes={outlineNodes} activeId={activeSectionId || activeContentTarget?.id} onSelect={selectSection} />
						) : sections.length > 0 ? (
							<div className="sr-section-list">
								{sections.map(section => (
									<button
										key={section.id}
										type="button"
										className={`sr-section-item${activeSectionId === section.id ? ' is-active' : ''}`}
										onClick={() => selectSectionMapping(section)}
									>
										<span>{section.title}</span>
										<span className="sr-outline-page">{section.page || section.pageStart}</span>
									</button>
								))}
							</div>
						) : (
							<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span style={{ color: '#94a3b8' }}>No contents available for this document.</span>} />
						)}
						{navigationLoading && (
							<div className="sr-results-loading"><Spin size="small" /> Loading contents...</div>
						)}
						{!navigationLoading && !navigation && (
							<div className="sr-helper-note">Contents metadata is unavailable. Page thumbnails and document search remain available.</div>
						)}
					</div>
				)}
				{sidebarTab === 'pages' && (
					<div className="sr-thumbs-grid">
						{Array.from({ length: totalPages }, (_, index) => index + 1).map(number => (
							<LazyPageThumbnail
								key={number}
								apiBase={apiBase}
								id={id}
								pageNumber={number}
								active={page === number}
								onSelect={() => { setSidebarTab('pages'); navigateToPage(number); }}
							/>
						))}
					</div>
				)}
				{sidebarTab === 'results' && (
					<div className="sr-results-panel">
						{searchTerm.length < 2 ? (
							<div className="sr-helper-note">Type at least 2 characters to search the text of this document.</div>
						) : searching && !searchResults.length ? (
							<div className="sr-results-loading"><Spin size="small" /> Searching...</div>
						) : searchResults.length === 0 ? (
							<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span style={{ color: '#94a3b8' }}>No matches for “{searchTerm}”.</span>} />
						) : (
							searchResults.map((result, index) => (
								<button
									key={`${result.id || result.pageNumber}-${index}`}
									type="button"
									onClick={() => selectSearchResult(index)}
									className={`sr-result-item${activeResultIndex === index ? ' is-active' : ''}`}
								>
									<div className="sr-result-meta">
										<span>Page {result.pageNumber}</span>
										{Number(result.occurrencesOnPage) > 1 ? <span>Match {Number(result.occurrence || 0) + 1} of {result.occurrencesOnPage}</span> : null}
									</div>
									<div className="sr-result-excerpt">
										{highlightParts(result.excerpt || '', searchTerm).map((part, partIndex) => part.match
											? <mark key={partIndex}>{part.text}</mark>
											: <React.Fragment key={partIndex}>{part.text}</React.Fragment>)}
									</div>
									{result.rects === null && <div className="sr-result-note">Exact highlight position is unavailable for this match.</div>}
								</button>
							))
						)}
					</div>
				)}
			</div>
		</div>
	);

	const relatedPanel = (
		<div className="sr-sidebar-inner sr-related-inner">
			<div className="sr-related-heading">
				<BookOpen size={15} aria-hidden="true" />
				<span>Related learning</span>
			</div>
			<div className="sr-sidebar-scroll">
				{relatedLoading && !related.length ? (
					<div className="sr-results-loading"><Spin size="small" /> Loading related learning...</div>
				) : relatedError ? (
					<div className="sr-inline-error" role="alert">{relatedError}</div>
				) : related.length === 0 ? (
					<div className="sr-related-empty">No published Notes, Summary Sheets, Formula Books or Slides are linked to this volume or section yet.</div>
				) : (
					<div className="sr-related-list">
						{Array.from(
							related.reduce((groups, item) => {
								const key = item.group || 'Related learning';
								if (!groups.has(key)) groups.set(key, []);
								groups.get(key).push(item);
								return groups;
							}, new Map()).entries()
						).map(([group, items]) => (
							<div key={group} className="sr-related-group">
								<div className="sr-related-group-label">{group}</div>
								{items.map(item => (
									<button
										key={item.id}
										type="button"
										className="sr-related-card"
										onClick={() => {
											const safe = safeInternalPath(item.url);
											if (!safe) return;
											setMobileRelatedOpen(false);
											navigate(appendFromToUrl(safe, originForRelated));
										}}
									>
										<div className="sr-related-top">
											<span className="sr-related-type">
												{item.resourceType === 'FORMULA_BOOK' ? 'Formula' : item.resourceType === 'MODULE_NOTES' ? 'Notes' : item.resourceType === 'SUMMARY_SHEET' ? 'Summary' : 'Slides'}
											</span>
											<span className={`sr-related-match${item.matchType === 'exact' ? ' is-exact' : item.matchType === 'volume' ? ' is-volume' : ''}`}>
												{item.matchType === 'exact' ? 'Exact section' : item.matchType === 'volume' ? 'Volume resource' : 'Approximate'}
											</span>
										</div>
										<div className="sr-related-title">{item.title}</div>
										<div className="sr-related-meta">
											{item.resourceType === 'PRESENTATION' ? `Slide ${item.slide || 1}` : `Page ${item.page || 1}`}
											{item.reason ? ` - ${item.reason}` : ''}
											{item.searchQuery ? ` - search: ${item.searchQuery}` : ''}
										</div>
									</button>
								))}
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);

	if (metaLoading) {
		return <div className="sr-center-state"><Spin size="large" /></div>;
	}

	if (error || !meta || !totalPages) {
		return (
			<div className="sr-center-state sr-error-state">
				<Alert
					type="error"
					showIcon
					message="Document unavailable"
					description={(
						<div>
							<div>{error || 'This document has no rendered pages available.'}</div>
							{isAdmin && errorCode && <div style={{ marginTop: 6, fontSize: 11, opacity: 0.75 }}>Reference: {errorCode}</div>}
						</div>
					)}
					action={(
						<div className="sr-error-actions">
							<Button onClick={() => setReloadKey(value => value + 1)}>Retry</Button>
							<Button onClick={() => navigate(backTarget)}>Back</Button>
						</div>
					)}
				/>
			</div>
		);
	}

	const subtitle = [
		levelLabel(entity?.level || entity?.course?.level),
		entity?.volume?.name,
		entity?.module?.name
	].filter(Boolean).join(' · ');

	return (
		<div ref={viewerRef} className="protected-document-viewer sr-viewer" onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}>
			<header className="sr-header">
				<Tooltip title={fromParam ? 'Back to previous page' : 'Back'}>
					<button type="button" className="sr-header-btn" onClick={() => navigate(backTarget)} aria-label="Back">
						<ArrowLeft size={18} aria-hidden="true" />
						<span className="sr-header-btn-label">Back</span>
					</button>
				</Tooltip>
				{isMobile && (
					<button type="button" className="sr-header-btn sr-header-icon" onClick={() => setMobileNavOpen(true)} aria-label="Open contents and pages">
						<List size={18} aria-hidden="true" />
					</button>
				)}
				<div className="sr-header-title">
					<div className="sr-title-line">{entity?.title || 'Document'}</div>
					<div className="sr-subtitle-line">
						{subtitle ? <span>{subtitle}</span> : null}
						{isAdmin
							? <Tag color="gold" style={{ marginLeft: 8, marginInlineEnd: 0 }}>Admin Preview</Tag>
							: <span className="sr-viewonly-badge"><ShieldCheck size={12} aria-hidden="true" /> View Only</span>}
						{statusValue === 'DRAFT' && <Tag style={{ marginLeft: 6 }}>Draft</Tag>}
						{processingInfo && processingInfo.status !== 'READY' && (
							<Tag color={processingInfo.tone === 'error' ? 'error' : 'processing'} style={{ marginLeft: 6 }}>{processingInfo.label}</Tag>
						)}
					</div>
				</div>
				<div className="sr-header-actions">
					<span className="sr-header-page-count">{page} / {totalPages}</span>
					{!isMobile && (
						<Tooltip title={sidebarCollapsed ? 'Show navigator' : 'Hide navigator'}>
							<button type="button" className="sr-header-btn sr-header-icon" onClick={() => setSidebarCollapsed(value => !value)} aria-label={sidebarCollapsed ? 'Show navigator' : 'Hide navigator'}>
								{sidebarCollapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
							</button>
						</Tooltip>
					)}
					{!isMobile && (
						<Tooltip title={rightCollapsed ? 'Show related learning' : 'Hide related learning'}>
							<button type="button" className="sr-header-btn sr-header-icon" onClick={() => setRightCollapsed(value => !value)} aria-label={rightCollapsed ? 'Show related learning' : 'Hide related learning'}>
								{rightCollapsed ? <PanelRightOpen size={17} aria-hidden="true" /> : <PanelRightClose size={17} aria-hidden="true" />}
							</button>
						</Tooltip>
					)}
					{isMobile && (
						<button type="button" className="sr-header-btn sr-header-icon" onClick={() => setMobileRelatedOpen(true)} aria-label="Open related learning">
							<BookOpen size={17} aria-hidden="true" />
						</button>
					)}
					<Tooltip title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
						<button type="button" className="sr-header-btn sr-header-icon" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
							{isFullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
						</button>
					</Tooltip>
					{isAdmin && meta?.canDownload && (
						<Tooltip title="Download original PDF">
							<button type="button" className="sr-header-btn sr-header-icon" onClick={downloadOriginalForAdmin} disabled={downloading} aria-label="Download original PDF">
								<Download size={17} aria-hidden="true" />
							</button>
						</Tooltip>
					)}
				</div>
			</header>

			<div className="sr-toolbar" role="toolbar" aria-label="Document controls">
				<div className="sr-tool-group">
					<Tooltip title="Previous location">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => goToHistory(-1)} disabled={historyState.index <= 0} aria-label="Previous location"><Undo2 size={16} aria-hidden="true" /></button>
					</Tooltip>
					<Tooltip title="Next location">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => goToHistory(1)} disabled={historyState.index < 0 || historyState.index >= historyState.stack.length - 1} aria-label="Next location"><Redo2 size={16} aria-hidden="true" /></button>
					</Tooltip>
					<span className="sr-tool-divider" />
					<Tooltip title="Previous page">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => stepPage(-1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={18} aria-hidden="true" /></button>
					</Tooltip>
					<input
						className="sr-page-input"
						type="text"
						inputMode="numeric"
						value={pageInput}
						onChange={event => setPageInput(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
						onBlur={commitPageInput}
						onKeyDown={event => {
							if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
							if (event.key === 'Escape') { setPageInput(String(page)); event.currentTarget.blur(); }
						}}
						aria-label="Page number"
					/>
					<span className="sr-total-pages">/ {totalPages}</span>
					<Tooltip title="Next page">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => stepPage(1)} disabled={page >= totalPages} aria-label="Next page"><ChevronRight size={18} aria-hidden="true" /></button>
					</Tooltip>
				</div>
				<span className="sr-tool-divider" />
				<div className="sr-tool-group">
					<Tooltip title="Zoom out">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => setZoom(value => clamp(Number((value - 0.15).toFixed(2)), 0.5, 3))} aria-label="Zoom out"><ZoomOut size={16} aria-hidden="true" /></button>
					</Tooltip>
					<span className="sr-zoom-value">{Math.round(zoom * 100)}%</span>
					<Tooltip title="Zoom in">
						<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => setZoom(value => clamp(Number((value + 0.15).toFixed(2)), 0.5, 3))} aria-label="Zoom in"><ZoomIn size={16} aria-hidden="true" /></button>
					</Tooltip>
					<button type="button" className={`sr-tool-btn${fitMode === 'width' && zoom === 1 ? ' is-active' : ''}`} onClick={() => { setFitMode('width'); setZoom(1); }}>Fit width</button>
					<button type="button" className={`sr-tool-btn${fitMode === 'page' && zoom === 1 ? ' is-active' : ''}`} onClick={() => { setFitMode('page'); setZoom(1); }}>Fit page</button>
				</div>
				<span className="sr-tool-divider" />
				<div className="sr-tool-group">
					<button type="button" className={`sr-tool-btn${layout === 'single' ? ' is-active' : ''}`} onClick={() => setLayout('single')} aria-pressed={layout === 'single'}>Single page</button>
					<button type="button" className={`sr-tool-btn${layout === 'continuous' ? ' is-active' : ''}`} onClick={() => setLayout('continuous')} aria-pressed={layout === 'continuous'}>Continuous</button>
				</div>
				<div className="sr-tool-group sr-tool-group-end">
					{searchResults.length > 0 && (
						<div className="sr-toolbar-match-nav">
							<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => stepMatch(-1)} aria-label="Previous search match"><ChevronUp size={16} aria-hidden="true" /></button>
							<span>{activeResultIndex >= 0 ? activeResultIndex + 1 : 0} / {searchResults.length}</span>
							<button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => stepMatch(1)} aria-label="Next search match"><ChevronDown size={16} aria-hidden="true" /></button>
						</div>
					)}
					<button type="button" className="sr-tool-btn sr-tool-btn-quiet" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
						{isFullscreen ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
					</button>
				</div>
			</div>

			<div className="sr-body">
				{!isMobile && !sidebarCollapsed && (
					<aside className="sr-sidebar sr-sidebar-left" style={{ width: leftWidth }} aria-label="Document navigator">{leftPanel}</aside>
				)}
				{!isMobile && !sidebarCollapsed && (
					<div
						className="sr-resize-handle"
						role="separator"
						aria-orientation="vertical"
						aria-label="Resize navigator"
						onMouseDown={event => {
							event.preventDefault();
							dragStateRef.current = { startX: event.clientX, width: leftWidth };
							document.body.style.cursor = 'col-resize';
							document.body.style.userSelect = 'none';
						}}
					/>
				)}
				<main
					ref={stageRef}
					data-viewer-content-stage="true"
					className={`protected-document-stage sr-stage${layout === 'continuous' ? ' is-continuous' : ''}`}
					onTouchStart={handleStageTouchStart}
					onTouchEnd={handleStageTouchEnd}
				>
					{layout === 'single' ? (
						<div className="sr-single-page-wrap">
							<div
								className="sr-single-page"
								ref={element => {
									if (element) pageRefs.current.set(page, element);
									else pageRefs.current.delete(page);
								}}
							>
							<ReaderPage
								key={`single-${page}`}
								pageNumber={page}
								widthPx={widthForPage(page)}
								zoom={zoom}
								ratio={ratioForPage(page)}
								apiBase={apiBase}
								id={id}
								watermark={watermark}
								links={linksState[page] || []}
								highlights={highlightsForPage}
								isAdmin={isAdmin}
								lazy={false}
								stageRef={stageRef}
								onNear={loadPageLinks}
								onLinkClick={handleLinkClick}
							/>
							</div>
						</div>
					) : (
						<div className="sr-continuous-pages">
							{Array.from({ length: totalPages }, (_, index) => index + 1).map(number => (
								<div
									key={number}
									ref={element => {
										if (element) pageRefs.current.set(number, element);
										else pageRefs.current.delete(number);
									}}
									className="sr-continuous-item"
								>
									<ReaderPage
										pageNumber={number}
										widthPx={widthForPage(number)}
										zoom={zoom}
										ratio={ratioForPage(number)}
										apiBase={apiBase}
										id={id}
										watermark={watermark}
										links={linksState[number] || []}
										highlights={Number(page) === number ? highlightsForPage : null}
										isAdmin={isAdmin}
										lazy
										stageRef={stageRef}
										onNear={loadPageLinks}
										onLinkClick={handleLinkClick}
									/>
								</div>
							))}
						</div>
					)}
					{activeResult && activeResult.rects === null && Number(activeResult.pageNumber) === Number(page) && (
						<div className="sr-highlight-unavailable" role="status">This match was found on page {page}, but exact highlight coordinates are not available for this document yet.</div>
					)}
				</main>
				{!isMobile && !rightCollapsed && (
					<aside className="sr-sidebar sr-sidebar-right" style={{ width: 280 }} aria-label="Related learning">{relatedPanel}</aside>
				)}
			</div>

			<Drawer
				placement="left"
				open={isMobile && mobileNavOpen}
				onClose={() => setMobileNavOpen(false)}
				width={Math.min(340, typeof window !== 'undefined' ? window.innerWidth * 0.9 : 320)}
				styles={{ body: { padding: 0, background: '#0f1d33' }, header: { display: 'none' } }}
				destroyOnClose={false}
			>
				<div style={{ height: '100%' }}>{leftPanel}</div>
			</Drawer>
			<Drawer
				placement="right"
				open={isMobile && mobileRelatedOpen}
				onClose={() => setMobileRelatedOpen(false)}
				width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.88 : 300)}
				styles={{ body: { padding: 0, background: '#0f1d33' }, header: { display: 'none' } }}
				destroyOnClose={false}
			>
				<div style={{ height: '100%' }}>{relatedPanel}</div>
			</Drawer>
			<SmartReaderMappingModal
				open={mappingModalOpen}
				apiBase={apiBase}
				id={id}
				pageCount={totalPages}
				sections={sections}
				initialMappings={navigation?.manualMappings || []}
				onClose={() => setMappingModalOpen(false)}
				onSaved={() => { refreshNavigation(); }}
			/>
		</div>
	);
}
