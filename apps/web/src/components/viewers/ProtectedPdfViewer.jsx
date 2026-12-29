import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Drawer, Empty, Input, Space, Spin, Tag, Tooltip, Typography, Grid, message } from 'antd';
import {
	ArrowLeftOutlined, DownloadOutlined, FullscreenExitOutlined, FullscreenOutlined,
	LeftOutlined, MenuOutlined, RightOutlined, SearchOutlined, ZoomInOutlined, ZoomOutOutlined
} from '@ant-design/icons';
import { api } from '../../lib/api';
import { highlightParts, levelLabel } from '../../lib/slideUrls';
import { getResourceProcessingInfo } from '../../lib/resourceProcessing.js';
import { ContentStageError, ContentStageLoader } from '../viewers/ContentStageFeedback';
import { DocumentWatermark } from './DocumentWatermark.jsx';
import { useProtectedImageUrl } from './ProtectedImage.jsx';
import './document-viewer.css';

const { Text } = Typography;
const { useBreakpoint } = Grid;

function clamp(value, min, max) {
	return Math.min(max, Math.max(min, value));
}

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
		}, { root: null, rootMargin: '400px 0px', threshold: 0.01 });
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [visible]);
	const imageUrl = `${apiBase}/${encodeURIComponent(id)}/pages/${pageNumber}?width=280`;
	const { url, loading } = useProtectedImageUrl(imageUrl, { enabled: visible });
	return (
		<button
			ref={ref}
			type="button"
			onClick={onSelect}
			style={{
				width: '100%', border: active ? '2px solid #3b82f6' : '2px solid transparent',
				borderRadius: 8, background: '#0b1220', padding: 4, marginBottom: 6, cursor: 'pointer',
				opacity: active ? 1 : 0.82
			}}
			aria-label={`Page ${pageNumber}`}
		>
			<div style={{ position: 'relative', minHeight: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#020617', borderRadius: 4, overflow: 'hidden' }}>
				{(!url || loading) && <Spin size="small" />}
				{url && <img src={url} alt="" draggable={false} style={{ display: 'block', maxWidth: '100%', height: 'auto' }} />}
				<span style={{ position: 'absolute', left: 4, bottom: 3, fontSize: 10, color: '#e2e8f0', background: 'rgba(2,6,23,0.75)', padding: '0 4px', borderRadius: 3 }}>
					{pageNumber}
				</span>
			</div>
		</button>
	);
}

/**
 * Shared protected document viewer for Milven Notes, Summary Sheets and
 * Formula Books. Students only receive authenticated, server-rendered page
 * images (never the original PDF), with optional personalised watermarks.
 * Administrators retain access to original-file downloads.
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
	const navigate = useNavigate();
	const screens = useBreakpoint();
	const isMobile = !screens.md;
	const user = useMemo(() => {
		try { return JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch { return null; }
	}, []);
	const isAdmin = user?.role === 'ADMIN';
	const backPath = isAdmin ? backPathAdmin : backPathStudent;

	const [meta, setMeta] = useState(null);
	const [numPages, setNumPages] = useState(0);
	const [page, setPage] = useState(1);
	const [metaLoading, setMetaLoading] = useState(true);
	const [error, setError] = useState('');
	const [errorCode, setErrorCode] = useState('');
	const [reloadKey, setReloadKey] = useState(0);
	const [zoom, setZoom] = useState(1);
	const [fitMode, setFitMode] = useState('width');
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
	const [searchTerm, setSearchTerm] = useState(() => (searchParams.get('q') || '').trim());
	const [searchResults, setSearchResults] = useState([]);
	const [searching, setSearching] = useState(false);
	const [searchError, setSearchError] = useState('');
	const [pageRenderKey, setPageRenderKey] = useState(0);
	const [naturalSize, setNaturalSize] = useState(null);
	const [downloading, setDownloading] = useState(false);

	const viewerRef = useRef(null);
	const mainRef = useRef(null);
	const touchStart = useRef(null);
	const [containerSize, setContainerSize] = useState({ width: 900, height: 700 });

	useEffect(() => {
		let cancelled = false;
		setMetaLoading(true);
		setError('');
		setErrorCode('');
		setMeta(null);
		setNumPages(0);
		setNaturalSize(null);
		api.get(`${apiBase}/${encodeURIComponent(id)}/pdf-access`)
			.then(res => {
				if (cancelled) return;
				setMeta(res.data);
				const total = Math.max(0, Number(res.data?.pageCount) || 0);
				setNumPages(total);
				const requested = parseInt(searchParams.get('page'), 10);
				setPage(total ? clamp(Number.isFinite(requested) ? requested : 1, 1, total) : 1);
				const entity = res.data?.[entityKey];
				if (entity?.title) document.title = `${entity.title} - ${windowTitleSuffix}`;
			})
			.catch(err => {
				if (cancelled) return;
				const info = previewErrorInfo(err, 'Could not open this document.');
				setError(info.message);
				setErrorCode(info.code);
			})
			.finally(() => { if (!cancelled) setMetaLoading(false); });
		return () => { cancelled = true; };
	}, [apiBase, id, entityKey, reloadKey, windowTitleSuffix]);

	useEffect(() => {
		const requested = parseInt(searchParams.get('page'), 10);
		if (!numPages || !Number.isFinite(requested)) return;
		setPage(prev => (prev === clamp(requested, 1, numPages) ? prev : clamp(requested, 1, numPages)));
	}, [searchParams, numPages]);

	useLayoutEffect(() => {
		if (mainRef.current) mainRef.current.scrollTop = 0;
	}, [page]);

	useEffect(() => {
		const observer = new ResizeObserver(entries => {
			const rect = entries[0]?.contentRect;
			if (rect) setContainerSize({ width: rect.width, height: rect.height });
		});
		if (mainRef.current) observer.observe(mainRef.current);
		return () => observer.disconnect();
	}, [meta]);

	const requestWidth = 2200;

	const pageImageUrl = meta && numPages && page >= 1 && page <= numPages
		? `${apiBase}/${encodeURIComponent(id)}/pages/${page}?width=${requestWidth}`
		: null;
	const { url: pageImage, loading: pageLoading, error: pageImageError } = useProtectedImageUrl(pageImageUrl, {
		enabled: Boolean(pageImageUrl),
		reloadKey: pageRenderKey
	});

	useEffect(() => {
		setNaturalSize(null);
	}, [pageImageUrl]);

	const pageErrorInfo = pageImageError ? previewErrorInfo(pageImageError) : null;

	useEffect(() => {
		const onKey = event => {
			const tag = String(event.target?.tagName || '').toLowerCase();
			if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
			if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); goToPage(page + 1); }
			if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); goToPage(page - 1); }
			if (event.key === '+') setZoom(value => clamp(Number((value + 0.15).toFixed(2)), 0.5, 3));
			if (event.key === '-') setZoom(value => clamp(Number((value - 0.15).toFixed(2)), 0.5, 3));
			if (event.key === '0') { setZoom(1); setFitMode('page'); }
			if (event.key.toLowerCase() === 'f') toggleFullscreen();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [page, numPages]);

	useEffect(() => {
		const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
		document.addEventListener('fullscreenchange', onFullscreen);
		return () => document.removeEventListener('fullscreenchange', onFullscreen);
	}, []);

	useEffect(() => {
		const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 300);
		return () => clearTimeout(timer);
	}, [searchInput]);

	useEffect(() => {
		if (searchTerm.length < 2) { setSearchResults([]); setSearchError(''); return undefined; }
		let cancelled = false;
		setSearching(true);
		setSearchError('');
		api.get(`${apiBase}/${encodeURIComponent(id)}/search`, { params: { q: searchTerm } })
			.then(res => { if (!cancelled) setSearchResults(res.data?.results || []); })
			.catch(err => { if (!cancelled) { setSearchResults([]); setSearchError(err?.response?.data?.error || 'Search unavailable.'); } })
			.finally(() => { if (!cancelled) setSearching(false); });
		return () => { cancelled = true; };
	}, [apiBase, id, searchTerm]);

	const goToPage = useCallback(next => {
		if (!numPages) return;
		const target = clamp(Number(next) || 1, 1, numPages);
		setPage(target);
		setMobileNavOpen(false);
		const params = new URLSearchParams(searchParams);
		params.set('page', String(target));
		setSearchParams(params, { replace: true });
	}, [numPages, searchParams, setSearchParams]);

	const toggleFullscreen = () => {
		if (!viewerRef.current) return;
		if (!document.fullscreenElement) viewerRef.current.requestFullscreen?.().catch(() => {});
		else document.exitFullscreen?.().catch(() => {});
	};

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

	const handleTouchStart = event => {
		if (event.touches.length !== 1) { touchStart.current = null; return; }
		touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, page };
	};
	const handleTouchEnd = event => {
		if (!touchStart.current || event.changedTouches.length !== 1) return;
		if (!['page', 'width'].includes(fitMode) || zoom !== 1) return;
		const dx = event.changedTouches[0].clientX - touchStart.current.x;
		const dy = event.changedTouches[0].clientY - touchStart.current.y;
		touchStart.current = null;
		if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return;
		goToPage(page + (dx < 0 ? 1 : -1));
	};

	const displayWidth = useMemo(() => {
		if (!naturalSize?.width || !naturalSize?.height) return null;
		const ratio = naturalSize.width / naturalSize.height;
		const availableWidth = Math.max(200, containerSize.width - 24);
		const availableHeight = Math.max(200, containerSize.height - 24);
		const baseWidth = fitMode === 'width' ? availableWidth : Math.min(availableWidth, availableHeight * ratio);
		return Math.max(120, Math.round(baseWidth * zoom));
	}, [naturalSize, containerSize.width, containerSize.height, fitMode, zoom]);

	const entity = meta?.[entityKey] || null;
	const watermark = meta?.watermark || null;
	const statusValue = entity?.publicationStatus || entity?.status;
	const processingInfo = meta ? getResourceProcessingInfo({ ...meta, ...(entity || {}) }) : null;

	const navigator = (
		<div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111827' }}>
			<div style={{ padding: '10px 12px', borderBottom: '1px solid #1f2937' }}>
				<Input
					allowClear
					value={searchInput}
					onChange={event => setSearchInput(event.target.value)}
					prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
					placeholder={searchPlaceholder}
					style={{ background: '#0b1220', borderColor: '#334155', color: '#e2e8f0' }}
				/>
				{searchTerm.length >= 2 && (
					<div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between' }}>
						<Text style={{ color: '#94a3b8', fontSize: 11 }}>{searching ? 'Searching...' : `${searchResults.length} result(s)`}</Text>
						<Button type="link" size="small" style={{ padding: 0, fontSize: 11 }} onClick={() => { setSearchInput(''); setSearchTerm(''); }}>Clear</Button>
					</div>
				)}
				{searchError && <Text style={{ color: '#f87171', fontSize: 11 }}>{searchError}</Text>}
			</div>
			<div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
				{searchTerm.length >= 2 ? (
					searchResults.length === 0 && !searching ? (
						<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span style={{ color: '#94a3b8' }}>No matches</span>} />
					) : searchResults.map(result => (
						<button
							key={result.pageNumber}
							type="button"
							onClick={() => goToPage(result.pageNumber)}
							style={{
								width: '100%', textAlign: 'left', border: '1px solid #1f2937', borderRadius: 8,
								background: page === result.pageNumber ? '#1d4ed8' : '#0b1220', color: '#e2e8f0',
								padding: 8, marginBottom: 6, cursor: 'pointer'
							}}
						>
							<div style={{ fontSize: 11, color: '#93c5fd', marginBottom: 2 }}>Page {result.pageNumber}</div>
							<div style={{ fontSize: 11, color: '#cbd5e1', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
								{highlightParts(result.excerpt, searchTerm).map((part, index) => part.match
									? <mark key={index} style={{ background: '#fbbf24', color: '#111827' }}>{part.text}</mark>
									: <React.Fragment key={index}>{part.text}</React.Fragment>)}
							</div>
						</button>
					))
				) : Array.from({ length: numPages }, (_, index) => index + 1).map(number => (
					<LazyPageThumbnail
						key={number}
						apiBase={apiBase}
						id={id}
						pageNumber={number}
						active={page === number}
						onSelect={() => goToPage(number)}
					/>
				))}
			</div>
		</div>
	);

	if (metaLoading) {
		return <div style={{ position: 'fixed', inset: 0, background: '#0b1220', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Spin size="large" /></div>;
	}

	if (error || !meta || !numPages) {
		return (
			<div style={{ position: 'fixed', inset: 0, background: '#0b1220', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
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
						<Space>
							<Button onClick={() => setReloadKey(value => value + 1)}>Retry</Button>
							<Button onClick={() => navigate(backPath)}>Back</Button>
						</Space>
					)}
				/>
			</div>
		);
	}

	return (
		<div
			ref={viewerRef}
			className="protected-document-viewer"
			onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}
		>
			<div style={{ minHeight: 56, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#111827', borderBottom: '1px solid #1f2937', flexWrap: 'wrap' }}>
				<Tooltip title="Back"><Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(backPath)} style={{ color: '#e2e8f0' }} aria-label="Back" /></Tooltip>
				{isMobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setMobileNavOpen(true)} style={{ color: '#e2e8f0' }} aria-label="Open page navigator" />}
				<div style={{ flex: 1, minWidth: 150 }}>
					<Text style={{ color: '#f8fafc', fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entity?.title}</Text>
					<Text style={{ color: '#94a3b8', fontSize: 11 }}>
						{levelLabel(entity?.level || entity?.course?.level)} · {entity?.volume?.name}{entity?.module?.name ? ` · ${entity.module.name}` : ''}
						{isAdmin && <Tag color="gold" style={{ marginLeft: 8 }}>Admin preview</Tag>}
						{statusValue === 'DRAFT' && <Tag style={{ marginLeft: 4 }}>Draft</Tag>}
						{processingInfo && processingInfo.status !== 'READY' && (
							<Tag color={processingInfo.tone === 'error' ? 'error' : 'processing'} style={{ marginLeft: 4 }}>{processingInfo.label}</Tag>
						)}
					</Text>
				</div>
				<Text style={{ color: '#94a3b8', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{page} / {numPages}</Text>
				<Tooltip title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}><Button type="text" icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={toggleFullscreen} style={{ color: '#e2e8f0' }} aria-label="Toggle fullscreen" /></Tooltip>
				{isAdmin && meta?.canDownload && (
					<Tooltip title="Download original PDF">
						<Button type="text" loading={downloading} icon={<DownloadOutlined />} onClick={downloadOriginalForAdmin} style={{ color: '#e2e8f0' }} aria-label="Download original PDF" />
					</Tooltip>
				)}
			</div>

			<div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
				{!isMobile && !sidebarCollapsed && <div style={{ width: 180, flexShrink: 0, borderRight: '1px solid #1f2937' }}>{navigator}</div>}
				{!isMobile && (
					<div style={{ width: 24, flexShrink: 0, background: '#111827', borderRight: '1px solid #1f2937', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
						<Tooltip title={sidebarCollapsed ? 'Show pages' : 'Hide pages'} placement="right">
							<Button type="text" size="small" aria-label="Toggle page navigator" onClick={() => setSidebarCollapsed(v => !v)} icon={sidebarCollapsed ? <RightOutlined /> : <LeftOutlined />} style={{ color: '#94a3b8' }} />
						</Tooltip>
					</div>
				)}
				<div
					ref={mainRef}
					data-viewer-content-stage="true"
					onTouchStart={handleTouchStart}
					onTouchEnd={handleTouchEnd}
					className="protected-document-stage"
				>
					{pageImage && (
						<div
							className="protected-document-page"
							style={{ width: displayWidth ? `${displayWidth}px` : 'min(100%, 900px)', maxWidth: fitMode === 'width' && displayWidth ? 'none' : '100%' }}
							onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}
						>
							<img
								src={pageImage}
								alt={`${entity?.title || 'Document'} page ${page}`}
								draggable={false}
								onLoad={event => {
									const img = event.currentTarget;
									if (img.naturalWidth && img.naturalHeight) {
										setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
									}
								}}
							/>
							<DocumentWatermark watermark={watermark} />
						</div>
					)}
					{pageLoading && <div className="protected-document-overlay"><ContentStageLoader label={`Loading page ${page} of ${numPages}...`} /></div>}
					{pageErrorInfo && (
						<div className="protected-document-overlay">
							<ContentStageError
								message={isAdmin && pageErrorInfo.code ? `${pageErrorInfo.message} (Reference: ${pageErrorInfo.code})` : pageErrorInfo.message}
								onRetry={() => setPageRenderKey(key => key + 1)}
								onBack={() => navigate(backPath)}
								backLabel="Back"
							/>
						</div>
					)}
				</div>
			</div>

			<div style={{ minHeight: 56, padding: '8px 12px', background: '#111827', borderTop: '1px solid #1f2937', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
				<Tooltip title="Previous page"><Button type="text" icon={<LeftOutlined />} onClick={() => goToPage(page - 1)} disabled={page <= 1} style={{ color: '#e2e8f0' }} aria-label="Previous page" /></Tooltip>
				<Tooltip title="Next page"><Button type="text" icon={<RightOutlined />} onClick={() => goToPage(page + 1)} disabled={page >= numPages} style={{ color: '#e2e8f0' }} aria-label="Next page" /></Tooltip>
				<Input type="number" min={1} max={numPages} value={page} onChange={event => { const value = parseInt(event.target.value, 10); if (Number.isFinite(value)) goToPage(value); }} style={{ width: 64, textAlign: 'center', background: '#0b1220', borderColor: '#334155', color: '#e2e8f0' }} aria-label="Page number" />
				<Text style={{ color: '#94a3b8', fontSize: 12 }}>/ {numPages}</Text>
				<Tooltip title="Zoom out"><Button type="text" icon={<ZoomOutOutlined />} onClick={() => setZoom(v => clamp(Number((v - 0.15).toFixed(2)), 0.5, 3))} style={{ color: '#e2e8f0' }} aria-label="Zoom out" /></Tooltip>
				<Text style={{ color: '#94a3b8', fontSize: 12, minWidth: 42, textAlign: 'center' }}>{Math.round(zoom * 100)}%</Text>
				<Tooltip title="Zoom in"><Button type="text" icon={<ZoomInOutlined />} onClick={() => setZoom(v => clamp(Number((v + 0.15).toFixed(2)), 0.5, 3))} style={{ color: '#e2e8f0' }} aria-label="Zoom in" /></Tooltip>
				<Button type="text" onClick={() => { setZoom(1); setFitMode('width'); }} style={{ color: '#e2e8f0' }}>Fit width</Button>
				<Button type="text" onClick={() => { setZoom(1); setFitMode('page'); }} style={{ color: '#e2e8f0' }}>Fit page</Button>
				<Tooltip title="Fullscreen"><Button type="text" icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={toggleFullscreen} style={{ color: '#e2e8f0' }} aria-label="Toggle fullscreen" /></Tooltip>
				{isMobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setMobileNavOpen(true)} style={{ color: '#e2e8f0' }}>Pages</Button>}
			</div>

			{isMobile && (
				<Drawer placement="left" open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} width={Math.min(300, window.innerWidth * 0.86)} styles={{ body: { padding: 0, background: '#111827' }, header: { display: 'none' } }}>
					<div style={{ height: '100%' }}>{navigator}</div>
				</Drawer>
			)}
		</div>
	);
}
