import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const EXAM = {
  _id: "exam-1", name: "First Semester Examination", programId: "prog-1", semester: 1, academicYearId: "year-1", status: "open",
  // What the page itself stores for 10 Dec - 20 Dec: the start and the end of the day on the admin's own clock.
  formOpensAt: new Date("2026-12-10T00:00:00").toISOString(),
  formClosesAt: new Date("2026-12-20T23:59:59").toISOString(),
  examStartsAt: "2027-01-05T00:00:00.000Z", examEndsAt: "2027-01-15T00:00:00.000Z", schedule: [],
};

vi.mock("../../../services/adminApi", () => ({
  fetchExams: vi.fn(),
  fetchExamReference: vi.fn(async () => ({
    programs: [{ _id: "prog-1", name: "B.Com. Marketing Management", code: "BDPCMK" }],
    academicYears: [{ _id: "year-1", label: "2026-27" }],
    subjects: [],
  })),
  createExam: vi.fn(async (body) => ({ _id: "exam-new", ...body })),
  updateExam: vi.fn(async (id, body) => ({ _id: id, ...body })),
}));

import { createExam, fetchExams, updateExam } from "../../../services/adminApi";
import ExamSessions from "./ExamSessions";

beforeEach(() => fetchExams.mockResolvedValue([EXAM]));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const set = (label, value) => fireEvent.change(within(screen.getByRole("dialog")).getByLabelText(label), { target: { value } });

async function openAdd() {
  render(<MemoryRouter><ExamSessions /></MemoryRouter>);
  await screen.findAllByText("First Semester Examination");
  fireEvent.click(screen.getAllByRole("button", { name: /add (exam )?session|new session/i })[0]);
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByPlaceholderText(/First Semester Examination/), { target: { value: "Winter Examination" } });
  const [programme, , year] = within(dialog).getAllByRole("combobox");
  fireEvent.change(programme, { target: { value: "prog-1" } });
  fireEvent.change(year, { target: { value: "year-1" } });
  set(/exam form opens/i, "2026-12-01");
  set(/exam form closes/i, "2026-12-20");
  return dialog;
}
const save = (name) => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

describe("ExamSessions", () => {
  it("creates a session with the form dates and the paper dates", async () => {
    await openAdd();
    set(/papers start/i, "2027-01-05");
    set(/papers end/i, "2027-01-15");
    save("Add Session");
    await waitFor(() => expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      name: "Winter Examination", programId: "prog-1", semester: 1, examStartsAt: "2027-01-05", examEndsAt: "2027-01-15",
    })));
  });

  it("does not create a session without paper dates, or with an end before the start", async () => {
    const dialog = await openAdd();
    save("Add Session");
    expect(within(dialog).getByText(/complete all required fields/i)).toBeInTheDocument();
    set(/papers start/i, "2027-01-15");
    set(/papers end/i, "2027-01-05");
    fireEvent.submit(dialog.querySelector("form")); // past the browser's own date check
    expect(within(dialog).getByText(/papers cannot end before they start/i)).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  async function openEdit() {
    render(<MemoryRouter><ExamSessions /></MemoryRouter>);
    await screen.findAllByText("First Semester Examination");
    fireEvent.click(screen.getAllByRole("button", { name: /edit/i })[0]);
  }

  it("editing a session keeps its dates as they were entered", async () => {
    await openEdit();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText(/exam form opens/i)).toHaveValue("2026-12-10");
    expect(dialog.getByLabelText(/exam form closes/i)).toHaveValue("2026-12-20");
    expect(dialog.getByLabelText(/papers start/i)).toHaveValue("2027-01-05");
    save("Save Changes");
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({
      formOpensAt: EXAM.formOpensAt, formClosesAt: EXAM.formClosesAt, examStartsAt: "2027-01-05", examEndsAt: "2027-01-15",
    })));
  });

  it("an older session without paper dates can still be saved", async () => {
    fetchExams.mockResolvedValue([{ ...EXAM, examStartsAt: null, examEndsAt: null }]);
    await openEdit();
    save("Save Changes");
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({ examStartsAt: null, examEndsAt: null })));
  });
});
