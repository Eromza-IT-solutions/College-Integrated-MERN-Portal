import http from "./http";

// Teacher / HOD self-registration and its approval.
//   public:    /auth/staff-register (form, OTP codes), /auth/staff-register/departments
//   approvers: /staff-registrations  (HOD -> teachers of own department, Super Admin -> HODs)
const dataOf = (response) => response.data.data;

// The "User type" choices of the registration form, mapped to what the server expects.
export const USER_TYPE_KEYS = {
  Teacher: "teacher",
  "Head of Department (HOD)": "hod",
  "Academic Staff": "academicStaff",
  "Non-Teaching Staff": "nonTeachingStaff",
};

export const listRegistrationDepartments = async () => dataOf(await http.get("/auth/staff-register/departments"));

export const registerStaff = async (values) => dataOf(await http.post("/auth/staff-register", values));

export const resendStaffOtp = async (email) => dataOf(await http.post("/auth/staff-register/resend", { email }));

export const verifyStaffOtp = async ({ email, emailOtp, mobileOtp }) =>
  dataOf(await http.post("/auth/staff-register/verify", { email, emailOtp, mobileOtp }));

export const listStaffRegistrations = async (params = {}) => dataOf(await http.get("/staff-registrations", { params }));

export const approveStaffRegistration = async (id) => dataOf(await http.post(`/staff-registrations/${id}/approve`));

export const rejectStaffRegistration = async (id, reason = "") =>
  dataOf(await http.post(`/staff-registrations/${id}/reject`, { reason }));
