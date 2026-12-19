import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../services/admissionAdminApi", async () => {
  const { createAdmissionApiMock } = await import("../../../test/admissionApiFixture");
  return createAdmissionApiMock();
});

import * as api from "../../../services/admissionAdminApi";
import ManageApplications from "./ManageApplications";
import FeesPayments from "./FeesPayments";

const renderPage = (page, url = "/admission-admin/applications") =>
  render(<MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>);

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

// Manage Applications is the one screen for the whole review (it replaced the separate Verify Documents and
// Admission Status pages). Its Review panel has three tabs: Details, Documents and Mark Status.
describe("Manage Applications (one review screen)", () => {
  const dialog = () => screen.getByRole("dialog");
  const TAB_OF = { "Submitted Details": /^details/i, "Verify Documents": /^documents/i, "Mark Status": /^mark status/i };
  // Opens the tab that holds the section (if it is not open yet) and returns the section.
  const section = (heading) => {
    const tab = within(dialog()).getByRole("tab", { name: TAB_OF[heading] });
    if (tab.getAttribute("aria-selected") !== "true") fireEvent.click(tab);
    return within(dialog()).getByText(heading, { selector: "h4" }).closest("section");
  };

  it("asks the server with filters and pages, and lists documents and status together", async () => {
    renderPage(<ManageApplications />);
    await screen.findByText("Aarav Sharma");
    expect(api.fetchApplications).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 5, status: expect.stringContaining("submitted") }),
    );
    const aarav = screen.getByText("Aarav Sharma").closest("tr");
    expect(within(aarav).getByText("Verified")).toBeInTheDocument(); // documents
    expect(within(aarav).getByText("8/8")).toBeInTheDocument();
    expect(within(aarav).getByText("Documents Verified")).toBeInTheDocument(); // admission status
    const rahul = screen.getByText("Rahul Patil").closest("tr");
    expect(within(rahul).getByText("Pending")).toBeInTheDocument();
    expect(within(rahul).getByText("Application Submitted")).toBeInTheDocument();
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();
  });

  it("the Review panel shows the submitted details, the documents and the status, one tab at a time", async () => {
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /review/i);

    expect(await within(dialog()).findByText("Father's Full Name (As per documents)")).toBeInTheDocument();
    expect(await within(dialog()).findByText("Ramesh Sharma")).toBeInTheDocument();
    expect(within(dialog()).getByText("City Junior College")).toBeInTheDocument();
    expect(within(dialog()).queryByText("Verify Documents", { selector: "h4" })).not.toBeInTheDocument(); // one tab at a time
    expect(await within(section("Verify Documents")).findByText("Passport Photo")).toBeInTheDocument();
    expect(within(section("Mark Status")).getByRole("button", { name: /approve application/i })).toBeEnabled();
    expect(api.fetchApplication).toHaveBeenCalledWith("app-1");
    expect(api.fetchApplicationDocuments).toHaveBeenCalledWith("app-1");
  });

  it("approves through the workflow: subjects first, then the form", async () => {
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /review/i);
    fireEvent.click(within(section("Mark Status")).getByRole("button", { name: /approve application/i }));
    await waitFor(() => expect(api.approveApplication).toHaveBeenCalledWith("app-1"));
    expect(api.approveSubjects).toHaveBeenCalledWith("app-1");
    expect(await screen.findByText(/admission fee is now due/i)).toBeInTheDocument();
  });

  it("verifies the documents and approves the application without leaving the panel", async () => {
    renderPage(<ManageApplications />);
    await openRow("Rahul Patil", /review/i);
    const approve = within(section("Mark Status")).getByRole("button", { name: /approve application/i });
    expect(approve).toBeDisabled(); // documents not approved yet
    expect(within(section("Mark Status")).getByText(/approve the documents before approving/i)).toBeInTheDocument();

    await within(section("Verify Documents")).findByText("Passport Photo");
    fireEvent.click(within(section("Verify Documents")).getByRole("button", { name: /verify all & approve documents/i }));
    await waitFor(() => expect(api.approveDocuments).toHaveBeenCalledWith("app-2"));
    expect(api.verifyDocument).toHaveBeenCalledWith("doc-1", { approve: true });

    await waitFor(() =>
      expect(within(section("Mark Status")).getByRole("button", { name: /approve application/i })).toBeEnabled(),
    );
    fireEvent.click(within(section("Mark Status")).getByRole("button", { name: /approve application/i }));
    await waitFor(() => expect(api.approveApplication).toHaveBeenCalledWith("app-2"));
  });

  it("verifies a real uploaded document and offers no action for a missing one", async () => {
    renderPage(<ManageApplications />);
    await openRow("Rahul Patil", /review/i);
    section("Verify Documents");
    const photo = await screen.findByTestId("document-photo");
    fireEvent.click(within(photo).getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(api.verifyDocument).toHaveBeenCalledWith("doc-1", { approve: true }));

    const aadhaar = screen.getByTestId("document-aadhaar");
    expect(within(aadhaar).getByText("Missing")).toBeInTheDocument();
    expect(within(aadhaar).queryByRole("button", { name: "Verify" })).not.toBeInTheDocument();
  });

  it("lists the server's checklist: missing only for required, optional uploads, reviewer and reject reason", async () => {
    api.fetchApplicationDocuments.mockResolvedValue({
      documents: [],
      checklist: [
        { type: "photo", label: "Passport Size Photo", required: true, uploaded: true, state: "pending", documentId: "doc-1", fileName: "me.jpg", mimeType: "image/jpeg" },
        {
          type: "casteCertificate", label: "Caste Certificate", required: true, uploaded: true, state: "rejected", documentId: "doc-2",
          fileName: "caste.pdf", mimeType: "application/pdf", reviewNote: "Name does not match", reviewedAt: "2026-06-02T10:00:00Z", reviewedBy: { id: "u9", name: "Office Clerk" },
        },
        { type: "nonCreamyLayer", label: "Non-Creamy Layer Certificate", required: true, uploaded: false, state: "missing" },
        { type: "addressProof", label: "Address Proof", required: false, uploaded: true, state: "pending", documentId: "doc-3", fileName: "bill.pdf", mimeType: "application/pdf" },
        { type: "signature", label: "Scanned Signature", required: false, uploaded: false, state: "notUploaded" },
      ],
    });
    renderPage(<ManageApplications />);
    await openRow("Rahul Patil", /review/i);
    section("Verify Documents");

    const caste = await screen.findByTestId("document-casteCertificate");
    expect(within(caste).getByText("Rejected")).toBeInTheDocument();
    expect(within(caste).getByText(/Reason: Name does not match · Rejected by Office Clerk on/)).toBeInTheDocument();
    expect(within(screen.getByTestId("document-nonCreamyLayer")).getByText("Missing")).toBeInTheDocument();
    expect(screen.getByText("Address Proof (optional)")).toBeInTheDocument();
    expect(screen.queryByText(/Scanned Signature/)).not.toBeInTheDocument(); // optional and not uploaded: not listed
    expect(within(section("Verify Documents")).getAllByText("Rejected").length).toBeGreaterThan(0); // the panel badge
  });

  it("needs a reason to reject or send back; cancelling the prompt sends nothing", async () => {
    const prompt = vi.spyOn(window, "prompt");
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /review/i);
    const status = section("Mark Status");

    prompt.mockReturnValueOnce(null);
    fireEvent.click(within(status).getByRole("button", { name: /^reject$/i }));
    expect(api.rejectApplication).not.toHaveBeenCalled();

    prompt.mockReturnValueOnce("Marks below cut-off");
    fireEvent.click(within(status).getByRole("button", { name: /^reject$/i }));
    await waitFor(() => expect(api.rejectApplication).toHaveBeenCalledWith("app-1", "Marks below cut-off"));

  });

  it("sends the form back for correction with what to fix", async () => {
    vi.spyOn(window, "prompt").mockReturnValueOnce("Upload a clear 12th marksheet");
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /review/i);
    fireEvent.click(within(section("Mark Status")).getByRole("button", { name: /send back for correction/i }));
    await waitFor(() => expect(api.returnApplication).toHaveBeenCalledWith("app-1", "Upload a clear 12th marksheet"));
    expect(await screen.findByText(/sent back to the applicant for correction/i)).toBeInTheDocument();
    expect(await within(dialog()).findByText("Returned for Correction", { selector: "span" })).toBeInTheDocument();
  });

  it("offers only the status steps allowed from the current status", async () => {
    renderPage(<ManageApplications />);
    await openRow("Aarav Sharma", /review/i);
    const status = section("Mark Status");
    expect(within(status).getByRole("button", { name: /put on hold/i })).toBeInTheDocument();
    expect(within(status).queryByRole("button", { name: /hard copy/i })).not.toBeInTheDocument();
    expect(within(status).queryByRole("button", { name: /cancel admission/i })).not.toBeInTheDocument();
  });

  it("a summary card filters the list (Documents to Verify)", async () => {
    renderPage(<ManageApplications />);
    await screen.findByText("Aarav Sharma");
    fireEvent.click(screen.getByRole("button", { name: /documents to verify/i }));
    await waitFor(() =>
      expect(api.fetchApplications).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "submitted,waitlisted", documentStatus: "pending", page: 1 }),
      ),
    );
  });

  it("opens with the documents filter from an old Verify Documents link", async () => {
    renderPage(<ManageApplications />, "/admission-admin/applications?documents=Pending");
    await screen.findByText("Aarav Sharma");
    expect(api.fetchApplications).toHaveBeenCalledWith(expect.objectContaining({ documentStatus: "pending" }));
    expect(screen.getByRole("combobox", { name: /filter by documents/i })).toHaveValue("Pending");
  });

  it("has Details, Documents and Mark Status tabs and no Previous / Next buttons", async () => {
    renderPage(<ManageApplications />);
    await openRow("Rahul Patil", /review/i);
    const tabs = within(dialog()).getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Details", "Documents", "Mark Status"]);
    expect(within(dialog()).getByRole("tab", { name: /^details/i })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog()).queryByRole("button", { name: /^(previous|next)$/i })).not.toBeInTheDocument();

    // From Mark Status, the hint takes the admin to the Documents tab.
    fireEvent.click(within(dialog()).getByRole("tab", { name: /mark status/i }));
    fireEvent.click(within(dialog()).getByRole("button", { name: /go to documents/i }));
    expect(within(dialog()).getByRole("tab", { name: /^documents/i })).toHaveAttribute("aria-selected", "true");
    expect(await within(dialog()).findByTestId("document-photo")).toBeInTheDocument();
  });
});

