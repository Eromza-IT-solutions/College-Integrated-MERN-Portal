import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const paper = (id, code, name, compulsory, studentCount) => ({ _id: id, code, name, category: compulsory ? "major" : "minor", compulsory, maxMarks: 100, studentCount });
const COURSES = [
  { _id: "prog-bcom", name: "B.Com.", semesters: [
    { semester: 1, papers: [paper("fa", "BC101", "Financial Accounting", true, 3), paper("en", "BC102", "English", false, 1)] },
    { semester: 3, papers: [paper("ca", "BC301", "Cost Accounting", true, 2)] },
  ] },
  { _id: "prog-bca", name: "BCA", semesters: [{ semester: 2, papers: [paper("ds", "CA201", "Data Structures", true, 1)] }] },
];
const STUDENTS = [
  { _id: "st1", name: "Student One", rollNumber: "BCOM-SY-001", programId: "prog-bcom", programName: "B.Com.", semester: 3, status: "registered",
    papers: [{ _id: "fa", code: "BC101", name: "Financial Accounting", semester: 1, cleared: false, registered: true }, { _id: "en", code: "BC102", name: "English", semester: 1, cleared: true, registered: false }] },
  { _id: "st2", name: "Student Two", rollNumber: "BCA-FY-002", programId: "prog-bca", programName: "BCA", semester: 2, status: "pending",
    papers: [{ _id: "ds", code: "CA201", name: "Data Structures", semester: 2, cleared: false, registered: false }] },
];
const subject = (_id, code, name) => ({ _id, code, name, maxInternal: 40, maxExternal: 60 });
const EXAM = {
  _id: "bx1", name: "Backlog Exam", isBacklog: true, programId: "prog-bcom", semester: 3, academicYearId: "y2", status: "draft",
  formOpensAt: "2099-01-01T00:00:00.000Z", formClosesAt: "2099-01-10T00:00:00.000Z",
  examStartsAt: "2099-02-02T00:00:00.000Z", examEndsAt: "2099-02-20T00:00:00.000Z",
  schedule: [{ subjectId: "ca", date: "2099-02-02T00:00:00.000Z", startTime: "10:00", endTime: "13:00", room: "R1" }],
};

vi.mock("../../../services/adminApi", () => ({
  fetchExams: vi.fn(), fetchBacklog: vi.fn(), fetchExamReference: vi.fn(),
  createExam: vi.fn(async (body) => ({ _id: "new", ...body })),
  updateExam: vi.fn(async (id, body) => ({ _id: id, ...body })),
}));
import { createExam, fetchBacklog, fetchExamReference, fetchExams, updateExam } from "../../../services/adminApi";
import BacklogManagement from "./BacklogManagement";

