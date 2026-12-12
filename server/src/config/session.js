// Login sessions. A "session" is the server remembering who you are between requests.
// The browser holds only a random id in a cookie; the real data lives in MongoDB.
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import env from './env.js';

const isProduction = env.nodeEnv === 'production';

// Cookie rules. Exported so tests and logout use exactly the same values.
export const cookieOptions = Object.freeze({
  httpOnly: true, // JavaScript in the page cannot read the cookie, so an XSS bug cannot steal it
  secure: isProduction, // production: sent only over HTTPS
  sameSite: 'lax', // not sent on requests started by other websites (basic CSRF protection)
  maxAge: env.sessionMaxAgeMs,
});

// Where sessions are saved. In tests we use memory so no database is needed.
function buildStore() {
  if (env.nodeEnv === 'test') return undefined; // express-session's built-in memory store
  return MongoStore.create({
    // Reuse the connection that server.js opens, instead of making a second one.
    clientPromise: mongoose.connection.asPromise().then((conn) => conn.getClient()),
    collectionName: 'sessions',
    ttl: Math.ceil(env.sessionMaxAgeMs / 1000), // MongoDB deletes expired sessions automatically
    touchAfter: 60, // do not rewrite the session more than once a minute when only "touched"
  });
}

/** Creates the session middleware. `overrides` lets tests change a setting. */
export function createSessionMiddleware(overrides = {}) {
  return session({
    name: env.sessionName,
    secret: env.sessionSecret || 'test-only-secret-not-for-real-use',
    store: buildStore(),
    resave: false, // do not save a session that did not change
    saveUninitialized: false, // do not give a cookie to visitors who never logged in
    rolling: true, // every request restarts the idle timer, so active users are not logged out
    proxy: isProduction ? true : undefined, // trust the host's HTTPS proxy so "secure" cookies work
    cookie: { ...cookieOptions },
    ...overrides,
  });
}

// ---------------------------------------------------------------------------------------------
// One sign-in per browser tab, so different accounts can be used side by side.
//
// A browser shares ONE cookie jar across every tab: a cookie can only ever describe one signed-in
// user, which is why signing in as Admission Admin used to replace the Website Admin in every open
// tab. The web client therefore keeps the session id in sessionStorage (one copy per tab, see
// client/src/services/tabSession.js) and sends it in a header:
//
//   X-Session-Mode:  tab               "this request belongs to one tab"
//   X-Session-Token: <session id>      absent/empty when this tab is signed out
//
// A tab request never falls back to the cookie. That matters twice:
//   * a new tab starts signed out instead of silently borrowing another tab's account;
//   * two tabs are independent, so signing out (or switching user) in one leaves the other alone.
// Non-browser clients (curl, tests, older pages) send no mode header and keep normal cookie login.
//
// The header value is the raw session id, so it is signed exactly like express-session signs the
// cookie ("s:<id>.<hmac>"); an unsigned value would be rejected by express-session as a new session.
export const TAB_SESSION_MODE_HEADER = 'x-session-mode';
export const TAB_SESSION_TOKEN_HEADER = 'x-session-token';
// express-session ids are 24 random bytes in base64url (32 characters); allow some room either way.
const SESSION_ID = /^[A-Za-z0-9_-]{16,200}$/;

function signSessionId(sessionId, secret) {
  const hmac = crypto.createHmac('sha256', secret).update(sessionId).digest('base64').replace(/=+$/, '');
  return `s:${sessionId}.${hmac}`;
}

/** Runs before cookie parsing/session loading: turns a tab's header token into the cookie express-session reads. */
export function tabSessionTransport(req, res, next) {
  if (String(req.get(TAB_SESSION_MODE_HEADER) || '').trim().toLowerCase() !== 'tab') return next();

  req.isTabSession = true;
  const token = String(req.get(TAB_SESSION_TOKEN_HEADER) || '').trim();
  req.headers.cookie = SESSION_ID.test(token)
    ? `${env.sessionName}=${encodeURIComponent(
        signSessionId(token, env.sessionSecret || 'test-only-secret-not-for-real-use'),
      )}`
    : ''; // signed out in this tab: ignore whatever the shared cookie jar contains
  next();
}

/**
 * Ends the login for good: deletes the session from the store AND tells the browser to drop the cookie.
 * After this, the old cookie value is worthless even if someone copied it earlier.
 */
export function endSession(req, res) {
  // The cookie must be cleared with the same settings it was created with, but without maxAge.
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions;
  return new Promise((resolve, reject) => {
    const clear = () => res.clearCookie(env.sessionName, clearOptions);
    if (!req.session) { clear(); resolve(); return; }
    req.session.destroy((err) => {
      clear();
      if (err) reject(err);
      else resolve();
    });
  });
}
