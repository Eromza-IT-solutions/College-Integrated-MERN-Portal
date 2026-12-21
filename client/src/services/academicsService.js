import http from "./http";
import { fetchAllPages } from "./staffApi";

export const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// YYYY-MM-DD in the local time zone
export const toDateString = (d = new Date()) => d.toLocaleDateString("en-CA");
// 1 = Monday ... 7 = Sunday (same as the server)
export const dayOfWeekOf = (dateStr) => new Date(`${dateStr}T00:00:00`).getDay() || 7;

export async function listTimetable(params = {}) {
  const { data } = await http.get("/timetable", { params: { limit: 100, ...params } });
  return data.data;
}

/** Academic years the signed-in user can open in the timetable: { years: [{ _id, label, status }], currentYearId }. */
export async function listTimetableYears() {
  const { data } = await http.get("/timetable/years");
  return data.data;
}

export async function getAttendanceSummary() {
  const { data } = await http.get("/attendance/summary");
  return data.data; // { enrollmentNumber, subjects: [{ subject, held, present, leave, percentage }] }
}

export async function listRegisters(params = {}) {
  const { data } = await http.get("/attendance", { params: { limit: 100, ...params } });
  return data.data;
}

export async function getRoster(slotId, lectureDate) {
  const { data } = await http.get("/attendance/roster", { params: { slotId, lectureDate } });
  return data.data; // { alreadyMarked, students: [{ studentId, enrollmentNumber, fullName, status }] }
}

// mode (optional): "create" -> 409 if the lecture already has attendance, "update" -> correct a saved register.
export async function markAttendance({ slotId, lectureDate, records, mode }) {
  const { data } = await http.post("/attendance/mark", { slotId, lectureDate, records, ...(mode ? { mode } : {}) });
  return data.data; // { _id, corrected, counts, records, notifications, emailSummary }
}

/** The signed-in teacher's own lectures (timetable slots), for the Mark Daily Attendance dropdowns. */
export async function getAttendanceOptions() {
  const { data } = await http.get("/attendance/options");
  return data.data; // { slots: [{ slotId, programName, semester, division, subjectName, dayOfWeek, period, ... }], editDays }
}

/** Resends the failed absence emails of a saved register. */
export async function retryAbsenceEmails(attendanceId) {
  const { data } = await http.post(`/attendance/${attendanceId}/notifications/retry`);
  return data.data; // { retried, notifications, emailSummary }
}

// ---- Timetable management (HOD for their department, Super Admin for all) ----
export async function fetchTimetableReference(params = {}) {
  const { data } = await http.get("/timetable/reference", { params });
  return data.data; // { academicYears, programs, subjects, teachers } (subjects and teachers only once programId is sent)
}

/** Subject allocations of the HOD's department: which teacher takes which subject of a class division. */
export const listAllocations = (params = {}) => fetchAllPages("/timetable/allocations", params);

export async function createAllocation(body) {
  const { data } = await http.post("/timetable/allocations", body);
  return data.data;
}

export async function updateAllocation(id, body) {
  const { data } = await http.put(`/timetable/allocations/${id}`, body);
  return data.data;
}

export async function removeAllocation(id) {
  const { data } = await http.delete(`/timetable/allocations/${id}`);
  return data.data;
}

export async function createTimetableSlot(body) {
  const { data } = await http.post("/timetable", body);
  return data.data;
}

export async function updateTimetableSlot(id, body) {
  const { data } = await http.patch(`/timetable/${id}`, body);
  return data.data;
}
