import { useCallback, useEffect, useMemo, useState } from "react";
import { AuthContext } from "./AuthContext";
import * as authService from "../services/authService";
import { setUnauthorizedHandler } from "../services/http";
import { clearTabSessionToken } from "../services/tabSession";

const EMPTY_SESSION = { user: null, permissions: [] };

export function AuthProvider({ children }) {
  const [session, setSession] = useState(EMPTY_SESSION);
  const [loading, setLoading] = useState(true);

  // On page load / refresh, ask the server whether the cookie session is still valid.
  useEffect(() => {
    let active = true;
    authService
      .fetchCurrentSession()
      .then((current) => {
        if (active && current) setSession(current);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Any 401 from the API (idle timeout, disabled account, password reset) signs this tab out. Other
  // tabs have their own sessions, so they keep working.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearTabSessionToken();
      setSession(EMPTY_SESSION);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(async (credentials) => {
    const next = await authService.login(credentials);
    setSession(next);
    return next.user;
  }, []);

  // Reload the signed-in user from the server (for example after a password change clears mustChangePassword).
  const refresh = useCallback(async () => {
    const current = await authService.fetchCurrentSession();
    setSession(current ?? EMPTY_SESSION);
    return current?.user ?? null;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Even if the request fails, drop the local state; the server session expires on its own.
    }
    setSession(EMPTY_SESSION);
  }, []);

  const value = useMemo(
    () => ({
      user: session.user,
      permissions: session.permissions,
      loading,
      login,
      logout,
      refresh,
      isAuthenticated: Boolean(session.user),
    }),
    [session, loading, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
