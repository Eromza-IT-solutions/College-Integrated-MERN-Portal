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

// The subjects of B.Com. Marketing Management: two active ones and an inactive one in semester 1, one in semester 2.
const SUBJECTS = {
  1: [
    { _id: "sub-acc", code: "MK101", name: "Financial Accounting", category: "major", isActive: true },
    { _id: "sub-eco", code: "MK102", name: "Business Economics", category: "minor", isActive: true },
    { _id: "sub-old", code: "MK199", name: "Retired Paper", category: "major", isActive: false },
  ],
  2: [{ _id: "sub-mkt", code: "MK201", name: "Retail Marketing", category: "major", isActive: true }],
};

vi.mock("../../../services/adminApi", () => ({
  fetchExams: vi.fn(),
  fetchExamReference: vi.fn(async ({ programId, semester } = {}) => ({
    programs: [{ _id: "prog-1", name: "B.Com. Marketing Management", code: "BDPCMK" }],
    academicYears: [{ _id: "year-1", label: "2026-27" }],
    subjects: programId === "prog-1" ? SUBJECTS[semester] || [] : [],
  })),
  createExam: vi.fn(async (body) => ({ _id: "exam-new", ...body })),
  updateExam: vi.fn(async (id, body) => ({ _id: id, ...body })),
}));

import { createExam, fetchExamReference, fetchExams, updateExam } from "../../../services/adminApi";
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

async function openEdit() {
  render(<MemoryRouter><ExamSessions /></MemoryRouter>);
  await screen.findAllByText("First Semester Examination");
  fireEvent.click(screen.getAllByRole("button", { name: /edit/i })[0]);
  // The dialog lists the session's subjects; saving waits for that list.
  await waitFor(() => expect(within(screen.getByRole("dialog")).queryByText("Loading subjects...")).toBeNull());
}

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

