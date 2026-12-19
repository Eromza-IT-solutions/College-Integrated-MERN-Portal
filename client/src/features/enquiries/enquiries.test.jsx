import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContactPage from "../public-website/pages/ContactPage";
import EnquiryContacts from "../admin/website/EnquiryContacts";
import EnquiriesInbox from "./EnquiriesInbox";
import * as api from "../../services/enquiryApi";

// Every call goes through services/enquiryApi, mocked here; the real helpers (apiErrorMessage ...) are kept.
vi.mock("../../services/enquiryApi", async (orig) => ({
  ...(await orig()),
  fetchEnquiryOptions: vi.fn(),
  submitEnquiry: vi.fn(),
  fetchEnquiryContacts: vi.fn(),
  listEnquiries: vi.fn(),
  getEnquiry: vi.fn(),
  updateEnquiry: vi.fn(),
  listManagedEnquiryContacts: vi.fn(),
  createEnquiryContact: vi.fn(),
  updateEnquiryContact: vi.fn(),
  deleteEnquiryContact: vi.fn(),
}));

const OPTIONS = {
  departments: [
    { id: "d-cs", name: "Computer Science", code: "CS" },
    { id: "d-com", name: "Commerce", code: "COM" },
  ],
  programs: [
    { id: "p-bsc", name: "B.Sc. Computer Science", code: "BSCCS", level: "Undergraduate", section: "UG", departmentId: "d-cs" },
    { id: "p-msc", name: "M.Sc. Computer Science", code: "MSCCS", level: "Post Graduate", section: "PG", departmentId: "d-cs" },
    { id: "p-bcom", name: "B.Com.", code: "BCOM", level: "Undergraduate", section: "UG", departmentId: "d-com" },
  ],
};

const CONTACTS = [
  { id: "c1", courseName: "B.Sc. CS", section: "UG", inCharges: ["Ms. Example"], contacts: ["9822000000"], displayOrder: 1 },
  { id: "c2", courseName: "M.Com", section: "PG", inCharges: ["Dr. Example", "Dr. Second"], contacts: ["9822111111", "9822222222"], displayOrder: 1 },
];

/** Axios-like error as services/http.js rejects it: new Error(message, { cause }). */
const apiError = (status, message, errors) =>
  new Error(message, { cause: { response: { status, data: { error: { message, ...(errors ? { errors } : {}) } } } } });

const renderContact = () => render(<MemoryRouter><ContactPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchEnquiryOptions.mockResolvedValue(OPTIONS);
  api.fetchEnquiryContacts.mockResolvedValue(CONTACTS);
});
afterEach(cleanup);

