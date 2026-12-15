import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Info,
  Loader2,
  Mail,
  MailCheck,
  MailWarning,
  RotateCcw,
  Save,
  Search,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { getAttendanceOptions, getRoster, markAttendance, retryAbsenceEmails } from '../../services/academicsService';
import { slotTimes } from '../../utils/periodTimes';

/* -------------------------------------------------------------------------- */
/*  Theme helpers                                                             */
/*  Navy #14234b · Maroon #a8212f · Gold #e9b949 · white cards on cream        */
/*  Headings use the same serif as the rest of the Teacher Module. Swap the   */
/*  `serif` style for your existing heading class if you have one.            */
/* -------------------------------------------------------------------------- */
const serif = { fontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif" };

const CARD =
  'rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_3px_rgba(20,35,75,0.06)]';

const STATUS = {
  present: {
    label: 'Present',
    Icon: Check,
    active: 'border-emerald-700 bg-emerald-700 text-white shadow-sm',
    hover: 'hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800',
    rail: 'border-l-emerald-600',
  },
  absent: {
    label: 'Absent',
    Icon: X,
    active: 'border-[#a8212f] bg-[#a8212f] text-white shadow-sm',
    hover: 'hover:border-[#a8212f]/40 hover:bg-[#a8212f]/5 hover:text-[#a8212f]',
    rail: 'border-l-[#a8212f]',
  },
  leave: {
    label: 'Leave',
    Icon: CalendarClock,
    active: 'border-amber-700 bg-amber-700 text-white shadow-sm',
    hover: 'hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800',
    rail: 'border-l-amber-600',
  },
};
const STATUS_KEYS = ['present', 'absent', 'leave'];

const EMAIL_CHIP = {
  sent: { label: 'Email sent', Icon: MailCheck, cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  pending: { label: 'Email pending', Icon: Clock3, cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  failed: { label: 'Email failed', Icon: MailWarning, cls: 'bg-[#a8212f]/10 text-[#a8212f] ring-[#a8212f]/25' },
  queued: { label: 'Email on save', Icon: Mail, cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  demo: { label: 'Demo address: not sent', Icon: Info, cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  noEmail: { label: 'No parent email', Icon: MailWarning, cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
};

/* -------------------------------------------------------------------------- */
/*  Date helpers                                                              */
/* -------------------------------------------------------------------------- */
const pad = (n) => String(n).padStart(2, '0');
const toISODate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const formatLong = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

/* -------------------------------------------------------------------------- */
/*  API layer                                                                 */
/*  Uses the app's shared http client (session cookie, /api/v1). Everything   */
/*  shown comes from the database; there is no sample data.                   */
/*                                                                            */
/*  GET  /attendance/options                    the teacher's own lectures    */
/*  GET  /attendance/roster?slotId&lectureDate  enrolled students, the saved  */
/*       register (if any) and the absence-email status of each student       */
/*  POST /attendance/mark  { slotId, lectureDate, records, mode }             */
/*       mode "create" -> 409 if it was saved meanwhile, "update" corrects    */
/*  POST /attendance/:id/notifications/retry    resend failed emails          */
/* -------------------------------------------------------------------------- */
const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; // timetable: 1 = Monday

/** 1 = Monday ... 7 = Sunday, the same numbering as the timetable. */
const weekdayOf = (iso) => {
  if (!iso) return 0;
  const [y, m, d] = iso.split('-').map(Number);
  const js = new Date(y, m - 1, d).getDay();
  return js === 0 ? 7 : js;
};

const t12 = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${pad(m || 0)} ${h >= 12 ? 'PM' : 'AM'}`;
};

const httpStatus = (err) => err?.cause?.response?.status;
const errorCode = (err) => err?.cause?.response?.data?.error?.code;

/**
 * The teacher's own lectures (current academic year, their department and section), grouped into the dropdowns:
 * class = a year of study of a programme ("F.Y. B.C.A."), then division, subject and the lecture on that weekday.
 */
function buildOptions(slots = []) {
  const classes = new Map();
  const divisions = new Map();
  const subjects = new Map();
  const lectures = [];
  slots.forEach((s) => {
    if (Number(s.dayOfWeek) === 7) return; // Sunday is a holiday
    const yearOfStudy = s.yearOfStudy || Math.ceil(Number(s.semester) / 2);
    const classId = [s.programId, yearOfStudy].join('|');
    if (!classes.has(classId)) {
      classes.set(classId, {
        id: classId,
        name: s.className || `${s.programName || s.programCode || 'Class'} · Year ${yearOfStudy}`,
      });
    }
    const division = String(s.division);
    if (!divisions.has(division)) divisions.set(division, { id: division, name: `Division ${division}`, classIds: new Set() });
    divisions.get(division).classIds.add(classId);

    const subjectKey = `${classId}|${s.subjectId}`;
    if (!subjects.has(subjectKey)) {
      subjects.set(subjectKey, {
        id: String(s.subjectId),
        name: `${[s.subjectCode, s.subjectName].filter(Boolean).join(' - ') || 'Subject'} · Sem ${s.semester}`,
        classId,
        divisions: new Set(),
      });
    }
    subjects.get(subjectKey).divisions.add(division);

    lectures.push({
      id: String(s.slotId),
      name: `${DAY_NAMES[s.dayOfWeek] || ''} · Period ${s.period}`,
      time: (({ start, end }) => `${t12(start)} – ${t12(end)}`)(slotTimes(s)),
      classId,
      division,
      subjectId: String(s.subjectId),
      dayOfWeek: s.dayOfWeek,
    });
  });
  return { classes: [...classes.values()].sort((a, b) => a.name.localeCompare(b.name)), divisions: [...divisions.values()], subjects: [...subjects.values()], lectures };
}

// Backend email status -> chip on the page. "cancelled" (student no longer absent) shows no chip.
const EMAIL_VIEW = { sent: 'sent', pending: 'pending', failed: 'failed', demo: 'demo', skipped: 'noEmail' };
const toEmailStatus = (notifications = []) =>
  Object.fromEntries(notifications.filter((n) => EMAIL_VIEW[n.status]).map((n) => [String(n.studentId), EMAIL_VIEW[n.status]]));
const toEmailReasons = (notifications = []) =>
  Object.fromEntries(notifications.filter((n) => n.status === 'failed').map((n) => [String(n.studentId), n.reason]));

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line describing what the email service really did, from the server's emailSummary. */
function describeEmails(sum = {}) {
  const parts = [];
  if (sum.sent) parts.push(`${plural(sum.sent, 'absence email')} sent`);
  if (sum.demo) parts.push(`${sum.demo} demo address${sum.demo === 1 ? '' : 'es'} (printed in the server console, not sent)`);
  if (sum.pending) parts.push(`${plural(sum.pending, 'email')} pending`);
  if (sum.failed) {
    parts.push(
      sum.notConfigured
        ? `${plural(sum.failed, 'email')} not sent because email is not configured on the server`
        : `${plural(sum.failed, 'email')} failed`,
    );
  }
  if (sum.skipped) parts.push(`${plural(sum.skipped, 'student')} without a parent email`);
  if (sum.alreadyNotified) parts.push(`${sum.alreadyNotified} already notified earlier`);
  if (sum.error) parts.push('absence emails could not be processed');
  return parts.join(' · ');
}

/* -------------------------------------------------------------------------- */
/*  Small presentational components                                           */
/* -------------------------------------------------------------------------- */
const AVATAR_TONES = [
  'bg-[#14234b]/10 text-[#14234b]',
  'bg-[#a8212f]/10 text-[#a8212f]',
  'bg-sky-100 text-sky-800',
  'bg-amber-100 text-amber-800',
];

function Avatar({ student }) {
  const parts = student.name.trim().split(/\s+/);
  const initials = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  if (student.photoUrl) {
    return <img src={student.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
        AVATAR_TONES[[...String(student.rollNo)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AVATAR_TONES.length]
      }`}
    >
      {initials}
    </span>
  );
}

function SelectField({ id, label, value, onChange, options, placeholder, error, disabled }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#14234b]">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? 'true' : undefined}
          className={`h-11 w-full appearance-none truncate rounded-xl border bg-white pl-3.5 pr-10 text-sm text-slate-800 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${
            error ? 'border-[#a8212f] ring-2 ring-[#a8212f]/10' : 'border-slate-200'
          }`}
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      </div>
    </div>
  );
}

function SummaryCard({ label, value, caption, Icon, tone }) {
  return (
    <div className={`${CARD} p-4 sm:p-5`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-slate-500">{label}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.bg}`}>
          <Icon className={`h-[18px] w-[18px] ${tone.fg}`} />
        </span>
      </div>
      <p className={`mt-4 text-3xl font-bold leading-none ${tone.num}`} style={serif}>
        {value}
      </p>
      <p className="mt-2 truncate text-xs text-slate-500">{caption}</p>
    </div>
  );
}

function EmailChip({ status }) {
  const { label, Icon, cls } = EMAIL_CHIP[status] || EMAIL_CHIP.queued;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${cls}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

function StudentRow({ student, status, emailStatus, onChange }) {
  return (
    <li
      className={`flex flex-col gap-3 border-l-4 px-4 py-3.5 transition-colors sm:px-5 lg:flex-row lg:items-center lg:gap-5 ${
        status ? STATUS[status].rail : 'border-l-transparent'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar student={student} />
        <span
          className="min-w-12 shrink-0 whitespace-nowrap rounded-lg bg-slate-100 px-2 py-1 text-center text-xs font-semibold text-slate-600"
          title="Enrollment number"
        >
          {student.rollNo}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#14234b]">{student.name}</p>
          <p className="truncate text-xs text-slate-500">{student.email}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:justify-end">
        {status === 'absent' && <EmailChip status={emailStatus || 'queued'} />}
        <div
          role="group"
          aria-label={`Attendance for ${student.name}`}
          className="grid grid-cols-3 gap-1.5 sm:w-[288px]"
        >
          {STATUS_KEYS.map((key) => {
            const { label, Icon, active, hover } = STATUS[key];
            const selected = status === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(student.id, key)}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14234b]/40 focus-visible:ring-offset-1 ${
                  selected ? active : `border-slate-200 bg-white text-slate-600 ${hover}`
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </li>
  );
}

function Notice({ notice, onClose, innerRef }) {
  const tone =
    notice.type === 'success'
      ? { box: 'border-emerald-200 bg-emerald-50', icon: 'text-emerald-700', title: 'text-emerald-900', Icon: CheckCircle2 }
      : { box: 'border-[#a8212f]/25 bg-[#a8212f]/5', icon: 'text-[#a8212f]', title: 'text-[#7d1822]', Icon: AlertCircle };
  return (
    <div
      ref={innerRef}
      role={notice.type === 'success' ? 'status' : 'alert'}
      className={`flex items-start gap-3 rounded-2xl border p-4 ${tone.box}`}
    >
      <tone.Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone.icon}`} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${tone.title}`}>{notice.title}</p>
        {notice.text && <p className="mt-0.5 text-sm text-slate-600">{notice.text}</p>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss message"
        className="rounded-lg p-1 text-slate-500 hover:bg-white/70 hover:text-slate-700"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function ConfirmDialog({ details, counts, emailNote, saving, isEdit, onCancel, onConfirm }) {
  const cancelRef = useRef(null);
  const cancelFn = useRef(onCancel);
  const savingRef = useRef(saving);
  cancelFn.current = onCancel;
  savingRef.current = saving;

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !savingRef.current) cancelFn.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14234b]/50 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-[0_20px_50px_rgba(20,35,75,0.3)]"
      >
        <h2 id="confirm-title" className="text-xl font-bold text-[#14234b]" style={serif}>
          {isEdit ? 'Update attendance?' : 'Save attendance?'}
        </h2>
        <p className="mt-1 text-sm text-slate-500">Please check the details before you continue.</p>

        <dl className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
          {details.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-right font-semibold text-[#14234b]">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-xl bg-emerald-50 py-2.5">
            <p className="text-lg font-bold text-emerald-800" style={serif}>{counts.present}</p>
            <p className="text-xs text-emerald-800">Present</p>
          </div>
          <div className="rounded-xl bg-[#a8212f]/10 py-2.5">
            <p className="text-lg font-bold text-[#a8212f]" style={serif}>{counts.absent}</p>
            <p className="text-xs text-[#a8212f]">Absent</p>
          </div>
          <div className="rounded-xl bg-amber-50 py-2.5">
            <p className="text-lg font-bold text-amber-800" style={serif}>{counts.leave}</p>
            <p className="text-xs text-amber-800">On leave</p>
          </div>
        </div>

        <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#a8212f]" />
          {emailNote}
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-11 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#14234b] px-5 text-sm font-semibold text-white hover:bg-[#0f1b3b] disabled:opacity-70"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving…' : isEdit ? 'Update attendance' : 'Save attendance'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */
export default function DailyAttendance() {
  const todayISO = toISODate();

  // Lecture details
  const [options, setOptions] = useState({ classes: [], divisions: [], subjects: [], lectures: [] });
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [classId, setClassId] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [lectureId, setLectureId] = useState(''); // the timetable slot
  const [date, setDate] = useState(todayISO);

  // Students + attendance (all from the roster API)
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [statuses, setStatuses] = useState({});
  const [baseline, setBaseline] = useState({});
  const [existing, setExisting] = useState(null); // the saved register for this lecture, if any
  const [emailStatus, setEmailStatus] = useState({});
  const [emailReasons, setEmailReasons] = useState({});
  const [lookingUp, setLookingUp] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // UI state
  const [search, setSearch] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState(null);
  const noticeRef = useRef(null);

  /* ---- load the teacher's own lectures once ---- */
  useEffect(() => {
    let cancelled = false;
    getAttendanceOptions()
      .then((o) => !cancelled && setOptions(buildOptions(o.slots)))
      .catch((err) =>
        !cancelled &&
        setNotice({ type: 'error', title: 'Could not load your lectures', text: `${err.message} Refresh the page to try again.` }),
      )
      .finally(() => !cancelled && setOptionsLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---- dropdowns follow the timetable: class -> division -> subject -> lecture on that weekday ---- */
  const divisionOptions = useMemo(
    () =>
      options.divisions
        .filter((d) => !classId || d.classIds.has(classId))
        .map((d) => ({ value: d.id, label: d.name })),
    [options.divisions, classId],
  );

  const subjectOptions = useMemo(
    () =>
      options.subjects
        .filter((s) => (!classId || s.classId === classId) && (!divisionId || s.divisions.has(divisionId)))
        .map((s) => ({ value: s.id, label: s.name })),
    [options.subjects, classId, divisionId],
  );

  const dateWeekday = weekdayOf(date);
  const lectureOptions = useMemo(
    () =>
      options.lectures
        .filter(
          (l) =>
            l.classId === classId &&
            l.division === divisionId &&
            l.subjectId === subjectId &&
            (!dateWeekday || l.dayOfWeek === dateWeekday),
        )
        .map((l) => ({ value: l.id, label: `${l.name}${l.time ? ` (${l.time})` : ''}` })),
    [options.lectures, classId, divisionId, subjectId, dateWeekday],
  );

  // Drop a choice that no longer fits the ones above it (e.g. a lecture held on another weekday).
  useEffect(() => {
    if (divisionId && !divisionOptions.some((o) => o.value === divisionId)) setDivisionId('');
  }, [divisionId, divisionOptions]);
  useEffect(() => {
    if (subjectId && !subjectOptions.some((o) => o.value === subjectId)) setSubjectId('');
  }, [subjectId, subjectOptions]);
  useEffect(() => {
    if (lectureId && !lectureOptions.some((o) => o.value === lectureId)) setLectureId('');
    else if (!lectureId && lectureOptions.length === 1) setLectureId(lectureOptions[0].value);
  }, [lectureId, lectureOptions]);

  /* ---- load the enrolled students and the saved register of this lecture + date ---- */
  useEffect(() => {
    setStatuses({});
    setBaseline({});
    setExisting(null);
    setEmailStatus({});
    setEmailReasons({});
    if (!lectureId || !date) {
      setStudents([]);
      return undefined;
    }
    let cancelled = false;
    setStudentsLoading(true);
    setLookingUp(true);
    getRoster(lectureId, date)
      .then((roster) => {
        if (cancelled) return;
        setStudents(
          roster.students.map((s) => ({
            id: String(s.studentId),
            rollNo: s.rollNumber || s.enrollmentNumber,
            name: s.fullName || s.enrollmentNumber,
            email: s.email || '',
          })),
        );
        if (roster.alreadyMarked) {
          const saved = Object.fromEntries(roster.students.filter((s) => s.status).map((s) => [String(s.studentId), s.status]));
          setExisting({ id: String(roster.attendanceId) });
          setStatuses(saved);
          setBaseline(saved);
          setEmailStatus(toEmailStatus(roster.notifications));
          setEmailReasons(toEmailReasons(roster.notifications));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStudents([]);
        setNotice({
          type: 'error',
          title: 'Could not load students',
          text: `${err.message}${httpStatus(err) >= 500 || !httpStatus(err) ? ' Choose the lecture again or refresh the page to retry.' : ''}`,
        });
      })
      .finally(() => {
        if (cancelled) return;
        setStudentsLoading(false);
        setLookingUp(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lectureId, date, refreshTick]);

  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [notice]);

  /* ---- derived data ---- */
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || '';
  const className = nameOf(options.classes, classId);
  const divisionName = nameOf(options.divisions, divisionId);
  const subjectName = options.subjects.find((s) => s.id === subjectId && s.classId === classId)?.name || '';
  const lecture = options.lectures.find((l) => l.id === lectureId);
  const lectureLabel = lecture ? `${lecture.name}${lecture.time ? ` (${lecture.time})` : ''}` : '';

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, leave: 0 };
    students.forEach((s) => {
      if (statuses[s.id]) c[statuses[s.id]] += 1;
    });
    return { ...c, total: students.length, marked: c.present + c.absent + c.leave };
  }, [students, statuses]);

  const unmarked = counts.total - counts.marked;
  const dirty = students.some((s) => (statuses[s.id] || null) !== (baseline[s.id] || null));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name.toLowerCase().includes(q) || String(s.rollNo).toLowerCase().includes(q));
  }, [students, search]);

  // Only students who are absent right now count: a chip of a student since marked present is not shown either.
  const emailCounts = useMemo(() => {
    const c = { sent: 0, pending: 0, failed: 0, demo: 0, noEmail: 0 };
    Object.entries(emailStatus).forEach(([id, v]) => {
      if (baseline[id] === 'absent' && c[v] !== undefined) c[v] += 1;
    });
    return c;
  }, [emailStatus, baseline]);
  const hasEmailLog = Object.values(emailCounts).some(Boolean);
  const emailNotConfigured = Object.entries(emailReasons).some(([id, r]) => r === 'notConfigured' && baseline[id] === 'absent');

  const missing = {
    class: !classId,
    division: !divisionId,
    subject: !subjectId,
    lecture: !lectureId,
    date: !date,
  };
  const missingLabels = Object.entries(missing)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const problems = [];
  if (missingLabels.length) {
    problems.push(
      subjectId && date && lectureOptions.length === 0
        ? `This subject has no lecture on ${DAY_NAMES[dateWeekday]} in your timetable. Choose another date.`
        : `Select the ${missingLabels.join(', ')} before saving.`,
    );
  } else if (studentsLoading) problems.push('Students are still loading.');
  else if (counts.total === 0) problems.push('There are no students to mark for this division.');
  else {
    if (unmarked > 0) problems.push(`${unmarked} student${unmarked > 1 ? 's are' : ' is'} still unmarked.`);
    if (existing && !dirty) problems.push('No changes to save. Edit a student’s status first.');
  }

  const flag = (key) => attempted && missing[key];

  /* ---- handlers ---- */
  const setStatus = (id, status) => setStatuses((prev) => ({ ...prev, [id]: status }));

  const markAllPresent = () => {
    setStatuses(Object.fromEntries(students.map((s) => [s.id, 'present'])));
    setNotice(null);
  };

  const resetAttendance = () => {
    setStatuses(baseline);
    setAttempted(false);
    setNotice(null);
  };

  const onSaveClick = () => {
    setAttempted(true);
    setNotice(null);
    if (problems.length === 0) setConfirmOpen(true);
  };

  const alreadyEmailed = (id) => ['sent', 'demo', 'pending'].includes(emailStatus[id]);
  const emailNote = (() => {
    const newlyAbsent = students.filter((s) => statuses[s.id] === 'absent' && !alreadyEmailed(s.id)).length;
    if (counts.absent === 0) return 'No student is marked absent, so no emails will be sent.';
    if (newlyAbsent === 0) return 'Everyone marked absent has already been emailed. No new emails will be sent.';
    const already = counts.absent - newlyAbsent;
    return `After saving, an absence email will be sent to the parents of ${newlyAbsent} student${newlyAbsent > 1 ? 's' : ''}${
      already ? `. ${already} already notified earlier will not be emailed again.` : '.'
    }`;
  })();

  const confirmSave = async () => {
    setSaving(true);
    const wasEdit = Boolean(existing);
    try {
      const res = await markAttendance({
        slotId: lectureId,
        lectureDate: date,
        records: students.map((s) => ({ studentId: s.id, status: statuses[s.id] })),
        mode: wasEdit ? 'update' : 'create',
      });
      setConfirmOpen(false);
      setAttempted(false);
      const absent = (res.records || []).filter((r) => r.status === 'absent').length;
      const emails = absent === 0 ? 'No students were absent, so no emails were needed.' : describeEmails(res.emailSummary);
      setNotice({
        type: 'success',
        title: wasEdit ? 'Attendance updated successfully' : 'Attendance saved successfully',
        text: `${subjectName}, ${lecture?.name} on ${formatLong(date)}. ${emails}${emails && absent ? '.' : ''}`.trim(),
      });
      setRefreshTick((t) => t + 1); // show what the database now holds
    } catch (err) {
      setConfirmOpen(false);
      if (httpStatus(err) === 409 && errorCode(err) === 'ATTENDANCE_EXISTS') {
        setRefreshTick((t) => t + 1); // load the record that already exists so it can be edited
        setNotice({
          type: 'error',
          title: 'Attendance already exists for this lecture',
          text: 'Someone saved it a moment ago. We loaded the saved record. Make your changes and update it instead.',
        });
      } else {
        setNotice({ type: 'error', title: 'Attendance was not saved', text: err.message });
      }
    } finally {
      setSaving(false);
    }
  };

  const retryEmails = async () => {
    if (!existing) return;
    setRetrying(true);
    try {
      const res = await retryAbsenceEmails(existing.id);
      setEmailStatus(toEmailStatus(res.notifications));
      setEmailReasons(toEmailReasons(res.notifications));
      setNotice(
        res.retried
          ? { type: 'success', title: 'Retried failed emails', text: `${describeEmails(res.emailSummary)}.` }
          : { type: 'success', title: 'Nothing to retry', text: 'There are no failed emails for students who are still absent.' },
      );
    } catch (err) {
      setNotice({ type: 'error', title: 'Could not retry emails', text: err.message });
    } finally {
      setRetrying(false);
    }
  };

  const confirmDetails = [
    ['Class', `${className} · ${divisionName}`],
    ['Subject', subjectName],
    ['Lecture', lectureLabel],
    ['Date', formatLong(date)],
  ];

  /* ---------------------------------------------------------------------- */
  return (
    <div className="space-y-5 pb-2 sm:space-y-6">
      {/* 1. Heading */}
      
   <section className="relative mx-8 overflow-hidden rounded-2xl bg-[#14234b] px-5 py-6 text-white shadow-[0_1px_3px_rgba(20,35,75,0.2)] sm:px-8 sm:py-7">
        <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-24 h-64 w-64 rounded-full border border-white/20" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-40 hidden h-52 w-52 rounded-full border-[18px] border-white/5 md:block" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold sm:text-3xl" style={serif}>
              Mark Daily Attendance
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-slate-200">
              Choose the lecture, mark each student and save. Absent students are emailed automatically.
            </p>
          </div>
          <div className="inline-flex w-fit shrink-0 items-center gap-2 rounded-xl border border-[#e9b949]/60 bg-white/5 px-4 py-2 text-sm font-medium text-[#e9b949]">
            <CalendarDays className="h-4 w-4" />
            {formatLong(todayISO)}
          </div>
        </div>
      </section>

      {notice && <Notice notice={notice} innerRef={noticeRef} onClose={() => setNotice(null)} />}

      {/* 2. Lecture details */}
      <section className={`${CARD} p-5 sm:p-6`} aria-labelledby="lecture-details">
        <h2 id="lecture-details" className="text-xl font-bold text-[#14234b]" style={serif}>
          Lecture details
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <SelectField
            id="att-class"
            label="Select class"
            placeholder="Choose class"
            value={classId}
            error={flag('class')}
            options={options.classes.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => {
              setClassId(v);
              setSubjectId('');
              setLectureId('');
            }}
          />
          <SelectField
            id="att-division"
            label="Select division"
            placeholder="Choose division"
            value={divisionId}
            error={flag('division')}
            options={divisionOptions}
            onChange={(v) => {
              setDivisionId(v);
              setLectureId('');
            }}
          />
          <SelectField
            id="att-subject"
            label="Select subject"
            placeholder={classId ? 'Choose subject' : 'Choose class first'}
            value={subjectId}
            error={flag('subject')}
            disabled={!classId}
            options={subjectOptions}
            onChange={(v) => {
              setSubjectId(v);
              setLectureId('');
            }}
          />
          <SelectField
            id="att-lecture"
            label="Select lecture"
            placeholder={subjectId && lectureOptions.length === 0 ? 'No lecture on this day' : 'Choose lecture'}
            value={lectureId}
            error={flag('lecture')}
            options={lectureOptions}
            onChange={setLectureId}
          />
          <div>
            <label htmlFor="att-date" className="mb-1.5 block text-sm font-semibold text-[#14234b]">
              Select attendance date
            </label>
            <input
              id="att-date"
              type="date"
              value={date}
              max={todayISO}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={flag('date') ? 'true' : undefined}
              className={`h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/15 ${
                flag('date') ? 'border-[#a8212f] ring-2 ring-[#a8212f]/10' : 'border-slate-200'
              }`}
            />
          </div>
        </div>

        {existing && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#14234b]/15 bg-[#14234b]/5 px-4 py-3 text-sm text-[#14234b]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            Attendance for this lecture is already saved. You are editing it, and only students newly marked absent
            will get an email.
          </p>
        )}
        {lookingUp && !existing && (
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking for saved attendance…
          </p>
        )}
      </section>

      {/* 3. Summary */}
      <section aria-label="Attendance summary" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Total students"
          value={counts.total}
          Icon={Users}
          tone={{ bg: 'bg-[#14234b]/10', fg: 'text-[#14234b]', num: 'text-[#14234b]' }}
          caption={className && divisionName ? `${className} · ${divisionName}` : 'Select class and division'}
        />
        <SummaryCard
          label="Present"
          value={counts.present}
          Icon={UserCheck}
          tone={{ bg: 'bg-emerald-50', fg: 'text-emerald-700', num: 'text-[#14234b]' }}
          caption={counts.total ? `${Math.round((counts.present / counts.total) * 100)}% of the class` : 'No students yet'}
        />
        <SummaryCard
          label="Absent"
          value={counts.absent}
          Icon={UserX}
          tone={{ bg: 'bg-[#a8212f]/10', fg: 'text-[#a8212f]', num: 'text-[#a8212f]' }}
          caption={counts.absent ? 'Will be notified by email' : 'No absences marked'}
        />
        <SummaryCard
          label="On leave"
          value={counts.leave}
          Icon={CalendarClock}
          tone={{ bg: 'bg-amber-50', fg: 'text-amber-700', num: 'text-[#14234b]' }}
          caption={counts.leave ? 'Not counted as absent' : 'No leave marked'}
        />
      </section>

      {/* 4. Student list */}
      <section className={`${CARD} overflow-hidden`} aria-labelledby="student-list">
        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="student-list" className="text-xl font-bold text-[#14234b]" style={serif}>
                Student attendance
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                {counts.total
                  ? `${counts.marked} of ${counts.total} students marked`
                  : 'Select a class and division to load students'}
              </p>
            </div>
            {counts.total > 0 && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 sm:w-48" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-[#14234b] transition-all"
                  style={{ width: `${(counts.marked / counts.total) * 100}%` }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                disabled={counts.total === 0}
                placeholder="Search by student name or roll number…"
                aria-label="Search students by name or roll number"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/15 disabled:bg-slate-50"
              />
            </div>
            <button
              type="button"
              onClick={markAllPresent}
              disabled={counts.total === 0}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#14234b] px-4 text-sm font-semibold text-[#14234b] transition hover:bg-[#14234b] hover:text-white disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-transparent disabled:hover:text-slate-400"
            >
              <CheckCheck className="h-4 w-4" />
              Mark all present
            </button>
          </div>

          {hasEmailLog && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 font-semibold text-[#14234b]">
                <Mail className="h-4 w-4 text-[#a8212f]" />
                Absence emails
              </span>
              <span className="text-slate-600">
                {emailCounts.sent} sent
                {emailCounts.pending ? ` · ${emailCounts.pending} pending` : ''}
                {emailCounts.failed ? ` · ${emailCounts.failed} failed` : ''}
                {emailNotConfigured ? ' (email is not configured on the server)' : ''}
                {emailCounts.demo ? ` · ${emailCounts.demo} demo, not sent` : ''}
                {emailCounts.noEmail ? ` · ${emailCounts.noEmail} without parent email` : ''}
              </span>
              {emailCounts.failed > 0 && (
                <button
                  type="button"
                  onClick={retryEmails}
                  disabled={retrying}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#a8212f]/40 px-3 py-1.5 text-xs font-semibold text-[#a8212f] hover:bg-[#a8212f]/5 disabled:opacity-60"
                >
                  {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  Retry failed
                </button>
              )}
            </div>
          )}
        </div>

        {studentsLoading ? (
          <ul className="divide-y divide-slate-100 border-t border-slate-100" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="flex items-center gap-3 border-l-4 border-l-transparent px-5 py-4">
                <span className="h-10 w-10 animate-pulse rounded-full bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <span className="block h-3 w-40 animate-pulse rounded bg-slate-100" />
                  <span className="block h-3 w-56 max-w-full animate-pulse rounded bg-slate-100" />
                </div>
              </li>
            ))}
          </ul>
        ) : counts.total === 0 ? (
          <div className="flex flex-col items-center gap-2 border-t border-slate-100 px-6 py-14 text-center">
            <Users className="h-10 w-10 text-slate-300" />
            <p className="text-sm text-slate-500">
              {optionsLoaded && options.lectures.length === 0
                ? 'No lectures are assigned to you in the timetable yet.'
                : lectureId && date
                  ? 'No students found for this division.'
                  : 'Pick a class and division to see the student list.'}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="border-t border-slate-100 px-6 py-12 text-center text-sm text-slate-500">
            No student matches “{search}”. Try a different name or roll number.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {filtered.map((s) => (
              <StudentRow
                key={s.id}
                student={s}
                status={statuses[s.id]}
                emailStatus={baseline[s.id] === 'absent' ? emailStatus[s.id] : undefined}
                onChange={setStatus}
              />
            ))}
          </ul>
        )}
      </section>

      {/* 5. Actions */}
      <section
        className={`${CARD} sticky bottom-3 z-10 flex flex-col gap-3 p-4 shadow-[0_8px_24px_rgba(20,35,75,0.12)] sm:flex-row sm:items-center sm:justify-between sm:px-6`}
      >
        <div className="min-w-0 text-sm" aria-live="polite">
          {attempted && problems.length > 0 ? (
            <p role="alert" className="flex items-start gap-2 font-medium text-[#a8212f]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {problems[0]}
            </p>
          ) : (
            <p className="text-slate-500">
              {counts.total
                ? unmarked
                  ? `${unmarked} student${unmarked > 1 ? 's' : ''} left to mark`
                  : 'All students marked. Ready to save.'
                : 'Choose a lecture to begin.'}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button
            type="button"
            onClick={resetAttendance}
            disabled={!dirty || saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Reset attendance
          </button>
          <button
            type="button"
            onClick={onSaveClick}
            disabled={saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#14234b] px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f1b3b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14234b]/40 focus-visible:ring-offset-2 disabled:opacity-70"
          >
            <Save className="h-4 w-4" />
            {existing ? 'Update attendance' : 'Save attendance'}
          </button>
        </div>
      </section>

      {confirmOpen && (
        <ConfirmDialog
          details={confirmDetails}
          counts={counts}
          emailNote={emailNote}
          saving={saving}
          isEdit={Boolean(existing)}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={confirmSave}
        />
      )}
    </div>
  );
}