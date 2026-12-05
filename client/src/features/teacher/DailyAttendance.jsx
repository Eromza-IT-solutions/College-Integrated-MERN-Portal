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
/*  Talks to the backend. If the endpoints do not exist yet (404 / HTML /     */
/*  network error) it falls back to sample data so the page is usable today.  */
/*  If your project already has an axios instance, replace `request()`.       */
/*                                                                            */
/*  GET  /teacher/attendance/options                                          */
/*       -> { classes, divisions, subjects:[{id,name,classId}], lectures }    */
/*  GET  /teacher/attendance/students?classId&divisionId                      */
/*       -> { students:[{id, rollNo, name, email, photoUrl?}] }               */
/*  GET  /teacher/attendance?classId&divisionId&subjectId&lectureId&date      */
/*       -> { record: null | { id, records:[{studentId,status,emailStatus}] }}*/
/*  POST /teacher/attendance            (409 if the record already exists)    */
/*  PUT  /teacher/attendance/:id        (edit an existing record)             */
/*       body: { classId, divisionId, subjectId, lectureId, date,             */
/*               records:[{studentId,status}] }                               */
/*       -> { record, emailSummary:{sent,pending,failed,alreadyNotified} }    */
/*  POST /teacher/attendance/:id/notifications/retry -> { record }            */
/* -------------------------------------------------------------------------- */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function request(path, options = {}) {
  const token = localStorage.getItem('token');
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    const err = new Error('Network error');
    err.offline = true;
    throw err;
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    const err = new Error('Endpoint not available');
    err.offline = true; // e.g. Vite returned index.html because the route does not exist yet
    throw err;
  }

  if (!res.ok) {
    const err = new Error(data?.message || 'Something went wrong. Please try again.');
    err.status = res.status;
    err.offline = res.status === 404 || res.status === 501;
    throw err;
  }
  return data;
}

const normalizeRecord = (raw) => ({
  id: raw.id,
  statuses: Object.fromEntries((raw.records || []).map((r) => [r.studentId, r.status])),
  notifications: Object.fromEntries(
    (raw.records || []).filter((r) => r.emailStatus).map((r) => [r.studentId, r.emailStatus]),
  ),
});

const recordKey = (p) => [p.classId, p.divisionId, p.subjectId, p.lectureId, p.date].join('|');

/* ----------------------------- Sample / demo data ------------------------- */
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const mockRecords = new Map(); // simulates the database while the backend is not ready

const SAMPLE_OPTIONS = {
  classes: [
    { id: 'fybcom', name: 'F.Y.B.Com' },
    { id: 'sybcom', name: 'S.Y.B.Com' },
    { id: 'tybcom', name: 'T.Y.B.Com' },
  ],
  divisions: [
    { id: 'A', name: 'Division A' },
    { id: 'B', name: 'Division B' },
    { id: 'C', name: 'Division C' },
  ],
  subjects: [
    { id: 'fy-acc', name: 'Financial Accounting', classId: 'fybcom' },
    { id: 'fy-bc', name: 'Business Communication', classId: 'fybcom' },
    { id: 'fy-eco', name: 'Business Economics', classId: 'fybcom' },
    { id: 'sy-cost', name: 'Cost Accounting', classId: 'sybcom' },
    { id: 'sy-law', name: 'Business Law', classId: 'sybcom' },
    { id: 'sy-aud', name: 'Auditing', classId: 'sybcom' },
    { id: 'ty-tax', name: 'Income Tax', classId: 'tybcom' },
    { id: 'ty-adv', name: 'Advanced Accounting', classId: 'tybcom' },
    { id: 'ty-fm', name: 'Financial Management', classId: 'tybcom' },
  ],
  lectures: [
    { id: 'l1', name: 'Lecture 1', time: '8:00 – 9:00 AM' },
    { id: 'l2', name: 'Lecture 2', time: '9:00 – 10:00 AM' },
    { id: 'l3', name: 'Lecture 3', time: '10:15 – 11:15 AM' },
    { id: 'l4', name: 'Lecture 4', time: '11:15 AM – 12:15 PM' },
    { id: 'l5', name: 'Lecture 5', time: '1:00 – 2:00 PM' },
  ],
};

