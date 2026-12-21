import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The HOD pages read everything through services/hodApi.js; mock it so each test controls the API answer.
vi.mock("../../services/hodApi", () => {
  const actions = {
    create: vi.fn().mockResolvedValue({}),
    update: vi.fn().mockResolvedValue({}),
    remove: vi.fn().mockResolvedValue({}),
    status: vi.fn().mockResolvedValue({}),
  };
  return {
    fetchHodTeachers: vi.fn(),
    fetchHodAllocations: vi.fn().mockResolvedValue([]),
    fetchHodStudents: vi.fn(),
    fetchHodPerformance: vi.fn().mockResolvedValue([]),
    fetchHodStudentAttendance: vi.fn().mockResolvedValue([]),
    fetchHodFacultyAttendance: vi.fn().mockResolvedValue([]),
    fetchHodMarksApprovals: vi.fn(),
    fetchHodPracticalApprovals: vi.fn().mockResolvedValue([]),
    fetchHodDepartmentDetails: vi.fn(),
    fetchHodFacilities: vi.fn().mockResolvedValue([]),
    fetchHodReports: vi.fn().mockResolvedValue([]),
    fetchHodActivityReports: vi.fn().mockResolvedValue([]),
    decideMarkRequest: vi.fn().mockResolvedValue({ decided: 2 }),
    HOD_ACTIONS: {
      ManageTeachers: { teachers: { info: "Teacher accounts are managed by the Super Admin." }, allocations: actions },
      ManageStudents: { students: { info: "Student records are read-only." }, performance: { info: "x" } },
      Attendance: { students: { info: "x" }, faculty: actions },
      MarksApproval: { internal: { decide: true }, practical: { decide: true } },
      DepartmentInfo: { details: { info: "Department details are maintained by the Super Admin." }, facilities: actions },
      DepartmentReports: { academic: { info: "x" }, activity: actions },
    },
    __actions: actions,
  };
});

vi.mock("../../services/academicsService", () => ({
  fetchTimetableReference: vi.fn(async (params = {}) => ({
    academicYears: [{ _id: "y0", label: "2025-26", status: "closed" }, { _id: "y1", label: "2026-27", status: "current" }],
    programs: [{ _id: "p1", name: "B.Sc. CS", years: [{ year: 1, label: "F.Y.", semesters: [1, 2] }, { year: 2, label: "S.Y.", semesters: [3, 4] }] }],
    subjects: params.programId ? [{ _id: "sub1", code: "CS301", name: "Networks" }] : [],
    teachers: params.programId ? [{ _id: "u1", fullName: "Dr. Real Teacher" }] : [],
  })),
}));

import * as hodApi from "../../services/hodApi";
import Attendance from "./Attendance";
import DepartmentInfo from "./DepartmentInfo";
import DepartmentReports from "./DepartmentReports";
import ManageStudents from "./ManageStudents";
import ManageTeachers from "./ManageTeachers";
import MarksApproval from "./MarksApproval";

const renderPage = (page) => render(<MemoryRouter>{page}</MemoryRouter>);

beforeEach(() => {
  hodApi.fetchHodTeachers.mockResolvedValue([
    { _id: "t1", name: "Dr. Real Teacher", employeeId: "EMP-77", designation: "Professor", email: "real@college.test", hours: 12, status: "Active" },
  ]);
  hodApi.fetchHodStudents.mockResolvedValue([
    { _id: "s1", name: "Real Student", rollNo: "EN0001", semester: "I", email: "s@college.test", programName: "B.Sc.", status: "Active" },
  ]);
  hodApi.fetchHodMarksApprovals.mockResolvedValue([
    { _id: "g1", ids: ["m1", "m2"], pendingIds: ["m1", "m2"], name: "Programming", teacher: "Dr. Real Teacher", className: "FYCS · Sem I", examName: "Internal Test", studentCount: 2, submittedOn: "2026-11-20", status: "Pending" },
  ]);
  hodApi.fetchHodDepartmentDetails.mockResolvedValue([
    { _id: "dept-1", name: "Department Name", category: "Overview", info: "Computer Science (CS)", updatedOn: "2026-11-30", status: "Active" },
  ]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("HOD pages use real API data", () => {
  it("lists the department's teachers from the API and no demo rows", async () => {
    renderPage(<ManageTeachers />);
    expect(await screen.findByText("Dr. Real Teacher")).toBeInTheDocument();
    expect(screen.queryByText(/Demo Faculty/)).not.toBeInTheDocument();
    expect(screen.queryByText("DEMO")).not.toBeInTheDocument();
  });

  it("shows an error, not demo rows, when the API fails", async () => {
    hodApi.fetchHodTeachers.mockRejectedValue(new Error("Server unavailable"));
    renderPage(<ManageTeachers />);
    expect(await screen.findByText("Server unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Could not load teachers/)).toBeInTheDocument();
    expect(screen.queryByText(/Demo Faculty/)).not.toBeInTheDocument();
  });

  it("explains that teacher accounts are read-only for the HOD", async () => {
    renderPage(<ManageTeachers />);
    await screen.findByText("Dr. Real Teacher");
    fireEvent.click(screen.getByRole("button", { name: /add teacher/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Teacher accounts are managed by the Super Admin.");
  });

  it("allocates a subject of a class to a teacher", async () => {
    renderPage(<ManageTeachers />);
    fireEvent.click(screen.getByRole("button", { name: "Subject Allocation" }));
    fireEvent.click(screen.getByRole("button", { name: /add allocation/i }));
    const dialog = within(screen.getByRole("dialog"));
    const pick = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    await dialog.findByRole("option", { name: "S.Y. B.Sc. CS" });
    pick(/^Class/, "p1:2");
    await dialog.findByRole("option", { name: "CS301 - Networks" });
    pick(/^Teacher/, "u1");
    fireEvent.click(dialog.getByRole("button", { name: "Add Allocation" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("complete all required fields");
    pick(/^Subject/, "sub1");
    fireEvent.click(dialog.getByRole("button", { name: "Add Allocation" }));
    await waitFor(() => expect(hodApi.__actions.create).toHaveBeenCalledWith({
      name: "Networks",
      allocation: { academicYearId: "y1", programId: "p1", semester: 3, division: "A", subjectId: "sub1", teacherUserId: "u1" },
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("lists students from the API", async () => {
    renderPage(<ManageStudents />);
    expect(await screen.findByText("Real Student")).toBeInTheDocument();
    expect(screen.queryByText(/Demo Student/)).not.toBeInTheDocument();
  });

  it("shows department details from the API", async () => {
    renderPage(<DepartmentInfo />);
    expect(await screen.findByText("Computer Science (CS)")).toBeInTheDocument();
  });

  it("renders attendance and reports without demo data", async () => {
    renderPage(<Attendance />);
    expect(screen.getByText("Student Attendance")).toBeInTheDocument();
    expect((await screen.findAllByText(/There are no attendance records for your department/)).length).toBeGreaterThan(0);
    cleanup();
    renderPage(<DepartmentReports />);
    expect(screen.getByText("Organize, review and publish department reports.")).toBeInTheDocument();
  });

  it("approves a pending marks request through the marks decision API", async () => {
    renderPage(<MarksApproval />);
    expect(await screen.findByText("Programming")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Edit"));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(hodApi.decideMarkRequest).toHaveBeenCalledWith(
        expect.objectContaining({ _id: "g1", pendingIds: ["m1", "m2"] }),
        { approve: true, note: "" },
      ),
    );
  });
});
