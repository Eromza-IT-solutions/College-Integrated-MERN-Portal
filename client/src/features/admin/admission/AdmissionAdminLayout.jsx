
import { useState } from "react";
import { Outlet } from "react-router-dom";

import AHeader from "../../../components/common/AHeader";
import ASidebar from "../../../components/common/ASidebar";

function AdmissionAdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { label: "Dashboard", to: "/admission-admin/dashboard" },
    { label: "Manage Applications", to: "/admission-admin/applications" },
    { label: "Fees & Payments", to: "/admission-admin/fees" },
    { label: "Installment Approval", to: "/admission-admin/installments" },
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
      <main className="box-border min-h-screen min-w-0 max-w-full overflow-x-hidden px-4 pb-6 pt-[112px] sm:px-6 lg:ml-64 lg:w-[calc(100%-16rem)] lg:px-8">
        <div className="min-w-0 w-full max-w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export default AdmissionAdminLayout;
