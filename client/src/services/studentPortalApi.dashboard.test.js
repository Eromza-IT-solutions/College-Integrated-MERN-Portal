import { expect, it, vi } from "vitest";

const year = new Date().getFullYear() + 1;
const api = vi.hoisted(() => Object.fromEntries(
  ["fetchStudentOverview", "fetchAttendanceSummary", "fetchTimetable", "fetchResults", "fetchExamForm", "fetchExamEligibility", "fetchHallTickets",
    "fetchExamForms", "startExamForm", "saveExamFormSubjects", "continueExamForm"].map((name) => [name, vi.fn(async () => [])]),
));
vi.mock("./studentApi", () => ({ ...api, isApplicantMode: () => false }));
vi.mock("./http", () => ({ default: { get: vi.fn(async () => ({ data: { success: true, data: [] } })) } }));

import { loadStudentDashboard } from "./studentPortalApi";

it("the dashboard lists the upcoming papers of the student's hall ticket", async () => {
  api.fetchStudentOverview.mockResolvedValue({ student: { currentSemester: 1 } });
  api.fetchHallTickets.mockResolvedValue([{
    status: "issued",
    schedule: [{ code: "MK101", name: "Principles of Marketing", date: `${year}-01-05T00:00:00.000Z`, startTime: "10:00", endTime: "12:30", room: "Hall 3" }],
  }]);
  const { exams } = await loadStudentDashboard();
  expect(exams).toEqual([expect.objectContaining({ subject: "Principles of Marketing", time: "10:00 AM", venue: "Hall 3" })]);
});
