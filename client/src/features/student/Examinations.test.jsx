import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const paper = (subjectId, date) => ({ subjectId, date: `${date}T00:00:00.000Z`, startTime: "10:00", endTime: "12:30", room: "Hall 3" });
const schedule = [paper("s1", "2027-01-05"), paper("s2", "2027-01-07")];

vi.mock("../../services/studentApi", () => ({
  fetchStudentOverview: vi.fn(async () => ({ enrollments: [] })),
  fetchAvailableExams: vi.fn(async () => [{ _id: "exam-1", name: "First Semester Examination", status: "open", schedule }]),
  fetchExamForms: vi.fn(async () => []),
  fetchHallTickets: vi.fn(async () => []),
  fetchExamEligibility: vi.fn(async () => ({
    exams: [{ _id: "exam-1", name: "First Semester Examination", eligible: true, reasons: [], form: null, schedule, offered: [{ _id: "s1", code: "MK101", name: "Principles of Marketing" }] }],
  })),
}));

import Examinations from "./Examinations";

afterEach(cleanup);

it("the schedule names the student's own papers and leaves out papers of subjects they do not take", async () => {
  render(<MemoryRouter><Examinations /></MemoryRouter>);
  expect((await screen.findAllByText("Principles of Marketing")).length).toBeGreaterThan(0);
  expect(screen.queryByText("Subject")).not.toBeInTheDocument();
});

it("a submitted form waits for approval before any fee; an approved one shows the fee as unpaid and can no longer be edited", async () => {
  const api = await import("../../services/studentApi");
  api.fetchExamForms.mockResolvedValueOnce([
    { _id: "f-sub", examId: "exam-1", status: "submitted", feeAmountPaise: 80000, submittedAt: "2026-12-18T10:00:00.000Z" },
    { _id: "f-due", examId: "exam-1", status: "pendingPayment", feeAmountPaise: 80000, submittedAt: "2026-12-17T10:00:00.000Z" },
  ]);
  api.fetchExamEligibility.mockResolvedValueOnce({
    exams: [{ _id: "exam-1", name: "First Semester Examination", eligible: true, reasons: [], form: { _id: "f-due", status: "pendingPayment" }, schedule, offered: [] }],
  });
  render(<MemoryRouter><Examinations /></MemoryRouter>);
  expect(await screen.findByText("Awaiting Approval")).toBeInTheDocument();
  expect(screen.getByText("Unpaid")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "View form" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue form" })).toBeNull();
});
