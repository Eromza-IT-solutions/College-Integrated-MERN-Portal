import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HODDashboard from "./hod/HODDashboard";
import StudentDashboard from "./student/StudentDashboard";
import TeacherDashboard from "./teacher/TeacherDashboard";
import { TeacherProvider } from "./teacher/TeacherShared";
import {
  fetchAttendanceSummary,
  fetchAvailableExams,
  fetchResults,
  fetchStudentOverview,
  fetchTimetable,
} from "../services/studentApi";

vi.mock("../services/studentApi", () => ({
  fetchStudentOverview: vi.fn(),
  fetchAttendanceSummary: vi.fn(),
  fetchTimetable: vi.fn(),
  fetchResults: vi.fn(),
  fetchAvailableExams: vi.fn(),
  fetchExamForms: vi.fn(),
  fetchHallTickets: vi.fn(),
  fetchPayments: vi.fn(),
  fetchPaymentReceipt: vi.fn(),
  updateStudentMobile: vi.fn(),
  downloadHallTicketPdf: vi.fn(),
  downloadExamFormPdf: vi.fn(),
  downloadPaymentReceiptPdf: vi.fn(),
  isApplicantMode: vi.fn(() => false),
  setApplicantMode: vi.fn(),
}));

vi.mock("../services/hodApi", () => ({
  fetchHodDashboard: vi.fn().mockResolvedValue({
    department: { name: "Computer Science (CS)", academicYear: "2026-27" },
    kpis: [{ id: "students", label: "Department Students", value: "2", change: "Active", icon: "students" }],
    attendanceSeries: { labels: ["Nov"], values: [90] },
    programPerformance: [],
    facultyWorkload: [{ label: "Dr. Real Faculty", value: 6 }],
    pendingApprovals: [],
    activities: [],
  }),
}));

vi.mock("../services/teacherApi", () => {
  const classId = "sub-1|prog-1|5|A";
  const now = new Date();
  return {
    loadTeacherWorkspace: vi.fn().mockResolvedValue({
      teacher: { name: "Prof. Real Teacher", role: "Teacher", designation: "Assistant Professor", department: "Computer Science", empId: "EMP-1", photo: null },
      classes: [{ id: classId, group: classId, name: "B.Sc. Computer Science", sem: 5, subject: "Operating Systems", code: "CS501", div: "A", room: "Room 1" }],
      timetable: [{ day: now.getDay(), start: "09:00", end: "10:00", classId, slotId: "slot-1" }],
      studentsByClass: { [classId]: [{ id: "stu-1", roll: "EN001", name: "Rida Khan", mobile: "", email: "" }] },
      attendance: {}, marks: {}, markIds: {}, marksLocked: {}, leaves: [], duties: [], assignments: [], notices: [], resultsByClass: {}, errors: {},
    }),
  };
});

afterEach(cleanup);

function renderDashboard(dashboard) {
  render(<MemoryRouter>{dashboard}</MemoryRouter>);
}

beforeEach(() => {
  vi.mocked(fetchStudentOverview).mockResolvedValue({
    student: {
      _id: "student-1",
      enrollmentNumber: "EN001",
      currentSemester: 5,
      division: "A",
      status: "active",
    },
    program: {
      _id: "program-1",
      name: "B.Sc. Computer Science",
      level: "UG",
    },
    department: { name: "Computer Science" },
    user: {
      fullName: "Rida Khan",
      email: "rida.khan@eromza.test",
      mobile: "9876543210",
    },
    admissionYear: { label: "2026-27" },
    enrollments: [
      {
        subjectId: {
          _id: "subject-1",
          name: "Data Structures",
          code: "CS301",
        },
      },
    ],
  });
  vi.mocked(fetchAttendanceSummary).mockResolvedValue({
    subjects: [
      {
        subjectId: "subject-1",
        subject: { name: "Data Structures", code: "CS301" },
        held: 50,
        present: 46,
        leave: 0,
        percentage: 92,
      },
    ],
  });
  vi.mocked(fetchTimetable).mockResolvedValue([
    {
      _id: "slot-1",
      dayOfWeek: new Date().getDay() || 7,
      startTime: "09:00",
      endTime: "10:00",
      subjectId: { name: "Data Structures", code: "CS301" },
      teacherUserId: { fullName: "Dr. Sana Patel" },
      room: "Lab 2",
    },
  ]);
  vi.mocked(fetchResults).mockResolvedValue([
    {
      _id: "result-1",
      semester: 5,
      sgpa: 8.7,
      outcome: "pass",
      percentage: 85,
      creditsEarned: 22,
      creditsTotal: 24,
      failedSubjects: 0,
      finalGrade: "A",
      lines: [
        {
          subjectId: "subject-1",
          name: "Data Structures",
          code: "CS301",
          total: 86,
          max: 100,
          grade: "A",
          status: "pass",
        },
      ],
    },
  ]);
  vi.mocked(fetchAvailableExams).mockResolvedValue([]);
});

describe("role dashboards", () => {
  it("renders the HOD dashboard from the API", async () => {
    renderDashboard(<HODDashboard />);
    expect(
      screen.getByRole("heading", { name: "Head of Department Dashboard" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Student Attendance Trend")).toBeInTheDocument();
    expect(await screen.findByText("Dr. Real Faculty")).toBeInTheDocument();
    expect(screen.queryByText("Prof. Ayesha Khan")).not.toBeInTheDocument();
  });

  it("renders the teacher dashboard from the API", async () => {
    renderDashboard(<TeacherProvider teacher={{ id: "teacher-1", fullName: "Prof. Real Teacher" }}><TeacherDashboard /></TeacherProvider>);
    expect(
      await screen.findByRole("heading", { name: /^(Good morning|Good afternoon|Good evening), Real$/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Today’s schedule")).toBeInTheDocument();
    expect((await screen.findAllByText("Operating Systems")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Data Structures")).not.toBeInTheDocument();
  });

  it("renders the student dashboard", async () => {
    renderDashboard(<StudentDashboard />);
    // expect(
    //   screen.getByRole("heading", { name: "Student Dashboard" }),
    // ).toBeInTheDocument();
    // Real API data (mocked studentApi), never the old sample student.
    expect(await screen.findByRole("heading", { name: "Rida Khan" })).toBeInTheDocument();
    expect(screen.getAllByText("Data Structures").length).toBeGreaterThan(0);
    expect(screen.queryByText("Ayesha Khan")).not.toBeInTheDocument();
  });
});
