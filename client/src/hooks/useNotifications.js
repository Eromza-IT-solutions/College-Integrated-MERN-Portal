import { useCallback, useEffect, useState } from "react";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "../services/staffApi";
import { useAutoRefresh } from "./useAutoRefresh";

const timeAgo = (value) => {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return "";
  const mins = Math.round((Date.now() - when.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return when.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

/**
 * The signed-in user's notifications for the topbar bell (GET /notifications).
 * Returns unread items as [{ id, title, message, time, link }] plus the unread count.
 * Failures leave the list empty and expose `error`; they never show sample notifications.
 * With `refreshMs`, the list is fetched again on that interval while the tab is visible (and on focus).
 */
export function useNotifications({ enabled = true, unreadOnly = true, refreshMs = 0 } = {}) {
  const [state, setState] = useState({ items: [], unread: 0, error: null, loading: enabled });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    listNotifications(unreadOnly ? { unread: "true" } : {})
      .then(({ rows, unread }) => {
        if (!active) return;
        setState({
          items: rows.map((n) => ({ id: n._id, title: n.title, message: n.message, time: timeAgo(n.createdAt), link: n.link, read: Boolean(n.readAt), category: n.category, createdAt: n.createdAt })),
          unread,
          error: null,
          loading: false,
        });
      })
      .catch((error) => active && setState({ items: [], unread: 0, error, loading: false }));
    return () => { active = false; };
  }, [enabled, unreadOnly, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useAutoRefresh(reload, { intervalMs: refreshMs || 60000, enabled: enabled && refreshMs > 0 });
  const markAllRead = useCallback(async () => { await markAllNotificationsRead(); reload(); }, [reload]);
  const markRead = useCallback(async (id) => { await markNotificationRead(id); reload(); }, [reload]);

  return { ...state, reload, markAllRead, markRead };
}
