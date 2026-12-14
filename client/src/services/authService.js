import http from "./http";
import { clearTabSessionToken, writeTabSessionToken } from "./tabSession";

// The API returns `fullName`; the UI uses `name`. Passwords are never kept in the browser. The
// session id lives in sessionStorage so each browser tab keeps its own sign-in (see tabSession.js);
// the HttpOnly cookie remains the fallback for non-browser clients.
function normalizeSession(data) {
  const user = data.user;
  return {
    user: {
      ...user,
      name: user.fullName ?? user.name ?? "User",
      department: user.department ?? null,
      status: user.status ?? "active",
    },
    permissions: data.permissions ?? [],
  };
}

export async function login({ identifier, password }) {
  const { data } = await http.post("/auth/login", { identifier, password });
  // Remember this tab's own session, so a login in another tab does not replace it.
  if (data.data?.sessionToken) writeTabSessionToken(data.data.sessionToken);
  return normalizeSession(data.data);
}

// Returns the current session, or null when nobody is signed in (401).
export async function fetchCurrentSession() {
  try {
    const { data } = await http.get("/auth/me");
    return normalizeSession(data.data);
  } catch (err) {
    if (err.cause?.response?.status === 401) {
      // This tab's session is gone (idle timeout, password reset, account disabled): forget its id
      // instead of retrying it forever. Other tabs keep theirs.
      clearTabSessionToken();
      return null;
    }
    throw err;
  }
}

export async function logout() {
  try {
    await http.post("/auth/logout");
  } finally {
    // Signing out is per tab: the other tabs' sessions are untouched.
    clearTabSessionToken();
  }
}

// Signed-in user replaces their password (required for accounts created by an admin with a temporary password).
export async function changePassword({ currentPassword, newPassword }) {
  const { data } = await http.post("/auth/change-password", { currentPassword, newPassword });
  return data.data.message;
}

export async function forgotPassword(email) {
  const { data } = await http.post("/auth/forgot-password", { email });
  return data.data.message;
}

export async function resetPassword({ token, password }) {
  const { data } = await http.post("/auth/reset-password", { token, password });
  return data.data.message;
}

// Applicant self-registration: creates a pending applicant account and emails a verification link.
export async function registerApplicant({ fullName, email, mobile, password }) {
  const { data } = await http.post("/auth/register", { fullName, email, mobile, password });
  return data.data;
}

// Activates the account from the emailed link (/verify-email?token=...).
export async function verifyEmail(token) {
  const { data } = await http.post("/auth/verify-email", { token });
  return data.data;
}
