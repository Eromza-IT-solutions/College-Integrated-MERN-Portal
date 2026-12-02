import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/admissionAdminApi", async () => {
  const { createAdmissionApiMock } = await import("../../test/admissionApiFixture");
  return createAdmissionApiMock();
});

vi.mock("../../services/adminApi", async () => {
  const { createAdminApiMock } = await import("../../test/adminApiFixture");
  return createAdminApiMock();
});

vi.mock("../../services/websiteApi", async (importOriginal) => {
  const actual = await importOriginal();
  const item = (over) => ({
    status: "published",
    publishedAt: "2026-11-01T00:00:00.000Z",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    images: [],
    attachments: [],
    meta: {},
    ...over,
  });

  const byType = {
    department: [item({ id: "d1", type: "department", title: "Computer Science", summary: "Computing programs", meta: { code: "CS" } })],
    course: [item({ id: "c1", type: "course", title: "Bachelor of Computer Applications", category: "Computer Science", meta: { code: "BCA", level: "Undergraduate", duration: "3 Years", departmentRef: "d1" } })],
    faculty: [item({ id: "f1", type: "faculty", title: "Dr. Rahul Sharma", category: "Computer Science", meta: { employeeId: "FAC001", designation: "Professor" } })],
    gallery: [],
    document: [],
  };

  return {
    ...actual,
    fetchContent: vi.fn(async (type) => ({
      items: byType[type] ?? [],
      total: (byType[type] ?? []).length,
    })),
    fetchAcademicDepartments: vi.fn(async () => [
      { id: "a1", name: "Computer Science" },
    ]),
  };
});

import AdmissionStatus from "./admission/AdmissionStatus";
import VerifyDocuments from "./admission/VerifyDocuments";
import ExamTimetables from "./examination/ExamTimetables";
import HallTickets from "./examination/HallTickets";
import SubjectsAndExamForms from "./examination/SubjectsAndExamForms";
import DepartmentsAndCourses from "./website/DepartmentsAndCourses";
import FacultyProfiles from "./website/FacultyProfiles";
import GalleryAndDocuments from "./website/GalleryAndDocuments";

afterEach(cleanup);

function renderPage(page) {
  render(<MemoryRouter>{page}</MemoryRouter>);
}

describe("secondary admin pages", () => {
  it("renders website departments and courses", async () => {
    renderPage(<DepartmentsAndCourses />);
    expect(
      screen.getByRole("heading", { name: "Departments & Courses" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Academic Overview")).toBeInTheDocument();
    expect(await screen.findByText("Computer Science")).toBeInTheDocument();
  });

  it("renders website faculty profiles", async () => {
    renderPage(<FacultyProfiles />);
    expect(
      screen.getByRole("heading", { name: "Faculty Profiles" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Faculty Members")).toBeInTheDocument();
    expect(await screen.findByText("Dr. Rahul Sharma")).toBeInTheDocument();
  });

  it("renders website gallery and documents", async () => {
    renderPage(<GalleryAndDocuments />);
    expect(
      screen.getByRole("heading", { name: "Gallery & Documents" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Media Library")).toBeInTheDocument();
    expect(await screen.findByText("No Images Available")).toBeInTheDocument();
  });

  it("renders admission document verification", async () => {
    renderPage(<VerifyDocuments />);
    expect(
      screen.getByRole("heading", { name: "Verify Student Documents" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Document Verification Overview"),
    ).toBeInTheDocument();
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
  });

  it("renders admission status board", async () => {
    renderPage(<AdmissionStatus />);
    expect(
      screen.getByRole("heading", { name: "Admission Status Tracking" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Admission Overview")).toBeInTheDocument();
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
  });

  it("renders examination subjects and exam forms", async () => {
    renderPage(<SubjectsAndExamForms />);

    expect(
      screen.getByText(/Create, organize and monitor examination subjects/),
    ).toBeInTheDocument();

    // Real subjects from GET /exams/reference (fixture), never the old demo subjects.
    expect(await screen.findByText("Data Structures")).toBeInTheDocument();
    expect(screen.queryByText(/Cost Accounting/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Exam Forms/i }));
    fireEvent.click(screen.getAllByTitle("View")[0]);

    expect(
      await screen.findByRole("dialog", { name: "Exam Form Details" }),
    ).toBeInTheDocument();
  });

  it("renders examination timetables", async () => {
    renderPage(<ExamTimetables />);

    expect(
      screen.getByText(/Prepare, organize and manage subject-wise examination/),
    ).toBeInTheDocument();

    expect(
      await screen.findByText(/Advanced Accounting/),
    ).toBeInTheDocument();
  });

  it("renders examination hall tickets", async () => {
    renderPage(<HallTickets />);

    expect(
      screen.getByText(/Generate, manage and monitor student hall tickets/),
    ).toBeInTheDocument();

    expect(await screen.findByText("Fatima Khan")).toBeInTheDocument();
    expect(screen.getByText("S-001")).toBeInTheDocument();
  });
});