const SAMPLE_NAMES = [
  'Aarav Deshmukh', 'Ayesha Shaikh', 'Rohan Patil', 'Sana Khan', 'Omkar Jadhav', 'Fatima Sayyed',
  'Prathamesh Kulkarni', 'Zoya Pathan', 'Siddhesh More', 'Mehak Inamdar', 'Aditya Bhosale',
  'Rukhsar Mulla', 'Tanmay Gaikwad', 'Nazia Attar', 'Vedant Shinde', 'Alina Momin', 'Yash Pawar',
  'Humaira Tamboli', 'Kunal Salunkhe', 'Aaliya Bagwan', 'Sahil Chavan', 'Riya Joshi', 'Faiz Shaikh',
  'Neha Wagh',
];

function buildSampleStudents(classId, divisionId) {
  const offset = (classId.length * 3 + divisionId.charCodeAt(0)) % SAMPLE_NAMES.length;
  return Array.from({ length: 20 }, (_, i) => {
    const name = SAMPLE_NAMES[(offset + i) % SAMPLE_NAMES.length];
    return {
      id: `${classId}-${divisionId}-${i + 1}`,
      rollNo: i + 1,
      name,
      email: `${name.toLowerCase().replace(/\s+/g, '.')}@student.example.edu`,
    };
  });
}

async function mockSave(payload, existingId) {
  await wait(700);
  const key = recordKey(payload);
  const prev = mockRecords.get(key);
  if (prev && !existingId) {
    const err = new Error('Attendance for this class, subject, lecture and date has already been saved.');
    err.status = 409;
    throw err;
  }
  const statuses = Object.fromEntries(payload.records.map((r) => [r.studentId, r.status]));
  const notifications = { ...(prev?.notifications || {}) };
  let sent = 0;
  let alreadyNotified = 0;
  Object.entries(statuses).forEach(([id, status]) => {
    if (status !== 'absent') return;
    if (notifications[id] === 'sent') alreadyNotified += 1; // never email the same absence twice
    else {
      notifications[id] = 'sent';
      sent += 1;
    }
  });
  const record = { id: prev?.id || `demo-${Date.now()}`, statuses, notifications };
  mockRecords.set(key, record);
  return { ...record, emailSummary: { sent, pending: 0, failed: 0, alreadyNotified } };
}

async function mockRetry(id) {
  await wait(500);
  for (const rec of mockRecords.values()) {
    if (rec.id === id) {
      Object.keys(rec.notifications).forEach((s) => {
        if (rec.notifications[s] === 'failed') rec.notifications[s] = 'sent';
      });
      return { ...rec };
    }
  }
  return { id, statuses: {}, notifications: {} };
}

