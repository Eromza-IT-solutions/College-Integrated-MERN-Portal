
import { useState } from "react";
import { Outlet } from "react-router-dom";

import CHeader from "../../../components/common/CHeader";
import CSidebar from "../../../components/common/CSidebar";

function WebsiteAdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { label: "Dashboard", to: "/website-admin/dashboard" },
    { label: "Manage Content", to: "/website-admin/content" },
    { label: "Academic Records", to: "/website-admin/academic" },
    { label: "Departments & Courses", to: "/website-admin/departments" },
    { label: "Faculty Profiles", to: "/website-admin/faculty" },
    { label: "Gallery & Documents", to: "/website-admin/gallery" },
    { label: "Section PDF Library", to: "/website-admin/documents" },
    { label: "Notices & Announcements", to: "/website-admin/notices" },
    { label: "University Toppers", to: "/website-admin/toppers" },
    { label: "Enquiry Contacts", to: "/website-admin/enquiry-contacts" },
    { label: "Enquiries", to: "/website-admin/enquiries" },
  ];

  return (
    <div className="website-admin-font min-h-screen w-full overflow-x-hidden bg-eromza-bg">

      {/* Font and Logout Styling */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&display=swap');

        .website-admin-font {
          font-family: 'Poppins', sans-serif;
        }

        .website-admin-font h1,
        .website-admin-font h2,
        .website-admin-font h3 {
          font-family: 'Playfair Display', serif;
        }

        .website-admin-font aside > div:last-child > button:first-child {
          transition: all 0.2s ease;
        }

        .website-admin-font aside > div:last-child > button:first-child:hover,
        .website-admin-font aside > div:last-child > button:first-child:active {
          background-color: #7f1d1d !important;
          color: #ffffff !important;
          box-shadow: none !important;
          transform: none;
        }
      `}</style>

      {/* Sidebar */}
      <CSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Fixed Header */}
      <CHeader
        onMenuClick={() => setSidebarOpen(true)}
        navItems={navItems}
      />

      {/* Main Content */}
      <main className="box-border min-h-screen min-w-0 max-w-full overflow-x-hidden px-4 pb-6 pt-[112px] sm:px-6 lg:ml-[240px] lg:w-[calc(100%-240px)] lg:px-8">
        <div className="min-w-0 w-full max-w-full">
          <Outlet />
        </div>
      </main>

    </div>
  );
}

export default WebsiteAdminLayout;
