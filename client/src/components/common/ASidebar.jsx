
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import {
  LayoutDashboard,
  FileText,
  Wallet,
  X,
  RotateCcw,
} from "lucide-react";

import SidebarFrame, { sidebarLink } from "./SidebarFrame";

export default function ASidebar({
  open = false,
  onClose = () => {},
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const menuItems = [
    { label: "Dashboard", to: "/admission-admin/dashboard", icon: LayoutDashboard, end: true },
    { label: "Manage Applications", to: "/admission-admin/applications", icon: FileText },
    { label: "Fees & Payments", to: "/admission-admin/fees", icon: Wallet },
    { label: "Refunds", to: "/admission-admin/refunds", icon: RotateCcw },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <SidebarFrame open={open} onClose={onClose} onLogout={handleLogout}>
      <ul>
        {menuItems.map(({ label, to, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} onClick={onClose} className={({ isActive }) => sidebarLink(isActive)}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </SidebarFrame>
  );
}
