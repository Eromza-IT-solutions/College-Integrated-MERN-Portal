import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications } from "../../hooks/useNotifications";


// `renderTrigger({ open, unreadCount, buttonProps })` (optional) lets a layout keep its own bell
// button design; without it the default button below is used.
export default function NotificationBell({ renderTrigger }) {
  const [open, setOpen] = useState(false);
  // The signed-in user's unread notifications (GET /notifications). "Mark as read" is saved on the server and empties the panel.
  const feed = useNotifications();
  const notifications = feed.items.slice(0, 8).map((item) => ({ id: item.id, title: item.title, detail: item.message, time: item.time, unread: !item.read, link: item.link }));
  const navigate = useNavigate();
  const menuRef = useRef(null);
  const unreadCount = feed.unread;

  const markAllAsRead = () => {
    feed.markAllRead().catch(() => {});
  };

  // A notification with an in-portal link (e.g. a new enquiry) opens that page and is marked read.
  const openNotification = (item) => {
    if (!item.link?.startsWith("/")) return;
    if (item.unread) feed.markRead(item.id).catch(() => {});
    setOpen(false);
    navigate(item.link);
  };

  useEffect(() => {
    if (!open) return undefined;

    const handleClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      {renderTrigger ? renderTrigger({
        open,
        unreadCount,
        buttonProps: {
          type: "button",
          "aria-label": "Notifications",
          "aria-expanded": open,
          onClick: () => setOpen((current) => !current),
        },
      }) : (
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-eromza-border bg-white text-eromza-muted shadow-sm transition hover:text-eromza-accent hover:shadow-md"
      >
        <Bell size={19} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-eromza-accent px-1 text-[10px] font-semibold text-white ring-2 ring-white">
            {unreadCount}
          </span>
        ) : null}
      </button>
      )}

      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-eromza-border bg-white shadow-card">
          <div className="border-b border-eromza-border px-4 py-3">
            <p className="text-sm font-semibold text-eromza-text">Notifications</p>
            <p className="text-[11px] text-eromza-subtle">
              {unreadCount} unread updates
            </p>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-eromza-muted">You&apos;re all caught up.</p>
            )}
            {notifications.map((item) => (
              <div
                key={item.id}
                {...(item.link?.startsWith("/")
                  ? {
                      role: "button",
                      tabIndex: 0,
                      onClick: () => openNotification(item),
                      onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNotification(item); } },
                    }
                  : {})}
                className={`flex gap-3 border-b border-eromza-border/80 px-4 py-3 last:border-0 hover:bg-eromza-bg/60 ${item.link?.startsWith("/") ? "cursor-pointer" : ""}`}
              >
                <span
                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    item.unread ? "bg-eromza-accent" : "bg-eromza-border"
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-eromza-text">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-eromza-muted">
                    {item.detail}
                  </p>
                  <p className="mt-1 text-[10px] text-eromza-subtle">{item.time}</p>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={markAllAsRead}
            disabled={unreadCount === 0}
            className="flex w-full items-center justify-center gap-2 border-t border-eromza-border px-4 py-2.5 text-xs font-medium text-eromza-accent transition hover:bg-eromza-bg disabled:cursor-not-allowed disabled:text-eromza-subtle"
          >
            <CheckCheck size={14} />
            Mark as read
          </button>
        </div>
      ) : null}
    </div>
  );
}
