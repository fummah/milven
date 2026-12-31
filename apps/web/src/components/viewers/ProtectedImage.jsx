import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import {
	acquireProtectedImageSlot,
	MAX_CONCURRENT_PROTECTED_IMAGES,
	releaseProtectedImageSlot
} from './protectedImageQueue.js';

export { MAX_CONCURRENT_PROTECTED_IMAGES };

function resolveRequestUrl(src) {
	if (!src) return null;
	if (/^https?:\/\//i.test(src)) return src;
	const normalized = String(src).startsWith('/') ? src : `/${src}`;
	return normalized.startsWith('/api/') ? normalized : `/api${normalized}`;
}

/**
 * Loads a protected image with the authenticated API client instead of a
 * plain <img src> request. Every protected asset request therefore carries
 * the user's bearer token and is authorised on the server. Requests share a
 * small global concurrency limit so long documents do not trigger bursts.
 * With keepPrevious, the currently displayed image remains visible while a
 * higher-quality replacement is fetched.
 */
export function useProtectedImageUrl(src, { enabled = true, reloadKey = 0, priority = false, keepPrevious = false } = {}) {
	const [state, setState] = useState({ url: null, loading: Boolean(src) && enabled, error: null });
	const currentUrlRef = useRef(null);

	useEffect(() => () => {
		if (currentUrlRef.current) {
			URL.revokeObjectURL(currentUrlRef.current);
			currentUrlRef.current = null;
		}
	}, []);

	useEffect(() => {
		if (!enabled || !src) {
			if (currentUrlRef.current) {
				URL.revokeObjectURL(currentUrlRef.current);
				currentUrlRef.current = null;
			}
			setState({ url: null, loading: false, error: null });
			return undefined;
		}
		const controller = new AbortController();
		let cancelled = false;
		let acquired = false;
		setState(prev => ({
			url: keepPrevious && prev.url ? prev.url : null,
			loading: true,
			error: null
		}));
		const requestUrl = resolveRequestUrl(src);
		const run = async () => {
			const canRun = await acquireProtectedImageSlot(controller.signal, priority);
			if (!canRun) return;
			if (cancelled) {
				releaseProtectedImageSlot();
				return;
			}
			acquired = true;
			try {
				const res = await api.get(requestUrl, { responseType: 'blob', signal: controller.signal });
				if (cancelled) return;
				const nextUrl = URL.createObjectURL(res.data);
				if (currentUrlRef.current && currentUrlRef.current !== nextUrl) {
					URL.revokeObjectURL(currentUrlRef.current);
				}
				currentUrlRef.current = nextUrl;
				setState({ url: nextUrl, loading: false, error: null });
			} catch (err) {
				if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
				setState(prev => ({
					url: keepPrevious && currentUrlRef.current ? currentUrlRef.current : null,
					loading: false,
					error: err
				}));
			} finally {
				if (acquired) releaseProtectedImageSlot();
				acquired = false;
			}
		};
		run();
		return () => {
			cancelled = true;
			controller.abort();
			if (acquired) releaseProtectedImageSlot();
			acquired = false;
		};
	}, [src, enabled, reloadKey, priority, keepPrevious]);

	return state;
}

export function ProtectedImage({
	src,
	alt = '',
	className,
	style,
	enabled = true,
	reloadKey = 0,
	draggable = false,
	...rest
}) {
	const { url, loading, error } = useProtectedImageUrl(src, { enabled, reloadKey });
	if (error || !url) {
		return <span className={className} style={{ ...style, display: style?.display || 'inline-block' }} data-protected-image-state={error ? 'error' : (loading ? 'loading' : 'idle')} />;
	}
	return (
		<img
			src={url}
			alt={alt}
			className={className}
			style={style}
			draggable={draggable}
			{...rest}
		/>
	);
}

export default ProtectedImage;
