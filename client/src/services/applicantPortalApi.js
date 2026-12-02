import http from "./http";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "./staffApi";

// Real data for the Applicant portal. The server returns only the signed-in applicant's own records
// (permission scope "own" on applications, admission documents, payments and notifications).

const dataOf = (response) => response.data.data;
const safe = (promise, fallback) => Promise.resolve(promise).then((v) => v ?? fallback).catch(() => fallback);
const fmtDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const inr = (paise) => Math.round(Number(paise || 0)) / 100;

// Document names shown on the Documents page <-> document types stored by the server.
export const DOCUMENT_TYPE_BY_NAME = {
  "Class XII marksheet": "marksheet12",
  "Government ID proof": "aadhaar",
  "Leaving certificate": "originalLc",
  "Passport-size photograph": "photo",
};
const DOCUMENT_NAMES = {
  aadhaar: "Government ID proof", addressProof: "Address proof", originalLc: "Leaving certificate", marksheet10: "Class X marksheet",
  marksheet12: "Class XII marksheet", photo: "Passport-size photograph", signature: "Signature", eligibilityForm: "Eligibility form",
  antiRagingForm: "Anti-ragging form", undertakingForm: "Undertaking form", gapCertificate: "Gap certificate", concessionForm: "Concession form",
  incomeCertificate: "Income certificate", bankPassbook: "Bank passbook", domicileCertificate: "Domicile certificate",
  scholarshipForm: "Scholarship form", casteCertificate: "Caste certificate", casteValidityCertificate: "Caste validity certificate",
  migrationCertificate: "Migration certificate",
};
const STATUS_TEXT = {
  draft: "draft", submitted: "under review", returned: "returned", waitlisted: "waitlisted", approved: "approved",
  feePaid: "fee paid", admitted: "admitted", rejected: "rejected", cancelled: "cancelled",
};
const STAGES = [
  { id: "submitted", label: "Application submitted", description: "Application form received" },
  { id: "documents", label: "Documents uploaded", description: "Required documents uploaded" },
  { id: "verification", label: "Document verification", description: "The admission office checks your documents" },
  { id: "merit", label: "Merit review", description: "Application reviewed for admission" },
  { id: "decision", label: "Admission decision", description: "Offer letter and fee payment" },
];
const CATEGORY_LABEL = { admission: "Admissions", document: "Documents", payment: "Payments", general: "General", exam: "Examinations", result: "Results" };

function stageIndex(app, docs) {
  if (!app || app.status === "draft") return -1;
  if (["approved", "feePaid", "admitted"].includes(app.status)) return 4;
  const required = docs?.required || [];
  const allUploaded = required.length > 0 && required.every((r) => r.uploaded);
  const allVerified = required.length > 0 && required.every((r) => r.status === "verified");
  if (allVerified) return 3;
  if (allUploaded) return 2;
  return 1;
}

