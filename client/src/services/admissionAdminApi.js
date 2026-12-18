import http from "./http";

// API calls used by the Admission Admin panel. Every rule (who may approve, what can change, fee amounts)
// is enforced by the server; these functions only send the request.

const dataOf = (response) => response.data.data;

async function saveBlob(url, filename, params) {
  const response = await http.get(url, { params, responseType: "blob" });
  const objectUrl = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchAdmissionOptions() {
  return dataOf(await http.get("/admissions/options"));
}

export async function fetchAdmissionStats(params = {}) {
  return dataOf(await http.get("/admissions/stats", { params }));
}

export async function fetchAdmissionFeeSummary(params = {}) {
  return dataOf(await http.get("/admissions/fees/summary", { params }));
}

/** The names of the subjects a course offers in the first semester of a year. */
export async function fetchCourseSubjects({ programId, yearOfStudy }) {
  const groups = dataOf(await http.get("/admissions/subjects", { params: { programId, yearOfStudy } })) || {};
  return [...new Set(Object.values(groups).flat().map((subject) => subject.name))];
}

/** Adds the admission fee of a course together with its new subjects (the amount is in paise). */
export async function addAdmissionFeeStructure(body) {
  return dataOf(await http.post("/admissions/fees/structures", body));
}

/** Returns { items, meta: { page, limit, total, totalPages } }. */
export async function fetchApplications(params = {}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  );
  const response = await http.get("/admissions/applications", { params: clean });
  return { items: response.data.data, meta: response.data.meta || {} };
}

export async function fetchApplication(id) {
  return dataOf(await http.get(`/admissions/applications/${id}`));
}

export async function fetchApplicationDocuments(id) {
  return dataOf(await http.get(`/admissions/applications/${id}/documents`));
}

export async function verifyDocument(documentId, { approve, note }) {
  return dataOf(
    await http.post(`/admissions/documents/${documentId}/verify`, { approve, ...(note ? { note } : {}) }),
  );
}

export async function approveDocuments(id) {
  return dataOf(await http.post(`/admissions/applications/${id}/documents/approve`));
}

export async function approveSubjects(id) {
  return dataOf(await http.post(`/admissions/applications/${id}/subjects/approve`));
}

export async function approveApplication(id) {
  return dataOf(await http.post(`/admissions/applications/${id}/approve`));
}

export async function waitlistApplication(id, note) {
  return dataOf(await http.post(`/admissions/applications/${id}/waitlist`, note ? { note } : {}));
}

export async function returnApplication(id, note) {
  return dataOf(await http.post(`/admissions/applications/${id}/return`, { note }));
}

export async function rejectApplication(id, note) {
  return dataOf(await http.post(`/admissions/applications/${id}/reject`, { note }));
}

export async function cancelApplication(id, reason) {
  return dataOf(await http.post(`/admissions/applications/${id}/cancel`, { reason }));
}

export async function receiveHardCopy(id) {
  return dataOf(await http.post(`/admissions/applications/${id}/hard-copy`));
}

export async function createStudentFromApplication(id) {
  return dataOf(await http.post(`/admissions/applications/${id}/student`));
}

export function downloadApplicationPdf(application) {
  return saveBlob(
    `/admissions/applications/${application.id || application._id}/pdf`,
    `application-${application.applicationNumber || application.id}.pdf`,
  );
}

export function exportApplicationsCsv() {
  return saveBlob("/admissions/applications/export", "admission-applications.csv");
}

/** Opens a private uploaded document in a new tab (fetched with the signed-in session). */
export async function openAdmissionDocument(documentId) {
  const response = await http.get(`/admissions/documents/${documentId}/download`, { responseType: "blob" });
  const objectUrl = URL.createObjectURL(response.data);
  window.open(objectUrl, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

// ---- Admission payments and refunds ----

export async function fetchAdmissionPayments(params = {}) {
  const response = await http.get("/payments", { params: { purpose: "admission", limit: 100, ...params } });
  return { items: response.data.data, meta: response.data.meta || {} };
}

export function exportAdmissionPaymentsCsv() {
  return saveBlob("/payments/export", "admission-payments.csv", { purpose: "admission" });
}

export function downloadAdmissionReceipt(payment) {
  return saveBlob(
    `/payments/${payment._id}/receipt`,
    `receipt-${payment.receiptNumber || payment._id}.pdf`,
    { format: "pdf" },
  );
}

export async function requestAdmissionRefund({ paymentId, amountPaise, reason }) {
  return dataOf(await http.post("/refunds", { paymentId, amountPaise, reason }));
}


// ---- Fee structures (Admission Admin) ----
export async function fetchFeeStructures(params = {}) {
  const response = await http.get("/admin/fee-structures", { params: { limit: 100, ...params } });
  return { items: response.data.data, meta: response.data.meta || {} };
}

export async function createFeeStructure(payload) {
  return dataOf(await http.post("/admin/fee-structures", payload));
}

export async function updateFeeStructure(id, payload) {
  return dataOf(await http.patch(`/admin/fee-structures/${id}`, payload));
}

export async function deactivateFeeStructure(id) {
  return dataOf(await http.delete(`/admin/fee-structures/${id}`));
}
