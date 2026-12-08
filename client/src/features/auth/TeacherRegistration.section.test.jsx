import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import TeacherRegistration from "./TeacherRegistration";
import * as service from "../../services/staffRegistrationService";

vi.mock("../../services/staffRegistrationService", () => ({
  USER_TYPE_KEYS: { Teacher: "teacher", "Head of Department (HOD)": "hod", "Academic Staff": "academicStaff", "Non-Teaching Staff": "nonTeachingStaff" },
  listRegistrationDepartments: vi.fn(async () => [{ _id: "d1", code: "COM", name: "Commerce", hasHod: true }]),
  registerStaff: vi.fn(async () => ({ message: "ok" })),
  resendStaffOtp: vi.fn(),
  verifyStaffOtp: vi.fn(),
}));

afterEach(cleanup);

const renderForm = () => render(<MemoryRouter><TeacherRegistration /></MemoryRouter>);
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\/]/g, (c) => `\\${c}`);
const field = (label) => screen.getByLabelText(new RegExp(`^${esc(label)}`));
const fill = (label, value) => fireEvent.change(field(label), { target: { value } });

describe("staff registration: Section", () => {
  it("offers All Sections, U.G. and P.G.", async () => {
    renderForm();
    const options = [...field("Section").querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["Select Section", "All Sections", "U.G.", "P.G."]);
  });

  it("is required, and the chosen section is sent to the server as UG / PG / ALL", async () => {
    renderForm();
    await waitFor(() => expect(field("Department").querySelectorAll("option").length).toBe(2));
    fill("User type", "Head of Department (HOD)");
    fill("Department", "Commerce");
    fill("Name", "Asha Patil");
    fill("Designation in Institute", "Professor");
    fill("Email", "asha@demo.example");
    fill("Mobile Number", "9876543210");
    fill("Birth Date (DD/MM/YYYY)", "21/05/1990");
    fill("Password", "Correct-Horse-Battery-9");

    fireEvent.click(screen.getByRole("button", { name: /click to register/i }));
    expect(await screen.findByText("Please select your section.")).toBeTruthy();
    expect(service.registerStaff).not.toHaveBeenCalled();

    fill("Section", "U.G.");
    fireEvent.click(screen.getByRole("button", { name: /click to register/i }));
    await waitFor(() => expect(service.registerStaff).toHaveBeenCalledTimes(1));
    expect(service.registerStaff.mock.calls[0][0]).toMatchObject({ userType: "hod", departmentId: "d1", section: "UG" });
  });
});
