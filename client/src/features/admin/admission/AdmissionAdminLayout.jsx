
import { useState } from "react";
import { Outlet } from "react-router-dom";

import AHeader from "../../../components/common/AHeader";
import ASidebar from "../../../components/common/ASidebar";

function AdmissionAdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { label: "Dashboard", to: "/admission-admin/dashboard" },
    { label: "Manage Applications", to: "/admission-admin/applications" },
    { label: "Verify Documents", to: "/admission-admin/documents" },
    { label: "Admission Status", to: "/admission-admin/status" },
    { label: "Fees & Payments", to: "/admission-admin/fees" },
    { label: "Refunds", to: "/admission-admin/refunds" },
  ];

  return (
    <div className="admission-admin-font min-h-screen w-full overflow-x-hidden bg-eromza-bg">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&display=swap');

        .admission-admin-font {
          font-family: 'Poppins', sans-serif;
        }

        .admission-admin-font h1,
        .admission-admin-font h2,
        .admission-admin-font h3 {
          font-family: 'Playfair Display', serif;
        }

        .admission-admin-font aside > div:last-child > button:first-child {
          transition: all 0.2s ease;
        }

        .admission-admin-font aside > div:last-child > button:first-child:hover,
        .admission-admin-font aside > div:last-child > button:first-child:active {
          background-color: #7f1d1d !important;
          color: #ffffff !important;
          box-shadow: none !important;
          transform: none;
        }
      `}</style>

      {/* Sidebar */}
      <ASidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Fixed Header */}
      <AHeader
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

export default AdmissionAdminLayout;
