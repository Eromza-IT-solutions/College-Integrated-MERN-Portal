import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TimetableManager from "./TimetableManager";
import * as api from "../../services/academicsService";

vi.mock("../../services/academicsService", () => ({
  DAY_NAMES: ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  fetchTimetableReference: vi.fn(async () => ({
    academicYears: [{ _id: "y1", label: "2026-27", status: "current" }],
    programs: [
      { _id: "p1", name: "B.B.A. Finance", years: [
        { year: 1, label: "F.Y.", semesters: [1, 2] },
        { year: 2, label: "S.Y.", semesters: [3, 4] },
        { year: 3, label: "T.Y.", semesters: [5, 6] },
      ] },
      { _id: "p2", name: "Post-Doctoral Program in Commerce", years: [{ year: 1, label: "Year 1", semesters: [1, 2] }] },
    ],
    subjects: [], teachers: [],
  })),
  listTimetable: vi.fn(async () => []),
  listAllocations: vi.fn(async () => []),
  createTimetableSlot: vi.fn(),
  updateTimetableSlot: vi.fn(),
}));

afterEach(cleanup);

describe("timetable class = year of study", () => {
  it("lists F.Y./S.Y./T.Y. per program and limits semesters to the chosen year", async () => {
    render(<TimetableManager eyebrow="HOD" />);
    const classSelect = await screen.findByLabelText("Class");
    await waitFor(() => expect(classSelect.querySelectorAll("option").length).toBe(5));
    const labels = [...classSelect.querySelectorAll("option")].map((o) => o.textContent);
    expect(labels).toEqual(["Select a class...", "F.Y. B.B.A. Finance", "S.Y. B.B.A. Finance", "T.Y. B.B.A. Finance", "Post-Doctoral Program in Commerce"]);

    fireEvent.change(classSelect, { target: { value: "p1:2" } });
    const sem = screen.getByLabelText("Semester");
    expect([...sem.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Semester 3", "Semester 4"]);
    expect(sem.value).toBe("3");
    await waitFor(() => expect(api.fetchTimetableReference).toHaveBeenLastCalledWith({ programId: "p1", semester: "3" }));
    await waitFor(() => expect(api.listTimetable).toHaveBeenLastCalledWith(expect.objectContaining({ programId: "p1", semester: "3" })));
    expect(screen.getByText(/S\.Y\. B\.B\.A\. Finance - Semester 3/)).toBeTruthy();
  });
});

describe("lecture form: teacher first, then the subjects allocated to that teacher", () => {
  const teacher = (n) => ({ _id: `t${n}`, fullName: `Teacher ${n}` });
  const subject = (n) => ({ _id: `s${n}`, code: `BB10${n}`, name: `Subject ${n}` });
  const optionsOf = (select) => [...select.querySelectorAll("option")].map((o) => o.textContent);
  const openClass = async () => {
    const reference = await api.fetchTimetableReference();
    api.fetchTimetableReference.mockResolvedValue({ ...reference, subjects: [subject(1), subject(2), subject(3)], teachers: [teacher(1), teacher(2), teacher(3)] });
    api.listAllocations.mockResolvedValue([
      { _id: "a1", teacherUserId: teacher(1), subjectId: subject(1) },
      { _id: "a2", teacherUserId: teacher(1), subjectId: subject(2) },
      { _id: "a3", teacherUserId: teacher(2), subjectId: subject(3) },
    ]);
    render(<TimetableManager eyebrow="HOD" />);
    const classSelect = await screen.findByLabelText("Class");
    await waitFor(() => expect(classSelect.querySelectorAll("option").length).toBe(5));
    fireEvent.change(classSelect, { target: { value: "p1:1" } });
    await waitFor(() => expect(api.listAllocations).toHaveBeenLastCalledWith({ academicYearId: "y1", programId: "p1", semester: "1", division: "A" }));
  };

  it("offers only the chosen teacher's subjects and saves the lecture", async () => {
    await openClass();
    fireEvent.click(await screen.findByLabelText("Add lecture on Tuesday, period 2"));
    const teacherSelect = screen.getByLabelText("Teacher");
    const subjectSelect = screen.getByLabelText("Subject");
    expect(teacherSelect.compareDocumentPosition(subjectSelect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(subjectSelect.disabled).toBe(true);
    expect(optionsOf(subjectSelect)).toEqual(["Select a teacher first..."]);

    fireEvent.change(teacherSelect, { target: { value: "t1" } });
    await waitFor(() => expect(optionsOf(subjectSelect)).toEqual(["Select a subject...", "BB101 - Subject 1", "BB102 - Subject 2"]));
    fireEvent.change(subjectSelect, { target: { value: "s2" } });
    fireEvent.change(teacherSelect, { target: { value: "t2" } });
    expect(subjectSelect.value).toBe(""); // another teacher: choose again
    expect(optionsOf(subjectSelect)).toEqual(["Select a subject...", "BB103 - Subject 3"]);

    fireEvent.change(teacherSelect, { target: { value: "t3" } });
    expect(subjectSelect.disabled).toBe(true);
    expect(screen.getByText(/Allocate a subject of this class to this teacher first/)).toBeTruthy();

    fireEvent.change(teacherSelect, { target: { value: "t1" } });
    fireEvent.change(subjectSelect, { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.createTimetableSlot).toHaveBeenCalledWith(expect.objectContaining({ teacherUserId: "t1", subjectId: "s1", dayOfWeek: 2, period: 2 })));
  });

  it("an existing lecture can go only to a teacher who has its subject", async () => {
    api.listTimetable.mockResolvedValue([{ _id: "x1", dayOfWeek: 1, period: 1, subjectId: subject(1), teacherUserId: teacher(3) }]);
    await openClass();
    fireEvent.click(await screen.findByText("BB101"));
    expect(optionsOf(screen.getByLabelText("Teacher"))).toEqual(["Select a teacher...", "Teacher 1", "Teacher 3"]);
    api.listTimetable.mockResolvedValue([]);
  });
});

describe("HOD timetable: Monday to Saturday, real times", () => {
  it("offers no Sunday in the Day list and shows saved or default lecture times", async () => {
    api.listTimetable.mockResolvedValue([
      { _id: "s1", dayOfWeek: 1, period: 1, startTime: "09:30", endTime: "10:30", subjectId: { code: "BB101", name: "Accounts" }, teacherUserId: { fullName: "T One" }, room: "R1" },
      { _id: "s2", dayOfWeek: 2, period: 9, subjectId: { code: "BB102", name: "Law" }, teacherUserId: { fullName: "T Two" } },
    ]);
    render(<TimetableManager eyebrow="HOD" />);
    const classSelect = await screen.findByLabelText("Class");
    await waitFor(() => expect(classSelect.querySelectorAll("option").length).toBe(5));
    fireEvent.change(classSelect, { target: { value: "p1:1" } });
    expect(await screen.findByText("9:30 AM–10:30 AM · R1")).toBeTruthy();
    expect(screen.getByText("5:00 PM–6:00 PM")).toBeTruthy(); // period 9 without saved times
    expect(screen.queryByText("Sunday")).toBeNull();

    fireEvent.click(screen.getByLabelText("Add lecture on Monday, period 2"));
    const day = await screen.findByLabelText("Day");
    expect([...day.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
    api.listTimetable.mockResolvedValue([]);
  });
});
