import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Two sessions of different classes; each class has its own subjects. The server keeps the saved schedule.
const BCOM = { _id: "exam-bcom", name: "End Semester Exam", programId: "prog-bcom", semester: 1, schedule: [] };
const BSC = { _id: "exam-bsc", name: "End Semester Exam", programId: "prog-bsc", semester: 3, schedule: [] };
const SUBJECTS = {
  "prog-bcom:1": [{ _id: "sub-fa", name: "Financial Accounting I", code: "23CBCO11MM" }],
  "prog-bsc:3": [{ _id: "sub-ds", name: "Data Structures", code: "23SBCS31MM" }],
};
let saved = {};
let periods = {};

// A backlog exam of semester 1 with two papers, placed automatically (no rooms yet).
const BACKLOG = {
  _id: "exam-backlog", name: "Backlog Exam", programId: "prog-bsc", semester: 1, isBacklog: true,
  schedule: ["sub-prog", "sub-math"].map((subjectId, i) => ({ subjectId, date: `2027-01-0${i + 5}T00:00:00.000Z`, startTime: "10:00", endTime: "13:00" })),
};
SUBJECTS["prog-bsc:1"] = [
  { _id: "sub-prog", name: "Programming", code: "CS101", semester: 1 },
  { _id: "sub-math", name: "Mathematics", code: "CS102", semester: 1 },
  { _id: "sub-stat", name: "Statistics", code: "CS103", semester: 1 },
  { _id: "sub-pass", name: "English", code: "CS104", semester: 1 },
];

vi.mock("../../../services/adminApi", () => ({
  fetchBacklog: vi.fn(async () => ({ students: [], courses: [{ _id: "prog-bsc", name: "B.Sc.", semesters: [{ semester: 1, papers: [{ _id: "sub-prog" }, { _id: "sub-stat" }] }] }] })),
  fetchExams: vi.fn(async ({ isBacklog } = {}) => (isBacklog ? [BACKLOG] : [BCOM, BSC]).map((exam) => ({ ...exam, ...periods[exam._id], schedule: saved[exam._id] || exam.schedule }))),
  fetchExamReference: vi.fn(async ({ programId, semester } = {}) => ({
    programs: [{ _id: "prog-bcom", name: "B.Com." }, { _id: "prog-bsc", name: "B.Sc." }],
    subjects: programId ? SUBJECTS[`${programId}:${semester}`] || [] : Object.values(SUBJECTS).flat(),
  })),
  updateExam: vi.fn(async (id, body) => {
    if ("schedule" in body) saved[id] = body.schedule;
    if ("examStartsAt" in body) periods[id] = {
      examStartsAt: body.examStartsAt && `${body.examStartsAt}T00:00:00.000Z`,
      examEndsAt: body.examEndsAt && `${body.examEndsAt}T00:00:00.000Z`,
    };
    return { _id: id, ...body };
  }),
}));

import { fetchExamReference, fetchExams, updateExam } from "../../../services/adminApi";
import ExamTimetables from "./ExamTimetables";

