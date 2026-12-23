import { useEffect, useState } from 'react';
import { api } from '../../lib/api';

function resolveRequestUrl(src) {
	if (!src) return null;
	if (/^https?:\/\//i.test(src)) return src;
	const normalized = String(src).startsWith('/') ? src : `/${src}`;
	return normalized.startsWith('/api/') ? normalized : `/api${normalized}`;
}

/**
 * Loads a protected image with the authenticated API client instead of a
 * plain <img src> request. Every protected asset request therefore carries
 * the user's bearer token and is authorised on the server.
 */
export function useProtectedImageUrl(src, { enabled = true, reloadKey = 0 } = {}) {
	const [state, setState] = useState({ url: null, loading: Boolean(src) && enabled, error: null });

	useEffect(() => {
		if (!enabled || !src) {
			setState({ url: null, loading: false, error: null });
			return undefined;
		}
		const controller = new AbortController();
		let objectUrl = null;
		let cancelled = false;
		setState({ url: null, loading: true, error: null });
		const requestUrl = resolveRequestUrl(src);
		api.get(requestUrl, { responseType: 'blob', signal: controller.signal })
			.then(res => {
				if (cancelled) return;
				objectUrl = URL.createObjectURL(res.data);
				setState({ url: objectUrl, loading: false, error: null });
			})
			.catch(err => {
				if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
				setState({ url: null, loading: false, error: err });
			});
		return () => {
			cancelled = true;
			controller.abort();
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	}, [src, enabled, reloadKey]);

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
