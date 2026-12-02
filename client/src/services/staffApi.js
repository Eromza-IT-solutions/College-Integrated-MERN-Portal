import http from "./http";

// Services for the staff, department and portal modules
// (leaves, exam duties, assignments, faculty attendance, department records,
//  notifications, system settings, contact enquiries and teacher-scoped results).

const dataOf = (response) => response.data.data;

/** Reads every page of a paginated list (the server allows at most 100 rows per page). */
export async function fetchAllPages(url, params = {}, { maxPages = 30 } = {}) {
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const response = await http.get(url, { params: { limit: 100, ...params, page } });
    const batch = response.data.data || [];
    rows.push(...batch);
    const totalPages = response.data.meta?.totalPages ?? 1;
    if (page >= totalPages || batch.length === 0) break;
  }
  return rows;
}

// ---- Leaves ----
export const listLeaves = (params = {}) => fetchAllPages("/leaves", params);
export const applyLeave = async (body) => dataOf(await http.post("/leaves", body));
export const cancelLeave = async (id) => dataOf(await http.post(`/leaves/${id}/cancel`));
export const decideLeave = async (id, { approve, remark }) =>
  dataOf(await http.post(`/leaves/${id}/decision`, { approve, ...(remark ? { remark } : {}) }));

// ---- Exam duties ----
export const listExamDuties = (params = {}) => fetchAllPages("/exam-duties", params);
export const acknowledgeExamDuty = async (id) => dataOf(await http.post(`/exam-duties/${id}/acknowledge`));

// ---- Assignments ----
export const listAssignments = () => fetchAllPages("/assignments");
export const createAssignment = async (body) => dataOf(await http.post("/assignments", body));
export const gradeAssignment = async (id, studentId, marks) =>
  dataOf(await http.put(`/assignments/${id}/submissions/${studentId}`, { marks }));

// ---- Faculty attendance (HOD) ----
export const listFacultyAttendance = (params = {}) => fetchAllPages("/faculty-attendance", params);
export const recordFacultyAttendance = async (body) => dataOf(await http.post("/faculty-attendance", body));
export const updateFacultyAttendance = async (id, body) => dataOf(await http.patch(`/faculty-attendance/${id}`, body));
export const removeFacultyAttendance = async (id) => dataOf(await http.delete(`/faculty-attendance/${id}`));

// ---- Department records: facilities and activity reports (HOD) ----
export const listDepartmentRecords = (kind) => fetchAllPages("/department-records", kind ? { kind } : {});
export const createDepartmentRecord = async (body) => dataOf(await http.post("/department-records", body));
export const updateDepartmentRecord = async (id, body) => dataOf(await http.patch(`/department-records/${id}`, body));
export const removeDepartmentRecord = async (id) => dataOf(await http.delete(`/department-records/${id}`));

// ---- Notifications (signed-in user's own) ----
export async function listNotifications(params = {}) {
  const response = await http.get("/notifications", { params: { limit: 50, ...params } });
  return { rows: response.data.data || [], unread: response.data.meta?.unread ?? 0 };
}
export const markNotificationRead = async (id) => dataOf(await http.post(`/notifications/${id}/read`));
export const markAllNotificationsRead = async () => dataOf(await http.post("/notifications/read-all"));

// ---- System settings (Super Admin) ----
export const fetchSystemSettings = async () => dataOf(await http.get("/settings"));
export const saveSystemSettings = async (body) => dataOf(await http.put("/settings", body));

// ---- Contact enquiries ----
export const sendEnquiry = async (body) => dataOf(await http.post("/enquiries", body));

// ---- Results of the classes a teacher teaches (teacher's own subjects only) ----
export const listTeachingResults = async () => dataOf(await http.get("/teaching-results"));
