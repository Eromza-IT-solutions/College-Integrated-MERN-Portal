import http from "./http";
import { markAttendance } from "./academicsService";
import { enterMarks, submitMarks } from "./marksService";
import { fetchMemberNotices } from "./websiteApi";
import { slotTimes } from "../utils/periodTimes";
import {
  fetchAllPages,
  listLeaves,
  applyLeave,
  cancelLeave,
  listExamDuties,
  acknowledgeExamDuty,
  listAssignments,
  createAssignment,
  gradeAssignment,
  listTeachingResults,
} from "./staffApi";

// Everything the Teacher portal shows, read from the real API and shaped the way the teacher pages
// (features/teacher/*) already expect. The server limits each list to the signed-in teacher
// (own timetable, own attendance registers, own marks, own leaves/duties/assignments).

const dataOf = (response) => response.data.data;
const day = (value) => (value ? String(value).slice(0, 10) : "");

/** Internal-marks columns on the Internal Marks page, saved as one Marks "component" each. */
export const MARK_COMPONENTS = {
  test: { component: "Internal Test", outOf: 20 },
  assign: { component: "Assignment", outOf: 10 },
  seminar: { component: "Seminar / Project", outOf: 10 },
};
const COMPONENT_KEY = Object.fromEntries(Object.entries(MARK_COMPONENTS).map(([key, c]) => [c.component, key]));

const STATUS_CODE = { present: "P", absent: "A", leave: "L" };
const STATUS_NAME = { P: "present", A: "absent", L: "leave" };
const LEAVE_STATUS = { pending: "Pending", approved: "Approved", rejected: "Rejected" };

const idOf = (value) => String(value?._id ?? value ?? "");
export const classKeyOf = (subjectId, programId, semester, division) =>
  [idOf(subjectId), idOf(programId), semester, String(division || "").toUpperCase()].join("|");

