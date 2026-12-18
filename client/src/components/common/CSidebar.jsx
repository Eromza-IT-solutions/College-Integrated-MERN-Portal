
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import {
  LayoutDashboard,
  FileText,
  FileDown,
  BookOpen,
  GraduationCap,
  Users,
  Images,
  Megaphone,
  Award,
  PhoneCall,
} from "lucide-react";

import SidebarFrame, { sidebarLink } from "./SidebarFrame";

export default function CSidebar({
  open = false,
  onClose = () => {},
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const navItems = [
    { label: "Dashboard", to: "/website-admin/dashboard", icon: LayoutDashboard, end: true },
    { label: "Manage Content", to: "/website-admin/content", icon: FileText },
    { label: "Academic Records", to: "/website-admin/academic", icon: BookOpen },
    { label: "Departments & Courses", to: "/website-admin/departments", icon: GraduationCap },
    { label: "Faculty Profiles", to: "/website-admin/faculty", icon: Users },
    { label: "Gallery & Documents", to: "/website-admin/gallery", icon: Images },
    { label: "Section PDF Library", to: "/website-admin/documents", icon: FileDown },
    { label: "Notices & Announcements", to: "/website-admin/notices", icon: Megaphone },
    { label: "University Toppers", to: "/website-admin/toppers", icon: Award },
    { label: "Enquiry Contacts", to: "/website-admin/enquiry-contacts", icon: PhoneCall },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <SidebarFrame open={open} onClose={onClose} onLogout={handleLogout}>
      <ul>
        {navItems.map(({ label, to, icon: Icon, end }) => (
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
