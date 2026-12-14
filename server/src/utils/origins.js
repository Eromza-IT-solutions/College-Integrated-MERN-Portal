// Browser origin helpers used by CORS and the CSRF Origin check.
//
// An origin is the scheme + host + port of the page a request came from, for example
// "http://192.168.1.10:5173". Trailing slashes and letter case are not meaningful, so both are
// normalised before comparing. A value of "null" (sandboxed iframes, some file:// pages) is never
// treated as trusted.
export const normalizeOrigin = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();

// CLIENT_ORIGIN may contain one origin or a comma-separated list (localhost plus a phone's view of
// the same dev server, for example). Invalid empty entries are dropped.
export function originList(value) {
  const items = Array.isArray(value) ? value : String(value ?? '').split(',');
  return items.map(normalizeOrigin).filter(Boolean);
}

// A request to the same origin can never be a cross-site forgery. Behind a reverse proxy that keeps
// the Host header (the normal setup), req.protocol + req.get('host') is the public origin.
export function isSameOrigin(req, origin) {
  const host = req.get('host');
  if (!host) return false;
  return normalizeOrigin(`${req.protocol}://${host}`) === normalizeOrigin(origin);
}