describe("ExamSessions: the subjects of the exam become timetable papers", () => {
  const box = (name) => within(screen.getByRole("dialog")).getByRole("checkbox", { name });

  it("choosing the programme lists its active subjects of the semester, all ticked", async () => {
    await openAdd();
    expect(await screen.findByText("MK101 · Financial Accounting")).toBeInTheDocument();
    expect(fetchExamReference).toHaveBeenCalledWith({ programId: "prog-1", semester: 1 });
    expect(box(/Financial Accounting/)).toBeChecked();
    expect(box(/Business Economics/)).toBeChecked();
    expect(box(/select all/i)).toBeChecked();
    expect(screen.queryByText(/Retired Paper/)).toBeNull();
  });

  it("Add Session saves the ticked subjects as papers, one a day from Papers start, Sundays skipped", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    set(/papers start/i, "2027-01-02"); // a Saturday; 3 January 2027 is a Sunday
    set(/papers end/i, "2027-01-15");
    save("Add Session");
    await waitFor(() => expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      schedule: [
        { subjectId: "sub-acc", date: "2027-01-02", startTime: "10:00", endTime: "13:00" },
        { subjectId: "sub-eco", date: "2027-01-04", startTime: "10:00", endTime: "13:00" },
      ],
    })));
  });

  it("only the ticked subjects are added; with none ticked the session is not created", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-15");
    fireEvent.click(box(/Financial Accounting/));
    expect(box(/select all/i)).not.toBeChecked();
    save("Add Session");
    await waitFor(() => expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      schedule: [{ subjectId: "sub-eco", date: "2027-01-04", startTime: "10:00", endTime: "13:00" }],
    })));

    createExam.mockClear();
    cleanup();
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-15");
    fireEvent.click(box(/select all/i));
    save("Add Session");
    expect(await screen.findByText("Choose at least one subject for this exam.")).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  it("more papers than exam days are refused before anything is saved", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-04");
    save("Add Session");
    expect(await screen.findByText(/Only 1 exam day \(Sundays excluded\) is free between 04 Jan 2027 and 04 Jan 2027 for 2 papers/)).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  it("changing the semester reloads the list and drops the other class's subjects", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    const [, semester] = within(screen.getByRole("dialog")).getAllByRole("combobox");
    fireEvent.change(semester, { target: { value: "2" } });
    expect(await screen.findByText("MK201 · Retail Marketing")).toBeInTheDocument();
    expect(screen.queryByText("MK101 · Financial Accounting")).toBeNull();
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-15");
    save("Add Session");
    await waitFor(() => expect(createExam).toHaveBeenCalledWith(expect.objectContaining({
      semester: 2, schedule: [{ subjectId: "sub-mkt", date: "2027-01-04", startTime: "10:00", endTime: "13:00" }],
    })));
  });

  it("a class without subjects, or a list that cannot load, cannot be saved as a session", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    const [, semester] = within(screen.getByRole("dialog")).getAllByRole("combobox");
    fireEvent.change(semester, { target: { value: "5" } });
    expect(await screen.findByText("No subjects are set up for this programme and semester.")).toBeInTheDocument();
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-15");
    save("Add Session");
    expect(await screen.findByText("This programme and semester has no subjects. Add them in Academic Data first.")).toBeInTheDocument();

    fetchExamReference.mockRejectedValueOnce(new Error("Network down"));
    fireEvent.change(semester, { target: { value: "1" } });
    expect(await screen.findByText(/Could not load the subjects: Network down/)).toBeInTheDocument();
    save("Add Session");
    expect(await screen.findByText("The subjects could not be loaded. Choose the programme again to retry.")).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  it("saving while the subjects are still loading waits for them", async () => {
    await openAdd();
    await screen.findByText("MK101 · Financial Accounting");
    fetchExamReference.mockReturnValueOnce(new Promise(() => {})); // never answers
    const [, semester] = within(screen.getByRole("dialog")).getAllByRole("combobox");
    fireEvent.change(semester, { target: { value: "2" } });
    set(/papers start/i, "2027-01-04");
    set(/papers end/i, "2027-01-15");
    save("Add Session");
    expect(await screen.findByText("Wait for the subjects to load.")).toBeInTheDocument();
    expect(createExam).not.toHaveBeenCalled();
  });

  describe("editing a session", () => {
    const MOVED = { subjectId: "sub-acc", date: "2027-01-07T00:00:00.000Z", startTime: "14:00", endTime: "17:00", room: "202" };
    beforeEach(() => fetchExams.mockResolvedValue([{ ...EXAM, schedule: [MOVED] }]));

    it("shows which subjects are on the timetable; a papers already moved keeps its day, time and room", async () => {
      await openEdit();
      await screen.findByText("MK101 · Financial Accounting");
      expect(box(/Financial Accounting/)).toBeChecked();
      expect(box(/Business Economics/)).not.toBeChecked();
      fireEvent.click(box(/Business Economics/));
      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({
        schedule: [
          { subjectId: "sub-acc", date: "2027-01-07", startTime: "14:00", endTime: "17:00", room: "202" },
          { subjectId: "sub-eco", date: "2027-01-05", startTime: "10:00", endTime: "13:00" },
        ],
      })));
    });

    it("nothing ticked or unticked leaves the timetable alone", async () => {
      await openEdit();
      await screen.findByText("MK101 · Financial Accounting");
      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalled());
      expect(updateExam.mock.calls[0][1]).not.toHaveProperty("schedule");
    });

    it("unticking a subject on the timetable asks first, then removes its paper", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
      await openEdit();
      await screen.findByText("MK101 · Financial Accounting");
      fireEvent.click(box(/Financial Accounting/));
      save("Save Changes");
      await waitFor(() => expect(confirm).toHaveBeenCalledWith("Remove 1 paper from the exam timetable: MK101 · Financial Accounting?"));
      expect(updateExam).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({ schedule: [] })));
      confirm.mockRestore();
    });

    it("a backlog paper (a subject not in this list) is kept and never offered for removal", async () => {
      const BACKLOG = { subjectId: "sub-sem0-backlog", date: "2027-01-06T00:00:00.000Z", startTime: "10:00", endTime: "13:00" };
      fetchExams.mockResolvedValue([{ ...EXAM, schedule: [MOVED, BACKLOG] }]);
      const confirm = vi.spyOn(window, "confirm");
      await openEdit();
      await screen.findByText("MK101 · Financial Accounting");
      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalled());
      expect(updateExam.mock.calls[0][1]).not.toHaveProperty("schedule");
      expect(confirm).not.toHaveBeenCalled();

      updateExam.mockClear();
      fireEvent.click(screen.getAllByRole("button", { name: /edit/i })[0]);
      await screen.findByText("MK101 · Financial Accounting");
      fireEvent.click(box(/Business Economics/));
      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({
        schedule: [
          { subjectId: "sub-acc", date: "2027-01-07", startTime: "14:00", endTime: "17:00", room: "202" },
          { subjectId: "sub-sem0-backlog", date: "2027-01-06", startTime: "10:00", endTime: "13:00" },
          { subjectId: "sub-eco", date: "2027-01-05", startTime: "10:00", endTime: "13:00" },
        ],
      })));
      expect(confirm).not.toHaveBeenCalled();
      confirm.mockRestore();
    });

    it("if the subjects cannot load, saving an edit leaves the timetable alone", async () => {
      const confirm = vi.spyOn(window, "confirm");
      const original = fetchExamReference.getMockImplementation();
      fetchExamReference.mockImplementation(async ({ programId } = {}) => {
        if (programId) throw new Error("Network down");
        return { programs: [{ _id: "prog-1", name: "B.Com. Marketing Management" }], academicYears: [{ _id: "year-1", label: "2026-27" }], subjects: [] };
      });
      await openEdit();
      expect(await screen.findByText(/Could not load the subjects/)).toBeInTheDocument();
      save("Save Changes");
      await waitFor(() => expect(updateExam).toHaveBeenCalled());
      expect(updateExam.mock.calls[0][1]).not.toHaveProperty("schedule");
      expect(confirm).not.toHaveBeenCalled();
      confirm.mockRestore();
      fetchExamReference.mockImplementation(original);
    });

    it("changing the class of a session says the old class's papers will go", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      await openEdit();
      await screen.findByText("MK101 · Financial Accounting");
      const [, semester] = within(screen.getByRole("dialog")).getAllByRole("combobox");
      fireEvent.change(semester, { target: { value: "2" } });
      await screen.findByText("MK201 · Retail Marketing");
      save("Save Changes");
      await waitFor(() => expect(confirm).toHaveBeenCalledWith(
        "Changing the programme or semester removes the 1 paper of the old class from the exam timetable. Continue?",
      ));
      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-1", expect.objectContaining({
        semester: 2, schedule: [{ subjectId: "sub-mkt", date: "2027-01-05", startTime: "10:00", endTime: "13:00" }],
      })));
      confirm.mockRestore();
    });
  });
});
