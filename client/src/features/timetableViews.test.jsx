// Teacher and student timetable pages: real times (09:30, period 9+), Monday-Saturday only, one academic year at
// a time, no sample data, and quiet auto-refresh. The services are mocked at the HTTP-helper level.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPeriodTimes, slotTimes, timeRows, to12h } from "../utils/periodTimes";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import * as staffApi from "../services/staffApi";
import * as academics from "../services/academicsService";
import * as studentApi from "../services/studentApi";
import TeacherTimetable from "./teacher/Timetable";
import { TeacherProvider } from "./teacher/TeacherShared";
import StudentTimetable from "./student/Timetable";

vi.mock("../services/staffApi", async (orig) => ({ ...(await orig()), fetchAllPages: vi.fn() }));
vi.mock("../services/academicsService", async (orig) => ({ ...(await orig()), listTimetableYears: vi.fn() }));
vi.mock("../services/studentApi", async (orig) => ({
  ...(await orig()),
  fetchTimetable: vi.fn(),
  fetchTimetableYears: vi.fn(),
  fetchStudentOverview: vi.fn(async () => ({ currentSemester: 2 })),
}));

// The real teacher workspace provider, with an empty workspace (the page loads its own year).
vi.mock("../services/teacherApi", async (orig) => ({
  ...(await orig()),
  loadTeacherWorkspace: vi.fn(async () => ({ teacher: { name: "T One", designation: "Teacher", department: "Commerce" }, classes: [], timetable: [], studentsByClass: {}, attendance: {}, marks: {}, markIds: {}, marksLocked: {}, leaves: [], duties: [], assignments: [], notices: [], resultsByClass: {}, errors: {} })),
}));

