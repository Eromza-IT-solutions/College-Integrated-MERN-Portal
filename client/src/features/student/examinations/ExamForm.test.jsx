import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({ value: null }));
vi.mock("./ExamShared", async (original) => ({
  ...(await original()),
  useExam: () => ctx.value,
  PageShell: ({ children }) => <div>{children}</div>,
}));

import ExamForm from "./ExamForm";

afterEach(cleanup);

const REGULAR = { id: "new", code: "CS101", name: "Programming II", credits: 4, semester: 2, isBacklog: false, picked: true, date: "" };
const BACKLOG = { id: "old", code: "CS101", name: "Programming", credits: 4, semester: 1, isBacklog: true, picked: true, date: "" };
const show = (exams) => {
  const submitForm = vi.fn(() => Promise.resolve());
  ctx.value = { exam: { _id: "exam-1" }, exams, status: { form: null, fee: null, rejected: null }, deadlines: { form: "2026-12-27" }, go: vi.fn(), actions: { submitForm } };
  render(<ExamForm />);
  return submitForm;
};

it("lists the backlog papers under their own heading and submits both kinds on one form", () => {
  const submitForm = show([REGULAR, BACKLOG]);
  expect(screen.getByText("Backlog papers")).toBeTruthy();
  expect(screen.getByText(/Semester 1/)).toBeTruthy();
  expect(screen.getByText("2 subject(s) selected")).toBeTruthy(); // the same code twice is still two papers

  fireEvent.click(screen.getByLabelText(/I declare/));
  fireEvent.click(screen.getByRole("button", { name: /Submit examination form/ }));
  expect(submitForm).toHaveBeenCalledWith(["new", "old"]);
});

it("a student without a backlog sees no backlog heading", () => {
  show([REGULAR]);
  expect(screen.queryByText("Backlog papers")).toBeNull();
});
