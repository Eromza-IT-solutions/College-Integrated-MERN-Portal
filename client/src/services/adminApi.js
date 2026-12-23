import http from "./http";

function dataOf(response) {
  return response.data.data;
}

/** Every row of a list, not only the first 100 (the server's largest page). */
async function fetchAllPages(url, params = {}) {
  const rows = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const { data } = await http.get(url, { params: { limit: 100, ...params, page } });
    rows.push(...(data.data || []));
    pages = data.meta?.totalPages || 1;
  }
  return rows;
}

async function downloadFile(url, filename) {
  const response = await http.get(url, { responseType: "blob" });
  const objectUrl = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchExamReference({ programId, semester, includeEarlier } = {}) {
  const params = {};
  if (programId) params.programId = programId;
  if (semester) params.semester = semester;
  if (includeEarlier) params.includeEarlier = true; // also earlier semesters: the papers of students with a backlog
  const response = await http.get("/exams/reference", { params });
  return dataOf(response);
}

export async function fetchExams(params = {}) {
  const response = await http.get("/exams", {
    params: { limit: 100, ...params },
  });
  return dataOf(response);
}

/** Courses and papers with students still to clear them, and those students: { courses, students }. */
export async function fetchBacklog() {
  const response = await http.get("/exams/backlog");
  return dataOf(response);
}

export async function fetchExam(examId) {
  const response = await http.get(`/exams/${examId}`);
  return dataOf(response);
}

export async function createExam(payload) {
  const response = await http.post("/exams", payload);
  return dataOf(response);
}

export async function updateExam(examId, payload) {
  const response = await http.patch(`/exams/${examId}`, payload);
  return dataOf(response);
}

export async function fetchExamForms(params = {}) {
  return fetchAllPages("/exam-forms", params);
}

export async function fetchExamForm(formId) {
  const response = await http.get(`/exam-forms/${formId}`);
  return dataOf(response);
}

export async function decideExamForm(formId, { approve, note }) {
  const response = await http.post(`/exam-forms/${formId}/decision`, {
    approve,
    ...(note ? { note } : {}),
  });
  return dataOf(response);
}

export async function fetchExamTickets(examId) {
  const response = await http.get(`/exams/${examId}/hall-tickets`);
  return dataOf(response);
}

export async function generateHallTickets(examId, { overwrite = false } = {}) {
  const response = await http.post(`/exams/${examId}/hall-tickets/generate`, {
    overwrite,
  });
  return dataOf(response);
}

export async function updateHallTicket(ticketId, payload) {
  const response = await http.patch(`/exam-forms/hall-tickets/${ticketId}`, payload);
  return dataOf(response);
}

export function downloadAdminHallTicketPdf(ticket) {
  return downloadFile(
    `/exam-forms/hall-tickets/${ticket._id}/pdf`,
    `hall-ticket-${ticket.enrollmentNumber || ticket._id}.pdf`,
  );
}

export function downloadAdminExamFormPdf(form) {
  return downloadFile(
    `/exam-forms/${form._id}/pdf`,
    `exam-form-${form.details?.enrollmentNumber || form._id}.pdf`,
  );
}

export async function fetchMarks(params = {}) {
  return fetchAllPages("/marks", params);
}

export async function fetchResults(params = {}) {
  return fetchAllPages("/results", params);
}

export async function openResult(examFormId) {
  const response = await http.post("/results/open", { examFormId });
  return dataOf(response);
}

/** Internal marks fetched from the teachers: [{ subjectId, source, marks, waitingFor }]. */
export async function fetchInternalMarks(resultId) {
  const response = await http.get(`/results/${resultId}/internal-marks`);
  return response.data.data;
}

export async function enterMarks(resultId, entries) {
  const response = await http.put(`/results/${resultId}/marks`, { entries });
  return dataOf(response);
}

export async function publishResult(resultId) {
  const response = await http.post(`/results/${resultId}/publish`);
  return dataOf(response);
}

export async function publishExamResults(examId) {
  const response = await http.post("/results/publish-exam", { examId });
  return dataOf(response);
}

export async function unpublishResult(resultId, reason) {
  const response = await http.post(`/results/${resultId}/unpublish`, { reason });
  return dataOf(response);
}

export function downloadAdminResultPdf(result) {
  return downloadFile(
    `/results/${result._id}/pdf`,
    `result-${result.enrollmentNumber || result._id}.pdf`,
  );
}
