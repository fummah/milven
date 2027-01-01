import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
import { DocumentWatermark } from '../../components/viewers/DocumentWatermark.jsx';
import { useProtectedImageUrl } from '../../components/viewers/ProtectedImage.jsx';
import SmartReaderMappingModal from '../../components/viewers/SmartReaderMappingModal.jsx';
import {
  appendFromToUrl,
  buildOriginPath,
  clamp,
  isSafeHttpsUrl,
  prefsKey,
  readStoredJson,
  resolveSectionTarget,
  safeInternalPath,
  sectionForPage,
  writeStoredJson
} from '../../components/viewers/smartReaderUtils.js';
import '../../components/viewers/document-viewer.css';

const { useBreakpoint } = Grid;

function LazyThumbnail({ presentationId, slide, active, onSelect }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(Boolean(active));

  useEffect(() => {
    if (active) setVisible(true);
  }, [active]);

  useEffect(() => {
    if (visible || !ref.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: null, rootMargin: '360px 0px', threshold: 0.01 }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);

  const src = `/api/slides/presentations/${encodeURIComponent(presentationId)}/slides/${slide.slideNumber}/thumbnail`;
  const { url } = useProtectedImageUrl(src, { enabled: visible && Boolean(src) });

  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      className={`sr-thumb${active ? ' is-active' : ''}`}
      aria-label={`Slide ${slide.slideNumber}`}
      aria-current={active ? 'page' : undefined}
    >
      <div className="sr-thumb-frame" style={{ aspectRatio: '16 / 9', minHeight: 0 }}>
        {url ? <img src={url} alt="" draggable={false} decoding="async" /> : <ImageIcon size={20} aria-hidden="true" />}
        <span className="sr-thumb-number">{slide.slideNumber}</span>
      </div>
    </button>
  );
}