function createApi(markDemo) {
  const run = async (live, demo) => {
    try {
      return await live();
    } catch (err) {
      if (err.offline) {
        markDemo();
        return demo();
      }
      throw err;
    }
  };

  return {
    options: () =>
      run(
        () => request('/teacher/attendance/options'),
        async () => {
          await wait(200);
          return SAMPLE_OPTIONS;
        },
      ),
    students: ({ classId, divisionId }) =>
      run(
        () =>
          request(`/teacher/attendance/students?${new URLSearchParams({ classId, divisionId })}`).then(
            (d) => d.students,
          ),
        async () => {
          await wait(350);
          return buildSampleStudents(classId, divisionId);
        },
      ),
    lookup: (params) =>
      run(
        () =>
          request(`/teacher/attendance?${new URLSearchParams(params)}`).then((d) =>
            d.record ? normalizeRecord(d.record) : null,
          ),
        async () => {
          await wait(200);
          return mockRecords.get(recordKey(params)) || null;
        },
      ),
    save: ({ payload, existingId }) =>
      run(
        () =>
          request(existingId ? `/teacher/attendance/${existingId}` : '/teacher/attendance', {
            method: existingId ? 'PUT' : 'POST',
            body: JSON.stringify(payload),
          }).then((d) => ({ ...normalizeRecord(d.record), emailSummary: d.emailSummary })),
        () => mockSave(payload, existingId),
      ),
    retry: (id) =>
      run(
        () =>
          request(`/teacher/attendance/${id}/notifications/retry`, { method: 'POST' }).then((d) =>
            normalizeRecord(d.record),
          ),
        () => mockRetry(id),
      ),
  };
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
        AVATAR_TONES[Number(student.rollNo) % AVATAR_TONES.length]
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
          className="w-12 shrink-0 rounded-lg bg-slate-100 py-1 text-center text-xs font-semibold text-slate-600"
          title="Roll number"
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
  const [demo, setDemo] = useState(false);
  const api = useMemo(() => createApi(() => setDemo(true)), []);
  const todayISO = toISODate();

  // Lecture details
  const [options, setOptions] = useState({ classes: [], divisions: [], subjects: [], lectures: [] });
  const [classId, setClassId] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [lectureId, setLectureId] = useState('');
  const [date, setDate] = useState(todayISO);

  // Students + attendance
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [statuses, setStatuses] = useState({});
  const [baseline, setBaseline] = useState({});
  const [existing, setExisting] = useState(null); // saved record for this lecture, if any
  const [emailStatus, setEmailStatus] = useState({});
  const [lookingUp, setLookingUp] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const hadExisting = useRef(false);

  // UI state
  const [search, setSearch] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState(null);
  const noticeRef = useRef(null);

  /* ---- load dropdown options once ---- */
  useEffect(() => {
    let cancelled = false;
    api
      .options()
      .then((o) => !cancelled && setOptions(o))
      .catch(() =>
        !cancelled &&
        setNotice({ type: 'error', title: 'Could not load classes and subjects', text: 'Refresh the page and try again.' }),
      );
    return () => {
      cancelled = true;
    };
  }, [api]);

  /* ---- load students when class + division change ---- */
  useEffect(() => {
    setStatuses({});
    setBaseline({});
    setExisting(null);
    setEmailStatus({});
    hadExisting.current = false;
    setSearch('');
    if (!classId || !divisionId) {
      setStudents([]);
      return undefined;
    }
    let cancelled = false;
    setStudentsLoading(true);
    api
      .students({ classId, divisionId })
      .then((list) => !cancelled && setStudents(list))
      .catch(() => {
        if (cancelled) return;
        setStudents([]);
        setNotice({ type: 'error', title: 'Could not load students', text: 'Check your connection and try again.' });
      })
      .finally(() => !cancelled && setStudentsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [api, classId, divisionId]);

  /* ---- duplicate check: load the saved record for this exact lecture ---- */
  const isComplete = Boolean(classId && divisionId && subjectId && lectureId && date);

  useEffect(() => {
    const clearSaved = () => {
      if (!hadExisting.current) return;
      hadExisting.current = false;
      setExisting(null);
      setStatuses({});
      setBaseline({});
      setEmailStatus({});
    };

    if (!isComplete || students.length === 0) {
      clearSaved();
      return undefined;
    }

    let cancelled = false;
    setLookingUp(true);
    api
      .lookup({ classId, divisionId, subjectId, lectureId, date })
      .then((rec) => {
        if (cancelled) return;
        if (rec) {
          hadExisting.current = true;
          setExisting({ id: rec.id });
          setStatuses(rec.statuses);
          setBaseline(rec.statuses);
          setEmailStatus(rec.notifications);
        } else {
          clearSaved();
        }
      })
      .catch(() => {})
      .finally(() => !cancelled && setLookingUp(false));
    return () => {
      cancelled = true;
    };
  }, [api, isComplete, classId, divisionId, subjectId, lectureId, date, students, refreshTick]);

  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [notice]);

  /* ---- derived data ---- */
  const subjectOptions = useMemo(
    () =>
      options.subjects
        .filter((s) => !classId || s.classId === classId)
        .map((s) => ({ value: s.id, label: s.name })),
    [options.subjects, classId],
  );

  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || '';
  const className = nameOf(options.classes, classId);
  const divisionName = nameOf(options.divisions, divisionId);
  const subjectName = nameOf(options.subjects, subjectId);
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

  const emailCounts = useMemo(() => {
    const c = { sent: 0, pending: 0, failed: 0 };
    Object.values(emailStatus).forEach((v) => {
      if (c[v] !== undefined) c[v] += 1;
    });
    return c;
  }, [emailStatus]);
  const hasEmailLog = emailCounts.sent + emailCounts.pending + emailCounts.failed > 0;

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
  if (missingLabels.length) problems.push(`Select the ${missingLabels.join(', ')} before saving.`);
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

  const emailNote = (() => {
    const newlyAbsent = students.filter((s) => statuses[s.id] === 'absent' && emailStatus[s.id] !== 'sent').length;
    if (counts.absent === 0) return 'No student is marked absent, so no emails will be sent.';
    if (newlyAbsent === 0) return 'Everyone marked absent has already been emailed. No new emails will be sent.';
    const already = counts.absent - newlyAbsent;
    return `After saving, an absence email will be sent to ${newlyAbsent} student${newlyAbsent > 1 ? 's' : ''}${
      already ? `. ${already} already notified earlier will not be emailed again.` : '.'
    }`;
  })();

  const confirmSave = async () => {
    setSaving(true);
    const wasEdit = Boolean(existing);
    try {
      const payload = {
        classId,
        divisionId,
        subjectId,
        lectureId,
        date,
        records: students.map((s) => ({ studentId: s.id, status: statuses[s.id] })),
      };
      const res = await api.save({ payload, existingId: existing?.id });
      hadExisting.current = true;
      setExisting({ id: res.id });
      setBaseline(res.statuses && Object.keys(res.statuses).length ? res.statuses : { ...statuses });
      setEmailStatus(res.notifications || {});
      setConfirmOpen(false);
      setAttempted(false);

      const sum = res.emailSummary || { sent: 0, pending: 0, failed: 0, alreadyNotified: 0 };
      const parts = [];
      if (counts.absent === 0) parts.push('No students were absent, so no emails were needed.');
      else {
        if (sum.sent) parts.push(`${sum.sent} absence email${sum.sent > 1 ? 's' : ''} sent`);
        if (sum.pending) parts.push(`${sum.pending} email${sum.pending > 1 ? 's' : ''} pending`);
        if (sum.failed) parts.push(`${sum.failed} email${sum.failed > 1 ? 's' : ''} failed`);
        if (sum.alreadyNotified) parts.push(`${sum.alreadyNotified} already notified earlier`);
      }
      setNotice({
        type: 'success',
        title: wasEdit ? 'Attendance updated successfully' : 'Attendance saved successfully',
        text: `${subjectName}, ${lecture?.name} on ${formatLong(date)}. ${
          parts.length ? parts.join(' · ') + (counts.absent === 0 ? '' : '.') : ''
        }`.trim(),
      });
    } catch (err) {
      setConfirmOpen(false);
      if (err.status === 409) {
        setRefreshTick((t) => t + 1); // load the record that already exists so it can be edited
        setNotice({
          type: 'error',
          title: 'Attendance already exists for this lecture',
          text: 'We loaded the saved record. Make your changes and update it instead.',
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
      const rec = await api.retry(existing.id);
      setEmailStatus(rec.notifications || {});
      setNotice({ type: 'success', title: 'Retried failed emails', text: 'The notification status has been refreshed.' });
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

      {demo && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          Showing sample data because the attendance API is not connected yet. Nothing is stored and no emails are sent.
        </p>
      )}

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
            }}
          />
          <SelectField
            id="att-division"
            label="Select division"
            placeholder="Choose division"
            value={divisionId}
            error={flag('division')}
            options={options.divisions.map((d) => ({ value: d.id, label: d.name }))}
            onChange={setDivisionId}
          />
          <SelectField
            id="att-subject"
            label="Select subject"
            placeholder={classId ? 'Choose subject' : 'Choose class first'}
            value={subjectId}
            error={flag('subject')}
            disabled={!classId}
            options={subjectOptions}
            onChange={setSubjectId}
          />
          <SelectField
            id="att-lecture"
            label="Select lecture"
            placeholder="Choose lecture"
            value={lectureId}
            error={flag('lecture')}
            options={options.lectures.map((l) => ({ value: l.id, label: `${l.name} (${l.time})` }))}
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
              {classId && divisionId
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
                emailStatus={emailStatus[s.id]}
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