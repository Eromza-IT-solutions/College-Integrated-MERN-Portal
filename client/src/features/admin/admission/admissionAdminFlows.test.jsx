import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../services/admissionAdminApi", async () => {
  const { createAdmissionApiMock } = await import("../../../test/admissionApiFixture");
  return createAdmissionApiMock();
});

import * as api from "../../../services/admissionAdminApi";
import ManageApplications from "./ManageApplications";
import VerifyDocuments from "./VerifyDocuments";
import AdmissionStatus from "./AdmissionStatus";
import FeesPayments from "./FeesPayments";

const renderPage = (page) => render(<MemoryRouter>{page}</MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openRow(name, buttonName) {
  const cell = await screen.findByText(name);
  const row = cell.closest("tr");
  fireEvent.click(within(row).getByRole("button", { name: buttonName }));
}

describe("Manage Applications", () => {
  it("asks the server with filters and pages instead of using local data", async () => {
    renderPage(<ManageApplications />);
    await screen.findByText("Aarav Sharma");
    expect(api.fetchApplications).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 5, status: expect.stringContaining("submitted") }),
    );
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();
  });

  it("shows every submitted detail in the View panel, not only the table columns", async () => {
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /view/i);

    expect(await screen.findByText("Father's Full Name (As per documents)")).toBeInTheDocument();
    expect(await screen.findByText("Ramesh Sharma")).toBeInTheDocument();
    expect(screen.getByText("Last Attended Institute Name")).toBeInTheDocument();
    expect(screen.getByText("City Junior College")).toBeInTheDocument();
    expect(screen.getByText("Uploaded — photo.jpg (Pending)")).toBeInTheDocument();
  });

  it("approves through the workflow: subjects first, then the form", async () => {
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /view/i);
    fireEvent.click(screen.getByRole("button", { name: /approve application/i }));
    await waitFor(() => expect(api.approveApplication).toHaveBeenCalledWith("app-1"));
    expect(api.approveSubjects).toHaveBeenCalledWith("app-1");
    expect(await screen.findByText(/admission fee is now due/i)).toBeInTheDocument();
  });

  it("does not approve before the documents are approved", async () => {
    renderPage(<ManageApplications />);
    await openRow("Rahul Patil", /view/i);
    fireEvent.click(screen.getByRole("button", { name: /approve application/i }));
    expect(await screen.findByText(/approve this applicant's documents first/i)).toBeInTheDocument();
    expect(api.approveApplication).not.toHaveBeenCalled();
  });

  it("needs a reason to reject or return; cancelling the prompt sends nothing", async () => {
    const prompt = vi.spyOn(window, "prompt");
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /view/i);

    prompt.mockReturnValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: /^reject$/i }));
    expect(api.rejectApplication).not.toHaveBeenCalled();

    prompt.mockReturnValueOnce("Marks below cut-off");
    fireEvent.click(screen.getByRole("button", { name: /^reject$/i }));
    await waitFor(() => expect(api.rejectApplication).toHaveBeenCalledWith("app-1", "Marks below cut-off"));
  });
});

describe("Verify Documents", () => {
  it("verifies a real uploaded document and offers no action for a missing one", async () => {
    renderPage(<VerifyDocuments />);
    await openRow("Rahul Patil", /review/i);
    const photo = (await screen.findByText("Passport Photo")).closest("div.flex.flex-col");
    fireEvent.click(within(photo).getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(api.verifyDocument).toHaveBeenCalledWith("doc-1", { approve: true }));

    const aadhaar = screen.getByText("Aadhaar Card").closest("div.flex.flex-col");
    expect(within(aadhaar).getByText("Missing")).toBeInTheDocument();
    expect(within(aadhaar).queryByRole("button", { name: "Verify" })).not.toBeInTheDocument();
  });
});

describe("Admission Status", () => {
  it("offers only the steps allowed from the current status", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("Not eligible");
    renderPage(<AdmissionStatus />);
    await openRow("Aarav Sharma", /track/i);
    const select = screen.getByRole("option", { name: "Choose an action…" }).closest("select");
    expect(screen.getByRole("option", { name: /approve application/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /hard copy/i })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "reject" } });
    await waitFor(() => expect(api.rejectApplication).toHaveBeenCalledWith("app-1", "Not eligible"));
  });
});

describe("Fees & Payments", () => {
  it("never lets the office mark a payment as paid", async () => {
    renderPage(<FeesPayments />);
    await openRow("Zoya Shaikh", /view/i);
    expect(screen.queryByText(/mark as paid/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download receipt/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request refund/i })).not.toBeInTheDocument();
  });

  it("requests a refund for a paid payment in paise; the decision is left to the Super Admin", async () => {
    vi.spyOn(window, "prompt").mockReturnValueOnce("5000").mockReturnValueOnce("Admission cancelled");
    renderPage(<FeesPayments />);
    await openRow("Aarav Sharma", /view/i);
    fireEvent.click(screen.getByRole("button", { name: /download receipt/i }));
    expect(api.downloadAdmissionReceipt).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /request refund/i }));
    await waitFor(() =>
      expect(api.requestAdmissionRefund).toHaveBeenCalledWith({ paymentId: "pay-1", amountPaise: 500000, reason: "Admission cancelled" }),
    );
    expect(await screen.findByText(/after the Super Admin approves/i)).toBeInTheDocument();
  });
});
