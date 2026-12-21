import http from "./http";
import { decideMarks } from "./marksService";
import { createAllocation, listAllocations, removeAllocation, updateAllocation } from "./academicsService";
import { listStaffRegistrations, approveStaffRegistration, rejectStaffRegistration } from "./staffRegistrationService";
import {
  fetchAllPages,
  listFacultyAttendance,
  recordFacultyAttendance,
  updateFacultyAttendance,
  removeFacultyAttendance,
  listDepartmentRecords,
  createDepartmentRecord,
  updateDepartmentRecord,
  removeDepartmentRecord,
} from "./staffApi";

// Data for the HOD pages. Every list comes from the real API; the server limits each one to the
// HOD's own department (permission scope "department"), so nothing here filters by department itself.
// Each loader maps the records into the row shape the existing page tables already use.

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const roman = (n) => ROMAN[Number(n)] || (n ?? "—");
const today = () => new Date().toLocaleDateString("en-CA");
const day = (value) => (value ? String(value).slice(0, 10) : "");
const minutes = (t) => {
  const [h, m] = String(t || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
};
const slotHours = (slot) => {
  const start = minutes(slot.startTime);
  const end = minutes(slot.endTime);
  return start != null && end != null && end > start ? (end - start) / 60 : 1;
};
const round1 = (n) => Math.round(n * 10) / 10;
const idOf = (value) => String(value?._id ?? value ?? "");

// ---------------------------------------------------------------- shared lookups
async function departmentUsers() {
  const users = await fetchAllPages("/admin/users");
  return new Map(users.map((u) => [String(u._id), u]));
}

async function timetableSlots() {
  return fetchAllPages("/timetable");
}

async function programNames() {
  try {
    const { data } = await http.get("/timetable/reference");
    return new Map((data.data?.programs || []).map((p) => [String(p._id), p.name]));
  } catch {
    return new Map();
  }
}

async function departmentSummary() {
  const { data } = await http.get("/reports/department");
  return data.data?.rows?.[0] || null;
}

// ---------------------------------------------------------------- Manage Teachers
export async function fetchHodTeachers() {
  const [teachers, users, slots, registrations] = await Promise.all([
    fetchAllPages("/admin/teachers"), departmentUsers(), timetableSlots(),
    listStaffRegistrations(), // teacher registrations of this department (pending / approved / rejected)
  ]);
  const hours = new Map();
  slots.forEach((slot) => {
    const key = idOf(slot.teacherUserId);
    hours.set(key, (hours.get(key) || 0) + slotHours(slot));
  });
  return teachers.map((t) => {
    const user = users.get(String(t.userId)) || {};
    return {
      _id: t._id,
      userId: t.userId,
      name: user.fullName || t.employeeNumber,
      employeeId: t.employeeNumber,
      designation: t.designation,
      email: user.email || "—",
      hours: round1(hours.get(String(t.userId)) || 0),
      status: t.status === "active" && user.status !== "inactive" ? "Active" : "Inactive",
    };
  }).concat(
    // Registrations still waiting for this HOD, or rejected. Approved ones are already teachers above.
    (registrations || [])
      .filter((r) => r.state === "awaitingApproval" || r.state === "rejected")
      .map((r) => ({
        _id: `REG-${String(r._id).slice(-6).toUpperCase()}`,
        registrationId: r._id,
        userId: r._id,
        name: r.fullName,
        employeeId: "—",
        designation: r.designation || "—",
        email: r.email,
        hours: 0,
        status: r.state === "rejected" ? "Rejected" : "Pending",
        rejectionReason: r.rejectionReason || "",
      }))
  );
}

// Saved allocations (current academic year). Weekly hours are the lectures the timetable already has for each one.
export async function fetchHodAllocations() {
  const [allocations, slots] = await Promise.all([listAllocations(), timetableSlots()]);
  const keyOf = (r) => [idOf(r.subjectId), idOf(r.teacherUserId), idOf(r.programId), r.semester, String(r.division).trim().toUpperCase()].join("|");
  const hours = new Map();
  slots.forEach((slot) => hours.set(keyOf(slot), (hours.get(keyOf(slot)) || 0) + slotHours(slot)));
  return allocations.map((a) => ({
    _id: a._id,
    name: a.subjectId?.name || a.subjectId?.code || "Subject",
    teacher: a.teacherUserId?.fullName || "—",
    className: `${a.programId?.name || "Programme"} · Sem ${roman(a.semester)} · Div ${a.division}`,
    hours: round1(hours.get(keyOf(a)) || 0),
    status: "Allocated",
    // What the Edit form starts with.
    allocation: {
      academicYearId: idOf(a.academicYearId), programId: idOf(a.programId), semester: a.semester, division: a.division,
      subjectId: idOf(a.subjectId), teacherUserId: idOf(a.teacherUserId),
    },
  }));
}

// ---------------------------------------------------------------- Manage Students
const STUDENT_STATUS = { active: "Active", graduated: "Inactive", withdrawn: "Inactive" };

export async function fetchHodStudents() {
  const rows = await fetchAllPages("/students");
  return rows.map((s) => ({
    _id: s._id,
    name: s.user?.fullName || s.enrollmentNumber,
    rollNo: s.rollNumber || s.enrollmentNumber,
    semester: roman(s.currentSemester),
    email: s.user?.email || "—",
    programName: s.program?.name || "—",
    status: STUDENT_STATUS[s.status] || "Inactive",
  }));
}

export async function fetchHodPerformance() {
  const rows = await fetchAllPages("/results");
  return rows.map((r) => ({
    _id: r._id,
    name: r.fullName || r.enrollmentNumber,
    rollNo: r.rollNumber || r.enrollmentNumber,
    semester: roman(r.semester),
    percentage: r.percentage != null ? round1(r.percentage) : "",
    programName: r.sgpa != null ? `SGPA ${r.sgpa}` : "—",
    status: r.outcome === "pass" ? "On Track" : "Needs Support",
  }));
}

// ---------------------------------------------------------------- Attendance
export async function fetchHodStudentAttendance() {
  const [registers, students] = await Promise.all([fetchAllPages("/attendance"), fetchAllPages("/students")]);
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const groups = new Map();
  registers.forEach((register) => {
    const month = String(register.lectureDate || "").slice(0, 7);
    (register.records || []).forEach((record) => {
      const key = `${record.studentId}|${idOf(register.subject)}|${month}`;
      const student = studentById.get(String(record.studentId));
      const row = groups.get(key) || {
        _id: key,
        name: student?.user?.fullName || student?.enrollmentNumber || "Student",
        rollNo: student?.rollNumber || student?.enrollmentNumber || "—",
        subject: register.subject?.name || register.subject?.code || "Subject",
        month,
        held: 0,
        attended: 0,
        status: "Verified",
      };
      row.held += 1;
      if (record.status === "present" || record.status === "leave") row.attended += 1;
      groups.set(key, row);
    });
  });
  return [...groups.values()];
}

const FA_STATUS = { draft: "Draft", submitted: "Submitted", verified: "Verified" };
const FA_STATUS_BACK = { Draft: "draft", Submitted: "submitted", Verified: "verified" };

export async function fetchHodFacultyAttendance() {
  const [rows, teachers] = await Promise.all([listFacultyAttendance(), fetchAllPages("/admin/teachers")]);
  const employee = new Map(teachers.map((t) => [String(t.userId), t.employeeNumber]));
  return rows.map((r) => ({
    _id: r._id,
    teacherUserId: idOf(r.teacherUserId),
    name: r.teacherUserId?.fullName || "Teacher",
    employeeId: employee.get(idOf(r.teacherUserId)) || "—",
    month: r.month,
    held: r.workingDays,
    attended: r.daysPresent,
    status: FA_STATUS[r.status] || "Draft",
  }));
}

async function teacherUserIdFor({ employeeId, name }) {
  const [teachers, users] = await Promise.all([fetchAllPages("/admin/teachers"), departmentUsers()]);
  const byCode = teachers.find((t) => String(t.employeeNumber).toLowerCase() === String(employeeId || "").trim().toLowerCase());
  if (byCode) return String(byCode.userId);
  const byName = teachers.find((t) => (users.get(String(t.userId))?.fullName || "").toLowerCase() === String(name || "").trim().toLowerCase());
  if (byName) return String(byName.userId);
  throw new Error("No teacher of your department has this employee code. Check the code and try again.");
}

// ---------------------------------------------------------------- Marks Approval
const isPractical = (component) => /practical|lab/i.test(component || "");

async function markRequests(practical) {
  const [marks, users, programs] = await Promise.all([fetchAllPages("/marks"), departmentUsers(), programNames()]);
  const groups = new Map();
  marks
    .filter((m) => m.status !== "draft" && isPractical(m.component) === practical)
    .forEach((m) => {
      const key = [idOf(m.subjectId), m.component, idOf(m.enteredByUserId), m.semester, idOf(m.academicYearId)].join("|");
      const row = groups.get(key) || {
        _id: key,
        ids: [],
        pendingIds: [],
        statuses: new Set(),
        name: m.subjectId?.name || m.subjectId?.code || "Subject",
        teacher: users.get(idOf(m.enteredByUserId))?.fullName || "—",
        className: `${programs.get(idOf(m.programId)) || "Programme"} · Sem ${roman(m.semester)}`,
        examName: m.component,
        studentCount: 0,
        submittedOn: "",
        reviewNote: m.reviewNote || "",
      };
      row.ids.push(m._id);
      if (m.status === "submitted") row.pendingIds.push(m._id);
      row.statuses.add(m.status);
      row.studentCount += 1;
      const when = day(m.submittedAt || m.updatedAt);
      if (when > row.submittedOn) row.submittedOn = when;
      groups.set(key, row);
    });
  return [...groups.values()].map(({ statuses, ...row }) => ({
    ...row,
    status: statuses.has("submitted") ? "Pending" : statuses.has("returned") ? "Rejected" : "Approved",
  }));
}

export const fetchHodMarksApprovals = () => markRequests(false);
export const fetchHodPracticalApprovals = () => markRequests(true);

// ---------------------------------------------------------------- Department Info
export async function fetchHodDepartmentDetails() {
  const [summary, users, programs] = await Promise.all([departmentSummary(), departmentUsers(), programNames()]);
  if (!summary) return [];
  const hods = [...users.values()].filter((u) => u.role === "hod");
  const updatedOn = today();
  const row = (n, name, category, info) => ({ _id: `dept-${n}`, name, category, info, updatedOn, status: "Active" });
  return [
    row(1, "Department Name", "Overview", `${summary.department} (${summary.code})`),
    row(2, "Head of Department", "Leadership", hods.map((u) => u.fullName).join(", ") || "Not assigned"),
    row(3, "Programmes Offered", "Programmes", [...programs.values()].join(", ") || `${summary.programs} programme(s)`),
    row(4, "Faculty Strength", "Overview", `${summary.teachers} active teacher(s)`),
    row(5, "Active Students", "Overview", `${summary.activeStudents} student(s)`),
    row(6, "Attendance", "Overview", `${summary.presentPercent ?? 0}% present across ${summary.attendanceEntries} attendance entries`),
    row(7, "HOD Contact", "Contact", hods.map((u) => u.email).filter(Boolean).join(", ") || "—"),
  ];
}

const FACILITY_STATUS = { active: "Active", draft: "Draft", archived: "Archived" };
const FACILITY_STATUS_BACK = { Active: "active", Draft: "draft", Archived: "archived" };

export async function fetchHodFacilities() {
  const rows = await listDepartmentRecords("facility");
  return rows.map((r) => ({
    _id: r._id,
    name: r.name,
    category: r.category,
    location: r.location || "—",
    updatedOn: r.recordDate,
    status: FACILITY_STATUS[r.status] || "Draft",
  }));
}

// ---------------------------------------------------------------- Department Reports
export async function fetchHodReports() {
  const summary = await departmentSummary();
  if (!summary) return [];
  const createdOn = today();
  const row = (n, name, category, period) => ({ _id: `report-${n}`, name, category, period, preparedBy: "Portal (live data)", createdOn, status: "Published" });
  return [
    row(1, `Department summary — ${summary.programs} programme(s), ${summary.activeStudents} student(s)`, "Academic", "All records"),
    row(2, `Attendance summary — ${summary.presentPercent ?? 0}% present (${summary.attendanceEntries} entries)`, "Attendance", "All records"),
    row(3, `Internal marks — ${summary.marksApproved} approved, ${summary.marksAwaitingApproval} awaiting approval`, "Academic", "All records"),
    row(4, `Faculty strength — ${summary.teachers} active teacher(s)`, "Faculty", "Current"),
  ];
}

const ACTIVITY_STATUS = { published: "Published", inReview: "In Review", draft: "Draft" };
const ACTIVITY_STATUS_BACK = { Published: "published", "In Review": "inReview", Draft: "draft" };

export async function fetchHodActivityReports() {
  const rows = await listDepartmentRecords("activity");
  return rows.map((r) => ({
    _id: r._id,
    name: r.name,
    category: r.category,
    period: r.period || "—",
    preparedBy: r.preparedBy || "—",
    createdOn: r.recordDate,
    status: ACTIVITY_STATUS[r.status] || "Draft",
  }));
}

// ---------------------------------------------------------------- Actions per page and tab
// info: why the HOD cannot change these records here (read-only data owned by another office).
// create / update / remove / status: real API calls. `decide` marks a tab whose edit form records a decision.
const cycle = (list, current) => list[(list.indexOf(current) + 1) % list.length];

export const HOD_ACTIONS = {
  ManageTeachers: {
    teachers: {
      info: "Teachers cannot be added here. They join through Teacher Registration, and their requests appear on this page for your approval. Give them subjects in the Subject Allocation tab.",
      // Approve / reject a pending teacher registration of this department (server checks the department).
      review: {
        approve: (record) => approveStaffRegistration(record.registrationId),
        reject: (record, reason) => rejectStaffRegistration(record.registrationId, reason),
      },
    },
    allocations: {
      info: "This subject is allocated. Use Edit to change the allocation, or Delete to remove it.",
      create: (data) => createAllocation(data.allocation),
      update: (record, data) => updateAllocation(record._id, data.allocation),
      remove: (record) => removeAllocation(record._id),
    },
  },
  ManageStudents: {
    students: { info: "Student records are maintained by the Admission office. The HOD has read-only access." },
    performance: { info: "Performance is calculated from published examination results and cannot be edited." },
  },
  Attendance: {
    students: { info: "Student attendance is marked lecture by lecture by the subject teacher and cannot be edited here." },
    faculty: {
      create: async (data) =>
        recordFacultyAttendance({
          teacherUserId: await teacherUserIdFor(data),
          month: data.month,
          workingDays: Number(data.held),
          daysPresent: Number(data.attended),
          status: FA_STATUS_BACK[data.status] || "draft",
        }),
      update: (record, data) =>
        updateFacultyAttendance(record._id, {
          workingDays: Number(data.held),
          daysPresent: Number(data.attended),
          status: FA_STATUS_BACK[data.status] || "draft",
        }),
      remove: (record) => removeFacultyAttendance(record._id),
      status: (record) =>
        updateFacultyAttendance(record._id, { status: FA_STATUS_BACK[cycle(["Draft", "Submitted", "Verified"], record.status)] }),
    },
  },
  MarksApproval: {
    internal: { decide: true },
    practical: { decide: true },
  },
  DepartmentInfo: {
    details: { info: "Department details are maintained by the Super Admin in Academic Data and update automatically." },
    facilities: {
      create: (data) =>
        createDepartmentRecord({
          kind: "facility",
          name: data.name,
          category: data.category,
          location: data.location,
          recordDate: data.updatedOn,
          status: FACILITY_STATUS_BACK[data.status] || "draft",
        }),
      update: (record, data) =>
        updateDepartmentRecord(record._id, {
          name: data.name,
          category: data.category,
          location: data.location,
          recordDate: data.updatedOn,
          status: FACILITY_STATUS_BACK[data.status] || "draft",
        }),
      remove: (record) => removeDepartmentRecord(record._id),
      status: (record) =>
        updateDepartmentRecord(record._id, { status: FACILITY_STATUS_BACK[cycle(["Active", "Draft", "Archived"], record.status)] }),
    },
  },
  DepartmentReports: {
    academic: { info: "These reports are generated from live department data (students, attendance, marks and faculty) and cannot be edited." },
    activity: {
      create: (data) =>
        createDepartmentRecord({
          kind: "activity",
          name: data.name,
          category: data.category,
          period: data.period,
          preparedBy: data.preparedBy,
          recordDate: data.createdOn,
          status: ACTIVITY_STATUS_BACK[data.status] || "draft",
        }),
      update: (record, data) =>
        updateDepartmentRecord(record._id, {
          name: data.name,
          category: data.category,
          period: data.period,
          preparedBy: data.preparedBy,
          recordDate: data.createdOn,
          status: ACTIVITY_STATUS_BACK[data.status] || "draft",
        }),
      remove: (record) => removeDepartmentRecord(record._id),
      status: (record) =>
        updateDepartmentRecord(record._id, { status: ACTIVITY_STATUS_BACK[cycle(["Published", "In Review", "Draft"], record.status)] }),
    },
  },
};

/** HOD decision on a group of submitted marks (POST /marks/decision). */
export function decideMarkRequest(record, { approve, note }) {
  const ids = record.pendingIds?.length ? record.pendingIds : [];
  if (!ids.length) throw new Error("There are no submitted marks waiting for a decision in this request.");
  return decideMarks({ ids, approve, note });
}

// ---------------------------------------------------------------- HOD Dashboard
const PROGRAM_COLORS = ["#a9233d", "#3279be", "#19845b", "#d88a2d", "#6b4fbb", "#0f8b8d"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function relativeTime(value) {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return "";
  const diff = Date.now() - when.getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return when.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const safe = (promise, fallback) => promise.catch(() => fallback);

export async function fetchHodDashboard() {
  // The department summary must load; the other sources fall back to empty lists if one of them is unavailable.
  const summary = await departmentSummary();
  const [users, registers, results, students, slots, marks, leaves, plans, yearRef] = await Promise.all([
    safe(departmentUsers(), new Map()),
    safe(fetchAllPages("/attendance"), []),
    safe(fetchAllPages("/results"), []),
    safe(fetchAllPages("/students"), []),
    safe(timetableSlots(), []),
    safe(fetchAllPages("/marks"), []),
    safe(fetchAllPages("/leaves"), []),
    safe(fetchAllPages("/teaching-plans"), []),
    safe(http.get("/timetable/reference").then((r) => r.data.data), {}),
  ]);
  const nameOf = (id) => users.get(idOf(id))?.fullName || "A colleague";

  // Attendance trend: present % per month for the last six months that have lectures.
  const byMonth = new Map();
  registers.forEach((r) => {
    const month = String(r.lectureDate || "").slice(0, 7);
    const m = byMonth.get(month) || { total: 0, present: 0 };
    (r.records || []).forEach((rec) => {
      m.total += 1;
      if (rec.status === "present" || rec.status === "leave") m.present += 1;
    });
    byMonth.set(month, m);
  });
  const months = [...byMonth.keys()].filter(Boolean).sort().slice(-6);
  const attendanceSeries = {
    labels: months.map((m) => MONTHS[Number(m.slice(5, 7)) - 1] || m),
    values: months.map((m) => {
      const { total, present } = byMonth.get(m);
      return total ? round1((present * 100) / total) : 0;
    }),
  };

  // Programme performance: average percentage of published results, per programme.
  const programOfStudent = new Map(students.map((s) => [String(s._id), s.program?.name || "Programme"]));
  const perProgram = new Map();
  results.forEach((r) => {
    if (r.percentage == null) return;
    const name = programOfStudent.get(idOf(r.studentId)) || "Programme";
    const p = perProgram.get(name) || { sum: 0, n: 0 };
    p.sum += Number(r.percentage);
    p.n += 1;
    perProgram.set(name, p);
  });
  const programPerformance = [...perProgram.entries()].map(([label, p], i) => ({ label, value: round1(p.sum / p.n), color: PROGRAM_COLORS[i % PROGRAM_COLORS.length] }));

  // Faculty workload: weekly teaching hours from the timetable.
  const workload = new Map();
  slots.forEach((slot) => {
    const label = slot.teacherUserId?.fullName || nameOf(slot.teacherUserId);
    workload.set(label, round1((workload.get(label) || 0) + slotHours(slot)));
  });
  const facultyWorkload = [...workload.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

  // Pending approvals: leave requests, submitted marks and teaching plans awaiting the HOD.
  const pendingLeaves = leaves.filter((l) => l.status === "pending");
  const markGroups = new Map();
  marks.filter((m) => m.status === "submitted").forEach((m) => {
    const key = `${idOf(m.subjectId)}|${m.component}|${idOf(m.enteredByUserId)}`;
    const g = markGroups.get(key) || { m, count: 0, at: m.updatedAt };
    g.count += 1;
    if (m.updatedAt > g.at) g.at = m.updatedAt;
    markGroups.set(key, g);
  });
  const submittedPlans = plans.filter((p) => p.status === "submitted");
  const pendingApprovals = [
    ...pendingLeaves.map((l) => ({
      id: `LV-${String(l._id).slice(-6).toUpperCase()}`, at: l.createdAt, type: "Leave request",
      requester: l.userId?.fullName || nameOf(l.userId), detail: `${l.days} day(s) from ${l.fromDate}: ${l.reason}`,
      submitted: relativeTime(l.createdAt), status: "pending",
    })),
    ...[...markGroups.values()].map(({ m, count, at }) => ({
      id: `MK-${String(m._id).slice(-6).toUpperCase()}`, at, type: "Marks approval",
      requester: nameOf(m.enteredByUserId), detail: `${m.subjectId?.name || "Subject"} · ${m.component} (${count} student${count === 1 ? "" : "s"})`,
      submitted: relativeTime(at), status: "pending",
    })),
    ...submittedPlans.map((p) => ({
      id: `TP-${String(p._id).slice(-6).toUpperCase()}`, at: p.updatedAt, type: "Teaching plan",
      requester: nameOf(p.teacherUserId), detail: `${p.subjectId?.name || "Subject"} · Semester ${p.semester}`,
      submitted: relativeTime(p.updatedAt), status: "under review",
    })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  // Recent activity across the department.
  const activities = [
    ...registers.slice(0, 20).map((r) => ({ at: r.lectureDate, title: `Attendance marked for ${r.subject?.name || "a subject"} (Sem ${roman(r.semester)}, Div ${r.division})`, icon: "attendance" })),
    ...leaves.slice(0, 20).map((l) => ({ at: l.createdAt, title: `Leave request ${l.status === "pending" ? "received" : l.status} — ${l.userId?.fullName || nameOf(l.userId)}`, icon: "request" })),
    ...plans.filter((p) => p.status !== "draft").slice(0, 20).map((p) => ({ at: p.updatedAt, title: `Teaching plan ${p.status} — ${nameOf(p.teacherUserId)}`, icon: "approval" })),
    ...[...markGroups.values()].map(({ m, at }) => ({ at, title: `Marks submitted for ${m.subjectId?.name || "a subject"} · ${m.component}`, icon: "approval" })),
  ]
    .filter((a) => a.at)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 20)
    .map((a, i) => ({ id: `activity-${i}`, title: a.title, time: relativeTime(a.at), icon: a.icon }));

  const currentYear = (yearRef?.academicYears || []).find((y) => y.status === "current") || (yearRef?.academicYears || [])[0];
  const latest = attendanceSeries.values[attendanceSeries.values.length - 1];
  return {
    department: { name: summary ? `${summary.department} (${summary.code})` : "Department", academicYear: currentYear?.label || "—" },
    kpis: [
      { id: "students", label: "Department Students", value: String(summary?.activeStudents ?? 0), change: "Active", icon: "students" },
      { id: "faculty", label: "Faculty Members", value: String(summary?.teachers ?? 0), change: "Active", icon: "faculty" },
      { id: "attendance", label: "Average Attendance", value: `${summary?.presentPercent ?? 0}%`, change: latest != null ? `Latest month ${latest}%` : "All records", icon: "attendance" },
      { id: "approvals", label: "Pending Approvals", value: String(pendingApprovals.length), change: "Awaiting you", icon: "approvals" },
    ],
    attendanceSeries,
    programPerformance,
    facultyWorkload,
    pendingApprovals,
    activities,
  };
}
