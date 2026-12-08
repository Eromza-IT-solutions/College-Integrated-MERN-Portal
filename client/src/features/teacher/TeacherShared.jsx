import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { useApiData } from "../../hooks/useApiData";
import {
  loadTeacherWorkspace, saveClassAttendance, saveClassMarks, submitClassMarks, addTeacherLeave, cancelTeacherLeave,
  acknowledgeDuty, addTeacherAssignment, gradeTeacherAssignment, remindStudents,
} from "../../services/teacherApi";

/* ------------------------------------------------------------------ */
/* Routes — same paths as TEACHER_MENU in TeacherSidebar.jsx           */
/* ------------------------------------------------------------------ */
export const ROUTES = {
  dashboard: "/teacher", profile: "/teacher/profile", classes: "/teacher/classes", students: "/teacher/students",
  attMark: "/teacher/attendance/daily", attReport: "/teacher/attendance/report", defaulters: "/teacher/attendance/defaulters",
  timetable: "/teacher/timetable", marks: "/teacher/examinations/internal-marks", duty: "/teacher/examinations/duty",
  papers: "/teacher/examinations/question-papers", results: "/teacher/examinations/results",
  material: "/teacher/material/upload", assignments: "/teacher/material/assignments",
  leaveApply: "/teacher/leave/apply", leaveStatus: "/teacher/leave/status", notices: "/teacher/notices", password: "/teacher/change-password",
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
export const MIN_ATT = 75; // minimum attendance % required
export const iso = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
export const parse = (s) => (s instanceof Date ? s : new Date(s.length <= 10 ? `${s}T00:00:00` : s));
export const fmt = (s, o = { day: "numeric", month: "short", year: "numeric" }) => parse(s).toLocaleDateString("en-IN", o);
export const daysLeft = (s, now) => Math.ceil((parse(s) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
export const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const t12 = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };
export const initials = (n) => n.replace(/^(Dr\.|Prof\.)\s*/i, "").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

export function downloadCsv(name, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const readFile = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res({ name: file.name, size: Math.round(file.size / 1024), url: r.result });
  r.onerror = rej;
  r.readAsDataURL(file);
});

/* ------------------------------------------------------------------ */
/* Reference values                                                    */
/* ------------------------------------------------------------------ */
// Used when a page needs a class but the teacher has none yet (keeps the pages from crashing on an empty timetable).
export const EMPTY_CLASS = { id: "", group: "", name: "", sem: "", subject: "No classes assigned", code: "", div: "", room: "—" };
export const classLabel = (c) => `${c.name} · ${c.subject}`;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function studentStats(att, classId, studentId) {
  let p = 0, a = 0, l = 0;
  Object.values(att[classId] || {}).forEach((d) => { const s = d[studentId]; if (s === "P") p++; else if (s === "A") a++; else if (s === "L") l++; });
  const total = p + a + l;
  const pct = total ? Math.round(((p + l) / total) * 1000) / 10 : 0; // approved leave counts as present
  const need = pct >= MIN_ATT ? 0 : Math.ceil((MIN_ATT / 100 * total - (p + l)) / (1 - MIN_ATT / 100));
  return { p, a, l, total, pct, need };
}

const GRADES = [[80, "O"], [70, "A+"], [60, "A"], [50, "B+"], [45, "B"], [40, "C"], [0, "F"]];
export const gradeOf = (m) => GRADES.find(([min]) => m >= min)[1];

// Leave types and yearly allowance (the server applies the same table).
export const LEAVE_TYPES = [
  { id: "casual", label: "Casual Leave", total: 12 }, { id: "medical", label: "Medical Leave", total: 10 },
  { id: "earned", label: "Earned Leave", total: 30 }, { id: "duty", label: "Duty / Academic Leave", total: 15 },
];
// Teachers cannot list other staff accounts (least privilege), so a substitute is not chosen from a list.
export const COLLEAGUES = ["Not required"];

/* ------------------------------------------------------------------ */
/* Shared state — loaded from the real API (services/teacherApi.js)    */
/* ------------------------------------------------------------------ */
const Ctx = createContext(null);
export const useTeacher = () => useContext(Ctx);

function useNow(ms = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

const EMPTY = { teacher: null, classes: [], timetable: [], studentsByClass: {}, attendance: {}, marks: {}, markIds: {}, marksLocked: {}, leaves: [], duties: [], assignments: [], notices: [], resultsByClass: {}, errors: {} };
const readKey = (user) => `teacher-read-notices:${user?.id || user?._id || "me"}`;
function loadReadSet(user) {
  try { return new Set(JSON.parse(window.localStorage.getItem(readKey(user)) || "[]")); } catch { return new Set(); }
}
function storeReadSet(user, set) {
  try { window.localStorage.setItem(readKey(user), JSON.stringify([...set])); } catch { /* per-viewer convenience only */ }
}

/**
 * Wraps the teacher layout route once so every page shares the same data (see AppRoutes TeacherRouteLayout).
 * All data comes from the API; actions call the API and then reload. Nothing is kept as sample data.
 */
export function TeacherProvider({ children, teacher: user }) {
  const userKey = String(user?.id || user?._id || "");
  const workspace = useApiData(() => loadTeacherWorkspace(user), userKey);
  const data = workspace.data || EMPTY;
  const [marksDraft, setMarks] = useState({});
  const [readNotices, setReadNotices] = useState(() => loadReadSet(user));
  const [reminded, setReminded] = useState({});
  const [notice, setNotice] = useState(null);
  const now = useNow();

  // Drafts typed on the Internal Marks page sit on top of the saved marks until they are saved.
  useEffect(() => { setMarks({}); }, [workspace.data]);
  const marks = useMemo(() => {
    const merged = { ...data.marks };
    Object.entries(marksDraft).forEach(([classId, rows]) => {
      merged[classId] = { ...(data.marks[classId] || {}) };
      Object.entries(rows || {}).forEach(([sid, row]) => { merged[classId][sid] = { ...(merged[classId][sid] || {}), ...row }; });
    });
    return merged;
  }, [data.marks, marksDraft]);

  const teacher = useMemo(() => data.teacher || {
    name: user?.name || user?.fullName || "Teacher", role: "Teacher", designation: "Teacher", department: "", empId: "—", email: user?.email || "", photo: null,
  }, [data.teacher, user]);

  // Every action: call the API, reload the workspace, report failures in the page banner (PageShell).
  const act = (work, success) => Promise.resolve()
    .then(work)
    .then((result) => { workspace.reload(); if (success) setNotice({ tone: "ok", text: success }); return result; })
    .catch((error) => { setNotice({ tone: "bad", text: error?.message || "The change could not be saved." }); throw error; });
  const classOf = (classId) => data.classes.find((c) => c.id === classId);

  const value = {
    ready: !workspace.loading || Boolean(workspace.data),
    loading: workspace.loading,
    error: workspace.error,
    errors: data.errors,
    reload: workspace.reload,
    refresh: workspace.refresh, // quiet reload (no loading screen), e.g. after the timetable changed
    notice, clearNotice: () => setNotice(null),
    teacher, classes: data.classes, timetable: data.timetable,
    studentsOf: (classId) => data.studentsByClass[classId] || [],
    buildResults: (classId) => {
      const rows = data.resultsByClass[classId] || [];
      return {
        published: rows.length > 0,
        exam: rows[0]?.examName || "Latest examination",
        rows: rows.map((r) => {
          const score = r.percent != null ? Math.round(r.percent) : r.total ?? 0;
          return { student: { id: String(r.studentId), roll: r.enrollmentNumber, name: r.fullName }, marks: score, grade: r.grade || gradeOf(score), pass: r.status ? r.status === "pass" : score >= 40 };
        }),
      };
    },
    attendance: data.attendance, marks, setMarks, marksLocked: data.marksLocked,
    leaves: data.leaves, duties: data.duties, papers: [], materials: [], assignments: data.assignments,
    notices: data.notices, readNotices, reminded, now,
    save: (what, payload) => {
      if (what === "marksDraft") return act(() => saveClassMarks(classOf(payload.classId), marks[payload.classId]), "Draft saved.");
      return Promise.resolve();
    },
    saveAttendance: (classId, date, record) => act(() => saveClassAttendance(data, classId, date, record), "Attendance saved."),
    lockMarks: (classId) => act(() => submitClassMarks(classOf(classId), marks[classId])),
    addLeave: (l) => act(() => addTeacherLeave(l)),
    cancelLeave: (id) => act(() => cancelTeacherLeave(id), "Leave request cancelled."),
    ackDuty: (id) => act(() => acknowledgeDuty(id), "Duty acknowledged."),
    addPaper: () => Promise.resolve(),
    removePaper: () => Promise.resolve(),
    addMaterial: () => Promise.resolve(),
    removeMaterial: () => Promise.resolve(),
    addAssignment: (a) => act(() => addTeacherAssignment(data.classes, a)),
    gradeAssignment: (aid, sid, mk) => act(() => gradeTeacherAssignment(aid, sid, mk)),
    markRead: (id) => setReadNotices((s) => { const next = new Set(s).add(id); storeReadSet(user, next); return next; }),
    markAllRead: () => setReadNotices(() => { const next = new Set(data.notices.map((n) => n.id)); storeReadSet(user, next); return next; }),
    remind: (key) => {
      const studentId = String(key).split(":").pop();
      return remindStudents([studentId]).then((r) => { if (r?.sent) setReminded((x) => ({ ...x, [key]: true })); return r; })
        .catch((error) => { setNotice({ tone: "bad", text: error?.message || "Could not send the reminder." }); throw error; });
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ------------------------------------------------------------------ */
/* UI pieces                                                           */
/* ------------------------------------------------------------------ */
export const Card = ({ title, action, children, className = "" }) => (
  <section className={"card " + className}>
    {(title || action) && <header className="card-h">{title && <h3>{title}</h3>}{action}</header>}
    {children}
  </section>
);
export const Pill = ({ tone = "gray", children }) => <span className={"pill " + tone}>{children}</span>;
export const Stat = ({ label, value, sub, tone = "", icon: Icon }) => (
  <div className={"stat " + tone}>
    <div className="stat-top"><span>{label}</span>{Icon && <i><Icon size={16} /></i>}</div>
    <b>{value}</b><small>{sub}</small>
  </div>
);
export function Notice({ tone = "info", children, onClose }) {
  const Icon = tone === "ok" ? CheckCircle2 : AlertCircle;
  return (
    <div className={"notice " + tone} role={tone === "ok" ? "status" : "alert"}>
      <Icon size={18} /><div>{children}</div>
      {onClose && <button type="button" aria-label="Dismiss" onClick={onClose}><X size={15} /></button>}
    </div>
  );
}
export const Empty = ({ icon: Icon, children }) => (
  <div className="empty">{Icon && <Icon size={30} />}<p>{children}</p></div>
);
export const Bar = ({ pct, tone }) => (
  <div className={"bar" + (tone ? " " + tone : "")}><div style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
);
export const Avatar = ({ name }) => <span className="av">{initials(name)}</span>;

export function ClassPicker({ value, onChange, classes }) {
  const ctx = useTeacher();
  const list = classes || ctx?.classes || [];
  return (
    <div className="chips" role="tablist" aria-label="Select class">
      {list.map((c) => (
        <button key={c.id} type="button" role="tab" aria-selected={value === c.id} className={value === c.id ? "on" : ""} onClick={() => onChange(c.id)}>
          <b>{c.subject}</b><small>{c.name} · Sem {c.sem}</small>
        </button>
      ))}
    </div>
  );
}

/** Banner + styles used by every teacher page (the sidebar/topbar come from TeacherLayout). */
export function PageShell({ title, section = "Teacher", chip, children }) {
  const { teacher, loading, error, errors, notice, clearNotice } = useTeacher();
  const failed = Object.keys(errors || {});
  return (
    <div className="tp">
      <style>{css}</style>
      <section className="hero">
        <div className="hero-id">
          <span className="avatar">{teacher.photo ? <img src={teacher.photo} alt="" /> : initials(teacher.name)}</span>
          <div>
            <small>{section}</small>
            <h1>{title}</h1>
            <p>{teacher.name} · {teacher.designation}, {teacher.department}</p>
          </div>
        </div>
        {chip && <div className="hero-chip">{chip}</div>}
        <span className="ring r1" aria-hidden="true" /><span className="ring r2" aria-hidden="true" />
      </section>
      <div className="view">
        {error && <Notice tone="bad">Could not load your data: {error.message}</Notice>}
        {!error && failed.length > 0 && <Notice tone="bad">Some information could not be loaded ({failed.join(", ")}). Please refresh the page.</Notice>}
        {loading && !error && <Notice tone="info">Loading your classes and records…</Notice>}
        {notice && <Notice tone={notice.tone} onClose={clearNotice}>{notice.text}</Notice>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Styles — same navy / crimson / gold theme as the student module     */
/* ------------------------------------------------------------------ */
const css = `
.tp{--navy:#0f1d57;--navy2:#16276e;--crimson:#9b1230;--gold:#e3b82b;--ink:#1b2250;--mut:#6b7392;--line:#e6e9f5;--bg:#f6f7fc;--green:#14753f;
  padding:28px 32px 48px;min-height:100%;color:var(--ink)}
.tp *{box-sizing:border-box}
.tp button,.tp input,.tp select,.tp textarea{font-family:inherit}
.tp button:focus-visible,.tp input:focus-visible,.tp select:focus-visible,.tp textarea:focus-visible,.tp a:focus-visible{outline:3px solid var(--gold);outline-offset:2px}

.hero{position:relative;overflow:hidden;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;padding:28px 34px;border-radius:20px;color:#fff;
  background:linear-gradient(110deg,#0c1747 0%,#14246b 60%,#1a2c7c 100%);box-shadow:0 14px 30px rgba(15,29,87,.22)}
.hero-id{display:flex;gap:18px;align-items:center;position:relative;z-index:1}
.avatar{width:60px;height:60px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;background:#fff;color:var(--navy);border:3px solid var(--gold);font:700 21px 'Playfair Display',serif;overflow:hidden}
.avatar img{width:100%;height:100%;object-fit:cover}
.hero small{font-size:12.5px;color:#c8d0f5;letter-spacing:.03em}
.hero h1{margin:2px 0 4px;font:700 27px/1.2 'Playfair Display',serif}
.hero p{margin:0;font-size:13px;color:#d6dcf8}
.hero-chip{position:relative;z-index:1;padding:10px 16px;border-radius:12px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);font-size:13px;color:var(--gold)}
.ring{position:absolute;border-radius:50%;border:26px solid rgba(255,255,255,.05);pointer-events:none}
.r1{width:260px;height:260px;right:-50px;top:-120px}.r2{width:180px;height:180px;right:200px;bottom:-110px;border-color:rgba(227,184,43,.12)}

.view{margin-top:22px;display:grid;gap:20px;animation:rise .3s ease}
@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.card{background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px 26px;box-shadow:0 2px 8px rgba(15,29,87,.04);min-width:0}
.card-h{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px}
.card h3{margin:0;font:700 21px 'Playfair Display',serif;color:var(--navy)}
.card h4{margin:0 0 10px;font-size:14px;font-weight:600;color:var(--navy)}
.grid-2{display:grid;grid-template-columns:1.6fr 1fr;gap:20px;align-items:start}
.grid-eq{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:18px}
.stack{display:grid;gap:20px;align-content:start}
.lead{margin:0 0 14px;font-size:13.5px;color:var(--mut);line-height:1.6}
.muted{color:var(--mut)}.sticky{position:sticky;top:12px}

.pill{display:inline-block;padding:3px 11px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.pill.gray{background:#eef0f8;color:var(--navy)}.pill.blue{background:#e4eaff;color:#233a9c}.pill.gold{background:#fff3cc;color:#7a5a00}
.pill.red{background:#fbe8ed;color:var(--crimson)}.pill.green{background:#e3f5ea;color:var(--green)}

.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 24px;border:0;border-radius:12px;cursor:pointer;text-decoration:none;
  background:linear-gradient(180deg,#b01836,var(--crimson));color:#fff;font-size:13.5px;font-weight:600;box-shadow:0 8px 18px rgba(155,18,48,.28);transition:transform .15s,box-shadow .15s}
.btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 12px 22px rgba(155,18,48,.36)}
.btn:disabled{opacity:.55;cursor:not-allowed}
.btn.ghost{background:#fff;color:var(--navy);border:1px solid var(--navy);box-shadow:none}
.btn.ghost:hover:not(:disabled){background:#eef0f8;box-shadow:none}
.btn.full{width:100%}.btns{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.mini{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:10px;border:1px solid var(--navy);background:#fff;color:var(--navy);font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}
.mini:hover:not(:disabled){background:var(--navy);color:#fff}.mini:disabled{opacity:.5;cursor:not-allowed}
.mini.danger{border-color:#c4162a;color:#c4162a}.mini.danger:hover:not(:disabled){background:#c4162a;color:#fff}

.notice{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:12px;font-size:13.5px;line-height:1.55}
.notice div{flex:1}.notice button{border:0;background:none;cursor:pointer;color:inherit;opacity:.7}
.notice.ok{background:#e8f6ee;color:var(--green);border:1px solid #c5e8d3}
.notice.warn,.notice.info{background:#fff6dc;color:#7a5a00;border:1px solid #f1dea0}
.notice.bad{background:#fdecef;color:#a3122a;border:1px solid #f3c4cc}

.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.stat{background:#fff;border:1px solid var(--line);border-radius:18px;padding:18px 20px;display:flex;flex-direction:column;gap:6px;transition:transform .2s,box-shadow .2s}
.stat:hover{transform:translateY(-3px);box-shadow:0 12px 24px rgba(15,29,87,.1)}
.stat-top{display:flex;justify-content:space-between;align-items:center;font-size:13px;color:var(--mut)}
.stat-top i{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#eef0f8;color:var(--navy)}
.stat b{margin-top:8px;font:700 28px 'Playfair Display',serif;color:var(--navy)}.stat small{font-size:12px;color:var(--mut)}
.stat.good b{color:var(--green)}.stat.good i{background:#e3f5ea;color:var(--green)}
.stat.warn b{color:var(--crimson)}.stat.warn i{background:#fbe8ed;color:var(--crimson)}

.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th{padding:9px 12px;text-align:left;font-size:12px;font-weight:500;color:var(--mut);border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:12px;border-bottom:1px solid #f0f2fa;vertical-align:middle}
tr:last-child td{border-bottom:0}tbody tr:hover td{background:#fafbfe}
td small{display:block;font-size:11.5px;color:var(--mut)}td.r,th.r{text-align:right}td.c,th.c{text-align:center}
.av{width:34px;height:34px;border-radius:50%;display:inline-grid;place-items:center;background:#e4eaff;color:var(--navy);font:700 12px 'Poppins',sans-serif;flex-shrink:0}
.who{display:flex;align-items:center;gap:12px}.who b{font-weight:600}

.bar{height:8px;border-radius:99px;background:#e8ebf6;overflow:hidden;min-width:60px}
.bar div{height:100%;border-radius:99px;background:linear-gradient(90deg,var(--navy2),#3b57c4);transition:width .5s cubic-bezier(.2,.8,.2,1)}
.bar.good div{background:linear-gradient(90deg,#14753f,#3fb673)}.bar.warn div{background:linear-gradient(90deg,#9b1230,#e04b69)}.bar.gold div{background:linear-gradient(90deg,#c99a10,var(--gold))}
.pct{display:flex;align-items:center;gap:10px;min-width:150px}.pct b{width:52px;font-size:13px}.pct .bar{flex:1}

.chips{display:flex;gap:10px;flex-wrap:wrap}
.chips button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:10px 16px;border-radius:14px;cursor:pointer;background:#fff;border:1.5px solid var(--line);text-align:left;transition:all .15s}
.chips button b{font-size:13.5px;font-weight:600;color:var(--ink)}.chips button small{font-size:11.5px;color:var(--mut)}
.chips button:hover{border-color:#b9c1e6}
.chips button.on{border-color:var(--navy);background:var(--navy);box-shadow:0 8px 18px rgba(15,29,87,.22)}
.chips button.on b{color:#fff}.chips button.on small{color:#c8d0f5}

.filters{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.search{flex:1;min-width:200px;display:flex;align-items:center;gap:10px;padding:0 14px;border-radius:12px;background:#f0f3fc;border:1px solid #d6dbef}
.search input{flex:1;border:0;background:none;padding:12px 0;font-size:14px;color:var(--ink);outline:0!important}
.search:focus-within{background:#fff;border-color:var(--navy)}
.sel,.inp{padding:12px 14px;border-radius:12px;border:1px solid #d6dbef;background:#f0f3fc;font-size:13.5px;color:var(--ink)}
.empty{padding:34px 16px;text-align:center;color:var(--mut);font-size:14px;display:grid;justify-items:center;gap:6px}.empty svg{opacity:.4}.empty p{margin:0}

.f{display:flex;flex-direction:column;gap:6px;margin-bottom:14px;min-width:0}
.f label{font-size:12px;font-weight:600;letter-spacing:.03em;color:#3a4170}.f label b{color:var(--crimson)}
.f input,.f select,.f textarea{width:100%;padding:12px 14px;border:1px solid #d6dbef;border-radius:12px;background:#f0f3fc;font-size:14px;color:var(--ink)}
.f textarea{resize:vertical;min-height:90px}
.f input:focus,.f select:focus,.f textarea:focus{background:#fff;border-color:var(--navy)}
.f input:disabled,.f select:disabled{background:#e9ecf6;color:#69708f}
.f.bad input,.f.bad select,.f.bad textarea,.f.bad .drop{border-color:#d92d20;background:#fff6f5}
.f small{font-size:12px;color:#d92d20;font-weight:500}.f small.h{color:var(--mut);font-weight:400}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:14px}.row3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.drop{display:flex;align-items:center;gap:14px;padding:14px;border:2px dashed #c5cbe8;border-radius:14px;background:#f6f7fc}
.drop .ic{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:#e4eaff;color:var(--navy);flex-shrink:0}
.drop .meta{flex:1;min-width:0;font-size:13px}.drop .meta b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.drop .meta small{color:var(--mut)}

.seg{display:inline-flex;border:1px solid #d6dbef;border-radius:10px;overflow:hidden}
.seg button{padding:7px 16px;border:0;background:#fff;color:var(--mut);font-size:13px;font-weight:600;cursor:pointer;border-right:1px solid #d6dbef;min-width:44px}
.seg button:last-child{border-right:0}
.seg button.P.on{background:#14753f;color:#fff}.seg button.A.on{background:#c4162a;color:#fff}.seg button.L.on{background:#c99a10;color:#fff}
.seg button:hover:not(.on){background:#f3f5fd}

.list{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.list li{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:#fff}
.list li.now{border-color:var(--crimson);background:#fdf3f5;box-shadow:0 0 0 3px rgba(155,18,48,.08)}
.list li.done{opacity:.6}
.list .time{width:92px;font-size:12.5px;font-weight:600;color:var(--navy);line-height:1.4}
.list b{display:block;font-size:14px}.list small{font-size:12px;color:var(--mut)}

.actions{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.actions button{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:16px;border-radius:14px;cursor:pointer;background:#fff;border:1px solid var(--line);color:var(--ink);font-size:13px;font-weight:500;text-align:left;transition:all .15s}
.actions button svg{color:var(--crimson)}.actions button:hover{border-color:var(--navy);transform:translateY(-2px);box-shadow:0 8px 18px rgba(15,29,87,.1)}

.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin:0}
.kv div{padding:14px 16px;border-radius:12px;background:#f3f5fd;min-width:0}
.kv dt{font-size:11.5px;color:var(--mut)}.kv dd{margin:3px 0 0;font-weight:600;color:var(--navy);overflow-wrap:anywhere}

.tt-grid{display:grid;grid-template-columns:78px repeat(6,minmax(130px,1fr));gap:6px;min-width:900px}
.tt-h{padding:10px;text-align:center;font-size:12.5px;font-weight:600;color:var(--mut);border-radius:10px}
.tt-h.today{background:var(--navy);color:#fff}
.tt-time{display:grid;place-items:center;font-size:11.5px;color:var(--mut);font-weight:600}
.tt-cell{min-height:64px;border-radius:12px;background:#f8f9fd;padding:8px 10px;font-size:12px;border:1px dashed #e3e6f3}
.tt-cell.has{background:#e9eefc;border:1px solid #c9d3f5;color:var(--navy)}
.tt-cell.has b{display:block;font-size:12.5px}.tt-cell.has small{color:#4a5688;font-size:11px}
.tt-cell.has.now{background:var(--crimson);border-color:var(--crimson);color:#fff;animation:pulse 2s infinite}.tt-cell.has.now small{color:#ffd9e0}
@keyframes pulse{50%{box-shadow:0 0 0 6px rgba(155,18,48,.12)}}

.dots{display:flex;gap:3px;flex-wrap:wrap}.dots i{width:9px;height:9px;border-radius:3px;background:#e8ebf6}
.dots i.P{background:#3fb673}.dots i.A{background:#e04b69}.dots i.L{background:#e3b82b}
.hist{display:flex;align-items:flex-end;gap:8px;height:150px;padding-top:10px}
.hist div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%;font-size:12px;color:var(--mut)}
.hist span{width:100%;border-radius:8px 8px 0 0;background:linear-gradient(180deg,#3b57c4,var(--navy));min-height:4px;transition:height .5s}
.hist b{font-size:12px;color:var(--navy)}

.score{width:78px;padding:9px 10px;text-align:center;border:1px solid #d6dbef;border-radius:10px;background:#f0f3fc;font-size:14px}
.score:focus{background:#fff;border-color:var(--navy)}.score.bad{border-color:#d92d20;background:#fff6f5}

.news{display:grid;gap:12px}
.note{padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:#fff;transition:all .15s}
.note.unread{border-left:4px solid var(--crimson);background:#fdfafb}
.note h4{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 6px;font-size:15px}
.note p{margin:6px 0 0;font-size:13.5px;line-height:1.65;color:#444a5e}
.note .meta{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--mut)}

.strength{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}.strength i{height:6px;border-radius:99px;background:#e8ebf6}
.strength.s1 i:nth-child(-n+1){background:#e04b69}.strength.s2 i:nth-child(-n+2){background:#e3b82b}.strength.s3 i:nth-child(-n+3){background:#3fb673}.strength.s4 i{background:#14753f}
.rules{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px;font-size:12.5px;color:var(--mut)}.rules li{display:flex;gap:8px;align-items:center}.rules .ok{color:var(--green)}

@media(max-width:1100px){.grid-2,.grid-eq{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,1fr)}.sticky{position:static}}
@media(max-width:760px){
  .tp{padding:16px 14px 36px}.hero{padding:22px 20px}.hero h1{font-size:22px}
  .stats{gap:12px}.stat b{font-size:23px}.row2,.row3{grid-template-columns:1fr}.card{padding:18px 16px}
  .list li{grid-template-columns:1fr}.cards{grid-template-columns:1fr}
}
@media print{.tp .hero,.tp .no-print{display:none!important}}
@media(prefers-reduced-motion:reduce){.view,.btn,.stat,.bar div,.tt-cell.has.now,.hist span{animation:none!important;transition:none!important}}
`;