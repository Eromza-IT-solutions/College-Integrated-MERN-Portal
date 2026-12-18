import { useState } from "react";
import {
  LayoutDashboard,
  User,
  ClipboardCheck,
  FilePenLine,
  GraduationCap,
  CalendarClock,
  Ticket,
  Award,
  Wallet,
  Megaphone,
  ChevronDown,
} from "lucide-react";
import SidebarFrame, { sidebarLink } from "../../components/common/SidebarFrame";

/*
  Setup:
    npm i lucide-react
  Add to index.html <head> (or index.css):
    <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet" />
*/

// Items with a single entry are plain links; items with several `children` expand.
export const menuItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "profile", label: "Profile", icon: User }, // "My Profile"
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  {
    id: "admission",
    label: "Admission",
    icon: FilePenLine,
    children: [
      "Fill Form",
      "Update Form",
      "Print Form",
      "Download Form",
      "Form Submission Dates",
      "View Fee Details",
      "My Admission Info",
    ],
  },
  {
    id: "examinations",
    label: "Examinations",
    icon: GraduationCap,
    children: [
      "Dashboard",
      "Examination Form",
      "Form Fee Payment",
      "ABC ID",
      "Upload Student Photo",
      "Revaluation Form",
    ],
  },
  { id: "timetable", label: "Timetable", icon: CalendarClock },
  { id: "hall-tickets", label: "Hall Tickets", icon: Ticket },
  { id: "results", label: "Results", icon: Award },
  {
    id: "payments",
    label: "Payments & Brochures",
    icon: Wallet,
    children: [
      "View Brochure Codes",
      "Pay Admission Fee",
      "Pay Pending Fee",
      "Pay Miscellaneous Fee",
      "Download Payment Receipts",
      "Download College Receipts",
    ],
  },
  { id: "notices", label: "Notices", icon: Megaphone },
];

export const slug = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function Sidebar({
  activePage = "dashboard",
  onNavigate = () => {},
  onLogout = () => {},
  open = false, // phone drawer
  onClose = () => {},
}) {
  const [openId, setOpenId] = useState(null);

  const select = (key) => {
    onNavigate(key);
    onClose();
  };
  const toggleGroup = (id) => setOpenId((cur) => (cur === id ? null : id));

  return (
    <SidebarFrame open={open} onClose={onClose} onLogout={onLogout}>
      <ul>
        {menuItems.map(({ id, label, icon: Icon, children }) => {
          /* ---------- Plain link ---------- */
          if (!children) {
            const isActive = activePage === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenId(null);
                    select(id);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={sidebarLink(isActive)}
                >
                  <Icon aria-hidden="true" /><span>{label}</span>
                </button>
              </li>
            );
          }

          /* ---------- Expandable group ---------- */
          const isOpen = openId === id;
          const hasActiveChild = activePage.startsWith(id + "/");
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => toggleGroup(id)}
                aria-expanded={isOpen}
                className={sidebarLink(false) + (isOpen ? " expanded" : "") + (hasActiveChild ? " has-active" : "")}
              >
                <Icon aria-hidden="true" /><span>{label}</span>
                <ChevronDown className="chev" aria-hidden="true" />
              </button>
              <div className={"portal-sidebar-sub" + (isOpen ? " show" : "")}>
                <ul>
                  {children.map((child) => {
                    const key = `${id}/${slug(child)}`;
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => select(key)}
                          className={"portal-sidebar-sublink" + (activePage === key ? " active" : "")}
                        >
                          {child}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </SidebarFrame>
  );
}
