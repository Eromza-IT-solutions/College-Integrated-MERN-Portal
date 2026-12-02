import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

// Each portal reads and writes through its service module; the tests mock those modules and check that
// pages show API data, call the right API on each action, and show errors instead of sample rows.

vi.mock("../services/teacherApi", () => {
  const classId = "sub-1|prog-1|1|A";
  return {
    loadTeacherWorkspace: vi.fn().mockResolvedValue({
      teacher: { name: "Prof. Real Teacher", role: "Teacher", designation: "Assistant Professor", department: "Computer Science", empId: "EMP-1", photo: null },
      classes: [{ id: classId, group: classId, name: "F.Y.B.Sc. CS", sem: 1, subject: "Programming", code: "CS101", div: "A", room: "Lab 1", subjectId: "sub-1", programId: "prog-1", semester: 1, division: "A", academicYearId: "year-1" }],
      timetable: [{ day: 1, start: "09:00", end: "10:00", classId, slotId: "slot-1" }],
      studentsByClass: { [classId]: [{ id: "stu-1", roll: "EN001", name: "Real Student", mobile: "", email: "" }] },
      attendance: {}, marks: {}, markIds: {}, marksLocked: {},
      leaves: [{ id: "lv-1", type: "casual", from: "2027-01-04", to: "2027-01-05", days: 2, reason: "Family function", status: "Pending", appliedOn: "2026-12-01", remark: "", substitute: "" }],
      duties: [{ id: "d-1", date: "2027-12-02", time: "10:00 AM – 1:00 PM", venue: "Room 204", subject: "Programming", role: "Invigilator", ack: false }],
      assignments: [], notices: [], resultsByClass: {}, errors: {},
    }),
    saveClassAttendance: vi.fn(),
    saveClassMarks: vi.fn().mockResolvedValue(["m1"]),
    submitClassMarks: vi.fn().mockResolvedValue({ submitted: 1 }),
    addTeacherLeave: vi.fn().mockResolvedValue({}),
    cancelTeacherLeave: vi.fn().mockResolvedValue({}),
    acknowledgeDuty: vi.fn().mockResolvedValue({}),
    addTeacherAssignment: vi.fn().mockResolvedValue({}),
    gradeTeacherAssignment: vi.fn().mockResolvedValue({}),
    remindStudents: vi.fn().mockResolvedValue({ sent: 1, skipped: 0 }),
  };
});

import * as teacherApi from "../services/teacherApi";
import { TeacherProvider } from "./teacher/TeacherShared";
import ExamDuty from "./teacher/ExamDuty";
import LeaveStatus from "./teacher/LeaveStatus";
import MyClasses from "./teacher/MyClasses";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const withTeacher = (page) =>
  render(
    <MemoryRouter>
      <TeacherProvider teacher={{ id: "t1", name: "Prof. Real Teacher" }}>{page}</TeacherProvider>
    </MemoryRouter>,
  );

describe("Teacher portal uses the real API", () => {
  it("lists the teacher's own classes and students from the timetable", async () => {
    withTeacher(<MyClasses />);
    expect((await screen.findAllByText(/Programming/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Data Structures")).not.toBeInTheDocument();
  });

  it("acknowledges an exam duty through the API", async () => {
    withTeacher(<ExamDuty />);
    const button = await screen.findByRole("button", { name: /acknowledge/i });
    fireEvent.click(button);
    await waitFor(() => expect(teacherApi.acknowledgeDuty).toHaveBeenCalledWith("d-1"));
  });

  it("cancels a pending leave through the API", async () => {
    withTeacher(<LeaveStatus />);
    expect(await screen.findByText("Family function")).toBeInTheDocument();
    const cancel = screen.getAllByRole("button").find((b) => /cancel|withdraw/i.test(b.textContent || b.getAttribute("aria-label") || ""));
    expect(cancel).toBeTruthy();
    fireEvent.click(cancel);
    const confirm = screen.queryAllByRole("button").find((b) => /yes|confirm|cancel request|withdraw/i.test(b.textContent || ""));
    if (confirm && confirm !== cancel) fireEvent.click(confirm);
    await waitFor(() => expect(teacherApi.cancelTeacherLeave).toHaveBeenCalledWith("lv-1"));
  });

  it("shows an error banner instead of sample data when loading fails", async () => {
    teacherApi.loadTeacherWorkspace.mockRejectedValueOnce(new Error("Server unavailable"));
    withTeacher(<MyClasses />);
    expect(await screen.findByText(/Could not load your data: Server unavailable/)).toBeInTheDocument();
    expect(screen.queryByText("Data Structures")).not.toBeInTheDocument();
  });
});

describe("Exam Admin exam-form decision", () => {
  it("records an approval with POST /exam-forms/:id/decision", async () => {
    vi.resetModules();
    vi.doMock("../services/adminApi", async () => {
      const { createAdminApiMock } = await import("../test/adminApiFixture");
      return createAdminApiMock();
    });
    const adminApi = await import("../services/adminApi");
    const { default: SubjectsAndExamForms } = await import("./admin/examination/SubjectsAndExamForms");
    render(<MemoryRouter><SubjectsAndExamForms /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Exam Forms/i }));
    expect(await screen.findByText("Fatima Khan")).toBeInTheDocument();
    fireEvent.click(screen.getAllByTitle("Edit")[0]);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(adminApi.decideExamForm).toHaveBeenCalledWith("form-1", { approve: true, note: "" }));
    vi.doUnmock("../services/adminApi");
  });
});