beforeEach(() => {
  saved = {};
  periods = {};
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = (url = "/exam-admin/timetables") => render(<MemoryRouter initialEntries={[url]}><ExamTimetables /></MemoryRouter>);
const shownSession = () => screen.getAllByRole("combobox").find((s) => s.value.startsWith("exam-"))?.value;

async function addPaper({ subjectId, date, room }) {
  fireEvent.click(await screen.findByRole("button", { name: /^Add Paper$/i }));
  const dialog = screen.getByRole("dialog");
  const subject = within(dialog).getByRole("combobox");
  fireEvent.change(subject, { target: { value: subjectId } });
  fireEvent.change(dialog.querySelector('input[type="date"]'), { target: { value: date } });
  const [start, end] = dialog.querySelectorAll('input[type="time"]');
  fireEvent.change(start, { target: { value: "10:00" } });
  fireEvent.change(end, { target: { value: "13:00" } });
  fireEvent.change(within(dialog).getByPlaceholderText(/Room 204/), { target: { value: room } });
  fireEvent.click(within(dialog).getByRole("button", { name: /Add Entry/i }));
}

describe("ExamTimetables", () => {
  it("offers only the subjects of the selected session's class (program and semester)", async () => {
    renderPage();
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalledWith({ programId: "prog-bcom", semester: 1, includeEarlier: true }));

    fireEvent.click(await screen.findByRole("button", { name: /^Add Paper$/i }));
    const options = within(screen.getByRole("dialog")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("Financial Accounting I (23CBCO11MM)");
    expect(options).not.toContain("Data Structures (23SBCS31MM)");
  });

  it("loads the other class's subjects when another session is chosen", async () => {
    renderPage();
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalledTimes(1));
    const sessionSelect = screen.getAllByRole("combobox").find((s) => s.value === "exam-bcom");
    fireEvent.change(sessionSelect, { target: { value: "exam-bsc" } });
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalledWith({ programId: "prog-bsc", semester: 3, includeEarlier: true }));
  });

  it("saves the timetable to the server and keeps it after the sessions are loaded again", async () => {
    renderPage();
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalled());
    await addPaper({ subjectId: "sub-fa", date: "2027-01-10", room: "Room 204" });

    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-bcom", {
      schedule: [{ subjectId: "sub-fa", date: "2027-01-10", startTime: "10:00", endTime: "13:00", room: "Room 204" }],
    }));
    // The page reloads the sessions, so it now shows what the server stored, and says it is saved.
    await waitFor(() => expect(fetchExams).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Room 204")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Changes Saved/i })).toBeDisabled();

    // A fresh page (a browser refresh) shows the saved paper.
    cleanup();
    renderPage();
    expect(await screen.findByText("Room 204")).toBeInTheDocument();
  });

  it("keeps the chosen session after a refresh instead of jumping back to the first one", async () => {
    saved["exam-bsc"] = [{ subjectId: "sub-ds", date: "2027-02-01", startTime: "10:00", endTime: "13:00", room: "Lab 3" }];
    renderPage();
    await waitFor(() => expect(shownSession()).toBe("exam-bcom")); // first visit: the first session
    fireEvent.change(screen.getAllByRole("combobox").find((s) => s.value === "exam-bcom"), { target: { value: "exam-bsc" } });
    expect(await screen.findByText("Lab 3")).toBeInTheDocument();

    cleanup(); // the browser refresh / coming back from the sidebar
    renderPage();
    await waitFor(() => expect(shownSession()).toBe("exam-bsc"));
    expect(await screen.findByText("Lab 3")).toBeInTheDocument();
  });

  it("opens the session named in the address (?exam=...)", async () => {
    renderPage("/exam-admin/timetables?exam=exam-bsc");
    await waitFor(() => expect(shownSession()).toBe("exam-bsc"));
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalledWith({ programId: "prog-bsc", semester: 3, includeEarlier: true }));
  });

  it("falls back to the first session when the remembered one no longer exists", async () => {
    window.localStorage.setItem("examAdmin.timetables.selectedExamId", "exam-deleted");
    renderPage("/exam-admin/timetables?exam=exam-gone");
    await waitFor(() => expect(shownSession()).toBe("exam-bcom"));
  });

  it("saves a paper as soon as it is added, without pressing Save Timetable, and keeps it after a refresh", async () => {
    renderPage();
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalled());
    await addPaper({ subjectId: "sub-fa", date: "2027-01-10", room: "Room 204" });

    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-bcom", {
      schedule: [{ subjectId: "sub-fa", date: "2027-01-10", startTime: "10:00", endTime: "13:00", room: "Room 204" }],
    }));
    expect(await screen.findByText("Timetable entry added.")).toBeInTheDocument();

    cleanup();
    renderPage();
    expect(await screen.findByText("Room 204")).toBeInTheDocument();
  });

  it("a paper the server refuses is not shown as added; the form stays open with the reason", async () => {
    updateExam.mockRejectedValueOnce(new Error("Every scheduled subject must belong to this program and semester"));
    renderPage();
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalled());
    await addPaper({ subjectId: "sub-fa", date: "2027-01-10", room: "Room 204" });

    expect(await screen.findByText(/must belong to this program and semester/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Timetable entry added.")).not.toBeInTheDocument();
    expect(saved["exam-bcom"]).toBeUndefined();
  });

  it("deleting a paper saves at once", async () => {
    saved["exam-bcom"] = [{ subjectId: "sub-fa", date: "2027-01-10", startTime: "10:00", endTime: "13:00", room: "Room 204" }];
    renderPage();
    expect(await screen.findByText("Room 204")).toBeInTheDocument();
    const row = screen.getByText("Room 204").closest("tr");
    const del = within(row).getAllByRole("button").find((b) => /delete/i.test(b.getAttribute("aria-label") || b.title || ""));
    fireEvent.click(del);
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button").find((b) => /delete/i.test(b.textContent)));
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-bcom", { schedule: [] }));
    expect(saved["exam-bcom"]).toEqual([]);
  });

  describe("Exam Dates (start and end date of the exam)", () => {
    const openDates = async () => {
      fireEvent.click(await screen.findByRole("button", { name: /^Exam Dates$/i }));
      return screen.getByRole("dialog", { name: "Exam Dates" });
    };

    it("sets the start and end date, saves them and shows them beside the exam", async () => {
      renderPage();
      expect(await screen.findByText("Exam dates not set")).toBeInTheDocument();
      const dialog = await openDates();
      fireEvent.change(within(dialog).getByLabelText(/Start Date/), { target: { value: "2027-01-05" } });
      fireEvent.change(within(dialog).getByLabelText(/End Date/), { target: { value: "2027-01-20" } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Save Dates/i }));

      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-bcom", { examStartsAt: "2027-01-05", examEndsAt: "2027-01-20" }));
      expect(await screen.findByText("Exam dates saved.")).toBeInTheDocument();
      expect(await screen.findByText(/Exam dates: 05 Jan 2027 – 20 Jan 2027/)).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("refuses an end date before the start date, and asks for both dates", async () => {
      renderPage();
      const dialog = await openDates();
      fireEvent.change(within(dialog).getByLabelText(/Start Date/), { target: { value: "2027-01-05" } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Save Dates/i }));
      expect(await within(dialog).findByText(/give both the start date and the end date/i)).toBeInTheDocument();

      // The end date cannot go before the start date: the browser blocks it (min = start date).
      const end = within(dialog).getByLabelText(/End Date/);
      expect(end).toHaveAttribute("min", "2027-01-05");
      fireEvent.change(end, { target: { value: "2027-01-01" } });
      expect(end.validity.rangeUnderflow).toBe(true);
      fireEvent.click(within(dialog).getByRole("button", { name: /Save Dates/i }));
      expect(updateExam).not.toHaveBeenCalled();
    });

    it("refuses dates that leave out a paper already in the timetable", async () => {
      saved["exam-bcom"] = [{ subjectId: "sub-fa", date: "2027-01-25", startTime: "10:00", endTime: "13:00", room: "Room 204" }];
      renderPage();
      expect(await screen.findByText("Room 204")).toBeInTheDocument();
      const dialog = await openDates();
      fireEvent.change(within(dialog).getByLabelText(/Start Date/), { target: { value: "2027-01-05" } });
      fireEvent.change(within(dialog).getByLabelText(/End Date/), { target: { value: "2027-01-20" } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Save Dates/i }));
      expect(await within(dialog).findByText(/1 paper\(s\) already in the timetable fall outside/)).toBeInTheDocument();
      expect(updateExam).not.toHaveBeenCalled();
    });

    it("shows the server's reason when it refuses the dates", async () => {
      updateExam.mockRejectedValueOnce(new Error("The exam end date cannot be before the start date"));
      renderPage();
      const dialog = await openDates();
      fireEvent.change(within(dialog).getByLabelText(/Start Date/), { target: { value: "2027-01-05" } });
      fireEvent.change(within(dialog).getByLabelText(/End Date/), { target: { value: "2027-01-20" } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Save Dates/i }));
      expect(await within(dialog).findByText("The exam end date cannot be before the start date")).toBeInTheDocument();
    });

    it("limits a paper's date to the exam dates and can clear the dates", async () => {
      periods["exam-bcom"] = { examStartsAt: "2027-01-05T00:00:00.000Z", examEndsAt: "2027-01-20T00:00:00.000Z" };
      renderPage();
      expect(await screen.findByText(/Exam dates: 05 Jan 2027 – 20 Jan 2027/)).toBeInTheDocument();
      await waitFor(() => expect(fetchExamReference).toHaveBeenCalled());

      fireEvent.click(screen.getByRole("button", { name: /^Add Paper$/i }));
      const paper = screen.getByRole("dialog");
      const date = paper.querySelector('input[type="date"]');
      expect(date).toHaveAttribute("min", "2027-01-05");
      expect(date).toHaveAttribute("max", "2027-01-20");
      fireEvent.click(within(paper).getByRole("button", { name: /Cancel/i }));

      // A date after the exam ends is blocked; the form stays open and nothing is saved.
      await addPaper({ subjectId: "sub-fa", date: "2027-01-25", room: "Room 204" });
      expect(screen.getByRole("dialog").querySelector('input[type="date"]').validity.rangeOverflow).toBe(true);
      expect(within(screen.getByRole("dialog")).getByText(/Exam dates: 05 Jan 2027 – 20 Jan 2027/)).toBeInTheDocument();
      expect(updateExam).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Cancel/i }));

      const dialog = await openDates();
      fireEvent.click(within(dialog).getByRole("button", { name: /Clear Dates/i }));
      await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-bcom", { examStartsAt: null, examEndsAt: null }));
      expect(await screen.findByText("Exam dates not set")).toBeInTheDocument();
    });
  });
});

