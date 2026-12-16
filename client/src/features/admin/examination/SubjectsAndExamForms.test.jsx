import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../../services/adminApi", () => ({
  fetchExamReference: vi.fn(async () => ({ programs: [{ _id: "prog-1", name: "B.Com. Marketing Management" }], academicYears: [], subjects: [] })),
  fetchExams: vi.fn(async () => [{ _id: "exam-1", name: "First Semester Examination", programId: "prog-1", semester: 1 }]),
  fetchExamForms: vi.fn(async () => [{ _id: "form-1", examId: "exam-1", status: "submitted", details: { fullName: "Aman Shaikh", enrollmentNumber: "ENR1", semester: 1 }, subjects: [{ subjectId: "s1", code: "MK201", name: "Retail Marketing", semester: 2, isBacklog: false }, { subjectId: "s2", code: "MK101", name: "Principles of Marketing", semester: 1, isBacklog: true }] }]),
}));

import SubjectsAndExamForms from "./SubjectsAndExamForms";

afterEach(cleanup);

it("a submitted exam form shows the student's programme", async () => {
  render(<MemoryRouter><SubjectsAndExamForms /></MemoryRouter>);
  fireEvent.click(screen.getAllByRole("button", { name: /exam(ination)? forms/i })[0]);
  expect((await screen.findAllByText("Aman Shaikh")).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/B\.Com\. Marketing Management/).length).toBeGreaterThan(0);
});

it("opening a form shows its regular subjects and its backlog papers", async () => {
  render(<MemoryRouter><SubjectsAndExamForms /></MemoryRouter>);
  fireEvent.click(screen.getAllByRole("button", { name: /exam(ination)? forms/i })[0]);
  await screen.findAllByText("Aman Shaikh");
  fireEvent.click(screen.getAllByRole("button", { name: /view/i })[0]);
  expect(screen.getByText("Retail Marketing (MK201)")).toBeTruthy();
  expect(screen.getByText("Principles of Marketing (MK101, Semester I)")).toBeTruthy();
});