const YEARS = { years: [{ _id: "y2", label: "2026-27", status: "current" }, { _id: "y1", label: "2025-26", status: "closed" }], currentYearId: "y2" };
const lecture = (over) => ({
  _id: "s1", academicYearId: "y2", programId: "p1", semester: 2, division: "A", room: "R1",
  subjectId: { _id: "sub1", code: "BC201", name: "Cost Accounting" }, teacherUserId: { fullName: "T One" }, dayOfWeek: 1, period: 1, ...over,
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("period times (same mapping as the server)", () => {
  it("period p runs (8+p):00 to (9+p):00; saved times win; rows are distinct start-end ranges", () => {
    expect(defaultPeriodTimes(1)).toEqual({ start: "09:00", end: "10:00" });
    expect(defaultPeriodTimes(12)).toEqual({ start: "20:00", end: "21:00" });
    expect(slotTimes({ period: 2, startTime: "09:30" })).toEqual({ start: "09:30", end: "11:00" });
    expect(to12h("13:05")).toBe("1:05 PM");
    expect(timeRows([{ start: "10:00", end: "11:00" }, { start: "09:30", end: "10:30" }, { start: "10:00", end: "11:00" }, { start: "10:00", end: "10:45" }]).map((r) => r.key))
      .toEqual(["09:30-10:30", "10:00-10:45", "10:00-11:00"]);
  });
});

describe("auto refresh", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("refreshes on the interval only while the tab is visible, and stops after unmount", () => {
    const refresh = vi.fn();
    let hidden = false;
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
    const { unmount } = renderHook(() => useAutoRefresh(refresh, { intervalMs: 60000 }));
    act(() => { vi.advanceTimersByTime(60000); });
    expect(refresh).toHaveBeenCalledTimes(1);
    hidden = true;
    act(() => { vi.advanceTimersByTime(120000); });
    expect(refresh).toHaveBeenCalledTimes(1);
    hidden = false;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(refresh).toHaveBeenCalledTimes(2); // back to the tab: refresh straight away
    unmount();
    act(() => { vi.advanceTimersByTime(300000); });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe("teacher timetable", () => {
  const renderTeacher = () => render(<MemoryRouter><TeacherProvider teacher={{ id: "t1" }}><TeacherTimetable /></TeacherProvider></MemoryRouter>);

  it("shows 9:30 and late lectures on their real times, Monday to Saturday only", async () => {
    academics.listTimetableYears.mockResolvedValue(YEARS);
    staffApi.fetchAllPages.mockResolvedValue([
      lecture({ _id: "a", startTime: "09:30", endTime: "10:30" }),
      lecture({ _id: "b", dayOfWeek: 3, period: 9 }),
      lecture({ _id: "c", dayOfWeek: 7, period: 2 }), // an old Sunday record must never show
    ]);
    renderTeacher();
    const grid = await screen.findByRole("table", { name: "Weekly timetable" });
    await waitFor(() => expect(within(grid).getAllByText("Cost Accounting")).toHaveLength(2));
    expect(within(grid).getByText("9:30 AM")).toBeTruthy();
    expect(within(grid).getByText("5:00 PM")).toBeTruthy();
    expect(within(grid).queryByText("Sunday")).toBeNull();
    expect(screen.getByText(/2 lectures per week · 2026-27/)).toBeTruthy();
  });

  it("loads the chosen academic year only", async () => {
    academics.listTimetableYears.mockResolvedValue(YEARS);
    staffApi.fetchAllPages.mockImplementation(async (_url, params) => (params.academicYearId === "y1" ? [lecture({ _id: "old", academicYearId: "y1", semester: 1 })] : [lecture({})]));
    renderTeacher();
    const select = await screen.findByLabelText("Academic year");
    await waitFor(() => expect(staffApi.fetchAllPages).toHaveBeenLastCalledWith("/timetable", { academicYearId: "y2" }));
    fireEvent.change(select, { target: { value: "y1" } });
    await waitFor(() => expect(staffApi.fetchAllPages).toHaveBeenLastCalledWith("/timetable", { academicYearId: "y1" }));
    expect(await screen.findByText(/1 lectures per week · 2025-26/)).toBeTruthy();
  });

  it("an empty year says so instead of showing an empty grid", async () => {
    academics.listTimetableYears.mockResolvedValue(YEARS);
    staffApi.fetchAllPages.mockResolvedValue([]);
    renderTeacher();
    expect(await screen.findByText("No lectures are assigned to you for 2026-27.")).toBeTruthy();
  });
});

describe("student timetable", () => {
  it("is built only from the API (no sample subjects), with rows per start-end time", async () => {
    studentApi.fetchTimetableYears.mockResolvedValue(YEARS);
    studentApi.fetchTimetable.mockResolvedValue([
      lecture({ _id: "a", startTime: "09:30", endTime: "10:30" }),
      lecture({ _id: "b", dayOfWeek: 2, startTime: "09:30", endTime: "11:00", subjectId: { name: "Business Law" } }),
      lecture({ _id: "c", dayOfWeek: 7 }),
    ]);
    render(<StudentTimetable />);
    expect((await screen.findAllByText("Cost Accounting")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Business Law").length).toBeGreaterThan(0);
    expect(screen.queryByText("Data Structures")).toBeNull();
    expect(screen.queryByText(/Prof\. Sharma/)).toBeNull();
    // Same start, different end: two rows, nothing overwritten.
    expect(screen.getByText("to 10:30 AM")).toBeTruthy();
    expect(screen.getByText("to 11:00 AM")).toBeTruthy();
    expect(screen.getByText(/Semester 2 · Academic year 2026-27/)).toBeTruthy();
  });

  it("asks for the chosen academic year, and says when a year has nothing", async () => {
    studentApi.fetchTimetableYears.mockResolvedValue(YEARS);
    studentApi.fetchTimetable.mockImplementation(async ({ academicYearId } = {}) => (academicYearId === "y1" ? [] : [lecture({})]));
    render(<StudentTimetable />);
    const select = await screen.findByLabelText("Academic year");
    fireEvent.change(select, { target: { value: "y1" } });
    expect(await screen.findByText("No timetable was found for 2025-26.")).toBeTruthy();
    expect(studentApi.fetchTimetable).toHaveBeenLastCalledWith({ academicYearId: "y1" });
  });

  it("shows the not-published message, and an error with Retry instead of any fallback data", async () => {
    studentApi.fetchTimetableYears.mockResolvedValue({ years: [YEARS.years[0]], currentYearId: "y2" });
    studentApi.fetchTimetable.mockResolvedValue([]);
    render(<StudentTimetable />);
    expect(await screen.findByText("Your timetable has not been published yet.")).toBeTruthy();
    cleanup();

    studentApi.fetchTimetable.mockRejectedValueOnce(new Error("Network down"));
    render(<StudentTimetable />);
    expect(await screen.findByText("Network down")).toBeTruthy();
    studentApi.fetchTimetable.mockResolvedValue([lecture({})]);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect((await screen.findAllByText("Cost Accounting")).length).toBeGreaterThan(0);
  });
});

describe("timetable notifications open the timetable", () => {
  it("teacher and student bells call back with the clicked notification", async () => {
    const { default: TeacherTopbar } = await import("./teacher/TeacherTopbar");
    const { default: StudentTopbar } = await import("./student/StudentTopbar");
    const note = { id: "n1", title: "Timetable updated: Cost Accounting has been rescheduled to Thursday, 11:00 AM–12:00 PM.", time: "Just now", link: "/teacher/timetable" };
    for (const Bar of [TeacherTopbar, StudentTopbar]) {
      const open = vi.fn();
      render(<MemoryRouter><Bar title="Timetable" teacher={{ name: "T One", subtitle: "Commerce" }} student={{ name: "S A", rollNo: "TT001" }} notifications={[note]} onOpenNotification={open} /></MemoryRouter>);
      fireEvent.click(screen.getByRole("button", { name: /Notifications, 1 new/ }));
      fireEvent.click(screen.getByText(note.title));
      expect(open).toHaveBeenCalledWith(note);
      expect(screen.queryByText(note.title)).toBeNull(); // the list closes
      cleanup();
    }
  });
});
