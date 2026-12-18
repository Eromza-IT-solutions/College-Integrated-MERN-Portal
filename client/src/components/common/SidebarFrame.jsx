import { useEffect } from "react";
import { LogOut } from "lucide-react";
import crest from "../../assets/images/image.png";
import "../../assets/styles/sidebar.css";

/** Class of a menu entry: the same look for links and buttons in every portal. */
export const sidebarLink = (isActive) => `portal-sidebar-link${isActive ? " active" : ""}`;

/**
 * The frame every portal's sidebar shares: size, college brand, scrolling menu, logout button and the phone drawer.
 * The portal passes its own menu as children (a <ul>). open/onClose only matter below 1024px.
 */
export default function SidebarFrame({ open = false, onClose = () => {}, onLogout, label = "Main navigation", children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <button type="button" aria-label="Close menu" className="portal-sidebar-overlay" onClick={onClose} />}
      <aside className={`portal-sidebar${open ? " open" : ""}`} aria-label="Sidebar">
        <div className="portal-sidebar-brand">
          <span className="portal-sidebar-crest"><img src={crest} alt="Abeda Inamdar Senior College crest" /></span>
          <h2 className="portal-sidebar-name">Abeda Inamdar<span>Senior College</span></h2>
          <div className="portal-sidebar-rule" />
        </div>
        <nav className="portal-sidebar-nav sidebar-scroll" aria-label={label}>{children}</nav>
        <div className="portal-sidebar-foot">
          <button type="button" className="portal-sidebar-link portal-sidebar-logout" onClick={onLogout}>
            <LogOut aria-hidden="true" /><span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
