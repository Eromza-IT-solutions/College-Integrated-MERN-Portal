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

it("the subjects are a checklist: one checkbox per subject, and unticking one leaves it out", () => {
  const OTHER = { ...REGULAR, id: "db", code: "CS102", name: "Database Systems", credits: 2, date: "2026-12-31" };
  const submitForm = show([REGULAR, OTHER]);
  const list = screen.getByRole("list", { name: "Other subjects" });
  expect(list.className).toBe("checklist");
  const boxes = screen.getAllByRole("checkbox", { name: /Programming II|Database Systems/ });
  expect(boxes).toHaveLength(2);
  expect(boxes.every((box) => box.checked)).toBe(true);
  // The subject code comes before the name, and is not repeated in the line under it.
  expect(screen.getByText("Database Systems").previousElementSibling.textContent).toBe("CS102");
  expect(screen.getByText("2 credits · 31 Dec")).toBeTruthy();

  fireEvent.click(screen.getByRole("checkbox", { name: /Database Systems/ }));
  expect(screen.getByRole("checkbox", { name: /Database Systems/ }).checked).toBe(false);
  expect(screen.getByText("1 subject(s) selected")).toBeTruthy();
  expect(screen.getByText("4 credits")).toBeTruthy();

  fireEvent.click(screen.getByLabelText(/I declare/));
  fireEvent.click(screen.getByRole("button", { name: /Submit examination form/ }));
  expect(submitForm).toHaveBeenCalledWith(["new"]);
});

it("splits the subjects by category, like the admission form, and the major subjects are ticked and locked", () => {
  const MAJOR = { ...REGULAR, id: "maj", code: "BC101", name: "Financial Accounting", category: "major" };
  const MINOR = { ...REGULAR, id: "min", code: "BC102", name: "Business Economics", category: "minor", credits: 2 };
  const VSC = { ...REGULAR, id: "vsc", code: "BC103", name: "Tally Basics", category: "vsc", credits: 2 };
  const submitForm = show([VSC, MINOR, MAJOR]);

  // Sections in the admission form's order, each with its heading.
  const lists = screen.getAllByRole("list");
  expect(lists.map((l) => l.getAttribute("aria-label"))).toEqual(["Major Groups", "Minor Groups", "Vocational Skill Course (VSC)"]);
  expect(screen.getByText(/compulsory subjects are included automatically/)).toBeTruthy();

  const major = screen.getByRole("checkbox", { name: /Financial Accounting/ });
  expect(major.checked).toBe(true);
  expect(major.disabled).toBe(true);
  expect(screen.getByText("Compulsory")).toBeTruthy();
  fireEvent.click(major);
  expect(major.checked).toBe(true);

  // The others can still be unticked.
  fireEvent.click(screen.getByRole("checkbox", { name: /Tally Basics/ }));
  expect(screen.getByText("2 subject(s) selected")).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/I declare/));
  fireEvent.click(screen.getByRole("button", { name: /Submit examination form/ }));
  expect(submitForm).toHaveBeenCalledWith(["min", "maj"]);
});

it("a major left out of a form sent back for correction is ticked again", () => {
  const MAJOR = { ...REGULAR, id: "maj", category: "major", picked: false };
  show([MAJOR]);
  expect(screen.getByRole("checkbox", { name: /Programming II/ }).checked).toBe(true);
  expect(screen.getByText("1 subject(s) selected")).toBeTruthy();
});

it("a backlog major is not locked: the student may choose not to sit it this session", () => {
  show([{ ...REGULAR, category: "major" }, { ...BACKLOG, category: "major" }]);
  const backlog = screen.getByRole("list", { name: "Backlog papers for this exam" });
  expect(backlog.querySelector("input").disabled).toBe(false);
});

it("a student without a backlog sees no backlog heading", () => {
  show([REGULAR]);
  expect(screen.queryByText("Backlog papers")).toBeNull();
});

it("is locked while admission fee installments are unpaid, and leads to the fee page", () => {
  const go = vi.fn();
  ctx.value = { exam: { _id: "exam-1" }, exams: [], status: { form: null, fee: null, rejected: null, feeBlock: "₹6,666 of your admission fee is still unpaid." }, deadlines: { form: "2026-12-27" }, go, actions: {} };
  render(<ExamForm />);
  expect(screen.getByText(/₹6,666 of your admission fee/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /submit examination form/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /pay admission fee/i }));
  expect(go).toHaveBeenCalledWith("admissionFee");
});
