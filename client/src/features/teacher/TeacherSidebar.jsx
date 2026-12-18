import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard, User, Users, ClipboardCheck, CalendarClock, GraduationCap, BookOpen, CalendarDays,
  Megaphone, ChevronDown,
} from "lucide-react";
import SidebarFrame, { sidebarLink } from "../../components/common/SidebarFrame";

/* ------------------------------------------------------------------ */
/* Teacher menu — edit labels / paths here, the sidebar and the        */
/* topbar search both read from this list.                             */
/* ------------------------------------------------------------------ */

export const TEACHER_MENU = [
  { label: "Dashboard", icon: LayoutDashboard, to: "/teacher/dashboard" },

  {
    label: "My Classes",
    icon: Users,
    children: [
      { label: "Class List", to: "/teacher/classes" },
    ],
  },
  {
  label: "Attendance",
  icon: ClipboardCheck,
  children: [
    { label: "Mark Daily Attendance", to: "/teacher/attendance/daily" },
    { label: "Attendance Report", to: "/teacher/attendance/report" },
    { label: "Defaulter List", to: "/teacher/attendance/defaulters" },
  ],
},

  { label: "Timetable", icon: CalendarClock, to: "/teacher/timetable" },

  {
    label: "Examinations",
    icon: GraduationCap,
    children: [
      { label: "Internal Marks", to: "/teacher/examinations/internal-marks" },
      { label: "Exam Duty", to: "/teacher/examinations/duty" },
      { label: "Results", to: "/teacher/examinations/results" },
    ],
  },

  {
    label: "Study Material",
    icon: BookOpen,
    children: [
      { label: "Assignments", to: "/teacher/material/assignments" },
    ],
  },

  {
    label: "Leave",
    icon: CalendarDays,
    children: [
      { label: "Apply Leave", to: "/teacher/leave/apply" },
      { label: "Leave Status", to: "/teacher/leave/status" },
    ],
  },

  { label: "Notices", icon: Megaphone, to: "/teacher/notices" },
];

const isActivePath = (pathname, to) => pathname === to || pathname.startsWith(to + "/");

export default function TeacherSidebar({ open = false, onClose, onLogout }) {
  const { pathname } = useLocation();
  const activeGroup = TEACHER_MENU.find((m) => m.children?.some((c) => isActivePath(pathname, c.to)))?.label || null;
  const [openGroup, setOpenGroup] = useState(activeGroup);

  // open the group that contains the current page whenever the route changes
  useEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup);
  }, [activeGroup]);

  return (
    <SidebarFrame open={open} onClose={onClose} onLogout={onLogout} label="Teacher navigation">
        <ul>
          {TEACHER_MENU.map((item) => {
            const Icon = item.icon;

            if (!item.children) {
              return (
                <li key={item.label}>
                  <NavLink to={item.to} end={item.end} onClick={onClose} className={({ isActive }) => sidebarLink(isActive)}>
                    <Icon size={18} aria-hidden="true" /> <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            }

            const expanded = openGroup === item.label;
            const hasActive = item.label === activeGroup;
            const id = `ts-sub-${item.label.replace(/\s+/g, "-").toLowerCase()}`;
            return (
              <li key={item.label}>
                <button
                  type="button"
                  className={sidebarLink(false) + (expanded ? " expanded" : "") + (hasActive ? " has-active" : "")}
                  aria-expanded={expanded}
                  aria-controls={id}
                  onClick={() => setOpenGroup(expanded ? null : item.label)}
                >
                  <Icon size={18} aria-hidden="true" /> <span>{item.label}</span>
                  <ChevronDown size={16} className="chev" aria-hidden="true" />
                </button>
                <div id={id} className={"portal-sidebar-sub" + (expanded ? " show" : "")}>
                  <ul>
                    {item.children.map((c) => (
                      <li key={c.to}>
                        <NavLink to={c.to} onClick={onClose} className={({ isActive }) => "portal-sidebar-sublink" + (isActive ? " active" : "")}>
                          {c.label}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
    </SidebarFrame>
  );
}