describe("Fees & Payments", () => {
  it("lists the courses by full name, and opening one shows its subjects", async () => {
    renderPage(<FeesPayments />);
    const course = await screen.findByRole("button", { name: /Bachelor of Computer Applications/ });
    expect(course).toHaveAttribute("aria-expanded", "false");
    expect(within(course).queryByText("BCA")).not.toBeInTheDocument();
    expect(screen.queryByText(/Operating Systems/)).not.toBeInTheDocument();
    // The fee of each year, and the years that still have none.
    expect(within(course).getByText("Year 1: ₹45,000")).toBeInTheDocument();
    expect(within(course).getByText("Year 2: Not set")).toBeInTheDocument();
    fireEvent.click(course);
    expect(course).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Operating Systems/).textContent).toBe("BCA106 - Operating Systems");
    fireEvent.click(course);
    expect(screen.queryByText(/Operating Systems/)).not.toBeInTheDocument();
  });

  const dialog = () => within(screen.getByRole("dialog"));
  async function openAddFee(course) {
    renderPage(<FeesPayments />);
    await screen.findByRole("button", { name: /Bachelor of Computer Applications/ });
    fireEvent.click(screen.getByRole("button", { name: /add fee structure/i }));
    await dialog().findByRole("option", { name: "B.A. Marathi" });
    fireEvent.change(dialog().getByLabelText("Course *"), { target: { value: course } });
  }

  it("a course without subjects needs one before its fee; both are then saved together", async () => {
    await openAddFee("prog-2");
    expect(await dialog().findByText(/no subjects in semester 1 yet/i)).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: /next/i }));
    expect(dialog().getByText(/add at least one subject first/i)).toBeInTheDocument();
    expect(dialog().queryByLabelText(/fee amount/i)).not.toBeInTheDocument();

    fireEvent.change(dialog().getByLabelText("Subject code"), { target: { value: "MAR101" } });
    fireEvent.change(dialog().getByLabelText("Subject name"), { target: { value: "Marathi Literature" } });
    fireEvent.click(dialog().getByRole("button", { name: "Add subject" }));
    expect(dialog().getByText(/Marathi Literature/)).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: /next/i }));

    fireEvent.click(dialog().getByRole("button", { name: /save/i }));
    expect(dialog().getByText(/enter the fee amount/i)).toBeInTheDocument();
    fireEvent.change(dialog().getByLabelText(/fee amount/i), { target: { value: "5500.50" } });
    fireEvent.click(dialog().getByRole("button", { name: /save/i }));
    await waitFor(() => expect(api.addAdmissionFeeStructure).toHaveBeenCalledWith({
      academicYearId: "year-1", programId: "prog-2", yearOfStudy: 1, divisionType: "P.N.G.", feesCategory: "PAYING", amountPaise: 550050, subjectIds: [],
      subjects: [{ code: "MAR101", name: "Marathi Literature", semester: 1, category: "major" }],
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("lists the subjects of the course per semester with their codes, Major ones already ticked", async () => {
    await openAddFee("prog-1");
    expect(await dialog().findByRole("checkbox", { name: /BCA101 - C Programming/ })).toBeChecked();
    expect(dialog().getAllByRole("checkbox")).toHaveLength(2); // semester 1 only
    const optional = dialog().getByRole("checkbox", { name: /EVS101/ });
    expect(optional).not.toBeChecked();
    fireEvent.click(optional);
    fireEvent.change(dialog().getByLabelText("Search subjects"), { target: { value: "evs" } });
    expect(dialog().getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.change(dialog().getByLabelText("Search subjects"), { target: { value: "" } });
    fireEvent.click(dialog().getByRole("button", { name: "Semester 2" }));
    const second = dialog().getByRole("checkbox", { name: /BCA201/ });
    expect(second).toBeChecked();
    fireEvent.click(second);
    fireEvent.click(dialog().getByRole("button", { name: /next/i }));
    fireEvent.change(dialog().getByLabelText(/fee amount/i), { target: { value: "5000" } });
    fireEvent.click(dialog().getByRole("button", { name: /save/i }));
    await waitFor(() => expect(api.addAdmissionFeeStructure).toHaveBeenCalledWith(expect.objectContaining({ programId: "prog-1", subjectIds: ["sub-1", "sub-2"], subjects: [] })));
  });

  it("a course that has subjects goes on to the fee, and a refused fee keeps the form open with the reason", async () => {
    api.addAdmissionFeeStructure.mockRejectedValueOnce(new Error("This course already has a fee"));
    await openAddFee("prog-1");
    expect(await dialog().findByText("BCA101")).toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: /next/i }));
    fireEvent.change(dialog().getByLabelText(/fee amount/i), { target: { value: "5000" } });
    fireEvent.click(dialog().getByRole("button", { name: /save/i }));
    expect(await dialog().findByText("This course already has a fee")).toBeInTheDocument();
  });

  it("never lets the office mark a payment as paid", async () => {
    renderPage(<FeesPayments />);
    await openRow("Zoya Shaikh", /view/i);
    expect(screen.queryByText(/mark as paid/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download receipt/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request refund/i })).not.toBeInTheDocument();
  });

  it("downloads the receipt of a paid payment and offers no refund action", async () => {
    renderPage(<FeesPayments />);
    await openRow("Aarav Sharma", /view/i);
    fireEvent.click(screen.getByRole("button", { name: /download receipt/i }));
    expect(api.downloadAdmissionReceipt).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /refund/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/refund requests/i)).not.toBeInTheDocument();
  });
});
