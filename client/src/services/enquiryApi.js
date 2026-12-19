import http from "./http";

// Public enquiry form, the staff enquiry inbox (HOD / Super Admin) and the
// Contact page contact list. See server/src/modules/enquiries.
const dataOf = (response) => response.data.data;

/* ---------- public ---------- */

/** { departments: [{ id, name, code }], programs: [{ id, name, code, level, section, departmentId }] } */
export const fetchEnquiryOptions = async () => dataOf(await http.get("/enquiries/options"));

/** body: { name, email, phone, departmentId ("other" for a general enquiry), programId?, message }. Returns { referenceNumber, createdAt }. */
export const submitEnquiry = async (body) => dataOf(await http.post("/enquiries", body));

/** Active rows of the Course / In-charge / Contact table: [{ id, courseName, section, inCharges, contacts, displayOrder }]. */
export const fetchEnquiryContacts = async () => dataOf(await http.get("/enquiry-contacts"));

/* ---------- staff: enquiries (the server limits each user to their own scope) ---------- */

export async function listEnquiries(params = {}) {
  const response = await http.get("/enquiries", { params });
  return { rows: response.data.data, meta: response.data.meta };
}
export const getEnquiry = async (id) => dataOf(await http.get(`/enquiries/${id}`));
/** body: { status?, note? } */
export const updateEnquiry = async (id, body) => dataOf(await http.patch(`/enquiries/${id}`, body));

/* ---------- Website Admin: contact list ---------- */

export const listManagedEnquiryContacts = async () => dataOf(await http.get("/enquiry-contacts/manage"));
export const createEnquiryContact = async (body) => dataOf(await http.post("/enquiry-contacts", body));
export const updateEnquiryContact = async (id, body) => dataOf(await http.patch(`/enquiry-contacts/${id}`, body));
/** Removes the row for good (Deactivate only hides it). */
export const deleteEnquiryContact = async (id) => dataOf(await http.delete(`/enquiry-contacts/${id}`));

// services/http.js rejects with new Error(message, { cause: axiosError }).
const apiError = (err) => (err?.cause ?? err)?.response?.data?.error;
export const apiStatus = (err) => (err?.cause ?? err)?.response?.status;

/** The first field message of an API error, else its general message. */
export function apiErrorMessage(err, fallback = "Something went wrong. Please try again.") {
  const body = apiError(err);
  return body?.errors?.[0]?.message || body?.message || err?.message || fallback;
}

/** Per-field messages of an API validation error: { email: "...", phone: "..." }. */
export function apiFieldErrors(err) {
  const out = {};
  for (const item of apiError(err)?.errors || []) {
    if (item?.field && !out[item.field]) out[item.field] = item.message;
  }
  return out;
}
