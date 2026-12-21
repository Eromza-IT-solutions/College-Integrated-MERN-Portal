import http from "./http";
import { payFee } from "./paymentsService";
import { fetchMyInstallments } from "./installmentsApi";
import {
  fetchStudentOverview,
  fetchAttendanceSummary,
  fetchTimetable,
  fetchResults,
  fetchExamForm,
  fetchExamEligibility,
  fetchHallTickets,
  fetchExamForms,
  startExamForm,
  saveExamFormSubjects,
  continueExamForm,
  isApplicantMode,
} from "./studentApi";
import { fetchMemberNotices } from "./websiteApi";
import { loadApplicantAdmission, findApplicationAwaitingFee } from "./admissionFormApi";

// Real data for the student portal (dashboard, profile, examinations, payments and admission pages).
// Every call is limited by the server to the signed-in student's own records.

const dataOf = (response) => response.data.data;
const day = (value) => (value ? String(value).slice(0, 10) : "");
const rupees = (paise) => Math.round(Number(paise || 0)) / 100;
const t12 = (t) => {
  if (!t) return "";
  const [h, m] = String(t).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const safe = (promise, fallback) => Promise.resolve(promise).then((value) => value ?? fallback).catch(() => fallback);

// ---------------------------------------------------------------- self-service endpoints
// An applicant has no student record yet, so there is no student profile, photo, ABC ID or revaluation.
export const fetchMyProfile = async () => (isApplicantMode() ? {} : dataOf(await http.get("/students/me/profile")));
export const saveMyAbcId = async (abcId) => dataOf(await http.patch("/students/me/abc-id", { abcId }));
export async function uploadMyPhoto(file) {
  const form = new FormData();
  form.append("file", file);
  return dataOf(await http.post("/students/me/photo", form, { headers: { "Content-Type": "multipart/form-data" } }));
}
export async function fetchMyPhotoUrl() {
  const response = await http.get("/students/me/photo", { responseType: "blob" });
  return URL.createObjectURL(response.data);
}
export const listMyRevaluations = async () => (isApplicantMode() ? [] : dataOf(await http.get("/revaluations", { params: { limit: 100 } })));
export const requestRevaluation = async (body) => dataOf(await http.post("/revaluations", body));
// GET /payments needs a purpose; a student has both admission and exam payments (own records only).
// An applicant only has the admission payment.
export async function listMyPayments() {
  const purposes = isApplicantMode() ? ["admission"] : ["admission", "exam"];
  const [admission, exam] = await Promise.all(
    purposes.map((purpose) => http.get("/payments", { params: { purpose, limit: 100 } }).then(dataOf)),
  );
  return [...(admission || []), ...(exam || [])];
}
export const updateMyMobile = async (studentId, mobile) => dataOf(await http.patch(`/students/${studentId}`, { mobile }));

// ---------------------------------------------------------------- Dashboard
export async function loadStudentDashboard() {
  const overview = await fetchStudentOverview();
  const [summary, slots, results, tickets, notices, payments, forms] = await Promise.all([
    safe(fetchAttendanceSummary(), { subjects: [] }),
    safe(fetchTimetable({ programId: overview.student?.programId, semester: overview.student?.currentSemester, division: overview.student?.division }), []),
    safe(fetchResults(), []),
    safe(fetchHallTickets(), []),
    safe(fetchMemberNotices({ limit: 4 }), { items: [] }),
    safe(listMyPayments(), []),
    safe(fetchExamForms(), []),
  ]);

  const sgpas = (results || []).map((r) => Number(r.sgpa)).filter((n) => Number.isFinite(n));
  const today = new Date().getDay() || 7;
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const exams = (tickets || [])
    .flatMap((t) => (t.schedule || []).map((s) => ({ subject: s.name || s.code, date: s.date, time: t12(s.startTime), venue: s.room || t.room || "—" })))
    .filter((e) => e.date && new Date(e.date) >= now)
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  const paid = (payments || []).filter((p) => p.status === "paid").reduce((sum, p) => sum + rupees(p.amountPaise), 0);
  const pending = (forms || []).filter((f) => f.status === "pendingPayment").reduce((sum, f) => sum + rupees(f.feeAmountPaise), 0);

  return {
    student: {
      name: overview.user?.fullName || "Student",
      course: overview.program?.name || "—",
      semester: `Semester ${overview.student?.currentSemester ?? "—"}`,
      rollNo: overview.student?.rollNumber || overview.student?.enrollmentNumber || "—",
      cgpa: sgpas.length ? sgpas.reduce((a, b) => a + b, 0) / sgpas.length : 0,
    },
    attendance: (summary?.subjects || []).map((s) => ({
      subject: s.subject?.name || s.subject?.code || "Subject",
      attended: Number(s.present || 0) + Number(s.leave || 0),
      total: Number(s.held || 0),
    })),
    exams,
    classes: (slots || [])
      .filter((s) => s.dayOfWeek === today)
      .sort((a, b) => String(a.startTime || a.period).localeCompare(String(b.startTime || b.period)))
      .map((s) => ({ time: t12(s.startTime) || `Period ${s.period}`, subject: s.subjectId?.name || "Lecture", room: s.room || "—", teacher: s.teacherUserId?.fullName || "—" })),
    notices: (notices?.items || []).slice(0, 4).map((n) => ({ id: n.id, title: n.title, date: n.publishedAt || new Date(), tag: n.category || "General" })),
    fees: { total: paid + pending, paid },
  };
}

// ---------------------------------------------------------------- Profile
const DOC_LABELS = {
  photo: "Passport size photo", signature: "Signature", ssc: "10th marksheet", hsc: "12th marksheet",
  leaving: "School leaving certificate", aadhaar: "Aadhaar card", caste: "Caste certificate", income: "Income certificate",
  // Document types the admission form actually stores (server DOCUMENT_TYPES).
  marksheet10: "10th marksheet", marksheet12: "12th marksheet", originalLc: "Original leaving certificate",
  addressProof: "Address proof", casteCertificate: "Caste certificate", incomeCertificate: "Income certificate",
  gapCertificate: "Gap certificate", migrationCertificate: "Migration certificate", domicileCertificate: "Domicile certificate",
};
const DOC_STATUS = { verified: "Verified", pending: "Pending", rejected: "Rejected" };

export async function loadStudentProfile() {
  const [overview, profile] = await Promise.all([fetchStudentOverview(), fetchMyProfile()]);
  let photo = "";
  if (profile.hasPhoto) photo = await safe(fetchMyPhotoUrl(), "");
  const s = overview.student || {};
  const birth = profile.personal?.birthDate ? new Date(profile.personal.birthDate) : null;
  const show = (v) => (v === null || v === undefined || v === "" ? "—" : v);
  return {
    studentId: s._id,
    student: {
      photo,
      name: overview.user?.fullName || profile.personal?.fullName || "Student",
      course: overview.program?.name || "—",
      semester: `Semester ${s.currentSemester ?? "—"}`,
      rollNo: s.rollNumber || s.enrollmentNumber || "—",
      status: s.status === "active" ? "Active" : s.status === "graduated" ? "Graduated" : "Inactive",
      personal: {
        "Full name": show(profile.personal?.fullName || overview.user?.fullName),
        "Date of birth": birth && !Number.isNaN(birth.getTime()) ? birth.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—",
        Gender: show(profile.personal?.gender),
        "Blood group": show(profile.personal?.bloodGroup),
        Category: show(profile.personal?.casteCategory),
        Nationality: show(profile.personal?.nationality),
      },
      academic: {
        Course: show(overview.program?.name),
        Semester: `Semester ${s.currentSemester ?? "—"}`,
        "Roll number": show(s.rollNumber),
        "Enrollment number": show(s.enrollmentNumber),
        "Academic year": show(overview.admissionYear?.label),
        "Admission year": s.admittedAt ? String(new Date(s.admittedAt).getFullYear()) : "—",
        Division: show(s.division),
      },
      guardian: {
        "Father's name": show(profile.guardian?.fatherName),
        "Mother's name": show(profile.guardian?.motherName),
        "Guardian contact": profile.guardian?.contact ? `+91 ${profile.guardian.contact}` : "—",
      },
      contact: {
        mobile: overview.user?.mobile || "",
        email: overview.user?.email || "",
        address: profile.address?.line1 || "",
        city: profile.address?.city || profile.address?.district || "",
        state: profile.address?.state || "",
        pincode: profile.address?.pincode || "",
      },
      documents: (profile.documents || []).map((d) => ({ name: DOC_LABELS[d.type] || d.type, status: DOC_STATUS[d.status] || "Pending" })),
    },
  };
}

// ---------------------------------------------------------------- Examinations workspace
/**
 * The exams a student can work on now: a form already started, or one they may fill. Usually one; two when a backlog
 * exam is open beside the exam of their own class.
 */
const workableExams = (exams) => exams.filter((e) => e.form || e.eligible);
// The class exam comes first; a backlog exam opens by itself only when there is no class exam to work on.
const defaultExam = (exams) => {
  const own = exams.filter((e) => !e.isBacklog);
  const backlog = exams.filter((e) => e.isBacklog);
  return [own, backlog].map((list) => list.find((e) => e.form) || list.find((e) => e.eligible)).find(Boolean) || own[0] || backlog[0] || null;
};

/** examId: the exam the student chose to work on (when there is more than one); otherwise the default one. */
export async function loadExamWorkspace(examId = "") {
  const [overview, eligibility, tickets, results, revaluations, profile] = await Promise.all([
    fetchStudentOverview(),
    safe(fetchExamEligibility(), []),
    safe(fetchHallTickets(), []),
    safe(fetchResults(), []),
    safe(listMyRevaluations(), []),
    safe(fetchMyProfile(), {}),
  ]);
  const exams = Array.isArray(eligibility) ? eligibility : eligibility?.exams || [];
  // Current session: the exam with a form already started, else an exam the student may fill now, else the latest exam.
  const exam = exams.find((e) => e._id === examId) || defaultExam(exams);
  const choices = workableExams(exams);
  const form = exam?.form?._id ? await safe(fetchExamForm(exam.form._id), null) : null;

  const schedule = new Map((exam?.schedule || []).map((s) => [String(s.subjectId), s]));
  const latestResult = (results || [])[0];
  const marksBySubject = new Map((latestResult?.lines || []).map((l) => [String(l.subjectId), l]));
  // The subjects of the student's class and current semester. They come with the exam itself, so they show before the
  // form is started (a form that is already filled keeps the subjects saved on it).
  const subjects = form?.offered?.length ? form.offered : exam?.offered?.length ? exam.offered : form?.subjects || [];
  // A rejected form being corrected starts from the subjects the student had chosen; a new form starts with all ticked.
  const savedIds = form?.status === "rejected" && form.subjects?.length ? new Set(form.subjects.map((s) => String(s.subjectId))) : null;
  const examRows = subjects.map((sub) => {
    const id = String(sub._id || sub.subjectId);
    const slot = schedule.get(id) || {};
    const mark = marksBySubject.get(id);
    return {
      id,
      code: sub.code,
      name: sub.name,
      credits: sub.credits ?? 0,
      semester: sub.semester,
      category: sub.category || "", // NEP category (major, minor, ...): the form lists the subjects by it
      isBacklog: Boolean(sub.isBacklog),
      picked: savedIds ? savedIds.has(id) : true,
      marks: mark?.total ?? "—",
      // No scheduled paper yet: leave the date empty (never invent one from the form deadline).
      date: slot.date ? day(slot.date) : "",
      time: slot.startTime ? `${t12(slot.startTime)} – ${t12(slot.endTime)}` : "To be announced",
      venue: slot.room || "—",
    };
  });
  // Revaluation choices come from the latest published result.
  const resultRows = (latestResult?.lines || []).map((l) => ({ id: String(l.subjectId), code: l.code, name: l.name, credits: l.credits ?? 0, marks: l.total ?? "—", date: day(latestResult.publishedAt), time: "", venue: "" }));

  const closes = day(exam?.formClosesAt);
  // Order: submitted (with the exam office) -> pendingPayment (approved, fee due) -> approved (approved and paid).
  const submitted = form && ["pendingPayment", "submitted", "approved"].includes(form.status);
  const approved = Boolean(form && ["pendingPayment", "approved"].includes(form.status));
  // A form paid under the old pay-first order may still be "submitted" (waiting for review) with its payment on it.
  const paidFee = form && (form.status === "approved" || (form.status === "submitted" && Boolean(form.paymentId)));
  const selectedCodes = new Set((form?.subjects || []).map((s) => s.code));

  return {
    student: {
      name: overview.user?.fullName || "Student",
      course: overview.program?.name || "—",
      semester: overview.student?.currentSemester,
      roll: overview.student?.rollNumber || overview.student?.enrollmentNumber || "—",
    },
    session: exam ? exam.name : "No examination is open for your semester",
    exam,
    // More than one exam to work on: the examination pages show a switch between them.
    examChoices: choices.length > 1 ? choices.map((e) => ({ id: e._id, name: e.name })) : [],
    form,
    exams: examRows,
    resultExams: resultRows,
    latestResult,
    feeAmount: rupees(form?.feeAmountPaise),
    deadlines: { form: closes || day(new Date()), fee: closes || day(new Date()), photo: closes || day(new Date()) },
    // With a choice of exams, or on a backlog exam, the ticket of the one on screen; a student may hold a ticket for each.
    hallTicket: (tickets || []).find((t) => t.status === "issued" && ((choices.length < 2 && !exam?.isBacklog) || String(t.examId) === String(exam?._id))) || null,
    initialStatus: {
      form: submitted ? { ref: `EXF-${String(form._id).slice(-6).toUpperCase()}`, codes: [...selectedCodes] } : null,
      fee: paidFee ? { receipt: form.paymentId ? `PAY-${String(form.paymentId).slice(-6).toUpperCase()}` : "Paid", paidOn: form.submittedAt ? new Date(form.submittedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "", method: "Online", paymentId: form.paymentId || null } : null,
      approved, // the exam office approved the form: the fee can be paid
      // Unpaid admission fee installments lock the exam form of the last semester of the year.
      feeBlock: (exam?.reasons || []).find((r) => r.code === "ADMISSION_FEE_PENDING")?.message || null,
      rejected: form?.status === "rejected" ? { note: form.decisionNote || "" } : null,
      abc: profile?.abcId || null,
      photo: profile?.hasPhoto ? { url: "", name: "Photo on file", size: 0 } : null,
      reval: (revaluations || []).map((r) => ({ code: r.code, ref: `REV-${String(r._id).slice(-6).toUpperCase()}`, status: r.status })),
    },
  };
}

/** Starts (or reuses) the exam form, saves the chosen subjects (by id: a backlog paper may repeat a code) and moves it to fee payment. */
export async function submitExamFormSelection(workspace, subjectIds) {
  if (!workspace.exam) throw new Error("There is no open examination for your semester.");
  let form = workspace.form;
  if (!form) form = await startExamForm(workspace.exam._id);
  const offered = form.offered?.length ? form.offered : workspace.exams;
  const ids = offered.map((s) => String(s._id || s.id)).filter((id) => subjectIds.includes(id));
  if (!ids.length) throw new Error("Select at least one subject.");
  await saveExamFormSubjects(form._id, ids);
  return continueExamForm(form._id);
}

export async function payExamFormFee(workspace) {
  if (!workspace.form?._id) throw new Error("Submit the examination form first.");
  return payFee({ purpose: "exam", examFormId: workspace.form._id }, `Examination fee · ${workspace.exam?.name || ""}`);
}

// ---------------------------------------------------------------- Payments workspace
const PURPOSE_TITLE = { admission: "Admission fee", exam: "Examination fee" };

const paymentTitle = (p) => `${PURPOSE_TITLE[p.purpose] || "Payment"}${p.installmentNumber ? ` — installment ${p.installmentNumber} of ${p.installmentCount}` : ""}`;

export async function loadPaymentsWorkspace() {
  const [overview, payments, forms, eligibility, awaitingFee, myFee] = await Promise.all([
    fetchStudentOverview(),
    listMyPayments(),
    safe(fetchExamForms(), []),
    safe(fetchExamEligibility(), []),
    isApplicantMode() ? safe(findApplicationAwaitingFee(), null) : null,
    safe(fetchMyInstallments(), null),
  ]);
  const exams = new Map((Array.isArray(eligibility) ? eligibility : eligibility?.exams || []).map((e) => [String(e._id), e]));
  const paid = (payments || []).filter((p) => p.status === "paid");
  const admissionPayment = paid.find((p) => p.purpose === "admission");
  // The admission fee with its installments (amounts in rupees), for the Pay Admission Fee page.
  const installment = myFee
    ? {
        ...myFee,
        total: rupees(myFee.feeAmountPaise),
        paid: rupees(myFee.paidPaise),
        balance: rupees(myFee.balancePaise),
        plan: myFee.plan ? { ...myFee.plan, installments: myFee.plan.installments.map((i) => ({ ...i, amount: rupees(i.amountPaise) })) } : null,
      }
    : null;
  const nextPart = installment?.plan?.installments.find((i) => i.status === "due");
  const planned = installment?.plan
    ? {
        status: nextPart ? "due" : "paid",
        title: `Admission fee · ${installment.programName || overview.program?.name || ""}`,
        // Only the first installment has a last date; the others are due before the year's last examination form.
        lastDate: nextPart?.number === 1 ? day(myFee.feeDueAt) : "",
        items: nextPart ? [[`Admission fee — installment ${nextPart.number} of ${installment.plan.count}`, nextPart.amount]] : [["Admission fee (all heads)", installment.total]],
        installment,
      }
    : null;
  // An applicant whose form is approved pays the admission fee here; the amount is the one fixed at approval.
  const admissionDue = !admissionPayment && awaitingFee
    ? { status: "due", title: `Admission fee · ${awaitingFee.program?.name || overview.program?.name || ""}`, lastDate: day(awaitingFee.feeDueAt) || day(new Date()), items: [["Admission fee (all heads)", rupees(awaitingFee.feeAmountPaise)]] }
    : null;
  return {
    student: {
      name: overview.user?.fullName || "Student",
      course: overview.program?.name || "—",
      semester: overview.student?.currentSemester,
      roll: overview.student?.rollNumber || overview.student?.enrollmentNumber || "—",
    },
    dues: (forms || [])
      .filter((f) => f.status === "pendingPayment" && f.feeAmountPaise > 0)
      .map((f) => {
        const exam = exams.get(String(f.examId));
        return { id: String(f._id), label: `Examination fee — ${exam?.name || `form ${String(f._id).slice(-6)}`}`, amount: rupees(f.feeAmountPaise), due: day(exam?.formClosesAt) || day(new Date()) };
      }),
    admission: planned || (admissionDue && { ...admissionDue, installment }) || (admissionPayment
      ? { status: "paid", title: `Admission fee · ${overview.program?.name || ""}`, lastDate: day(admissionPayment.paidAt), items: [["Admission fee (all heads)", rupees(admissionPayment.amountPaise)]] }
      : { status: "locked", title: `Admission fee · ${overview.program?.name || ""}`, lastDate: "", items: [] }),
    payments: paid.map((p) => ({
      id: p._id,
      no: p.receiptNumber || `PAY-${String(p._id).slice(-6).toUpperCase()}`,
      date: p.paidAt || p.createdAt,
      title: paymentTitle(p),
      items: [{ label: paymentTitle(p), amount: rupees(p.amountPaise) }],
      total: rupees(p.amountPaise),
      mode: p.method || "Online",
      txn: p.gatewayPaymentId || "—",
      type: p.purpose === "admission" ? "admission" : "pending",
    })),
  };
}

/** Pays the selected examination dues one by one through the payment gateway (test mode unless configured). */
export async function payStudentDues({ type, paidIds = [] }) {
  if (type === "admission") {
    // With an installment plan the server takes the next unpaid installment.
    const myFee = await safe(fetchMyInstallments(), null);
    if (myFee?.plan) return payFee({ purpose: "admission", applicationId: myFee.applicationId }, "Admission fee installment");
    // The applicant's approved application; the server takes the amount fixed at approval.
    const app = await findApplicationAwaitingFee();
    if (!app) throw new Error("There is no admission fee to pay right now.");
    return payFee({ purpose: "admission", applicationId: app.id }, `Admission fee · ${app.applicationNumber || ""}`);
  }
  if (type !== "pending") throw new Error("This fee cannot be paid online yet. Please contact the college accounts office.");
  const results = [];
  for (const examFormId of paidIds) {
    results.push(await payFee({ purpose: "exam", examFormId }, "Examination fee"));
  }
  // Each examination form has its own payment, so it also has its own receipt.
  return results.length ? { ...results[results.length - 1], paymentIds: results.map((r) => r.paymentId) } : null;
}

// ---------------------------------------------------------------- Admission (the student's own, completed admission)
export async function loadAdmissionWorkspace() {
  // An applicant fills, submits and follows their admission form here.
  if (isApplicantMode()) return loadApplicantAdmission();
  const [overview, profile] = await Promise.all([fetchStudentOverview(), safe(fetchMyProfile(), {})]);
  const s = overview.student || {};
  // After admission the form stays available: the same application, with its number, answers and PDF.
  const admitted = s.applicationId ? await safe(loadApplicantAdmission(String(s.applicationId)), null) : null;
  if (admitted) return { ...admitted, academicYear: overview.admissionYear?.label || admitted.academicYear };
  return {
    student: { name: overview.user?.fullName || profile.personal?.fullName || "Student" },
    academicYear: overview.admissionYear?.label || "",
    // A student record exists only after admission is confirmed, so the tracker shows the last stage.
    application: s.applicationId
      ? {
          id: String(s.applicationId),
          ref: s.enrollmentNumber || String(s.applicationId).slice(-8).toUpperCase(),
          submittedOn: s.admittedAt || new Date().toISOString(),
          updatedOn: null,
          statusIndex: 5,
          values: {
            fullName: profile.personal?.fullName || overview.user?.fullName || "",
            email: overview.user?.email || "",
            mobile: overview.user?.mobile || "",
            gender: profile.personal?.gender || "",
            course: overview.program?.name || "",
          },
        }
      : null,
  };
}