function OutlineTree({ nodes, depth = 0, activeId, onSelect }) {
  if (!Array.isArray(nodes) || !nodes.length) return null;
  return (
    <ul className="sr-outline-list" style={{ paddingLeft: depth ? 8 : 0 }}>
      {nodes.map(node => (
        <li key={node.id || `${depth}-${node.title}`}>
          <button
            type="button"
            className={`sr-outline-item${activeId && activeId === node.id ? ' is-active' : ''}`}
            onClick={() => onSelect(node)}
            disabled={!node.pageNumber && !node.page}
          >
            <span className="sr-outline-title">{node.title}</span>
            {(node.pageNumber || node.page) ? <span className="sr-outline-page">{node.pageNumber || node.page}</span> : null}
          </button>
          <OutlineTree nodes={node.children || []} depth={depth + 1} activeId={activeId} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

function imageErrorInfo(error) {
  const status = Number(error?.response?.status);
  if (status === 423) return error?.response?.data?.error || 'Learning materials are unavailable during an active secure examination.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return error?.response?.data?.error || 'You do not have permission to view this slide.';
  if (status === 404) return error?.response?.data?.error || 'This slide preview is no longer available.';
  if (status === 503) return 'Protected slide rendering is temporarily unavailable.';
  if (Number.isFinite(status) && status > 0) return error?.response?.data?.error || 'This slide could not be loaded. Please retry.';
  if (error instanceof TypeError) return 'The slide service could not be reached. Please check your connection and retry.';
  return 'This slide could not be loaded. Please retry.';
}

export default function SlideViewerPage() {
  const { presentationId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const searchParamsRef = useRef(searchParams);
  searchParamsRef.current = searchParams;
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;
  const initialSlideParamRef = useRef(searchParams.get('slide'));

  const [presentation, setPresentation] = useState(null);
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadReloadKey, setLoadReloadKey] = useState(0);
  const [currentSlide, setCurrentSlide] = useState(1);
  const [slideInput, setSlideInput] = useState('1');
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState('width');
  const [imageReloadKey, setImageReloadKey] = useState(0);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [leftWidth, setLeftWidth] = useState(300);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileRelatedOpen, setMobileRelatedOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState(() => {
    const initialQuery = (searchParams.get('q') || '').trim();
    if (initialQuery.length >= 2) return 'results';
    if (searchParams.get('section')) return 'contents';
    return 'slides';
  });

  const [navigation, setNavigation] = useState(null);
  const [navigationLoading, setNavigationLoading] = useState(true);
  const [navigationError, setNavigationError] = useState('');
  const [navigationReloadKey, setNavigationReloadKey] = useState(0);
  const [navigationActionBusy, setNavigationActionBusy] = useState('');
  const [mappingModalOpen, setMappingModalOpen] = useState(false);

  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
  const [searchTerm, setSearchTerm] = useState(() => (searchParams.get('q') || '').trim());
  const [searchReloadKey, setSearchReloadKey] = useState(0);
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [activeResultIndex, setActiveResultIndex] = useState(-1);

  const [related, setRelated] = useState([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState('');
  const [relatedReloadKey, setRelatedReloadKey] = useState(0);

  const [linksState, setLinksState] = useState({});
  const [linksErrors, setLinksErrors] = useState({});
  const [historyState, setHistoryState] = useState({ stack: [{ slide: 1 }], index: 0 });
  const [containerSize, setContainerSize] = useState({ width: 900, height: 700 });

  const viewerRef = useRef(null);
  const stageRef = useRef(null);
  const linksCacheRef = useRef(new Map());
  const loadingLinksRef = useRef(new Set());
  const currentSlideRef = useRef(1);
  const historyRef = useRef(historyState);
  const lastViewedSlideRef = useRef(null);
  const dragStateRef = useRef(null);
  const touchStartRef = useRef(null);
  const mountedRef = useRef(true);
  const prefKey = useMemo(() => prefsKey('/api/slides', presentationId), [presentationId]);
  historyRef.current = historyState;
  currentSlideRef.current = currentSlide;

  const user = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch { return null; }
  }, []);
  const isAdmin = user?.role === 'ADMIN';
  const backPath = isAdmin ? '/admin/slides' : '/student/slides';
  const fromParam = safeInternalPath(searchParams.get('from'), '');
  const backTarget = fromParam || backPath;
  const originForRelated = fromParam || buildOriginPath(location);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Restore and persist per-presentation viewer preferences.
  useEffect(() => {
    const prefs = readStoredJson(prefKey, {});
    setZoom(clamp(Number(prefs.zoom) || 1, 0.5, 3));
    setFitMode(prefs.fitMode === 'page' ? 'page' : 'width');
    setSidebarCollapsed(Boolean(prefs.sidebarCollapsed));
    setRightCollapsed(Boolean(prefs.rightCollapsed));
    setLeftWidth(clamp(Number(prefs.leftWidth) || 300, 240, 400));
  }, [prefKey]);

  useEffect(() => {
    writeStoredJson(prefKey, { zoom, fitMode, sidebarCollapsed, rightCollapsed, leftWidth });
  }, [prefKey, zoom, fitMode, sidebarCollapsed, rightCollapsed, leftWidth]);

  // Primary slide access/display request. Optional navigation metadata is loaded separately.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api.get(`/api/slides/presentations/${encodeURIComponent(presentationId)}`)
      .then(res => {
        if (cancelled) return;
        const data = res.data?.presentation;
        const list = Array.isArray(data?.slides) ? data.slides : [];
        setPresentation(data || null);
        setSlides(list);
        const requestedParam = initialSlideParamRef.current;
        const requested = parseInt(requestedParam, 10);
        let target = 1;
        if (list.length && Number.isFinite(requested)) {
          target = clamp(requested, 1, list.length);
        } else if (list.length) {
          const saved = readStoredJson(`milven.slides.position.${presentationId}`, {});
          const savedSlide = parseInt(saved.slide, 10);
          if (Number.isFinite(savedSlide) && savedSlide >= 1 && savedSlide <= list.length) target = savedSlide;
        }
        setCurrentSlide(target);
        setSlideInput(String(target));
        currentSlideRef.current = target;
        setHistoryState({ stack: [{ slide: target }], index: 0 });
        setSearchParamsRef.current(prev => {
          const params = new URLSearchParams(prev);
          params.set('slide', String(target));
          return params;
        }, { replace: true });
        if (data?.title) document.title = `${data.title} — Milven Slides`;
      })
      .catch(err => {
        if (cancelled) return;
        setError(err?.response?.data?.error || 'Could not open this presentation.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [presentationId, loadReloadKey]);

  // Optional navigation metadata. Failure never blocks the rendered slide preview.
  useEffect(() => {
    if (!presentationId) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    setNavigationLoading(true);
    setNavigationError('');
    api.get(`/api/slides/presentations/${encodeURIComponent(presentationId)}/navigation`, { signal: controller.signal })
      .then(res => {
        if (cancelled) return;
        setNavigation(res.data?.navigation || null);
      })
      .catch(err => {
        if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        setNavigation(null);
        setNavigationError(err?.response?.data?.error || 'Contents metadata is temporarily unavailable.');
      })
      .finally(() => {
        if (!cancelled) setNavigationLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [presentationId, navigationReloadKey]);

  // Apply an initial deep-link section once navigation metadata arrives.
  useEffect(() => {
    if (!navigation || !presentationId) return;
    if (initialSlideParamRef.current != null) return;
    const wantedSection = searchParamsRef.current.get('section');
    if (!wantedSection) return;
    const target = resolveSectionTarget(navigation, wantedSection);
    if (!target?.page) return;
    const count = slides.length || Number(presentation?.slideCount) || 0;
    if (!count) return;
    const page = clamp(Number(target.page), 1, count);
    if (page !== currentSlideRef.current) {
      lastViewedSlideRef.current = currentSlideRef.current;
      setCurrentSlide(page);
      setSlideInput(String(page));
      currentSlideRef.current = page;
      setHistoryState({ stack: [{ slide: page, section: wantedSection }], index: 0 });
      writeStoredJson(`milven.slides.position.${presentationId}`, { slide: page });
      setSearchParamsRef.current(prev => {
        const params = new URLSearchParams(prev);
        params.set('slide', String(page));
        params.set('section', wantedSection);
        return params;
      }, { replace: true });
    }
  }, [navigation, presentationId, slides.length, presentation?.slideCount]);

  // Measure the real stage content box so Fit Width / Fit Page never overflow horizontally.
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
  }, [loading, presentation]);

  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    const onMouseMove = event => {
      const drag = dragStateRef.current;
      if (!drag) return;
      setLeftWidth(clamp(drag.width + (event.clientX - drag.startX), 240, 400));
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

  const pushHistory = useCallback((nextSlide, section) => {
    setHistoryState(prev => {
      const stack = prev.stack.slice(0, prev.index + 1);
      const last = stack[stack.length - 1];
      if (last && last.slide === nextSlide && (last.section || null) === (section || null)) return prev;
      stack.push({ slide: nextSlide, section: section || null });
      if (stack.length > 80) stack.shift();
      return { stack, index: stack.length - 1 };
    });
  }, []);

  const navigateToSlide = useCallback((next, options = {}) => {
    if (!slides.length) return;
    const { section = null, push = true, preserveMatch = false, updateUrl = true, closeMobile = true } = options;
    const target = clamp(Number(next) || 1, 1, slides.length);
    const previous = currentSlideRef.current;
    if (previous !== target) lastViewedSlideRef.current = previous;
    if (!preserveMatch) setActiveResultIndex(-1);
    setCurrentSlide(target);
    setSlideInput(String(target));
    currentSlideRef.current = target;
    if (closeMobile) {
      setMobileNavOpen(false);
      setMobileRelatedOpen(false);
    }
    if (push) pushHistory(target, section);
    writeStoredJson(`milven.slides.position.${presentationId}`, { slide: target });
    if (updateUrl) {
      setSearchParamsRef.current(prev => {
        const params = new URLSearchParams(prev);
        params.set('slide', String(target));
        if (section) params.set('section', section);
        else params.delete('section');
        return params;
      }, { replace: true });
    }
  }, [presentationId, pushHistory, slides.length]);

  const goToHistory = useCallback(direction => {
    const current = historyRef.current;
    const nextIndex = current.index + direction;
    if (nextIndex < 0 || nextIndex >= current.stack.length) return;
    const entry = current.stack[nextIndex];
    setHistoryState(prev => ({ ...prev, index: nextIndex }));
    navigateToSlide(entry.slide, { section: entry.section, push: false });
  }, [navigateToSlide]);

  const previousSlide = useCallback(() => navigateToSlide(currentSlideRef.current - 1), [navigateToSlide]);
  const nextSlide = useCallback(() => navigateToSlide(currentSlideRef.current + 1), [navigateToSlide]);

  useEffect(() => {
    const onKeyDown = event => {
      const tag = String(event.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); nextSlide(); }
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); previousSlide(); }
      else if (event.key === 'Home') { event.preventDefault(); navigateToSlide(1); }
      else if (event.key === 'End') { event.preventDefault(); navigateToSlide(slides.length); }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(value => clamp(Number((value + 0.15).toFixed(2)), 0.5, 3)); }
      else if (event.key === '-') { event.preventDefault(); setZoom(value => clamp(Number((value - 0.15).toFixed(2)), 0.5, 3)); }
      else if (event.key === '0') { event.preventDefault(); setFitMode('page'); setZoom(1); }
      else if (event.key.toLowerCase() === 'f') { event.preventDefault(); toggleFullscreen(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nextSlide, previousSlide, navigateToSlide, slides.length, toggleFullscreen]);

  const commitSlideInput = () => {
    const parsed = parseInt(slideInput, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= slides.length) {
      if (parsed !== currentSlide) navigateToSlide(parsed);
      else setSlideInput(String(currentSlide));
    } else {
      setSlideInput(String(currentSlide));
    }
  };

  const handleStageTouchStart = event => {
    if (event.touches.length !== 1) { touchStartRef.current = null; return; }
    touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const handleStageTouchEnd = event => {
    if (!touchStartRef.current || event.changedTouches.length !== 1) return;
    if (fitMode !== 'width' || zoom !== 1) return;
    const dx = event.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = event.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) nextSlide();
    else previousSlide();
  };

  // Debounced, cancellable within-presentation search with exact word-box highlights.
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
    api.get(`/api/slides/presentations/${encodeURIComponent(presentationId)}/search`, { params: { q: term }, signal: controller.signal })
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
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [presentationId, searchTerm, searchReloadKey]);

  const loadSlideLinks = useCallback((slideNumber, { prefetch = false } = {}) => {
    if (!presentationId || !Number.isInteger(slideNumber) || slideNumber < 1) return;
    if (linksCacheRef.current.has(slideNumber) || loadingLinksRef.current.has(slideNumber)) return;
    loadingLinksRef.current.add(slideNumber);
    api.get(`/api/slides/presentations/${encodeURIComponent(presentationId)}/navigation/slides/${slideNumber}`)
      .then(res => {
        if (!mountedRef.current) return;
        const links = Array.isArray(res.data?.slide?.links) ? res.data.slide.links : [];
        linksCacheRef.current.set(slideNumber, links);
        setLinksState(prev => ({ ...prev, [slideNumber]: links }));
        setLinksErrors(prev => {
          if (!prev[slideNumber]) return prev;
          const next = { ...prev };
          delete next[slideNumber];
          return next;
        });
        if (!prefetch) {
          const total = slides.length;
          if (slideNumber < total) loadSlideLinks(slideNumber + 1, { prefetch: true });
          if (slideNumber > 1) loadSlideLinks(slideNumber - 1, { prefetch: true });
        }
      })
      .catch(err => {
        if (!mountedRef.current) return;
        if (!prefetch) {
          setLinksErrors(prev => ({
            ...prev,
            [slideNumber]: err?.response?.data?.error || 'Slide link metadata could not be loaded.'
          }));
        }
      })
      .finally(() => {
        loadingLinksRef.current.delete(slideNumber);
      });
  }, [presentationId, slides.length]);

  useEffect(() => {
    setImageLoaded(false);
    loadSlideLinks(currentSlide);
  }, [currentSlide, loadSlideLinks]);

  const retrySlideLinks = () => {
    linksCacheRef.current.delete(currentSlide);
    setLinksErrors(prev => {
      if (!prev[currentSlide]) return prev;
      const next = { ...prev };
      delete next[currentSlide];
      return next;
    });
    loadSlideLinks(currentSlide);
  };

  const sectionParam = searchParams.get('section') || '';
  const sectionTarget = useMemo(() => resolveSectionTarget(navigation, sectionParam), [navigation, sectionParam]);
  const activeContentTarget = sectionTarget;
  const activeContentId = activeContentTarget?.id || null;
  const activeSectionForSlide = sectionForPage(navigation, currentSlide);
  const activeSectionTitle = activeContentTarget?.title || activeSectionForSlide?.title || '';

  // Related learning for the current slide and academic section.
  useEffect(() => {
    if (!presentation || !presentationId) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setRelatedLoading(true);
      setRelatedError('');
      api.get(`/api/slides/presentations/${encodeURIComponent(presentationId)}/related`, {
        params: { slide: currentSlide, ...(activeSectionTitle ? { section: activeSectionTitle } : {}) },
        signal: controller.signal
      })
        .then(res => {
          if (!cancelled) setRelated(Array.isArray(res.data?.related) ? res.data.related : []);
        })
        .catch(err => {
          if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
          setRelated([]);
          setRelatedError(err?.response?.data?.error || 'Related learning is unavailable.');
        })
        .finally(() => {
          if (!cancelled) setRelatedLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [presentation, presentationId, currentSlide, activeSectionTitle, relatedReloadKey]);

  const selectSearchResult = useCallback(index => {
    const result = searchResults[index];
    if (!result) return;
    setActiveResultIndex(index);
    navigateToSlide(result.slideNumber, { preserveMatch: true });
  }, [navigateToSlide, searchResults]);

  const stepMatch = useCallback(direction => {
    if (!searchResults.length) return;
    const nextIndex = activeResultIndex < 0
      ? (direction > 0 ? 0 : searchResults.length - 1)
      : (activeResultIndex + direction + searchResults.length) % searchResults.length;
    selectSearchResult(nextIndex);
  }, [activeResultIndex, searchResults, selectSearchResult]);

  const selectContent = useCallback(item => {
    const targetSlide = Number(item?.pageNumber || item?.page);
    if (!targetSlide) return;
    navigateToSlide(targetSlide, { section: item.id || null });
    setSidebarTab('contents');
  }, [navigateToSlide]);

  const handleSlideLinkClick = useCallback(link => {
    if (!link) return;
    if (link.destinationType === 'external') {
      if (!isSafeHttpsUrl(link.url)) {
        message.warning('This link uses an unsupported or unsafe protocol and was blocked.');
        return;
      }
      Modal.confirm({
        title: 'Open external link?',
        icon: <ExternalLink size={18} aria-hidden="true" />,
        content: (
          <div>
            <div>This link leaves Milven Slides and opens an external HTTPS website:</div>
            <div style={{ marginTop: 8, wordBreak: 'break-all', color: '#334155' }}>{link.url}</div>
          </div>
        ),
        okText: 'Open external link',
        cancelText: 'Cancel',
        onOk: () => window.open(link.url, '_blank', 'noopener,noreferrer')
      });
      return;
    }
    const destination = Number(link.destinationSlide);
    if (Number.isInteger(destination) && destination >= 1 && destination <= slides.length) {
      navigateToSlide(destination);
      return;
    }
    if (link.destinationType === 'first-slide') navigateToSlide(1);
    else if (link.destinationType === 'last-slide') navigateToSlide(slides.length);
    else if (link.destinationType === 'next-slide') nextSlide();
    else if (link.destinationType === 'previous-slide') previousSlide();
    else if (link.destinationType === 'last-viewed') navigateToSlide(lastViewedSlideRef.current || 1);
    else message.info('This PowerPoint action is not supported in the web viewer.');
  }, [navigateToSlide, nextSlide, previousSlide, slides.length]);

  const refreshNavigation = useCallback(() => {
    setNavigationReloadKey(value => value + 1);
  }, []);

  const runAdminAction = async (action, endpoint, fallbackMessage) => {
    if (navigationActionBusy) return;
    setNavigationActionBusy(action);
    try {
      const res = await api.post(`/api/slides/admin/presentations/${encodeURIComponent(presentationId)}/${endpoint}`);
      message.success(res.data?.message || fallbackMessage);
      refreshNavigation();
    } catch (err) {
      message.error(err?.response?.data?.error || `Could not complete ${action}.`);
    } finally {
      setNavigationActionBusy('');
    }
  };

  const downloadOriginal = async () => {
    try {
      const response = await api.get(`/api/slides/admin/presentations/${encodeURIComponent(presentationId)}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = presentation?.originalFilename || 'presentation.pptx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      message.error('Could not download the original PowerPoint.');
    }
  };

  const activeSlide = slides[currentSlide - 1];
  const protectedPreviewUrl = presentationId && activeSlide
    ? `/api/slides/presentations/${encodeURIComponent(presentationId)}/slides/${activeSlide.slideNumber}/preview`
    : null;

  const geometry = useMemo(() => {
    const row = (navigation?.slides || navigation?.pages || []).find(item => Number(item.slideNumber || item.pageNumber) === Number(currentSlide));
    if (row?.width > 0 && row?.height > 0) return { width: Number(row.width), height: Number(row.height) };
    if (presentation?.previewWidth > 0 && presentation?.previewHeight > 0) {
      return { width: Number(presentation.previewWidth), height: Number(presentation.previewHeight) };
    }
    return { width: 16, height: 9 };
  }, [navigation, presentation, currentSlide]);
  const slideAspect = geometry.width > 0 && geometry.height > 0 ? geometry.width / geometry.height : 16 / 9;
  const availableWidth = Math.max(180, Math.floor(containerSize.width - 2));
  const availableHeight = Math.max(180, Math.floor(containerSize.height - 2));
  const fitBaseWidth = fitMode === 'width' ? availableWidth : Math.min(availableWidth, availableHeight * slideAspect);
  const slideDisplayWidth = Math.max(160, Math.round(fitBaseWidth * zoom));

  const dpr = typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1;
  const storedPreviewWidth = Number(presentation?.previewWidth) || 1920;
  const desiredRenderWidth = clamp(
    Math.round(Math.max(1920, slideDisplayWidth * dpr * 1.25) / 100) * 100,
    480,
    3200
  );
  const needsDynamicPreview = Boolean(protectedPreviewUrl && desiredRenderWidth > storedPreviewWidth + 120);
  const [stableRenderWidth, setStableRenderWidth] = useState(desiredRenderWidth);
  useEffect(() => {
    if (stableRenderWidth === desiredRenderWidth) return undefined;
    const timer = setTimeout(() => setStableRenderWidth(desiredRenderWidth), 320);
    return () => clearTimeout(timer);
  }, [desiredRenderWidth, stableRenderWidth]);
  const dynamicPreviewUrl = needsDynamicPreview ? `${protectedPreviewUrl}?width=${stableRenderWidth}` : null;
  const storedPreviewImage = useProtectedImageUrl(protectedPreviewUrl, {
    enabled: Boolean(protectedPreviewUrl),
    reloadKey: imageReloadKey,
    priority: true,
    keepPrevious: true
  });
  const dynamicPreviewImage = useProtectedImageUrl(dynamicPreviewUrl, {
    enabled: Boolean(dynamicPreviewUrl),
    reloadKey: imageReloadKey,
    priority: true,
    keepPrevious: true
  });
  const slideImageUrl = dynamicPreviewImage.url || storedPreviewImage.url;
  const imageLoading = !slideImageUrl && (storedPreviewImage.loading || dynamicPreviewImage.loading);
  const imageLoadError = !slideImageUrl ? (storedPreviewImage.error || dynamicPreviewImage.error) : null;
  const imageError = imageLoadError ? imageErrorInfo(imageLoadError) : '';
  const retryCurrentSlide = () => setImageReloadKey(key => key + 1);

  const activeResult = activeResultIndex >= 0 ? searchResults[activeResultIndex] : null;
  const highlightsForSlide = activeResult && Number(activeResult.slideNumber) === Number(currentSlide) && Array.isArray(activeResult.rects)
    ? activeResult.rects
    : null;
  const slideLinks = linksState[currentSlide] || [];
  const slideLinksError = linksErrors[currentSlide] || '';
  const processingInfo = presentation ? getResourceProcessingInfo({ ...presentation, type: 'PRESENTATION', kind: 'slides' }) : null;

  const searchPanel = (
    <div className="sr-search-box">
      <Input
        allowClear
        value={searchInput}
        onChange={event => setSearchInput(event.target.value)}
        onPressEnter={() => { if (searchInput.trim().length >= 2) setSearchTerm(searchInput.trim()); }}
        prefix={<Search size={15} aria-hidden="true" />}
        placeholder="Search in this presentation"
        aria-label="Search in this presentation"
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
      <div className="sr-tabs" role="tablist" aria-label="Presentation navigator">
        <button type="button" role="tab" aria-selected={sidebarTab === 'slides'} className={sidebarTab === 'slides' ? 'is-active' : ''} onClick={() => setSidebarTab('slides')}>
          <ImageIcon size={14} aria-hidden="true" /> Slides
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
                <Button size="small" loading={navigationActionBusy === 'rebuild'} disabled={Boolean(navigationActionBusy)} onClick={() => runAdminAction('rebuild navigation', 'rebuild-navigation', 'Slide navigation rebuilt.')}>Rebuild navigation</Button>
                <Button size="small" loading={navigationActionBusy === 'extract'} disabled={Boolean(navigationActionBusy)} onClick={() => runAdminAction('extracting hyperlinks', 'extract-hyperlinks', 'Hyperlinks extracted.')}>Extract hyperlinks</Button>
                <Button size="small" loading={navigationActionBusy === 'auto-map'} disabled={Boolean(navigationActionBusy)} onClick={() => runAdminAction('auto-mapping learning content', 'auto-map', 'Learning content mapped.')}>Auto-map content</Button>
                <Button size="small" loading={navigationActionBusy === 'reindex'} disabled={Boolean(navigationActionBusy)} onClick={() => runAdminAction('re-indexing presentation', 'reindex', 'Presentation re-indexed.')}>Re-index presentation</Button>
              </div>
            )}
            {navigationError && (
              <div className="sr-inline-error" role="alert">
                {navigationError}{' '}
                <button type="button" className="sr-clear-search" onClick={() => setNavigationReloadKey(value => value + 1)}>Retry</button>
              </div>
            )}
            {navigationLoading && !navigation?.contents?.length ? (
              <div className="sr-results-loading"><Spin size="small" /> Loading contents...</div>
            ) : (navigation?.contents || []).length > 0 ? (
              <OutlineTree nodes={navigation.contents} activeId={activeContentId} onSelect={selectContent} />
            ) : (
              <div className="sr-helper-note">
                No slide contents are available yet. Slide thumbnails and presentation search remain available.
              </div>
            )}
            {!navigationLoading && !navigation && !navigationError && (
              <div className="sr-helper-note">Contents metadata has not been extracted for this presentation yet.</div>
            )}
          </div>
        )}

        {sidebarTab === 'slides' && (
          <div className="sr-thumbs-grid slide-thumbs-grid">
            {slides.map(slide => (
              <LazyThumbnail
                key={slide.slideNumber}
                presentationId={presentationId}
                slide={slide}
                active={currentSlide === slide.slideNumber}
                onSelect={() => navigateToSlide(slide.slideNumber)}
              />
            ))}
          </div>
        )}

        {sidebarTab === 'results' && (
          <div className="sr-results-panel">
            {searchTerm.length < 2 ? (
              <div className="sr-helper-note">Type at least 2 characters to search the text of this presentation.</div>
            ) : searchError ? (
              <div className="sr-inline-error" role="alert">
                {searchError}{' '}
                <button type="button" className="sr-clear-search" onClick={() => setSearchReloadKey(value => value + 1)}>Retry</button>
              </div>
            ) : searching && !searchResults.length ? (
              <div className="sr-results-loading"><Spin size="small" /> Searching...</div>
            ) : searchResults.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span style={{ color: '#94a3b8' }}>No matches for "{searchTerm}".</span>} />
            ) : (
              searchResults.map((result, index) => (
                <button
                  key={result.id || `${result.slideNumber}-${index}`}
                  type="button"
                  onClick={() => selectSearchResult(index)}
                  className={`sr-result-item${activeResultIndex === index ? ' is-active' : ''}`}
                >
                  <div className="sr-result-meta">
                    <span>Slide {result.slideNumber}</span>
                    {Number(result.occurrencesOnPage) > 1 ? <span>Match {Number(result.occurrence || 0) + 1} of {result.occurrencesOnPage}</span> : null}
                  </div>
                  {result.title && <div style={{ color: '#e2e8f0', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>{result.title}</div>}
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
          <div className="sr-inline-error" role="alert">
            {relatedError}{' '}
            <button type="button" className="sr-clear-search" onClick={() => setRelatedReloadKey(value => value + 1)}>Retry</button>
          </div>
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

  if (loading) {
    return (
      <div className="sr-center-state" style={{ zIndex: 'var(--z-viewer)' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (error || !presentation) {
    return (
      <div className="sr-center-state sr-error-state" style={{ zIndex: 'var(--z-viewer)' }}>
        <Alert
          type="error"
          showIcon
          message="Presentation unavailable"
          description={error || 'Could not open this presentation.'}
          action={(
            <div className="sr-error-actions">
              <Button onClick={() => setLoadReloadKey(value => value + 1)}>Retry</Button>
              <Button onClick={() => navigate(backTarget)}>Back to Slides</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const subtitle = [
    levelLabel(presentation.course?.level),
    presentation.volume?.name,
    presentation.module?.name
  ].filter(Boolean).join(' · ');

  return (
    <div
      ref={viewerRef}
      className="protected-document-viewer sr-viewer"
      style={{ zIndex: 'var(--z-viewer)' }}
      onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}
    >
      <header className="sr-header">
        <Tooltip title={fromParam ? 'Back to previous page' : 'Back to slides library'}>
          <button type="button" className="sr-header-btn" onClick={() => navigate(backTarget)} aria-label="Back">
            <ArrowLeft size={18} aria-hidden="true" />
            <span className="sr-header-btn-label">Back</span>
          </button>
        </Tooltip>
        {isMobile && (
          <button type="button" className="sr-header-btn sr-header-icon" onClick={() => setMobileNavOpen(true)} aria-label="Open slide navigator">
            <List size={18} aria-hidden="true" />
          </button>
        )}
        <div className="sr-header-title">
          <div className="sr-title-line">{presentation.title}</div>
          <div className="sr-subtitle-line">
            {subtitle ? <span>{subtitle}</span> : null}
            {isAdmin
              ? <Tag color="gold" style={{ marginLeft: 8, marginInlineEnd: 0 }}>Admin Preview</Tag>
              : <span className="sr-viewonly-badge"><ShieldCheck size={12} aria-hidden="true" /> View Only</span>}
            {presentation.status === 'DRAFT' && <Tag style={{ marginLeft: 6 }}>Draft</Tag>}
            {processingInfo && processingInfo.status !== 'READY' && (
              <Tag color={processingInfo.tone === 'error' ? 'error' : 'processing'} style={{ marginLeft: 6 }}>{processingInfo.label}</Tag>
            )}
          </div>
        </div>
        <div className="sr-header-actions">
          <span className="sr-header-page-count">{currentSlide} / {slides.length}</span>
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
          <Tooltip title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}>
            <button type="button" className="sr-header-btn sr-header-icon" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
              {isFullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
            </button>
          </Tooltip>
          {isAdmin && (
            <Tooltip title="Download original PowerPoint">
              <button type="button" className="sr-header-btn sr-header-icon" onClick={downloadOriginal} aria-label="Download original PowerPoint">
                <Download size={17} aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </div>
      </header>

      <div className="sr-toolbar" role="toolbar" aria-label="Presentation controls">
        <div className="sr-tool-group">
          <Tooltip title="Previous location">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => goToHistory(-1)} disabled={historyState.index <= 0} aria-label="Previous location"><Undo2 size={16} aria-hidden="true" /></button>
          </Tooltip>
          <Tooltip title="Next location">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => goToHistory(1)} disabled={historyState.index < 0 || historyState.index >= historyState.stack.length - 1} aria-label="Next location"><Redo2 size={16} aria-hidden="true" /></button>
          </Tooltip>
          <span className="sr-tool-divider" />
          <Tooltip title="Previous slide">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={previousSlide} disabled={currentSlide <= 1} aria-label="Previous slide"><ChevronLeft size={18} aria-hidden="true" /></button>
          </Tooltip>
          <input
            className="sr-page-input"
            type="text"
            inputMode="numeric"
            value={slideInput}
            onChange={event => setSlideInput(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            onBlur={commitSlideInput}
            onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
              if (event.key === 'Escape') { setSlideInput(String(currentSlide)); event.currentTarget.blur(); }
            }}
            aria-label="Slide number"
          />
          <span className="sr-total-pages">/ {slides.length}</span>
          <Tooltip title="Next slide">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={nextSlide} disabled={currentSlide >= slides.length} aria-label="Next slide"><ChevronRight size={18} aria-hidden="true" /></button>
          </Tooltip>
        </div>
        <span className="sr-tool-divider" />
        <div className="sr-tool-group">
          <Tooltip title="Zoom out (-)">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => setZoom(value => clamp(Number((value - 0.15).toFixed(2)), 0.5, 3))} aria-label="Zoom out"><ZoomOut size={16} aria-hidden="true" /></button>
          </Tooltip>
          <span className="sr-zoom-value">{Math.round(zoom * 100)}%</span>
          <Tooltip title="Zoom in (+)">
            <button type="button" className="sr-tool-btn sr-tool-icon" onClick={() => setZoom(value => clamp(Number((value + 0.15).toFixed(2)), 0.5, 3))} aria-label="Zoom in"><ZoomIn size={16} aria-hidden="true" /></button>
          </Tooltip>
          <button type="button" className={`sr-tool-btn${fitMode === 'width' && zoom === 1 ? ' is-active' : ''}`} onClick={() => { setFitMode('width'); setZoom(1); }}>Fit width</button>
          <button type="button" className={`sr-tool-btn${fitMode === 'page' && zoom === 1 ? ' is-active' : ''}`} onClick={() => { setFitMode('page'); setZoom(1); }}>Fit page</button>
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
          <aside className="sr-sidebar sr-sidebar-left" style={{ width: leftWidth }} aria-label="Slide navigator">{leftPanel}</aside>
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
          className="protected-document-stage sr-stage"
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
        >
          {!activeSlide ? (
            <div className="sr-helper-note">This slide has no rendered preview.</div>
          ) : (
            <div className="sr-single-page-wrap">
              <div className="sr-single-page">
                <div
                  className="sr-page slide-page"
                  data-slide-number={activeSlide.slideNumber}
                  style={{ width: `${slideDisplayWidth}px`, aspectRatio: String(slideAspect) }}
                  onContextMenu={event => { if (!isAdmin) event.preventDefault(); }}
                >
                  {slideImageUrl && (
                    <img
                      key={`${protectedPreviewUrl}-${imageReloadKey}`}
                      src={slideImageUrl}
                      alt={`${presentation.title} - slide ${activeSlide.slideNumber}`}
                      className="sr-page-image"
                      data-render-quality={dynamicPreviewImage.url ? 'dynamic' : 'stored'}
                      draggable={false}
                      decoding="async"
                      onLoad={() => setImageLoaded(true)}
                    />
                  )}
                  <DocumentWatermark watermark={presentation?.watermark} compact />
                  {slideImageUrl && imageLoaded && (
                    <div className="sr-page-overlays">
                      {Array.isArray(highlightsForSlide) && highlightsForSlide.map((rect, index) => (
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
                      {slideLinks.map(link => (
                        <button
                          key={link.id}
                          type="button"
                          className={`sr-link-annotation${link.destinationType === 'external' ? ' is-external' : ' is-internal'}`}
                          style={{
                            left: `${link.rect.x * 100}%`,
                            top: `${link.rect.y * 100}%`,
                            width: `${link.rect.w * 100}%`,
                            height: `${link.rect.h * 100}%`
                          }}
                          title={link.tooltip || (link.destinationType === 'external' ? link.url : (link.destinationSlide ? `Go to slide ${link.destinationSlide}` : link.label))}
                          aria-label={link.label || (link.destinationType === 'external' ? `Open external link ${link.url}` : (link.destinationSlide ? `Go to slide ${link.destinationSlide}` : 'Slide link'))}
                          onClick={event => {
                            event.preventDefault();
                            event.stopPropagation();
                            handleSlideLinkClick(link);
                          }}
                        />
                      ))}
                    </div>
                  )}
                  {imageLoading && <div className="sr-page-loader"><Spin size="small" /></div>}
                  {imageError && !imageLoading && !slideImageUrl && (
                    <div className="sr-page-error">
                      <div>{imageError}</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <Button size="small" type="primary" onClick={retryCurrentSlide}>Retry</Button>
                        <Button size="small" onClick={() => navigate(backTarget)}>Back to Slides</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeResult && Number(activeResult.slideNumber) === Number(currentSlide) && activeResult.rects === null && (
            <div className="sr-highlight-unavailable" role="status">
              Exact highlight coordinates are not available for this slide.
            </div>
          )}
          {slideLinksError && (
            <div className="sr-highlight-unavailable" role="alert" style={{ pointerEvents: 'auto' }}>
              {slideLinksError}{' '}
              <button type="button" className="sr-clear-search" onClick={retrySlideLinks}>Retry</button>
            </div>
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
        apiBase="/api/slides/admin/presentations"
        id={presentationId}
        pageCount={slides.length}
        sections={navigation?.sections || []}
        initialMappings={navigation?.manualMappings || []}
        onClose={() => setMappingModalOpen(false)}
        onSaved={() => { refreshNavigation(); }}
      />
    </div>
  );
}
