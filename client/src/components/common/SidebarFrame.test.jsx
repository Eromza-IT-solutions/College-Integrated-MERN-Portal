// Every role's sidebar uses the same frame: same size, same brand, same logout button, same phone drawer.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const logout = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: { name: "A" }, logout }) }));

import ASidebar from "./ASidebar";
import CSidebar from "./CSidebar";
import SuperSidebar from "../../features/admin/super/SuperAdmin_Sidebar";
import StudentSidebar from "../../features/student/StudentSidebar";
import TeacherSidebar from "../../features/teacher/TeacherSidebar";

afterEach(() => { cleanup(); logout.mockClear(); });

const SIDEBARS = [["website admin", CSidebar], ["admission admin", ASidebar], ["super admin, exam admin and HOD", SuperSidebar], ["student", StudentSidebar], ["teacher", TeacherSidebar]];
const show = (Sidebar, props) => render(<MemoryRouter><Sidebar {...props} /></MemoryRouter>);

describe.each(SIDEBARS)("%s sidebar", (_name, Sidebar) => {
  it("uses the shared frame, brand and logout button", async () => {
    const onLogout = vi.fn();
    show(Sidebar, { onLogout });
    const aside = screen.getByRole("complementary");
    expect(aside.className).toBe("portal-sidebar");
    expect(within(aside).getByRole("img", { name: /crest/ })).toBeTruthy();
    const button = within(aside).getByRole("button", { name: "Logout" });
    expect(button.className).toBe("portal-sidebar-link portal-sidebar-logout");
    fireEvent.click(button);
    expect(onLogout.mock.calls.length + logout.mock.calls.length).toBe(1);
  });
});

it("the student sidebar opens as a drawer on phones and closes when a page is chosen", () => {
  const onClose = vi.fn();
  show(StudentSidebar, { open: true, onClose });
  expect(screen.getByRole("complementary").className).toBe("portal-sidebar open");
  fireEvent.click(screen.getByRole("button", { name: "Results" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(2);
});
