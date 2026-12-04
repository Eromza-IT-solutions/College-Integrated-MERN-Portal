// Regression: a user created by a Super Admin (mustChangePassword: true) saw empty pages, because the server
// refuses all data until the temporary password is changed and the app had no screen to change it.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../context/AuthContext";
import ProtectedRoute from "../../routes/ProtectedRoute";
import ChangePassword from "./ChangePassword";
import ResetPassword from "./ResetPassword";
import * as authService from "../../services/authService";

vi.mock("../../services/authService", () => ({ changePassword: vi.fn(), resetPassword: vi.fn() }));

const ROLES = {
  superAdmin: "/super-admin/dashboard",
  websiteAdmin: "/website-admin/dashboard",
  admissionAdmin: "/admission-admin/dashboard",
  examAdmin: "/exam-admin/dashboard",
  hod: "/hod/dashboard",
  teacher: "/teacher/dashboard",
  student: "/student/dashboard",
};

function renderApp(path, auth) {
  return render(
    <AuthContext.Provider value={{ loading: false, login: vi.fn(), logout: vi.fn(), refresh: vi.fn(), ...auth }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>Login page</p>} />
          <Route path="/change-password" element={<ChangePassword />} />
          {Object.values(ROLES).map((home) => (
            <Route key={home} path={home} element={<ProtectedRoute><p>Dashboard {home}</p></ProtectedRoute>} />
          ))}
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("account with a temporary password", () => {
  it.each(Object.entries(ROLES))("%s is sent to Change password instead of an empty dashboard", async (role, home) => {
    renderApp(home, { user: { id: "u1", role, mustChangePassword: true } });
    expect(await screen.findByRole("heading", { name: "Change password" })).toBeInTheDocument();
    expect(screen.queryByText(/^Dashboard/)).not.toBeInTheDocument();
  });

  it("changing the password calls the API, reloads the user and opens the dashboard", async () => {
    const refresh = vi.fn().mockResolvedValue({ id: "u1", role: "websiteAdmin", mustChangePassword: false });
    authService.changePassword.mockResolvedValue("Your password has been changed.");
    renderApp("/change-password", { user: { id: "u1", role: "websiteAdmin", mustChangePassword: true }, refresh });

    fill("Current password", "Temp-Password-1");
    fill("New password", "My-Own-Password-2026");
    fill("Confirm new password", "My-Own-Password-2026");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() => expect(authService.changePassword).toHaveBeenCalledWith({
      currentPassword: "Temp-Password-1",
      newPassword: "My-Own-Password-2026",
    }));
    expect(refresh).toHaveBeenCalled();
  });

  it("mismatched passwords are caught before calling the API", () => {
    renderApp("/change-password", { user: { id: "u1", role: "teacher", mustChangePassword: true } });
    fill("Current password", "Temp-Password-1");
    fill("New password", "My-Own-Password-2026");
    fill("Confirm new password", "Different-Password-2026");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(screen.getByRole("alert")).toHaveTextContent("The two passwords do not match.");
    expect(authService.changePassword).not.toHaveBeenCalled();
  });

  it("shows the server's error (e.g. wrong current password)", async () => {
    authService.changePassword.mockRejectedValue(new Error("Your current password is not correct."));
    renderApp("/change-password", { user: { id: "u1", role: "hod", mustChangePassword: true } });
    fill("Current password", "wrong");
    fill("New password", "My-Own-Password-2026");
    fill("Confirm new password", "My-Own-Password-2026");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is not correct.");
  });

  it("not signed in: goes to the login page", async () => {
    renderApp("/change-password", { user: null });
    expect(await screen.findByText("Login page")).toBeInTheDocument();
  });
});

describe("show / hide password (eye button)", () => {
  it.each([["Current password"], ["New password"], ["Confirm new password"]])("%s field toggles between hidden and visible", (label) => {
    renderApp("/change-password", { user: { id: "u1", role: "teacher", mustChangePassword: true } });
    const input = screen.getByLabelText(label);
    const lower = label.charAt(0).toLowerCase() + label.slice(1);
    expect(input).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: `Show ${lower}` }));
    expect(input).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: `Hide ${lower}` }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("the Reset password page (from the emailed link) has the same toggle on both fields", () => {
    render(
      <MemoryRouter initialEntries={["/reset-password?token=abcdefghijklmnop"]}>
        <Routes><Route path="/reset-password" element={<ResetPassword />} /></Routes>
      </MemoryRouter>,
    );
    for (const label of ["New password", "Confirm new password"]) {
      const input = screen.getByLabelText(label);
      const lower = label.charAt(0).toLowerCase() + label.slice(1);
      expect(input).toHaveAttribute("type", "password");
      fireEvent.click(screen.getByRole("button", { name: `Show ${lower}` }));
      expect(input).toHaveAttribute("type", "text");
    }
  });
});

describe("normal account", () => {
  it("opens the dashboard as before", async () => {
    renderApp(ROLES.websiteAdmin, { user: { id: "u2", role: "websiteAdmin", mustChangePassword: false } });
    expect(await screen.findByText(`Dashboard ${ROLES.websiteAdmin}`)).toBeInTheDocument();
  });
});