describe("public Contact page: contact table", () => {
  it("shows the database rows per tab with clickable phone numbers", async () => {
    renderContact();
    expect(await screen.findByText("B.Sc. CS")).toBeTruthy();
    expect(screen.getByRole("link", { name: "9822000000" }).getAttribute("href")).toBe("tel:+919822000000");
    expect(screen.queryByText("M.Com")).toBeNull();
    // The old hard-coded list is gone.
    expect(screen.queryByText("Ms. Nazia Maldar")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Post Graduate" }));
    expect(screen.getByText("M.Com")).toBeTruthy();
    expect(screen.getByText("Dr. Second")).toBeTruthy();
    expect(screen.getByRole("link", { name: "9822222222" }).getAttribute("href")).toBe("tel:+919822222222");
  });

  it("shows a friendly empty state", async () => {
    api.fetchEnquiryContacts.mockResolvedValue([]);
    renderContact();
    expect(await screen.findByText("Contact details will be available soon.")).toBeTruthy();
  });

  it("shows an error, not old data, when the list cannot be loaded", async () => {
    api.fetchEnquiryContacts.mockRejectedValue(new Error("Network Error"));
    renderContact();
    expect(await screen.findByText(/Contact details could not be loaded right now/)).toBeTruthy();
    expect(screen.queryByText("B.Sc. CS")).toBeNull();
  });
});

describe("public Contact page: enquiry form", () => {
  const fill = async ({ department = "d-cs", program } = {}) => {
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Rahul Patil" } });
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "rahul@mail.test" } });
    fireEvent.change(screen.getByLabelText("Your phone number"), { target: { value: "98765 43210" } });
    await screen.findByRole("option", { name: "Computer Science" });
    fireEvent.change(screen.getByLabelText("Department"), { target: { value: department } });
    if (program) fireEvent.change(screen.getByLabelText("Course of interest (optional)"), { target: { value: program } });
    fireEvent.change(screen.getByLabelText("Your issue or query"), { target: { value: "I want to know about admission eligibility." } });
  };

  it("lists the courses of the chosen department only, and submits department + course", async () => {
    api.submitEnquiry.mockResolvedValue({ referenceNumber: "ENQ-2026-000001", createdAt: "2026-12-10T10:00:00Z" });
    renderContact();
    await fill({ program: "p-msc" });
    const course = screen.getByLabelText("Course of interest (optional)");
    expect(within(course).queryByRole("option", { name: "B.Com." })).toBeNull();
    expect(within(course).getByRole("option", { name: "M.Sc. Computer Science" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(api.submitEnquiry).toHaveBeenCalledWith({
      name: "Rahul Patil", email: "rahul@mail.test", phone: "9876543210", departmentId: "d-cs", programId: "p-msc",
      message: "I want to know about admission eligibility.",
    }));
    expect(await screen.findByText(/Your reference number is ENQ-2026-000001/)).toBeTruthy();
  });

  it("the course is optional, and Other sends a general enquiry with no course", async () => {
    api.submitEnquiry.mockResolvedValue({ referenceNumber: "ENQ-2026-000002", createdAt: "2026-12-10T10:00:00Z" });
    renderContact();
    await fill({ department: "other" });
    expect(screen.getByLabelText("Course of interest (optional)").disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(api.submitEnquiry).toHaveBeenCalled());
    expect(api.submitEnquiry.mock.calls[0][0]).toMatchObject({ departmentId: "other" });
    expect(api.submitEnquiry.mock.calls[0][0]).not.toHaveProperty("programId");
  });

  it("checks required fields, email and mobile before sending", async () => {
    renderContact();
    await screen.findByRole("option", { name: "Computer Science" });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Enter your name.")).toBeTruthy();
    expect(screen.getByText("Select a department.")).toBeTruthy();
    expect(screen.getByText("Tell us your issue or query.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "bad" } });
    fireEvent.change(screen.getByLabelText("Your phone number"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeTruthy();
    expect(screen.getByText("Enter a valid 10-digit mobile number.")).toBeTruthy();
    expect(api.submitEnquiry).not.toHaveBeenCalled();
  });

  it("shows the server's field errors and duplicate message", async () => {
    renderContact();
    await fill();
    api.submitEnquiry.mockRejectedValueOnce(apiError(400, "Invalid request", [{ field: "phone", message: "Please enter a valid 10-digit mobile number" }]));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Please enter a valid 10-digit mobile number")).toBeTruthy();
    expect(screen.getByText("Please check the highlighted fields and try again.")).toBeTruthy();

    await fill();
    api.submitEnquiry.mockRejectedValueOnce(apiError(409, "We have already received this enquiry (reference ENQ-2026-000001)."));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText(/already received this enquiry/)).toBeTruthy();
  });
});

describe("Website Admin: Enquiry Contacts", () => {
  const MANAGED = [
    { ...CONTACTS[0], isActive: true, program: null },
    { ...CONTACTS[1], isActive: false, program: null },
  ];

  beforeEach(() => {
    api.listManagedEnquiryContacts.mockResolvedValue(MANAGED);
  });

  const tableRow = (course) => screen.getByText(course).closest("tr");

  it("lists the database rows (no sample rows) with their status, and deactivates one", async () => {
    api.updateEnquiryContact.mockResolvedValue({});
    render(<EnquiryContacts />);
    expect(await screen.findByText("B.Sc. CS")).toBeTruthy();
    expect(within(tableRow("B.Sc. CS")).getByText("Active")).toBeTruthy();
    expect(within(tableRow("M.Com")).getByText("Inactive")).toBeTruthy();
    expect(within(tableRow("M.Com")).getByText("Post Graduate · order 1")).toBeTruthy();
    expect(screen.queryByText("M.Sc Maths")).toBeNull(); // the old hard-coded rows are gone
    expect(screen.getByText("Total Contacts").nextElementSibling.textContent).toBe("2");
    fireEvent.click(screen.getByLabelText("Deactivate B.Sc. CS"));
    await waitFor(() => expect(api.updateEnquiryContact).toHaveBeenCalledWith("c1", { isActive: false }));
    await waitFor(() => expect(api.listManagedEnquiryContacts).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Contact deactivated.")).toBeTruthy();
  });

  it("says so when the list cannot be loaded, instead of showing any rows", async () => {
    api.listManagedEnquiryContacts.mockRejectedValueOnce(apiError(500, "Server unavailable"));
    render(<EnquiryContacts />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load the contacts: Server unavailable");
  });

  it("adds a contact: the level is the public tab and numbers are cleaned", async () => {
    api.createEnquiryContact.mockResolvedValue({ id: "c3" });
    render(<EnquiryContacts />);
    await screen.findByText("B.Sc. CS");
    fireEvent.click(screen.getByRole("button", { name: /Add Contact/ }));
    const dialog = screen.getByRole("dialog", { name: "Add Contact" });
    fireEvent.change(within(dialog).getByLabelText(/Course name/), { target: { value: "M.Sc Comp Sc" } });
    expect(within(dialog).getByLabelText(/Display order/).value).toBe("2"); // after the highest order
    fireEvent.change(within(dialog).getByLabelText(/In-charge/), { target: { value: "Saba Shaikh\nSoleha Sayyed" } });
    fireEvent.change(within(dialog).getByLabelText(/Contact numbers/), { target: { value: "83298 82257\n+91 7768027958" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add contact" }));
    await waitFor(() => expect(api.createEnquiryContact).toHaveBeenCalledWith({
      courseName: "M.Sc Comp Sc", section: "PG", inCharges: ["Saba Shaikh", "Soleha Sayyed"], contacts: ["8329882257", "7768027958"],
      displayOrder: 2, isActive: true,
    }));
    expect(await screen.findByText("Contact added.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.listManagedEnquiryContacts).toHaveBeenCalledTimes(2);
  });

  it("refuses a bad number before sending and shows server errors under their fields", async () => {
    render(<EnquiryContacts />);
    await screen.findByText("B.Sc. CS");
    fireEvent.click(screen.getByLabelText("Edit B.Sc. CS"));
    const dialog = screen.getByRole("dialog", { name: "Edit Contact" });
    fireEvent.change(within(dialog).getByLabelText(/Contact numbers/), { target: { value: "12345" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByText("Each phone number must be 10 digits.")).toBeTruthy();
    expect(api.updateEnquiryContact).not.toHaveBeenCalled();

    api.updateEnquiryContact.mockRejectedValueOnce(apiError(409, "This course is already in the contact list for that level.", [{ field: "courseName", message: "Already listed" }]));
    fireEvent.change(within(dialog).getByLabelText(/Contact numbers/), { target: { value: "9822000000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByText("Already listed")).toBeTruthy();
    expect(api.updateEnquiryContact).toHaveBeenCalledWith("c1", {
      courseName: "B.Sc. CS", section: "UG", inCharges: ["Ms. Example"], contacts: ["9822000000"], displayOrder: 1, isActive: true,
    });

    // A refusal without a field (e.g. no permission) is shown on the page; the form stays open.
    api.updateEnquiryContact.mockRejectedValueOnce(apiError(403, "You do not have permission to do this"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("You do not have permission to do this")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Edit Contact" })).toBeTruthy();
  });

  it("deletes a row on the server after the confirmation", async () => {
    api.deleteEnquiryContact.mockResolvedValue({ id: "c2" });
    render(<EnquiryContacts />);
    await screen.findByText("M.Com");
    fireEvent.click(screen.getByLabelText("Delete M.Com"));
    const dialog = screen.getByRole("dialog", { name: "Delete contact?" });
    expect(api.deleteEnquiryContact).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete contact" }));
    await waitFor(() => expect(api.deleteEnquiryContact).toHaveBeenCalledWith("c2"));
    expect(await screen.findByText("Contact deleted.")).toBeTruthy();
    expect(api.listManagedEnquiryContacts).toHaveBeenCalledTimes(2);

    api.deleteEnquiryContact.mockRejectedValueOnce(apiError(404, "Contact not found"));
    fireEvent.click(screen.getByLabelText("Delete M.Com"));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Delete contact?" })).getByRole("button", { name: "Delete contact" }));
    expect(await screen.findByText("Contact not found")).toBeTruthy();
  });
});

describe("Enquiries inbox (HOD / admins)", () => {
  const ROW = {
    _id: "e1", referenceNumber: "ENQ-2026-000001", name: "Rahul Patil", email: "rahul@mail.test", phone: "9876543210",
    departmentName: "Computer Science", programName: "B.Sc. Computer Science", message: "I want to know about admission eligibility.",
    status: "assigned", createdAt: "2026-12-10T10:00:00Z", notes: [],
  };

  it("opens the enquiry named in the notification link, updates the status and adds a note", async () => {
    api.listEnquiries.mockResolvedValue({ rows: [ROW], meta: { totalPages: 1 } });
    api.getEnquiry.mockResolvedValue(ROW);
    api.updateEnquiry.mockResolvedValue({ ...ROW, status: "inProgress", notes: [{ _id: "n1", text: "Called back.", byName: "HOD", at: "2026-12-10T11:00:00Z" }] });
    render(
      <MemoryRouter initialEntries={["/hod/enquiries?ref=ENQ-2026-000001"]}>
        <EnquiriesInbox />
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.listEnquiries).toHaveBeenCalledWith(expect.objectContaining({ reference: "ENQ-2026-000001" })));
    const dialog = await screen.findByRole("dialog", { name: "Enquiry details" });
    expect(await within(dialog).findByText("I want to know about admission eligibility.")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: /9876543210/ }).getAttribute("href")).toBe("tel:+919876543210");

    fireEvent.change(within(dialog).getByLabelText("Update status"), { target: { value: "inProgress" } });
    fireEvent.change(within(dialog).getByLabelText("Internal note"), { target: { value: "Called back." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.updateEnquiry).toHaveBeenCalledWith("e1", { status: "inProgress", note: "Called back." }));
    expect(await within(dialog).findByText("Called back.")).toBeTruthy();
  });

  it("shows empty and error states", async () => {
    api.listEnquiries.mockResolvedValueOnce({ rows: [], meta: { totalPages: 1 } });
    render(<MemoryRouter><EnquiriesInbox /></MemoryRouter>);
    expect(await screen.findByText("No enquiries found.")).toBeTruthy();
    cleanup();
    api.listEnquiries.mockRejectedValueOnce(new Error("You do not have permission to do this"));
    render(<MemoryRouter><EnquiriesInbox /></MemoryRouter>);
    expect(await screen.findByText(/Could not load enquiries: You do not have permission/)).toBeTruthy();
  });
});
