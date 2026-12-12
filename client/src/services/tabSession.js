// This tab's sign-in.
//
// Browsers share one cookie jar across every tab, so a cookie can only ever describe one signed-in
// user: logging in as Admission Admin in tab 2 used to replace the Website Admin in tab 1. The server
// therefore also accepts the session id in the `X-Session-Token` header, and each tab keeps its own
// id in sessionStorage. sessionStorage belongs to a single tab (a duplicated tab gets a copy), so:
//
//   * two tabs can stay signed in as two different users at the same time;
//   * a new tab starts signed out - it never borrows another tab's account;
//   * signing out in one tab leaves the other tabs signed in.
//
// The id is never written to localStorage (that is shared again) and is gone when the tab closes.
const KEY = "icms.tabSessionToken";

export function readTabSessionToken() {
  try {
    return window.sessionStorage.getItem(KEY) || null;
  } catch {
    return null; // storage can be blocked by browser privacy settings
  }
}

export function writeTabSessionToken(token) {
  try {
    if (token) window.sessionStorage.setItem(KEY, token);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Without storage the tab simply behaves like an old cookie-only login for its lifetime.
  }
}

export function clearTabSessionToken() {
  writeTabSessionToken(null);
}
