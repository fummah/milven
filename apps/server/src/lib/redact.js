const SENSITIVE_QUERY_KEYS = [
	'token',
	'access_token',
	'refresh_token',
	'id_token',
	'api_key',
	'apikey',
	'key',
	'signature',
	'sig',
	'code',
	'password',
	'secret'
];

export function redactSensitiveUrl(url = '') {
	const raw = String(url || '');
	const queryIndex = raw.indexOf('?');
	if (queryIndex < 0) return raw;
	const base = raw.slice(0, queryIndex);
	const query = raw.slice(queryIndex + 1);
	const params = query.split('&').map(part => {
		const eq = part.indexOf('=');
		if (eq < 0) return part;
		const key = part.slice(0, eq);
		const decodedKey = (() => {
			try { return decodeURIComponent(key); } catch { return key; }
		})().toLowerCase();
		if (SENSITIVE_QUERY_KEYS.includes(decodedKey)) return `${key}=[REDACTED]`;
		return part;
	});
	return `${base}?${params.join('&')}`;
}