describe("Backlog Timetable screen", () => {
  const rows = () => screen.getAllByRole("row").slice(1).map((r) => r.textContent);

  it("is a second screen of the page, showing the papers of the backlog exams only", async () => {
    renderPage();
    await waitFor(() => expect(shownSession()).toBe("exam-bcom"));
    expect(screen.getByRole("tab", { name: "Exam Timetable" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("tab", { name: "Backlog Timetable" }));
    await waitFor(() => expect(shownSession()).toBe("exam-backlog"));
    expect(fetchExams).toHaveBeenLastCalledWith({ isBacklog: true });
    await waitFor(() => expect(rows()).toHaveLength(2));
    await waitFor(() => expect(rows()[0]).toMatch(/Programming.*05 Jan 2027.*10:00.*13:00/));
    expect(await screen.findByRole("option", { name: /Backlog Exam — B\.Sc\., Semester 1/ })).toBeInTheDocument();

    // Back: the class exams, on the session chosen there.
    fireEvent.click(screen.getByRole("tab", { name: "Exam Timetable" }));
    await waitFor(() => expect(shownSession()).toBe("exam-bcom"));
  });

  it("stays on this screen after a refresh (?view=backlog)", async () => {
    renderPage("/exam-admin/timetables?view=backlog");
    await waitFor(() => expect(shownSession()).toBe("exam-backlog"));
    expect(screen.getByRole("tab", { name: "Backlog Timetable" })).toHaveAttribute("aria-selected", "true");
  });

  it("gives one paper its room while the other automatically placed paper still has none", async () => {
    renderPage("/exam-admin/timetables?view=backlog");
    await waitFor(() => expect(rows()).toHaveLength(2));
    await screen.findByText("Programming");
    fireEvent.click(within(screen.getAllByRole("row")[1]).getAllByRole("button").find((b) => /edit/i.test(b.getAttribute("aria-label") || b.title || "")));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByPlaceholderText(/Room 204/), { target: { value: "Room 9" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Save Changes/i }));
    await waitFor(() => expect(updateExam).toHaveBeenCalledWith("exam-backlog", { schedule: [
      { subjectId: "sub-prog", date: "2027-01-05", startTime: "10:00", endTime: "13:00", room: "Room 9" },
      { subjectId: "sub-math", date: "2027-01-06", startTime: "10:00", endTime: "13:00", room: "" },
    ] }));
    expect(await screen.findByText("Timetable entry updated.")).toBeInTheDocument();
  });

  it("offers only papers students still have to clear, and those already on the timetable", async () => {
    renderPage("/exam-admin/timetables?view=backlog");
    await screen.findByText("Programming");
    fireEvent.click(screen.getByRole("button", { name: /^Add Paper$/i }));
    const options = within(screen.getByRole("dialog")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Select Subject", "Programming (CS101)", "Mathematics (CS102)", "Statistics (CS103)"]);
  });
});

describe("backlog papers in the timetable", () => {
  it("offers papers of earlier semesters separately, named by semester", async () => {
    fetchExamReference.mockImplementation(async () => ({
      subjects: [
        { _id: "sub-ds", name: "Data Structures", code: "CS301", semester: 3 },
        { _id: "sub-old", name: "Programming", code: "CS101", semester: 1 },
      ],
    }));
    renderPage("/exam-admin/timetables?exam=exam-bsc");
    await waitFor(() => expect(fetchExamReference).toHaveBeenCalledWith(expect.objectContaining({ includeEarlier: true })));
    const picker = screen.getAllByRole("combobox").find((s) => s.value.startsWith("exam-"));
    fireEvent.change(picker, { target: { value: "exam-bsc" } });
    fireEvent.click(await screen.findByRole("button", { name: /^Add Paper$/i }));
    const dialog = screen.getByRole("dialog");
    const group = await within(dialog).findByRole("group", { name: "Backlog papers: Semester 1" });
    expect(within(group).getByRole("option").textContent).toBe("Programming (CS101)");
    expect(within(group).queryByText(/Data Structures/)).toBeNull();
  });
});
