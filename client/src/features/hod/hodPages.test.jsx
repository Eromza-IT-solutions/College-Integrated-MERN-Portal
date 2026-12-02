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
      ManageTeachers: { teachers: { info: "Teacher accounts are managed by the Super Admin." }, allocations: { info: "x" } },
      ManageStudents: { students: { info: "Student records are read-only." }, performance: { info: "x" } },
      Attendance: { students: { info: "x" }, faculty: actions },
      MarksApproval: { internal: { decide: true }, practical: { decide: true } },
      DepartmentInfo: { details: { info: "Department details are maintained by the Super Admin." }, facilities: actions },
      DepartmentReports: { academic: { info: "x" }, activity: actions },
    },
    __actions: actions,
  };
});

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
