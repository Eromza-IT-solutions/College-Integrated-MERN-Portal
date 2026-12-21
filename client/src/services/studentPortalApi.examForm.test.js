// The student's Examination Form: the subjects of their class and current semester show before the form is
// started, and submitting starts the form with the ticked subjects. Only the student API is replaced.
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchStudentOverview: vi.fn(),
  fetchAttendanceSummary: vi.fn(),
  fetchTimetable: vi.fn(),
  fetchResults: vi.fn(),
  fetchExamForm: vi.fn(),
  fetchExamEligibility: vi.fn(),
  fetchHallTickets: vi.fn(),
  fetchExamForms: vi.fn(),
  startExamForm: vi.fn(),
  saveExamFormSubjects: vi.fn(),
  continueExamForm: vi.fn(),
  isApplicantMode: vi.fn(() => false),
}));
vi.mock("./studentApi", () => api);
vi.mock("./http", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: { success: true, data: null } })), post: vi.fn(), put: vi.fn() } }));

import { loadExamWorkspace, submitExamFormSelection } from "./studentPortalApi";

const SUBJECTS = [
  { _id: "s1", code: "BCA101", name: "Financial Accounting", category: "major", credits: 4 },
  { _id: "s2", code: "BCA102", name: "Business Economics", category: "major", credits: 2 },
];
const openExam = (over = {}) => ({
  _id: "exam-open", name: "End Semester Exam", semester: 1, status: "open",
  formOpensAt: "2026-12-01T00:00:00.000Z", formClosesAt: "2026-12-27T00:00:00.000Z",
  schedule: [], eligible: true, reasons: [], offered: SUBJECTS, form: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchStudentOverview.mockResolvedValue({
    user: { fullName: "Asha Patel" }, program: { name: "B.Com" }, student: { currentSemester: 1, rollNumber: "BDPCCA-FY-001" },
  });
  api.fetchHallTickets.mockResolvedValue([]);
  api.fetchResults.mockResolvedValue([]);
});

