import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchInstallmentRequests: vi.fn(), decideInstallmentRequest: vi.fn() }));
vi.mock("../../../services/installmentsApi", () => api);

import InstallmentApproval from "./InstallmentApproval";

const REQUEST = {
  _id: "req-1", applicationId: "app-1", installments: 3, feeAmountPaise: 1000000, amountsPaise: [333400, 333300, 333300],
  subject: "Request for installments", message: "My family cannot pay at once.", status: "requested", createdAt: "2026-12-19T10:00:00Z",
  studentName: "Demo Student", email: "demo@student-mail.in", applicationNumber: "APP-1", program: "B.Com.", decisionNote: "",
  className: "S.Y.", registrationId: "ABCDEF123456", rollNumber: "BDPCMM-SY-001", enrollmentNumber: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  api.fetchInstallmentRequests.mockResolvedValue({ items: [REQUEST], meta: { totalPages: 1, counts: { requested: 1, approved: 4, rejected: 2 } } });
  api.decideInstallmentRequest.mockResolvedValue({});
});
afterEach(cleanup);

const open = async () => {
  render(<InstallmentApproval />);
  fireEvent.click(await screen.findByRole("button", { name: /review/i }));
  return screen.getByRole("dialog");
};

it("lists the pending requests and shows the student's message", async () => {
  const dialog = await open();
  expect(api.fetchInstallmentRequests).toHaveBeenCalledWith({ page: 1, limit: 10, status: "requested" });
  expect(within(dialog).getByText("My family cannot pay at once.")).toBeInTheDocument();
  expect(within(dialog).getByText("1. ₹3,334")).toBeInTheDocument();
  for (const text of ["APP-1", "ABCDEF123456", "S.Y.", "BDPCMM-SY-001"]) expect(within(dialog).getByText(text)).toBeInTheDocument();
  expect(within(dialog).getByText("Enrollment No.").nextSibling).toHaveTextContent("Not assigned yet");
});

it("approves a request and reloads the list", async () => {
  fireEvent.click(within(await open()).getByRole("button", { name: /approve/i }));
  await waitFor(() => expect(api.decideInstallmentRequest).toHaveBeenCalledWith("req-1", { approve: true, note: "" }));
  expect(await screen.findByRole("status")).toHaveTextContent(/approved.*informed by email and notification/i);
  await waitFor(() => expect(api.fetchInstallmentRequests).toHaveBeenCalledTimes(2));
});

it("needs a reason to reject", async () => {
  const dialog = await open();
  fireEvent.click(within(dialog).getByRole("button", { name: /reject/i }));
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/reason/i);
  expect(api.decideInstallmentRequest).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText(/note to the student/i), { target: { value: "Form is incomplete." } });
  fireEvent.click(within(dialog).getByRole("button", { name: /reject/i }));
  await waitFor(() => expect(api.decideInstallmentRequest).toHaveBeenCalledWith("req-1", { approve: false, note: "Form is incomplete." }));
});
