// CSRF defence, second layer (the first is the SameSite=Lax session cookie).
//
// A browser ALWAYS adds an "Origin" header to a cross-site POST/PUT/PATCH/DELETE. If that header is
// present and is not our own frontend, the request came from another website and is refused.
// Requests with no Origin header (curl, server-to-server, tests) are not browser form attacks, so
// they pass; they still need a valid session cookie and permission like everyone else.
import env from '../config/env.js';
import AppError from '../utils/AppError.js';
import { isSameOrigin, normalizeOrigin, originList } from '../utils/origins.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// `allowedOrigins` may be one string or a list (tests and app.js both use it). The API's own origin
// is also trusted: a page served by this same server is not a cross-site request, and that is how a
// single-domain deployment (or `npm run preview` behind the Vite proxy) reaches the API.
export function originCheck(allowedOrigins = env.clientOrigins) {
  const allowed = new Set(originList(allowedOrigins));
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin === undefined) return next();
    if (allowed.has(normalizeOrigin(origin)) || isSameOrigin(req, origin)) return next();
    return next(new AppError('This request was blocked because it came from an untrusted website.', 403, undefined, 'CSRF_BLOCKED'));
  };
}

export default originCheck;