beforeEach(() => {
  fetchExams.mockResolvedValue([]);
  fetchBacklog.mockResolvedValue({ courses: COURSES, students: STUDENTS });
  fetchExamReference.mockResolvedValue({
    programs: COURSES.map(({ _id, name }) => ({ _id, name })),
    academicYears: [{ _id: "y2", label: "2026-27", status: "current" }, { _id: "y1", label: "2025-26", status: "completed" }],
    subjects: [subject("fa", "BC101", "Financial Accounting"), subject("en", "BC102", "English"), subject("ca", "BC301", "Cost Accounting"), subject("ds", "CA201", "Data Structures")],
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const dialog = () => within(screen.getByRole("dialog"));
const set = (label, value) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });
const options = (label) => within(dialog().getByLabelText(label)).getAllByRole("option").map((o) => o.textContent);
const papers = () => dialog().getAllByRole("checkbox").map((b) => [b.closest("label").textContent, b.checked, b.disabled]);
async function openAdd() {
  render(<BacklogManagement />);
  const add = await screen.findByRole("button", { name: /Add Paper/ });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
}
const fillDates = () => {
  set(/Examination name/, "Backlog Examination 2026-27");
  set(/form opens/, "2027-01-01");
  set(/form closes/, "2027-01-10");
  set(/Papers start/, "2027-01-16"); // a Saturday
  set(/Papers end/, "2027-01-30");
};

describe("Add Paper", () => {
  it("lists only courses and semesters with backlog students, with the major papers ticked and compulsory", async () => {
    await openAdd();
    expect(options(/Course/)).toEqual(["Select a course...", "B.Com.", "BCA"]);
    set(/Course/, "prog-bcom");
    expect(options(/Semester/)).toEqual(["Semester I", "Semester III"]);
    expect(papers()).toEqual([
      ["BC101 · Financial AccountingMajor · Compulsory3 students", true, true],
      ["BC102 · English1 student", false, false],
    ]);
    set(/Semester/, "3");
    expect(papers()).toEqual([["BC301 · Cost AccountingMajor · Compulsory2 students", true, true]]);
  });

  it("creates the backlog exam with the papers placed one per day, Sunday skipped, and opens it", async () => {
    await openAdd();
    set(/Course/, "prog-bcom");
    fireEvent.click(dialog().getByRole("checkbox", { name: /English/ }));
    fillDates();
    set(/Status/, "Active");
    fireEvent.click(dialog().getByRole("button", { name: "Add papers" }));

    await waitFor(() => expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      name: "Backlog Examination 2026-27", programId: "prog-bcom", semester: 1, academicYearId: "y2", isBacklog: true,
      examStartsAt: "2027-01-16", examEndsAt: "2027-01-30",
      schedule: [
        { subjectId: "fa", date: "2027-01-16", startTime: "10:00", endTime: "13:00" },
        { subjectId: "en", date: "2027-01-18", startTime: "10:00", endTime: "13:00" },
      ],
    })));
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("new", { status: "open" }));
    expect(await screen.findByText("2 papers added to the Backlog Timetable.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchExams).toHaveBeenCalledTimes(2); // the list shows them at once
  });

  it("does not offer a paper that is already on another backlog timetable", async () => {
    fetchExams.mockResolvedValue([EXAM]);
    await openAdd();
    set(/Course/, "prog-bcom");
    set(/Semester/, "3");
    expect(papers()).toEqual([["BC301 · Cost AccountingAlready on the timetable of Backlog ExamMajor · Compulsory2 students", false, true]]);
    fillDates();
    fireEvent.click(dialog().getByRole("button", { name: "Add papers" }));
    expect(await dialog().findByText("Choose at least one backlog paper.")).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  it("keeps the dialog open with the reason when the server refuses", async () => {
    createExam.mockRejectedValueOnce(new Error("No student has a backlog in: BC101"));
    await openAdd();
    set(/Course/, "prog-bcom");
    fillDates();
    fireEvent.click(dialog().getByRole("button", { name: "Add papers" }));
    expect(await dialog().findByText("No student has a backlog in: BC101")).toBeInTheDocument();
  });
});

describe("the lists", () => {
  it("shows the scheduled papers; editing keeps their day and room", async () => {
    fetchExams.mockResolvedValue([EXAM]);
    render(<BacklogManagement />);
    const row = (await screen.findByText("Cost Accounting")).closest("tr");
    expect(row.textContent).toMatch(/BC301.*B\.Com\..*Sem III.*Backlog Exam.*02 Feb 2099.*100.*2.*Draft/);
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    expect(dialog().getByLabelText(/Course/)).toBeDisabled();
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("bx1", expect.objectContaining({
      status: "draft", schedule: [{ subjectId: "ca", date: "2099-02-02", startTime: "10:00", endTime: "13:00", room: "R1" }],
    })));
  });

  it("removes a paper from the timetable after asking", async () => {
    fetchExams.mockResolvedValue([EXAM]);
    render(<BacklogManagement />);
    fireEvent.click(within((await screen.findByText("Cost Accounting")).closest("tr")).getByRole("button", { name: "Delete" }));
    fireEvent.click(dialog().getByRole("button", { name: "Delete paper" }));
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("bx1", { schedule: [] }));
  });

  it("shows the real backlog students with their status, and no sample rows", async () => {
    render(<BacklogManagement />);
    fireEvent.click(screen.getByRole("tab", { name: "Backlog Students" }));
    const one = (await screen.findByText("Student One")).closest("tr");
    expect(one.textContent).toMatch(/BCOM-SY-001 · B\.Com\..*Financial Accounting.*Sem III.*1.*Registered/);
    expect(one.textContent).not.toMatch(/English/); // cleared
    expect(screen.getByText("Student Two").closest("tr").textContent).toMatch(/Data Structures.*Pending/);
    expect(screen.queryByText(/Demo/i)).toBeNull();
  });

  it("says why when the backlog cannot be loaded", async () => {
    fetchBacklog.mockRejectedValue(new Error("Network down"));
    render(<BacklogManagement />);
    expect(await screen.findByText("Could not load the backlog: Network down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add Paper/ })).toBeDisabled();
  });
});