describe("Examination Form subjects", () => {
  it("shows the class's semester subjects before the student has started a form", async () => {
    api.fetchExamEligibility.mockResolvedValue({ student: { currentSemester: 1 }, exams: [openExam()] });

    const ws = await loadExamWorkspace();

    expect(api.fetchExamForm).not.toHaveBeenCalled();
    expect(ws.exams.map((e) => [e.code, e.name, e.credits, e.category])).toEqual([
      ["BCA101", "Financial Accounting", 4, "major"],
      ["BCA102", "Business Economics", 2, "major"],
    ]);
    expect(ws.initialStatus.form).toBeNull();
    expect(ws.initialStatus.rejected).toBeNull();
  });

  it("picks the exam the student may fill now, not a closed one listed first", async () => {
    const closed = openExam({ _id: "exam-closed", name: "Old Exam", eligible: false, reasons: [{ code: "FORM_CLOSED" }], offered: SUBJECTS });
    api.fetchExamEligibility.mockResolvedValue({ exams: [closed, openExam()] });

    const ws = await loadExamWorkspace();

    expect(ws.exam._id).toBe("exam-open");
    expect(ws.session).toBe("End Semester Exam");
  });

  it("a form already started keeps the subjects saved on the server", async () => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [openExam({ form: { _id: "form-1", status: "draft" } })] });
    api.fetchExamForm.mockResolvedValue({ _id: "form-1", status: "draft", offered: [SUBJECTS[0]], subjects: [] });

    const ws = await loadExamWorkspace();

    expect(ws.exams.map((e) => e.code)).toEqual(["BCA101"]);
  });

  it("a rejected form opens for correction with the student's earlier choice ticked, and is sent again", async () => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [openExam({ form: { _id: "form-r", status: "rejected" } })] });
    api.fetchExamForm.mockResolvedValue({
      _id: "form-r", status: "rejected", decisionNote: "Tick Business Economics too", offered: SUBJECTS,
      subjects: [{ subjectId: "s1", code: "BCA101", name: "Financial Accounting" }], paymentId: "pay-1",
    });
    api.saveExamFormSubjects.mockResolvedValue({});
    api.continueExamForm.mockResolvedValue({ _id: "form-r", status: "submitted" });

    const ws = await loadExamWorkspace();

    expect(ws.initialStatus.form).toBeNull(); // shown as a form to fill again, not as submitted
    expect(ws.initialStatus.rejected).toEqual({ note: "Tick Business Economics too" }); // the student sees why
    expect(ws.exams.map((e) => [e.code, e.picked])).toEqual([["BCA101", true], ["BCA102", false]]);

    await submitExamFormSelection(ws, ["s1", "s2"]);
    expect(api.startExamForm).not.toHaveBeenCalled();
    expect(api.saveExamFormSubjects).toHaveBeenCalledWith("form-r", ["s1", "s2"]);
    expect(api.continueExamForm).toHaveBeenCalledWith("form-r");
  });

  it.each([
    // status on the server, fee paid on it?  ->  form submitted, approved by the exam office, fee paid
    ["submitted", undefined, { form: true, approved: false, fee: false }], // with the exam office: no fee yet
    ["pendingPayment", undefined, { form: true, approved: true, fee: false }], // approved: the fee can be paid now
    ["approved", "pay-9", { form: true, approved: true, fee: true }], // approved and paid
    ["submitted", "pay-1", { form: true, approved: false, fee: true }], // paid under the old pay-first order, not reviewed yet
  ])("a %s form (payment %s) shows as %o", async (status, paymentId, expected) => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [openExam({ form: { _id: "form-s", status } })] });
    api.fetchExamForm.mockResolvedValue({ _id: "form-s", status, offered: SUBJECTS, subjects: [{ subjectId: "s1", code: "BCA101" }], paymentId, feeAmountPaise: 80000 });

    const { initialStatus } = await loadExamWorkspace();

    expect({ form: Boolean(initialStatus.form), approved: initialStatus.approved, fee: Boolean(initialStatus.fee) }).toEqual(expected);
  });

  it("a backlog paper is listed with its semester and sent by id, even when its code repeats a regular code", async () => {
    const offered = [
      { ...SUBJECTS[0], semester: 2, isBacklog: false },
      { _id: "old", code: "BCA101", name: "Basics of Accounting", credits: 4, semester: 1, isBacklog: true },
    ];
    api.fetchExamEligibility.mockResolvedValue({ exams: [openExam({ semester: 2, offered })] });
    api.startExamForm.mockResolvedValue({ _id: "form-b", status: "draft", offered });
    api.saveExamFormSubjects.mockResolvedValue({});
    api.continueExamForm.mockResolvedValue({ _id: "form-b", status: "pendingPayment" });

    const ws = await loadExamWorkspace();
    expect(ws.exams.map((e) => [e.name, e.semester, e.isBacklog])).toEqual([["Financial Accounting", 2, false], ["Basics of Accounting", 1, true]]);

    await submitExamFormSelection(ws, ["old"]);
    expect(api.saveExamFormSubjects).toHaveBeenCalledWith("form-b", ["old"]);
  });

  it("submitting starts the form, saves the ticked subjects and moves to payment", async () => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [openExam()] });
    api.startExamForm.mockResolvedValue({ _id: "form-new", status: "draft", offered: SUBJECTS });
    api.saveExamFormSubjects.mockResolvedValue({});
    api.continueExamForm.mockResolvedValue({ _id: "form-new", status: "pendingPayment" });

    const ws = await loadExamWorkspace();
    await submitExamFormSelection(ws, ["s2"]);

    expect(api.startExamForm).toHaveBeenCalledWith("exam-open");
    expect(api.saveExamFormSubjects).toHaveBeenCalledWith("form-new", ["s2"]);
    expect(api.continueExamForm).toHaveBeenCalledWith("form-new");
  });
});

describe("a backlog exam beside the class exam", () => {
  const paper = { _id: "old", code: "BCA101", name: "Basics of Accounting", credits: 4, semester: 1, isBacklog: true };
  const backlogExam = (over = {}) => openExam({ _id: "exam-backlog", name: "Backlog Exam", isBacklog: true, offered: [paper], ...over });
  const classExam = (over = {}) => openExam({ _id: "exam-class", semester: 3, ...over });

  it("the class exam opens first and the student can switch to the backlog exam", async () => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [backlogExam(), classExam()] });
    api.fetchHallTickets.mockResolvedValue([{ _id: "t1", examId: "exam-class", status: "issued" }]);
    const first = await loadExamWorkspace();
    expect(first.exam._id).toBe("exam-class");
    expect(first.examChoices).toEqual([{ id: "exam-backlog", name: "Backlog Exam" }, { id: "exam-class", name: "End Semester Exam" }]);
    expect(first.hallTicket._id).toBe("t1");

    const second = await loadExamWorkspace("exam-backlog");
    expect(second.exams.map((e) => [e.name, e.isBacklog])).toEqual([["Basics of Accounting", true]]);
    expect(second.hallTicket).toBeNull(); // the class exam's ticket is not this exam's
  });

  it("opens by itself when the class exam cannot be filled, with no switch to show", async () => {
    api.fetchExamEligibility.mockResolvedValue({ exams: [classExam({ eligible: false }), backlogExam()] });
    const ws = await loadExamWorkspace();
    expect(ws.exam._id).toBe("exam-backlog");
    expect(ws.examChoices).toEqual([]);
  });
});
