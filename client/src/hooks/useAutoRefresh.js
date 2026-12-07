import { useEffect, useRef } from "react";

/**
 * Calls `refresh` every `intervalMs` while the browser tab is visible, and again when the tab or window
 * comes back into focus, so a page picks up changes made elsewhere (e.g. the HOD editing the timetable)
 * without a manual reload. Stops on unmount. `refresh` should be silent (no loading spinner).
 */
export function useAutoRefresh(refresh, { intervalMs = 60000, enabled = true } = {}) {
  const ref = useRef(refresh);
  ref.current = refresh;

  useEffect(() => {
    if (!enabled) return undefined;
    const visible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
    let last = Date.now();
    // Focus and visibilitychange often fire together: run at most once every 5 seconds.
    const run = () => {
      if (!visible() || Date.now() - last < 5000) return;
      last = Date.now();
      ref.current?.();
    };
    const timer = setInterval(run, intervalMs);
    const onVisible = run;
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [intervalMs, enabled]);
}