/** Loads everything the applicant pages show. `application` is null until the applicant starts one. */
export async function loadApplicantWorkspace() {
  const [me, list, payments, notes] = await Promise.all([
    http.get("/auth/me").then(dataOf),
    http.get("/admissions/applications", { params: { limit: 20 } }).then(dataOf),
    http.get("/payments", { params: { purpose: "admission", limit: 100 } }).then(dataOf),
    safe(listNotifications({ limit: 50 }), { rows: [], unread: 0 }),
  ]);
  const user = me?.user || me || {};
  const latest = (list || [])[0] || null;
  const appId = latest?.id || latest?._id;
  const [app, docs] = appId
    ? await Promise.all([http.get(`/admissions/applications/${appId}`).then(dataOf), safe(http.get(`/admissions/applications/${appId}/documents`).then(dataOf), { required: [], documents: [] })])
    : [null, { required: [], documents: [] }];

  const s = app?.student || {};
  const p = app?.parent || {};
  const addr = s.address || {};
  const address = [addr.line1, addr.line2, addr.location, addr.district, addr.state, addr.pincode].filter(Boolean).join(", ") || "—";
  const program = latest?.program?.name || app?.program?.name || "—";
  const applicationNumber = app?.applicationNumber || latest?.applicationNumber || "Not started";
  const status = STATUS_TEXT[app?.status] || "draft";

  const uploadedDocs = (docs?.documents || []).map((d) => ({
    id: d._id,
    type: d.type,
    name: DOCUMENT_NAMES[d.type] || d.type,
    status: d.status,
    updated: d.status === "rejected" ? "Re-upload required" : fmtDate(d.updatedAt || d.createdAt),
  }));
  const verifiedCount = uploadedDocs.filter((d) => d.status === "verified").length;
  const requiredCount = Math.max((docs?.required || []).length, uploadedDocs.length);

  const admissionPayments = (payments || []).filter((x) => x.purpose === "admission");
  const paid = admissionPayments.find((x) => x.status === "paid");
  const feePaise = app?.feeAmountPaise || 0;
  const paymentStatus = paid ? "paid" : app?.status === "approved" && feePaise ? "pending" : "not due";

  const current = stageIndex(app, docs);
  const timeline = STAGES.map((st, i) => ({
    ...st,
    status: i < current || (i === current && current === 4 && paid) ? "completed" : i === current ? "in progress" : "pending",
  }));
  const stage = current >= 0 ? STAGES[Math.min(current, 4)].label : "Application not submitted";
  const nextStep = !app
    ? "Start your admission application from My Application."
    : app.status === "draft"
      ? "Complete and submit your application form."
      : app.status === "returned"
        ? app.returnNote || "Correct your application and submit it again."
        : (docs?.missing || []).length
          ? `Upload the remaining documents: ${docs.missing.map((t) => DOCUMENT_NAMES[t] || t).join(", ")}.`
          : uploadedDocs.some((d) => d.status === "rejected")
            ? "Re-upload the rejected documents from the Documents page."
            : paymentStatus === "pending"
              ? "Pay the admission fee from the Payments page to confirm your seat."
              : "No action needed right now. We will notify you about the next step.";

  const notices = (notes.rows || []).map((n) => ({
    id: n._id,
    title: n.title,
    category: CATEGORY_LABEL[n.category] || "General",
    date: fmtDate(n.createdAt),
    priority: n.category === "document" || n.category === "payment" ? "High" : "Medium",
    read: Boolean(n.readAt),
    body: n.message || "",
  }));
  const unread = notes.unread ?? notices.filter((n) => !n.read).length;

  return {
    applicationId: appId || null,
    userId: user._id || user.id,
    raw: { app, docs },
    applicantKpis: [
      { id: "status", label: "Application Status", value: status.replace(/\b\w/g, (c) => c.toUpperCase()), change: current >= 0 ? `Stage ${Math.min(current + 1, 5)} of 5` : "Not submitted", tone: "warning", icon: "status" },
      { id: "documents", label: "Documents", value: `${verifiedCount}/${requiredCount}`, change: `${Math.max(requiredCount - verifiedCount, 0)} pending`, tone: "info", icon: "documents" },
      { id: "payment", label: "Admission Fee", value: paymentStatus === "paid" ? "Paid" : paymentStatus === "pending" ? "Pending" : "Not due", change: feePaise ? `₹${inr(feePaise).toLocaleString("en-IN")}` : "—", tone: "accent", icon: "payment" },
      { id: "notifications", label: "Notifications", value: String(unread), change: "Unread", tone: "success", icon: "notifications" },
    ],
    applicantProfile: {
      applicationId: applicationNumber,
      name: s.fullName || user.fullName || "Applicant",
      program,
      submitted: fmtDate(app?.submittedAt),
      stage,
      status,
      nextStep,
      counselor: "Admission office",
    },
    applicantTimeline: timeline,
    applicantDocuments: uploadedDocs,
    applicantPayment: {
      amount: inr(paid?.amountPaise || feePaise),
      status: paymentStatus,
      dueDate: fmtDate(app?.feeDueAt),
      reference: paid?.receiptNumber || applicationNumber,
    },
    applicantNotices: notices,
    applicantApplication: {
      applicationId: applicationNumber,
      name: s.fullName || user.fullName || "—",
      email: s.email || user.email || "—",
      phone: s.mobile || user.mobile || "—",
      dateOfBirth: fmtDate(s.birthDate),
      gender: s.gender || "—",
      category: s.casteCategory || "—",
      program,
      specialization: app?.subjects?.majorGroup || app?.subjects?.mainGroup || "—",
      previousSchool: app?.lastExam?.collegeName || app?.lastExam?.institute || "—",
      previousBoard: app?.lastExam?.board || app?.lastExam?.boardUniversity || "—",
      previousPercentage: app?.lastExam?.percentage != null ? `${app.lastExam.percentage}%` : "—",
      address,
      guardian: p.fatherFullName || "—",
      guardianPhone: p.fatherMobile || "—",
      submitted: fmtDate(app?.submittedAt),
      status,
    },
    applicantPaymentHistory: (payments || []).filter((x) => x.status === "paid").map((x) => ({
      id: x._id,
      description: x.purpose === "admission" ? "Admission fee" : "Payment",
      amount: inr(x.amountPaise),
      method: x.method || "Online",
      date: fmtDate(x.paidAt),
      status: "paid",
    })),
    applicantPersonalProfile: {
      name: user.fullName || s.fullName || "—",
      email: user.email || "—",
      phone: user.mobile || s.mobile || "—",
      dateOfBirth: fmtDate(s.birthDate),
      gender: s.gender || "—",
      address,
      guardian: p.fatherFullName || "—",
      guardianPhone: p.fatherMobile || "—",
      preferredContact: "Email",
      status: user.status || "active",
    },
  };
}

// ---------------------------------------------------------------- actions
export async function uploadApplicantDocument(applicationId, { type, file }) {
  if (!applicationId) throw new Error("Start your application before uploading documents.");
  if (!file) throw new Error("Choose a file to upload.");
  const form = new FormData();
  form.append("type", type);
  form.append("file", file);
  return dataOf(await http.post(`/admissions/applications/${applicationId}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } }));
}

export async function downloadApplicationPdf(applicationId, applicationNumber) {
  const response = await http.get(`/admissions/applications/${applicationId}/pdf`, { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `application-${applicationNumber || applicationId}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves the applicant's own phone number (user account). Other details belong to the application form. */
export async function saveApplicantContact(userId, before, next) {
  const changedOther = (next.address || "") !== (before.address || "") || (next.guardianPhone || "") !== (before.guardianPhone || "");
  if (changedOther) throw new Error("Address and guardian details are part of your application form. Change them in My Application while it is a draft or returned for correction.");
  const mobile = String(next.phone || "").replace(/\D/g, "").slice(-10);
  if (!/^\d{10}$/.test(mobile)) throw new Error("Enter a valid 10-digit mobile number.");
  return dataOf(await http.patch(`/admin/users/${userId}`, { mobile }));
}

export { markAllNotificationsRead, markNotificationRead };
