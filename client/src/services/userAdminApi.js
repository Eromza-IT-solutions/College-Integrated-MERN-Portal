import http from "./http";
import { fetchAllPages } from "./staffApi";

// Super Admin: user accounts (/admin/users) and role permissions (/roles, /permissions).
const dataOf = (response) => response.data.data;

export const ROLE_LABELS = {
  superAdmin: "Super Admin",
  websiteAdmin: "Website Admin",
  admissionAdmin: "Admission Admin",
  examAdmin: "Exam Admin",
  hod: "HOD",
  teacher: "Teacher",
  student: "Student",
  applicant: "Applicant",
};
export const ROLE_KEYS = Object.fromEntries(Object.entries(ROLE_LABELS).map(([key, label]) => [label, key]));
// Only office accounts are created here; teachers/HODs need a department (Academic Data) and students come from admissions.
export const STAFF_ROLE_KEYS = ["superAdmin", "websiteAdmin", "admissionAdmin", "examAdmin"];

export const listUsers = (params = {}) => fetchAllPages("/admin/users", params);
export const createUser = async (body) => dataOf(await http.post("/admin/users", body));
export const updateUser = async (id, body) => dataOf(await http.patch(`/admin/users/${id}`, body));
export const deactivateUser = async (id) => dataOf(await http.delete(`/admin/users/${id}`));

// /roles, /roles/:key and /permissions wrap their data: { roles }, { role }, { permissions }.
export const listRoles = async () => dataOf(await http.get("/roles")).roles || [];
export const getRole = async (roleKey) => dataOf(await http.get(`/roles/${roleKey}`)).role;
export const getPermissionCatalog = async () => dataOf(await http.get("/permissions/catalog"));
export const listPermissions = async (roleKey) => dataOf(await http.get("/permissions", { params: roleKey ? { roleKey } : {} })).permissions || [];
export const grantPermission = async (body) => dataOf(await http.post("/permissions", body));
export const changePermissionScope = async (id, scope) => dataOf(await http.put(`/permissions/${id}`, { scope }));
export const revokePermission = async (id) => dataOf(await http.delete(`/permissions/${id}`));

/** A random temporary password that meets the server policy (12+ varied characters). */
export function temporaryPassword(length = 16) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%+=";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
