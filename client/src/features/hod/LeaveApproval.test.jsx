import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LeaveApproval from "./LeaveApproval";
import * as staffApi from "../../services/staffApi";

vi.mock("../../services/staffApi", async (orig) => ({
  ...(await orig()),
  listLeaves: vi.fn(async () => [
    { _id: "665f00000000000000000001", userId: { fullName: "Asha Rao", email: "asha@college.example" }, type: "medical", fromDate: "2026-12-10", toDate: "2026-12-11", days: 2, reason: "Fever", status: "pending" },
    { _id: "665f00000000000000000002", userId: { fullName: "Ravi Kale", email: "ravi@college.example" }, type: "casual", fromDate: "2026-12-01", toDate: "2026-12-01", days: 1, reason: "Personal", status: "approved" },
  ]),
  decideLeave: vi.fn(async () => ({})),
}));

afterEach(cleanup);

describe("HOD leave approval", () => {
  it("shows only real leave requests (no demo records) and approves a pending one through the API", async () => {
    render(<LeaveApproval />);
    expect(await screen.findByText("Asha Rao")).toBeTruthy();
    expect(screen.getByText("Ravi Kale")).toBeTruthy();
    expect(screen.queryByText(/Demo/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Add Leave Request/i })).toBeNull();

    fireEvent.click(screen.getByLabelText("View Asha Rao"));
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(staffApi.decideLeave).toHaveBeenCalledWith("665f00000000000000000001", { approve: true }));
    await waitFor(() => expect(staffApi.listLeaves).toHaveBeenCalledTimes(2)); // reloaded after the decision
  });

  it("an already decided request cannot be decided again; the student tab has no data", async () => {
    render(<LeaveApproval />);
    fireEvent.click(await screen.findByLabelText("View Ravi Kale"));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1));
    fireEvent.click(screen.getByRole("button", { name: /Student Leave/ }));
    expect(await screen.findByText(/Students cannot apply for leave in the portal yet/)).toBeTruthy();
    expect(screen.queryByText(/Demo Student/)).toBeNull();
  });
});
