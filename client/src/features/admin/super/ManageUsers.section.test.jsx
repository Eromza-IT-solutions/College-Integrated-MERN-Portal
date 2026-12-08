import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ManageUsers from "./ManageUsers";
import * as userApi from "../../../services/userAdminApi";

// The API is mocked; the page must show what the API returns and send only what changed.
let rows;
vi.mock("../../../services/userAdminApi", async (importOriginal) => ({
  ...(await importOriginal()),
  listUsers: vi.fn(async () => rows),
  updateUser: vi.fn(async (id, body) => ({ _id: id, ...body })),
  createUser: vi.fn(),
  deactivateUser: vi.fn(),
}));
vi.mock("../../../services/staffRegistrationService", () => ({
  listStaffRegistrations: vi.fn(async () => []),
  approveStaffRegistration: vi.fn(),
  rejectStaffRegistration: vi.fn(),
}));
vi.mock("../../../services/catalogService", () => ({
  listDepartments: vi.fn(async () => ({ rows: [{ _id: "dCom", name: "Commerce" }, { _id: "dSci", name: "Science" }] })),
}));

beforeEach(() => {
  rows = [
    { _id: "u1", fullName: "Commerce Hod", email: "hod@college.test", role: "hod", departmentId: "dCom", academicSection: "UG", status: "active", registration: { state: "approved" } },
    { _id: "u2", fullName: "Science Teacher", email: "teach@college.test", role: "teacher", departmentId: "dSci", status: "active" }, // no section saved
    { _id: "u3", fullName: "Web Admin", email: "web@college.test", role: "websiteAdmin", status: "active" },
  ];
  vi.clearAllMocks();
});
afterEach(cleanup);

const renderPage = async () => {
  render(<MemoryRouter><ManageUsers /></MemoryRouter>);
  await screen.findByLabelText("View Commerce Hod");
};
const details = () => screen.getByRole("heading", { level: 3 }).parentElement;

describe("Manage Users: panel filter", () => {
  it("starts filtered to the role passed by a panel's Manage action", async () => {
    render(
      <MemoryRouter initialEntries={["/super-admin/users?role=websiteAdmin"]}>
        <ManageUsers />
      </MemoryRouter>,
    );
    expect(await screen.findByLabelText("View Web Admin")).toBeTruthy();
    expect(screen.getByLabelText("Filter by role").value).toBe("Website Admin");
    expect(screen.queryByLabelText("View Commerce Hod")).toBeNull();
    expect(screen.queryByLabelText("View Science Teacher")).toBeNull();
  });
});

describe("Manage Users: academic section", () => {
  it("shows the saved section and department in User Details; no section without one = All Sections; none for admins", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText("View Commerce Hod"));
    expect(within(details()).getByText("Commerce")).toBeTruthy();
    expect(within(details()).getByText("U.G.")).toBeTruthy();
    fireEvent.click(within(details()).getByText("Close"));

    fireEvent.click(screen.getByLabelText("View Science Teacher"));
    expect(within(details()).getByText("Science")).toBeTruthy();
    expect(within(details()).getByText("All Sections")).toBeTruthy();
    fireEvent.click(within(details()).getByText("Close"));

    fireEvent.click(screen.getByLabelText("View Web Admin"));
    expect(within(details()).queryByText(/Academic section/)).toBeNull();
  });

  it("edit: HOD U.G. -> P.G. sends academicSection through PATCH /admin/users/:id", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText("Edit Commerce Hod"));
    const select = screen.getByLabelText("Academic section");
    expect(select.value).toBe("UG");
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["All Sections", "U.G.", "P.G."]);
    fireEvent.change(select, { target: { value: "PG" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(userApi.updateUser).toHaveBeenCalledTimes(1));
    expect(userApi.updateUser).toHaveBeenCalledWith("u1", expect.objectContaining({ academicSection: "PG" }));
    expect(userApi.updateUser.mock.calls[0][1]).not.toHaveProperty("departmentId");
    await waitFor(() => expect(userApi.listUsers).toHaveBeenCalledTimes(2)); // reloaded from the server after saving
  });

  it("edit without changing the section does not send it; admin accounts have no section control", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText("Edit Science Teacher"));
    expect(screen.getByLabelText("Academic section").value).toBe("ALL");
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(userApi.updateUser).toHaveBeenCalledTimes(1));
    expect(userApi.updateUser.mock.calls[0][1]).not.toHaveProperty("academicSection");

    fireEvent.click(await screen.findByLabelText("Edit Web Admin"));
    expect(screen.queryByLabelText("Academic section")).toBeNull();
  });
});