const t12 = (t) => {
  const [h, m] = String(t).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

/**
 * Timetable slots -> the shapes the teacher pages use:
 *   classes:   distinct (subject, programme, semester, division), one per class taught
 *   timetable: [{ day (1-6), start, end, classId, slotId, room }], times from the slot or its period's default
 * Sunday slots are left out (Sunday is a holiday).
 */
export function shapeTimetable(slots = []) {
  const classMap = new Map();
  const slotClass = new Map();
  const timetable = [];
  slots.forEach((slot) => {
    if (Number(slot.dayOfWeek) === 7) return;
    const id = classKeyOf(slot.subjectId, slot.programId, slot.semester, slot.division);
    slotClass.set(idOf(slot._id), id);
    if (!classMap.has(id)) {
      classMap.set(id, {
        id,
        group: id,
        name: "",
        sem: slot.semester,
        subject: slot.subjectId?.name || slot.subjectId?.code || "Subject",
        code: slot.subjectId?.code || "",
        div: slot.division,
        room: slot.room || "—",
        subjectId: idOf(slot.subjectId),
        programId: idOf(slot.programId),
        semester: slot.semester,
        division: slot.division,
        academicYearId: idOf(slot.academicYearId),
      });
    }
    const { start, end } = slotTimes(slot);
    timetable.push({ day: Number(slot.dayOfWeek), start, end, classId: id, slotId: idOf(slot._id), room: slot.room || "" });
  });
  return { classes: [...classMap.values()], slotClass, timetable };
}

/**
 * The teacher's own timetable for one academic year (GET /timetable?academicYearId=...).
 * Class names come from `knownClasses` (the workspace) when the programme is known there.
 */
export async function loadTeacherTimetable(academicYearId, knownClasses = []) {
  const slots = await fetchAllPages("/timetable", academicYearId ? { academicYearId } : {});
  const { classes, timetable } = shapeTimetable(slots);
  const nameOf = new Map(knownClasses.filter((c) => c.name).map((c) => [c.programId, c.name]));
  const byId = new Map(knownClasses.map((c) => [c.id, c]));
  classes.forEach((c) => {
    const known = byId.get(c.id);
    c.name = known?.name || nameOf.get(c.programId) || `Semester ${c.semester}`;
  });
  return { classes, timetable };
}

async function settle(entries) {
  const keys = Object.keys(entries);
  const settled = await Promise.allSettled(Object.values(entries));
  const out = {};
  const errors = {};
  settled.forEach((result, i) => {
    if (result.status === "fulfilled") out[keys[i]] = result.value;
    else errors[keys[i]] = result.reason?.message || "Could not load";
  });
  return { out, errors };
}

/**
 * Fills the empty Assignment boxes of the Internal Marks page from the marks given on the Assignments page: the average
 * of the student's marked assignments, out of 10, in steps of half a mark. The teacher can change it; it is stored on save.
 */
export function prefillAssignmentMarks({ marks, classes, studentsByClass, assignments }) {
  const { outOf } = MARK_COMPONENTS.assign;
  classes.forEach(({ id }) => (studentsByClass[id] || []).forEach((student) => {
    if (marks[id]?.[student.id]?.assign !== undefined) return;
    const shares = assignments.filter((a) => a.classId === id && (a.subs[student.id]?.marks ?? null) !== null).map((a) => a.subs[student.id].marks / a.max);
    if (!shares.length) return;
    const average = shares.reduce((sum, share) => sum + share, 0) / shares.length;
    marks[id] = { ...marks[id], [student.id]: { ...marks[id]?.[student.id], assign: String(Math.round(average * outOf * 2) / 2) } };
  }));
}

/** Loads the whole teacher workspace. Sections that fail are reported in `errors` (never replaced by sample data). */
export async function loadTeacherWorkspace(user) {
  const { out, errors } = await settle({
    profiles: fetchAllPages("/admin/teachers"),
    departments: http.get("/admin/departments", { params: { limit: 100 } }).then(dataOf),
    slots: fetchAllPages("/timetable"),
    registers: fetchAllPages("/attendance"),
    marks: fetchAllPages("/marks"),
    leaves: listLeaves(),
    duties: listExamDuties(),
    assignments: listAssignments(),
    notices: fetchMemberNotices({ limit: 50 }),
    results: listTeachingResults(),
  });

  const profile = (out.profiles || [])[0] || {};
  const department = (out.departments || []).find((d) => idOf(d._id) === idOf(profile.departmentId || user?.departmentId));
  const teacher = {
    name: user?.name || user?.fullName || "Teacher",
    role: "Teacher",
    designation: profile.designation || "Teacher",
    department: department?.name || "Department",
    empId: profile.employeeNumber || "—",
    email: user?.email || "",
    phone: "",
    qualification: "",
    experience: "",
    address: "",
    joined: day(profile.joiningDate),
    photo: null,
  };

  // Classes = distinct (subject, programme, semester, division) in the teacher's own timetable.
  const slots = out.slots || [];
  const { classes, slotClass, timetable } = shapeTimetable(slots);

  // Students of each class (teacher scope: own department).
  const studentsByClass = {};
  await Promise.all(
    classes.map(async (c) => {
      try {
        const rows = await fetchAllPages("/students", { programId: c.programId, semester: c.semester, division: c.division, status: "active" });
        studentsByClass[c.id] = rows.map((s) => ({
          id: idOf(s._id),
          roll: s.rollNumber || s.enrollmentNumber,
          name: s.user?.fullName || s.enrollmentNumber,
          mobile: s.user?.mobileLast4 ? `••••••${s.user.mobileLast4}` : "",
          email: s.user?.email || "",
        }));
        c.name = rows[0]?.program?.name || `Semester ${c.semester}`;
      } catch (error) {
        studentsByClass[c.id] = [];
        errors.students = error.message;
        c.name = `Semester ${c.semester}`;
      }
    }),
  );

  // Attendance: { classId: { "YYYY-MM-DD": { studentId: "P" | "A" | "L" } } }
  const attendance = {};
  (out.registers || []).forEach((register) => {
    const classId = slotClass.get(idOf(register.slotId));
    if (!classId) return;
    attendance[classId] = attendance[classId] || {};
    const dayRecord = { ...(attendance[classId][register.lectureDate] || {}) };
    (register.records || []).forEach((r) => { dayRecord[idOf(r.studentId)] = STATUS_CODE[r.status] || "A"; });
    attendance[classId][register.lectureDate] = dayRecord;
  });

  // Internal marks: { classId: { studentId: { test, assign, seminar } } } and which classes are locked.
  const marks = {};
  const markIds = {};
  const markStatus = {};
  (out.marks || []).forEach((m) => {
    const key = COMPONENT_KEY[m.component];
    if (!key) return;
    const studentId = idOf(m.studentId);
    const classId = classes.find((c) => c.subjectId === idOf(m.subjectId) && Number(c.semester) === Number(m.semester)
      && (studentsByClass[c.id] || []).some((s) => s.id === studentId))?.id;
    if (!classId) return;
    marks[classId] = marks[classId] || {};
    marks[classId][studentId] = { ...(marks[classId][studentId] || {}), [key]: String(m.obtained) };
    (markIds[classId] = markIds[classId] || []).push(idOf(m._id));
    (markStatus[classId] = markStatus[classId] || []).push(m.status);
  });
  const marksLocked = Object.fromEntries(
    Object.entries(markStatus).map(([classId, list]) => [classId, list.length > 0 && list.every((s) => s === "submitted" || s === "approved")]),
  );

  const leaves = (out.leaves || [])
    .filter((l) => l.status !== "cancelled")
    .map((l) => ({
      id: idOf(l._id),
      type: l.type,
      from: l.fromDate,
      to: l.toDate,
      days: l.days,
      reason: l.reason,
      status: LEAVE_STATUS[l.status] || "Pending",
      appliedOn: day(l.createdAt),
      remark: l.remark || "",
      substitute: l.substitute || "",
    }));

  const duties = (out.duties || []).map((d) => ({
    id: idOf(d._id),
    date: d.date,
    time: `${t12(d.startTime)} – ${t12(d.endTime)}`,
    venue: d.venue,
    subject: d.subject,
    role: d.role,
    ack: Boolean(d.acknowledgedAt),
  }));

  const assignments = (out.assignments || []).map((a) => ({
    id: idOf(a._id),
    classId: classKeyOf(a.subjectId, a.programId, a.semester, a.division),
    title: a.title,
    instructions: a.instructions,
    due: a.dueDate,
    max: a.maxMarks,
    created: day(a.createdAt),
    subs: Object.fromEntries((a.submissions || []).map((s) => [idOf(s.studentId), { on: day(s.submittedAt), marks: s.marks ?? null }])),
  }));

  prefillAssignmentMarks({ marks, classes, studentsByClass, assignments });

  const notices = (out.notices?.items || []).map((n) => ({
    id: n.id,
    slug: n.slug,
    title: n.title,
    category: n.category || "General",
    date: day(n.publishedAt) || day(new Date()),
    pinned: Boolean(n.isPinned),
    from: n.meta?.from || n.meta?.postedBy || "College office",
    body: n.summary || "",
  }));

  const resultsByClass = {};
  (out.results || []).forEach((r) => {
    (resultsByClass[r.classKey] = resultsByClass[r.classKey] || []).push(r);
  });

  return { teacher, classes, timetable, studentsByClass, attendance, marks, markIds, marksLocked, leaves, duties, assignments, notices, resultsByClass, errors };
}

// ---------------------------------------------------------------- actions

export function saveClassAttendance({ classes, timetable }, classId, date, record) {
  const weekday = new Date(`${date}T00:00:00`).getDay();
  const slot = timetable.find((t) => t.classId === classId && t.day === weekday);
  if (!slot) throw new Error("This class has no lecture on that day in your timetable.");
  if (!classes.some((c) => c.id === classId)) throw new Error("Unknown class.");
  return markAttendance({
    slotId: slot.slotId,
    lectureDate: date,
    records: Object.entries(record).map(([studentId, code]) => ({ studentId, status: STATUS_NAME[code] || "absent" })),
  });
}

/** Saves the Internal Marks grid as draft marks (one Marks component per column). Returns the saved mark ids. */
export async function saveClassMarks(cls, classMarks) {
  const ids = [];
  const failed = [];
  for (const [key, { component, outOf }] of Object.entries(MARK_COMPONENTS)) {
    const entries = Object.entries(classMarks || {})
      .filter(([, row]) => row?.[key] !== undefined && row[key] !== "")
      .map(([studentId, row]) => ({ studentId, obtained: Number(row[key]) }));
    if (!entries.length) continue;
    const result = await enterMarks({ subjectId: cls.subjectId, semester: Number(cls.semester), academicYearId: cls.academicYearId, component, outOf, entries });
    (result?.saved || []).forEach((s) => ids.push(String(s.markId)));
    failed.push(...(result?.failed || []));
  }
  if (failed.length) throw new Error(`${failed.length} mark(s) could not be saved: ${failed[0].message}`);
  return ids;
}

export async function submitClassMarks(cls, classMarks) {
  const ids = await saveClassMarks(cls, classMarks);
  if (!ids.length) throw new Error("Enter marks before submitting.");
  return submitMarks(ids);
}

export function addTeacherLeave(leave) {
  return applyLeave({
    type: leave.type,
    fromDate: leave.from,
    toDate: leave.to,
    halfDay: Boolean(leave.half),
    reason: leave.reason,
    substitute: leave.substitute && leave.substitute !== "Not required" ? leave.substitute : "",
  });
}

export const cancelTeacherLeave = (id) => cancelLeave(id);
export const acknowledgeDuty = (id) => acknowledgeExamDuty(id);

export function addTeacherAssignment(classes, a) {
  const cls = classes.find((c) => c.id === a.classId);
  if (!cls) throw new Error("Choose one of your classes.");
  return createAssignment({
    subjectId: cls.subjectId,
    programId: cls.programId,
    academicYearId: cls.academicYearId,
    semester: Number(cls.semester),
    division: cls.division,
    title: a.title,
    instructions: a.instructions,
    dueDate: a.due,
    maxMarks: Number(a.max),
  });
}

export const gradeTeacherAssignment = (assignmentId, studentId, marks) => gradeAssignment(assignmentId, studentId, marks);

export async function remindStudents(studentIds) {
  const { data } = await http.post("/attendance-reminders", { studentIds });
  return data.data;
}
