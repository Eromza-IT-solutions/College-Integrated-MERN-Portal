import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ManageAdminPanels from "./super/ManageAdminPanels";
import AuditLogs from "./super/AuditLogs";
import ReportsAnalytics from "./super/ReportsAnalytics";
import SystemSettings from "./super/SystemSettings";
import ManageUsers from "./super/ManageUsers";

// Users and roles come from the real API (/admin/users, /roles); mock those calls.
vi.mock("../../services/userAdminApi", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    listUsers: vi.fn().mockResolvedValue([
      { _id: "6650000000000000000000a1", fullName: "Real Super Admin", email: "root@college.test", role: "superAdmin", status: "active" },
      { _id: "6650000000000000000000a2", fullName: "Real Exam Officer", email: "exam@college.test", role: "examAdmin", status: "active" },
    ]),
    listRoles: vi.fn().mockResolvedValue([
      { key: "superAdmin", label: "Super Admin", description: "", userCount: 1, permissionCount: 90, protected: true },
      { key: "examAdmin", label: "Examination Admin", description: "", userCount: 1, permissionCount: 20, protected: false },
    ]),
  };
});

afterEach(cleanup);

function renderPage(page) {
  render(<MemoryRouter>{page}</MemoryRouter>);
}

function LocationProbe() {
  const location = useLocation();
  return <p>{`${location.pathname}${location.search}`}</p>;
}

describe("super admin secondary pages", () => {
  it("renders user management", async () => {
    renderPage(<ManageUsers />);
    expect(screen.getByText("Total Users")).toBeInTheDocument();
    expect(await screen.findByText("Real Exam Officer")).toBeInTheDocument();
    expect(screen.queryByText("Iqra Shaikh")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /add user/i }),
    ).toBeInTheDocument();
  });

  it("renders admin panels from the portal roles", async () => {
    renderPage(<ManageAdminPanels />);
    expect(screen.getByText("Total panels")).toBeInTheDocument();
    expect(await screen.findByText("Examination Admin Panel")).toBeInTheDocument();
    expect(screen.queryByText("College Admin")).not.toBeInTheDocument();
    expect(screen.getByText("Create new panel")).toBeInTheDocument();
  });

  it("scopes a panel's Manage action to that panel's role", async () => {
    render(
      <MemoryRouter initialEntries={["/super-admin/admin-panels"]}>
        <Routes>
          <Route path="/super-admin/admin-panels" element={<ManageAdminPanels />} />
          <Route path="/super-admin/users" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );
    const card = (await screen.findByText("Examination Admin Panel")).closest("article");
    fireEvent.click(within(card).getByRole("button", { name: /manage/i }));
    expect(await screen.findByText("/super-admin/users?role=examAdmin")).toBeInTheDocument();
  });

  it("renders reports and analytics", () => {
    renderPage(<ReportsAnalytics />);
    // expect(
    //   screen.getByRole("heading", { name: "User Growth" }),
    // ).toBeInTheDocument();
    // expect(
    //   screen.getByRole("heading", { name: "Reports & Analytics" }),
    // ).toBeInTheDocument();
    // ReportsAnalytics now renders the active report's own heading instead of a page title.
    expect(
      screen.getByRole("heading", { name: "Department report" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Live numbers from the college database")).toBeInTheDocument();
    // expect(screen.getByText(/Report Types/)).toBeInTheDocument();
    // expect(screen.getByText("Departments")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Departments" })).toBeInTheDocument();
  });

  it("renders audit logs", () => {
    renderPage(<AuditLogs />);
    expect(
      screen.getByRole("heading", { name: "Activity Log" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Total Events")).toBeInTheDocument();
  });

  it("renders system settings", () => {
    renderPage(<SystemSettings />);
    expect(screen.getByText("College Name")).toBeInTheDocument();
    expect(screen.getByText("Default Role")).toBeInTheDocument();
    expect(screen.getByText("Academic Year")).toBeInTheDocument();
  });
});
