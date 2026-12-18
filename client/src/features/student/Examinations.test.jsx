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
