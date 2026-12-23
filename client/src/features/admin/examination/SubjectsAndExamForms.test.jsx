import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as adminApi from "../../../services/adminApi";

const form = (id, status, fullName) => ({
  _id: id, examId: "exam-1", status, details: { fullName, enrollmentNumber: `ENR-${id}`, semester: 1 },
  subjects: [
    { subjectId: "s1", code: "MK201", name: "Retail Marketing", semester: 2, isBacklog: false },
    { subjectId: "s2", code: "MK101", name: "Principles of Marketing", semester: 1, isBacklog: true },
  ],
});

vi.mock("../../../services/adminApi", () => ({
  fetchExamReference: vi.fn(async () => ({ programs: [{ _id: "prog-1", name: "B.Com. Marketing Management" }], academicYears: [], subjects: [] })),
  fetchExams: vi.fn(async () => [{ _id: "exam-1", name: "First Semester Examination", programId: "prog-1", semester: 1 }]),
  fetchExamForms: vi.fn(),
  decideExamForm: vi.fn(async () => ({})),
}));

import SubjectsAndExamForms from "./SubjectsAndExamForms";

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.fetchExamForms.mockResolvedValue([form("form-1", "submitted", "Aman Shaikh"), form("form-2", "approved", "Sara Khan")]);
});
afterEach(cleanup);

const show = async () => {
  render(<MemoryRouter><SubjectsAndExamForms /></MemoryRouter>);
  await screen.findAllByText("Aman Shaikh");
};

it("opens straight on the exam forms: there is no Subjects screen", async () => {
  await show();
  expect(screen.queryByRole("button", { name: /^subjects$/i })).toBeNull();
  expect(screen.queryByText(/total subjects/i)).toBeNull();
  expect(screen.getByText("Total Forms")).toBeTruthy();
  expect(adminApi.fetchExamForms).toHaveBeenCalled();
});

it("the Exam Admin cannot add or delete exam forms (students add them)", async () => {
  await show();
  expect(screen.queryByRole("button", { name: /add exam form/i })).toBeNull();
  expect(screen.queryByRole("button", { name: /^add/i })).toBeNull();
  expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
});

it("a submitted exam form shows the student's programme", async () => {
  await show();
  expect(screen.getAllByText(/B\.Com\. Marketing Management/).length).toBeGreaterThan(0);
});

it("opening a form shows its regular subjects and its backlog papers", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: "View Aman Shaikh" }));
  const line = (code) => within(screen.getByRole("dialog")).getByText(code).closest("li").textContent;
  expect(line("MK201")).toBe("MK201Retail Marketing");
  expect(line("MK101")).toBe("MK101Principles of Marketing · Semester I");
});

it("only a submitted form can be reviewed, and approving it records the decision", async () => {
  await show();
  // An approved form has no review button, in the row or in its details.
  expect(screen.queryByRole("button", { name: "Review Sara Khan" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "View Sara Khan" }));
  expect(screen.queryByRole("button", { name: /approve \/ reject/i })).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: "Review Aman Shaikh" }));
  const dialog = screen.getByRole("dialog", { name: "Review Exam Form" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Decision" }));
  await waitFor(() => expect(adminApi.decideExamForm).toHaveBeenCalledWith("form-1", { approve: true, note: "" }));
});

it("an approved form whose fee is not paid yet shows as Fee Pending, with its own count, and cannot be reviewed again", async () => {
  adminApi.fetchExamForms.mockResolvedValue([
    form("form-1", "submitted", "Aman Shaikh"),
    form("form-2", "approved", "Sara Khan"),
    form("form-3", "pendingPayment", "Ravi Patil"),
  ]);
  await show();
  const stat = screen.getByText("Fee Pending Forms").closest("li");
  expect(within(stat).getByText("1")).toBeTruthy();
  expect(within(screen.getByText("Ravi Patil").closest("tr")).getByText("Fee Pending")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Review Ravi Patil" })).toBeNull();

  // The Fee Pending card filters the list to those forms.
  fireEvent.click(within(stat).getByRole("button"));
  await waitFor(() => expect(screen.queryByText("Aman Shaikh")).toBeNull());
  expect(screen.getByText("Ravi Patil")).toBeTruthy();
});

it("rejecting needs a reason", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: "Review Aman Shaikh" }));
  const dialog = screen.getByRole("dialog", { name: "Review Exam Form" });
  fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "Rejected" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Decision" }));
  expect(await screen.findByText("Please give a reason when rejecting an exam form.")).toBeTruthy();
  expect(adminApi.decideExamForm).not.toHaveBeenCalled();

  fireEvent.change(within(dialog).getByPlaceholderText(/required when rejecting/i), { target: { value: "Fee not paid" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Decision" }));
  await waitFor(() => expect(adminApi.decideExamForm).toHaveBeenCalledWith("form-1", { approve: false, note: "Fee not paid" }));
});
