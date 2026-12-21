// Backlog Management — Examination Admin module.
//
// Papers: the subjects on the timetables of backlog exams. "Add Paper" works like Exam Sessions: choose a course and a
// semester that have backlog students, tick the papers, and they become the exam's timetable (Exam Timetables ->
// Backlog Timetable). Students: everyone who failed a paper, with where they stand, worked out by the server from the
// published results and the exam forms.
//
// Theme (same as the Revaluation page):
//   navy   #14234b   maroon #8e1a28   gold #f2c230   cream #fbf7f0

import { useEffect, useMemo, useState } from "react";
import {
  FileText,
  Users,
  GraduationCap,
  Plus,
  Download,
  Search,
  Eye,
  Pencil,
  Trash2,
  ArrowUpDown,
  ChevronDown,
  X,
  Clock,
  CheckCircle2,
  CalendarClock,
  Ban,
  FilePen,
  ClipboardList,
} from "lucide-react";

import { createExam, fetchBacklog, fetchExamReference, fetchExams, updateExam } from "../../../services/adminApi";
import { useApiData } from "../../../hooks/useApiData";
import { placePapers } from "./utils/paperDays";
import { ROMAN, STATUS_OPTIONS, dayEnd, dayStart, describe, localDay, toServerStatus } from "./utils/examDates";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const SERIF = { fontFamily: "'Playfair Display', 'Libre Baskerville', Georgia, serif" };

const PAPER_STATUSES = ["Open", "Scheduled", "Completed", "Draft"];
const STUDENT_STATUSES = ["Pending", "Registered", "Cleared", "Not Eligible"];
const STUDENT_STATUS_LABEL = { pending: "Pending", registered: "Registered", cleared: "Cleared", notEligible: "Not Eligible" };

const STATUS_STYLE = {
  Open: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Registered: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Scheduled: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Pending: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Completed: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Cleared: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Draft: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
  "Not Eligible": { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const formatDate = (iso) =>
  iso
    ? new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

/** Where a paper stands: Draft (students do not see the exam yet), Open (form can be filled now), Scheduled, Completed. */
const paperStatus = (exam, date) => {
  if (exam.status === "closed" || date < localDay(new Date())) return "Completed";
  if (exam.status === "draft") return "Draft";
  const now = Date.now();
  return now >= new Date(exam.formOpensAt).getTime() && now <= new Date(exam.formClosesAt).getTime() ? "Open" : "Scheduled";
};

/** A saved timetable paper, as the server takes it back. */
const toSchedule = (paper) => ({
  subjectId: String(paper.subjectId),
  date: String(paper.date).slice(0, 10),
  startTime: paper.startTime,
  endTime: paper.endTime,
  ...(paper.room ? { room: paper.room } : {}),
});

const downloadCSV = (filename, headers, rows) => {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const sortRows = (rows, { key, dir }) => {
  if (!key) return rows;
  const m = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = Array.isArray(a[key]) ? a[key].length : a[key];
    const y = Array.isArray(b[key]) ? b[key].length : b[key];
    if (typeof x === "number" && typeof y === "number") return (x - y) * m;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * m;
  });
};

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

const StatusPill = ({ status }) => {
  const s = STATUS_STYLE[status] || STATUS_STYLE.Open;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${s.bg} ${s.text}`}>
      <span className={`h-2 w-2 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
};

const RowIcon = ({ icon: Icon }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#14234b] text-white">
    <Icon size={16} />
  </span>
);

const IconButton = ({ title, onClick, icon: Icon, danger }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    className={`shrink-0 rounded-lg p-1.5 text-slate-500 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/40 ${
      danger ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-[#14234b]/10 hover:text-[#14234b]"
    }`}
  >
    <Icon size={17} className="shrink-0" />
  </button>
);

const StatsPanel = ({ items, active, onSelect }) => (
  <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#14234b] via-[#16275a] to-[#3a1f40] shadow-lg">
    <div className="pointer-events-none absolute -bottom-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-[#8e1a28]/40 blur-3xl" />
    <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((it, i) => {
        const isActive = active === it.key;
        const Icon = it.icon;
        return (
          <button
            key={it.key}
            type="button"
            onClick={() => onSelect(it.key)}
            className={`group flex items-center gap-4 border-b-[3px] border-r border-r-white/10 px-6 py-5 text-left transition hover:bg-white/5 focus:outline-none focus-visible:bg-white/10 ${
              isActive ? "border-b-[#f2c230]" : "border-b-white/10"
            } ${i === 0 ? "bg-white/[0.03]" : ""}`}
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                isActive ? "bg-[#f2c230] text-[#14234b]" : "bg-white/10 text-[#f2c230]"
              }`}
            >
              <Icon size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-white/70">{it.label}</span>
              <span className="block text-3xl font-bold text-white" style={SERIF}>
                {it.value}
              </span>
            </span>
            <span className="self-start pt-1 text-[11px] font-medium text-white/50 group-hover:text-white/80">
              {it.hint}
            </span>
          </button>
        );
      })}
    </div>
    <div className="h-[3px] bg-gradient-to-r from-[#8e1a28] via-[#f2c230] to-[#8e1a28]" />
  </section>
);

const FilterChips = ({ chips, active, onSelect }) => (
  <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
    {chips.map((c) => (
      <button
        key={c.key}
        type="button"
        onClick={() => onSelect(c.key)}
        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
          active === c.key ? "bg-white text-[#14234b] shadow-sm" : "text-slate-500 hover:text-[#14234b]"
        }`}
      >
        {c.label} <span className="ml-0.5 text-slate-400">{c.count}</span>
      </button>
    ))}
  </div>
);

const SelectBox = ({ value, onChange, options, allLabel }) => (
  <div className="relative">
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-4 pr-9 text-xs font-semibold text-[#14234b] focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30 sm:w-auto"
    >
      <option value="all">{allLabel}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
    <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
  </div>
);

const SearchBox = ({ value, onChange, placeholder }) => (
  <div className="relative">
    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30 sm:w-56"
    />
  </div>
);

const ExportButton = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-[#14234b] transition hover:bg-slate-50"
  >
    <Download size={15} /> Export
  </button>
);

const PrimaryButton = ({ children, onClick, icon: Icon, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="disabled:cursor-not-allowed disabled:opacity-50 inline-flex h-10 items-center gap-2 rounded-xl bg-[#8e1a28] px-5 text-xs font-bold text-white shadow-md shadow-[#8e1a28]/25 transition hover:bg-[#7a1522] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/50"
  >
    {Icon && <Icon size={15} />} {children}
  </button>
);

const DataTable = ({ columns, rows, sort, onSort, emptyText, minWidth = "min-w-[900px]" }) => (
  <div className="overflow-x-auto">
    <table className={`w-full ${minWidth} text-left`}>
      <thead>
        <tr className="bg-slate-50">
          {columns.map((c) => (
            <th
              key={c.key}
              className={`px-5 py-3.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 ${c.align === "right" ? "text-right" : ""}`}
            >
              {c.sortable === false ? (
                c.label
              ) : (
                <button type="button" onClick={() => onSort(c.key)} className="inline-flex items-center gap-1.5 hover:text-[#14234b]">
                  {c.label}
                  {sort.key === c.key ? (
                    <ChevronDown size={12} className={`text-[#8e1a28] transition ${sort.dir === "asc" ? "rotate-180" : ""}`} />
                  ) : (
                    <ArrowUpDown size={11} className="text-slate-300" />
                  )}
                </button>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length} className="px-5 py-14 text-center text-sm text-slate-400">
              {emptyText}
            </td>
          </tr>
        ) : (
          rows.map((r) => (
            <tr key={r.id} className="transition hover:bg-[#fbf7f0]">
              {columns.map((c) => (
                <td key={c.key} className={`px-5 py-4 text-sm text-slate-600 ${c.align === "right" ? "text-right" : ""}`}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

const Modal = ({ title, onClose, children, footer }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14234b]/50 p-4 backdrop-blur-sm" onClick={onClose}>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
      className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl"
    >
      <div className="h-1 rounded-t-2xl bg-gradient-to-r from-[#8e1a28] via-[#f2c230] to-[#8e1a28]" />
      <div className="flex items-center justify-between px-6 pt-5">
        <h3 className="text-xl font-bold text-[#14234b]" style={SERIF}>
          {title}
        </h3>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X size={18} />
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">{footer}</div>}
    </div>
  </div>
);

const GhostButton = ({ children, onClick }) => (
  <button type="button" onClick={onClick} className="h-10 rounded-xl border border-slate-200 px-5 text-xs font-bold text-[#14234b] hover:bg-slate-50">
    {children}
  </button>
);

const Field = ({ label, error, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-semibold text-[#14234b]">{label}</span>
    {children}
    {error && <span className="mt-1 block text-[11px] font-medium text-red-600">{error}</span>}
  </label>
);

const inputCls =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30";

const DetailRow = ({ label, children }) => (
  <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2.5 last:border-0">
    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</span>
    <span className="text-right text-sm font-medium text-[#14234b]">{children}</span>
  </div>
);

/* ------------------------------------------------------------------ */
/* Manage Backlog Papers                                               */
/* ------------------------------------------------------------------ */

/**
 * Add or edit a backlog exam. Course and semester list only those with backlog students, and the papers are exactly the
 * subjects those students still have to clear. exam: the exam being edited (its course and semester are fixed), or null.
 */
const PaperForm = ({ exam, courses, exams, subjectOf, reference, onSave, onClose }) => {
  const years = reference?.academicYears ?? [];
  const [form, setForm] = useState(() =>
    exam
      ? {
          name: exam.name,
          programId: String(exam.programId),
          semester: String(exam.semester),
          academicYearId: String(exam.academicYearId),
          formOpens: localDay(exam.formOpensAt),
          formCloses: localDay(exam.formClosesAt),
          papersStart: String(exam.examStartsAt || "").slice(0, 10),
          papersEnd: String(exam.examEndsAt || "").slice(0, 10),
          status: exam.status === "draft" ? "Draft" : exam.status === "closed" ? "Completed" : new Date(exam.formOpensAt) > new Date() ? "Scheduled" : "Active",
        }
      : {
          name: "", programId: "", semester: "", academicYearId: years.find((y) => y.status === "current")?._id || "",
          formOpens: "", formCloses: "", papersStart: "", papersEnd: "", status: "Draft",
        }
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const existing = useMemo(() => exam?.schedule ?? [], [exam]);
  const course = courses.find((c) => String(c._id) === form.programId);
  const semesters = exam ? [exam.semester] : (course?.semesters ?? []).map((s) => s.semester);
  const chooseCourse = (programId) => {
    const first = courses.find((c) => String(c._id) === programId)?.semesters[0]?.semester;
    setForm((f) => ({ ...f, programId, semester: first ? String(first) : "" }));
  };

  // The backlog papers of the chosen course and semester, then any other paper already on this exam's timetable.
  const papers = useMemo(() => {
    const found = course?.semesters.find((s) => String(s.semester) === form.semester)?.papers ?? [];
    const elsewhere = new Map(
      exams.filter((e) => e._id !== exam?._id)
        .flatMap((e) => e.schedule.filter((p) => paperStatus(e, String(p.date).slice(0, 10)) !== "Completed").map((p) => [String(p.subjectId), e.name]))
    );
    const listed = new Set(found.map((p) => String(p._id)));
    const others = existing.filter((p) => !listed.has(String(p.subjectId))).map((p) => ({ studentCount: 0, ...subjectOf(p.subjectId), _id: p.subjectId }));
    const scheduled = new Set(existing.map((p) => String(p.subjectId)));
    return [...found, ...others].map((p) => {
      const id = String(p._id);
      return { ...p, id, scheduled: scheduled.has(id), takenBy: scheduled.has(id) ? "" : elsewhere.get(id) || "" };
    });
  }, [course, form.semester, exams, exam, existing, subjectOf]);

  // A new exam starts with its compulsory (major) papers ticked; an existing one with the papers on its timetable.
  const [ticked, setTicked] = useState(() => new Set());
  useEffect(() => {
    setTicked(new Set(papers.filter((p) => (exam ? p.scheduled : p.compulsory && !p.takenBy)).map((p) => p.id)));
    // Only when another list of papers is shown: a background refresh must not undo the ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.programId, form.semester, exam]);
  const isLocked = (p) => Boolean(p.takenBy) || (!exam && p.compulsory);
  const toggle = (id) =>
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    if (!form.name.trim() || !form.programId || !form.semester || !form.academicYearId || !form.formOpens || !form.formCloses || !form.papersStart || !form.papersEnd) {
      return setError("Please complete all required fields.");
    }
    if (form.formCloses < form.formOpens) return setError("The exam form cannot close before it opens.");
    if (form.papersEnd < form.papersStart) return setError("Papers cannot end before they start.");
    if (!ticked.size) return setError("Choose at least one backlog paper.");

    // Papers already on the timetable keep their day, time and room; new ones go on the free days from Papers start.
    const kept = existing.filter((p) => ticked.has(String(p.subjectId))).map(toSchedule);
    const added = papers.filter((p) => ticked.has(p.id) && !p.scheduled).map((p) => p.id);
    const removed = papers.filter((p) => p.scheduled && !ticked.has(p.id));
    let placed;
    try {
      placed = placePapers(added, { from: form.papersStart, to: form.papersEnd, takenDays: kept.map((p) => p.date) });
    } catch (err) {
      return setError(err.message);
    }
    if (removed.length && !window.confirm(`Remove from the backlog timetable: ${removed.map((p) => `${p.code} · ${p.name}`).join(", ")}?`)) return undefined;

    setError("");
    setSaving(true);
    try {
      await onSave({ ...form, name: form.name.trim(), schedule: [...kept, ...placed], added: added.length });
    } catch (err) {
      setError(describe(err)); // the form stays open so nothing typed is lost
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const dateField = (label, key, min) => (
    <Field label={label}>
      <input type="date" className={inputCls} min={min || undefined} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </Field>
  );

  return (
    <Modal
      title={exam ? "Edit Backlog Papers" : "Add Backlog Papers"}
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit} disabled={saving}>{saving ? "Saving..." : exam ? "Save changes" : "Add papers"}</PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Examination name *">
            <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Backlog Examination 2026-27" />
          </Field>
        </div>
        <Field label="Course *">
          <select className={inputCls} value={form.programId} disabled={Boolean(exam)} onChange={(e) => chooseCourse(e.target.value)}>
            <option value="">Select a course...</option>
            {exam && !course && <option value={form.programId}>{reference?.programs?.find((p) => p._id === form.programId)?.name || "This course"}</option>}
            {courses.map((c) => (
              <option key={c._id} value={c._id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Semester *">
          <select className={inputCls} value={form.semester} disabled={Boolean(exam) || !form.programId} onChange={(e) => set("semester", e.target.value)}>
            {!semesters.length && <option value="">Choose a course first</option>}
            {semesters.map((s) => (
              <option key={s} value={s}>Semester {ROMAN[s]}</option>
            ))}
          </select>
        </Field>

        {!exam && !courses.length && (
          <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-800 sm:col-span-2">
            No student has a paper to clear. A paper appears here once a result with a failed paper is published.
          </p>
        )}

        {form.programId && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 block text-xs font-semibold text-[#14234b]">Backlog papers *</legend>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1">
              {papers.map((p) => (
                <label key={p.id} className={`flex items-center gap-3 px-3 py-2 text-sm text-slate-700 ${isLocked(p) ? "" : "cursor-pointer"} ${p.takenBy ? "opacity-60" : ""}`}>
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#8e1a28]" checked={ticked.has(p.id)} disabled={isLocked(p)} onChange={() => toggle(p.id)} />
                  <span className="flex-1">
                    {p.code} · {p.name}
                    {p.takenBy && <span className="block text-[11px] text-slate-400">Already on the timetable of {p.takenBy}</span>}
                  </span>
                  {p.compulsory && <span className="rounded-md bg-[#8e1a28]/10 px-2 py-0.5 text-[11px] font-semibold text-[#8e1a28]">Major · Compulsory</span>}
                  <span className="whitespace-nowrap text-xs text-slate-400">{p.studentCount} student{p.studentCount === 1 ? "" : "s"}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <Field label="Academic term *">
          <select className={inputCls} value={form.academicYearId} onChange={(e) => set("academicYearId", e.target.value)}>
            <option value="">Select an academic year...</option>
            {years.map((y) => (
              <option key={y._id} value={y._id}>{y.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select className={inputCls} value={form.status} onChange={(e) => set("status", e.target.value)}>
            {STATUS_OPTIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        {dateField("Exam form opens *", "formOpens")}
        {dateField("Exam form closes *", "formCloses", form.formOpens)}
        {dateField("Papers start *", "papersStart")}
        {dateField("Papers end *", "papersEnd", form.papersStart)}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-600">{error}</p>}
      <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
        The ticked papers go to the Backlog Timetable (Exam Timetables page), one per day from Papers start (10:00–13:00, no
        Sundays); change dates, times and rooms there. Only students with a backlog in these papers can fill the exam form,
        while the status is Active and today is between the form dates.
      </p>
    </Modal>
  );
};

const PapersTab = ({ papers, data, loading, problem, reload, notify }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [exam, setExam] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "examDate", dir: "desc" });
  const [form, setForm] = useState(null); // { exam } while the add / edit dialog is open (exam: null to add)
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const examNames = [...new Set(papers.map((p) => p.examination))];

  const count = (s) => papers.filter((p) => p.status === s).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = papers.filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (exam === "all" || p.examination === exam) &&
        (!q || [p.code, p.subject, p.course, p.examination].some((v) => v.toLowerCase().includes(q)))
    );
    return sortRows(filtered, sort);
  }, [papers, statusFilter, exam, query, sort]);

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  // Create or update the backlog exam. A failure is thrown to the dialog, which shows it.
  const saveExam = async (values) => {
    const body = {
      name: values.name,
      academicYearId: values.academicYearId,
      formOpensAt: dayStart(values.formOpens),
      formClosesAt: dayEnd(values.formCloses),
      examStartsAt: values.papersStart,
      examEndsAt: values.papersEnd,
      schedule: values.schedule,
    };
    const status = toServerStatus(values.status);
    const count = `${values.added} paper${values.added === 1 ? "" : "s"}`;
    let message = values.added ? `${count} added to the Backlog Timetable.` : "Backlog papers updated.";

    if (form.exam) {
      await updateExam(form.exam._id, { ...body, status });
    } else {
      const created = await createExam({ ...body, programId: values.programId, semester: Number(values.semester), isBacklog: true });
      if (status !== "draft") {
        try {
          await updateExam(created._id, { status }); // a new exam starts as a draft
        } catch (err) {
          message = `${count} added, but the exam is still a draft: ${describe(err)}`;
        }
      }
    }
    setForm(null);
    notify(message);
    reload();
  };

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await updateExam(deleting.exam._id, { schedule: deleting.exam.schedule.filter((p) => String(p.subjectId) !== deleting.subjectId).map(toSchedule) });
      notify("Backlog paper removed from the timetable.");
      reload();
    } catch (err) {
      notify(describe(err));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const exportCSV = () =>
    downloadCSV(
      "backlog-papers.csv",
      ["Code", "Subject", "Course", "Semester", "Examination", "Exam Date", "Max Marks", "Students", "Status"],
      rows.map((p) => [p.code, p.subject, p.course, p.semester, p.examination, p.examDate, p.maxMarks, p.students, p.status])
    );

  const stats = [
    { key: "all", label: "Total Papers", value: papers.length, icon: FileText, hint: "Show all" },
    { key: "Open", label: "Open", value: count("Open"), icon: ClipboardList, hint: "Filter open" },
    { key: "Scheduled", label: "Scheduled", value: count("Scheduled"), icon: CalendarClock, hint: "Filter scheduled" },
    { key: "Completed", label: "Completed", value: count("Completed"), icon: CheckCircle2, hint: "Filter completed" },
    { key: "Draft", label: "Draft", value: count("Draft"), icon: FilePen, hint: "Filter draft" },
  ];
  const chips = [{ key: "all", label: "All", count: papers.length }, ...PAPER_STATUSES.map((s) => ({ key: s, label: s, count: count(s) }))];

  const columns = [
    {
      key: "code",
      label: "Paper Code",
      render: (p) => (
        <div className="flex items-center gap-3">
          <RowIcon icon={FileText} />
          <span className="font-bold text-[#14234b]">{p.code}</span>
        </div>
      ),
    },
    {
      key: "subject",
      label: "Subject",
      render: (p) => (
        <div>
          <div className="font-medium text-slate-700">{p.subject}</div>
          <div className="text-[11px] text-slate-400">{p.course}</div>
        </div>
      ),
    },
    { key: "semester", label: "Semester", render: (p) => `Sem ${p.semester}` },
    { key: "examination", label: "Examination", render: (p) => p.examination },
    { key: "examDate", label: "Exam Date", render: (p) => formatDate(p.examDate) },
    { key: "maxMarks", label: "Max Marks", render: (p) => p.maxMarks },
    { key: "students", label: "Students", render: (p) => p.students },
    {
      key: "status",
      label: "Status",
      render: (p) => <StatusPill status={p.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      align: "right",
      render: (p) => (
        <div className="flex justify-end gap-1">
          <IconButton title="View" icon={Eye} onClick={() => setViewing(p)} />
          <IconButton title="Edit" icon={Pencil} onClick={() => setForm({ exam: p.exam })} />
          <IconButton title="Delete" icon={Trash2} danger onClick={() => setDeleting(p)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <StatsPanel items={stats} active={statusFilter} onSelect={setStatusFilter} />

      <section className="mt-6 overflow-hidden rounded-2xl bg-white shadow-md">
        <div className="h-1 bg-gradient-to-r from-[#8e1a28] via-[#f2c230] to-[#8e1a28]" />
        <div className="flex flex-col gap-3 p-5 xl:flex-row xl:items-center xl:justify-between">
          <FilterChips chips={chips} active={statusFilter} onSelect={setStatusFilter} />
          <div className="flex flex-wrap items-center gap-2">
            <SelectBox value={exam} onChange={setExam} options={examNames} allLabel="All Examinations" />
            <SearchBox value={query} onChange={setQuery} placeholder="Search paper or subject" />
            <ExportButton onClick={exportCSV} />
            <PrimaryButton icon={Plus} disabled={loading || Boolean(problem)} onClick={() => setForm({ exam: null })}>
              Add Paper
            </PrimaryButton>
          </div>
        </div>
        <DataTable columns={columns} rows={rows} sort={sort} onSort={onSort} emptyText={problem || (loading ? "Loading backlog papers..." : papers.length ? "No backlog papers match your filters." : "No backlog papers yet. Use Add Paper to schedule them.")} />
      </section>

      {form && <PaperForm {...data} exam={form.exam} onSave={saveExam} onClose={() => setForm(null)} />}

      {viewing && (
        <Modal title="Backlog Paper Details" onClose={() => setViewing(null)} footer={<GhostButton onClick={() => setViewing(null)}>Close</GhostButton>}>
          <DetailRow label="Paper code">{viewing.code}</DetailRow>
          <DetailRow label="Subject">{viewing.subject}</DetailRow>
          <DetailRow label="Course">{viewing.course}</DetailRow>
          <DetailRow label="Semester">Sem {viewing.semester}</DetailRow>
          <DetailRow label="Examination">{viewing.examination}</DetailRow>
          <DetailRow label="Exam date">{formatDate(viewing.examDate)}</DetailRow>
          <DetailRow label="Time">{viewing.time}</DetailRow>
          <DetailRow label="Room">{viewing.room || "Not set"}</DetailRow>
          <DetailRow label="Max marks">{viewing.maxMarks}</DetailRow>
          <DetailRow label="Students to clear it">{viewing.students}</DetailRow>
          <DetailRow label="Status">
            <StatusPill status={viewing.status} />
          </DetailRow>
        </Modal>
      )}

      {deleting && (
        <Modal
          title="Delete backlog paper?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <GhostButton onClick={() => setDeleting(null)}>Cancel</GhostButton>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={busy}
                className="h-10 rounded-xl bg-red-600 px-5 text-xs font-bold text-white hover:bg-red-700"
              >
                Delete paper
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-[#14234b]">
              {deleting.code} · {deleting.subject}
            </span>{" "}
            will be removed from the timetable of {deleting.examination}. You can add it again later.
          </p>
        </Modal>
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Backlog Students                                                    */
/* ------------------------------------------------------------------ */

const StudentsTab = ({ students, loading, problem }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [semester, setSemester] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "name", dir: "asc" });
  const [viewing, setViewing] = useState(null);
  const semesters = [...new Set(students.map((s) => s.semester))].sort((a, b) => ROMAN.indexOf(a) - ROMAN.indexOf(b));

  const count = (s) => students.filter((x) => x.status === s).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = students.filter(
      (s) =>
        (statusFilter === "all" || s.status === statusFilter) &&
        (semester === "all" || s.semester === semester) &&
        (!q || [s.name, s.roll, s.course, ...s.subjects].some((v) => v.toLowerCase().includes(q)))
    );
    return sortRows(filtered, sort);
  }, [students, statusFilter, semester, query, sort]);

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  const exportCSV = () =>
    downloadCSV(
      "backlog-students.csv",
      ["Student", "Roll No", "Course", "Semester", "Backlog Subjects", "Status"],
      rows.map((s) => [s.name, s.roll, s.course, s.semester, s.subjects.join("; "), s.status])
    );

  const stats = [
    { key: "all", label: "Total Students", value: students.length, icon: Users, hint: "Show all" },
    { key: "Pending", label: "Pending", value: count("Pending"), icon: Clock, hint: "Filter pending" },
    { key: "Registered", label: "Registered", value: count("Registered"), icon: ClipboardList, hint: "Filter registered" },
    { key: "Cleared", label: "Cleared", value: count("Cleared"), icon: CheckCircle2, hint: "Filter cleared" },
    { key: "Not Eligible", label: "Not Eligible", value: count("Not Eligible"), icon: Ban, hint: "Filter not eligible" },
  ];
  const chips = [{ key: "all", label: "All", count: students.length }, ...STUDENT_STATUSES.map((s) => ({ key: s, label: s, count: count(s) }))];

  const columns = [
    {
      key: "name",
      label: "Student",
      render: (s) => (
        <div className="flex items-center gap-3">
          <RowIcon icon={GraduationCap} />
          <div>
            <div className="font-bold text-[#14234b]">{s.name}</div>
            <div className="text-[11px] text-slate-400">
              {s.roll} · {s.course}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "subjects",
      label: "Backlog Subjects",
      render: (s) => (
        <div className="flex flex-wrap gap-1.5">
          {s.subjects.slice(0, 2).map((sub) => (
            <span key={sub} className="rounded-md bg-[#14234b]/[0.06] px-2 py-1 text-xs font-medium text-[#14234b]">
              {sub}
            </span>
          ))}
          {s.subjects.length > 2 && (
            <span className="rounded-md bg-[#8e1a28]/10 px-2 py-1 text-xs font-semibold text-[#8e1a28]">+{s.subjects.length - 2} more</span>
          )}
        </div>
      ),
    },
    { key: "semester", label: "Semester", render: (s) => `Sem ${s.semester}` },
    { key: "count", label: "Backlogs", render: (s) => s.subjects.length },
    {
      key: "status",
      label: "Status",
      render: (s) => <StatusPill status={s.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      align: "right",
      render: (s) => (
        <div className="flex justify-end gap-1">
          <IconButton title="View" icon={Eye} onClick={() => setViewing(s)} />
        </div>
      ),
    },
  ];

  // "Backlogs" column sorts on the number of subjects
  const sortAdapter = (key) => onSort(key === "count" ? "subjects" : key);
  const sortView = { key: sort.key === "subjects" ? "count" : sort.key, dir: sort.dir };

  return (
    <>
      <StatsPanel items={stats} active={statusFilter} onSelect={setStatusFilter} />

      <section className="mt-6 overflow-hidden rounded-2xl bg-white shadow-md">
        <div className="h-1 bg-gradient-to-r from-[#8e1a28] via-[#f2c230] to-[#8e1a28]" />
        <div className="flex flex-col gap-3 p-5 xl:flex-row xl:items-center xl:justify-between">
          <FilterChips chips={chips} active={statusFilter} onSelect={setStatusFilter} />
          <div className="flex flex-wrap items-center gap-2">
            <SelectBox value={semester} onChange={setSemester} options={semesters} allLabel="All Semesters" />
            <SearchBox value={query} onChange={setQuery} placeholder="Search student or subject" />
            <ExportButton onClick={exportCSV} />
          </div>
        </div>
        <DataTable columns={columns} rows={rows} sort={sortView} onSort={sortAdapter} emptyText={problem || (loading ? "Loading backlog students..." : students.length ? "No backlog students match your filters." : "No student has failed a paper in a published result.")} minWidth="min-w-[860px]" />
      </section>

      {viewing && (
        <Modal title="Backlog Student Details" onClose={() => setViewing(null)} footer={<GhostButton onClick={() => setViewing(null)}>Close</GhostButton>}>
          <DetailRow label="Student">{viewing.name}</DetailRow>
          <DetailRow label="Roll number">{viewing.roll}</DetailRow>
          <DetailRow label="Course">{viewing.course}</DetailRow>
          <DetailRow label="Semester">Sem {viewing.semester}</DetailRow>
          <DetailRow label="Backlog subjects">
            <span className="flex flex-col items-end gap-1">
              {viewing.papers.map((p) => (
                <span key={p._id}>
                  {p.code} · {p.name} (Sem {ROMAN[p.semester]})
                  <span className="text-slate-400">{p.cleared ? " – cleared" : p.registered ? " – registered" : ""}</span>
                </span>
              ))}
            </span>
          </DetailRow>
          <DetailRow label="Status">
            <StatusPill status={viewing.status} />
          </DetailRow>
        </Modal>
      )}

    </>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const TABS = [
  { key: "papers", label: "Manage Backlog Papers", icon: FileText },
  { key: "students", label: "Backlog Students", icon: Users },
];

export default function BacklogManagement() {
  const [tab, setTab] = useState("papers");
  const { data: loaded, loading, error, refresh } = useApiData(
    () => Promise.all([fetchExams({ isBacklog: true }), fetchBacklog(), fetchExamReference()]),
    "backlog-management"
  );
  const problem = error ? `Could not load the backlog: ${error.message}` : "";

  const { papers, students, data } = useMemo(() => {
    const [exams, backlog, reference] = loaded ?? [[], { courses: [], students: [] }, null];
    const subjects = new Map((reference?.subjects ?? []).map((s) => [String(s._id), s]));
    const programs = new Map((reference?.programs ?? []).map((p) => [String(p._id), p.name]));
    const waiting = new Map(backlog.courses.flatMap((c) => c.semesters.flatMap((s) => s.papers.map((p) => [String(p._id), p.studentCount]))));
    const subjectOf = (id) => subjects.get(String(id)) || { code: "—", name: "Subject not found" };
    return {
      data: { exams, courses: backlog.courses, reference, subjectOf },
      papers: exams.flatMap((exam) =>
        (exam.schedule ?? []).map((item) => {
          const subject = subjectOf(item.subjectId);
          const examDate = String(item.date).slice(0, 10);
          return {
            id: `${exam._id}:${item.subjectId}`, exam, subjectId: String(item.subjectId), code: subject.code, subject: subject.name,
            course: programs.get(String(exam.programId)) || "—", semester: ROMAN[exam.semester], examination: exam.name,
            examDate, time: `${item.startTime} – ${item.endTime}`, room: item.room,
            maxMarks: (subject.maxInternal ?? 0) + (subject.maxExternal ?? 0), students: waiting.get(String(item.subjectId)) ?? 0,
            status: paperStatus(exam, examDate),
          };
        })
      ),
      // The papers still to clear; a student who cleared everything shows what they had failed.
      students: backlog.students.map((s) => {
        const open = s.papers.filter((p) => !p.cleared);
        return {
          id: s._id, name: s.name, roll: s.rollNumber || s.enrollmentNumber || "—", course: s.programName, semester: ROMAN[s.semester],
          papers: s.papers, subjects: (open.length ? open : s.papers).map((p) => p.name), status: STUDENT_STATUS_LABEL[s.status],
        };
      }),
    };
  }, [loaded]);
  const [toast, setToast] = useState("");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  return (
    <div className="min-h-full bg-gradient-to-br from-[#f6e4e5] via-[#fbf3ee] to-[#fbf7f0]">
      {/* Page heading */}
     {/* Page heading */}


      <div className="mx-3 mb-8 rounded-3xl bg-[#fbf7f0] px-4 py-6 sm:mx-6 sm:px-8">
        {/* Intro row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#8e1a28]">Examination Cell · Read to Lead</p>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
              Manage backlog papers, and track students with pending backlogs and their clearance status.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 self-start rounded-full border border-[#f2c230]/60 bg-white px-4 py-2 text-xs font-bold text-[#14234b] shadow-sm">
            <GraduationCap size={15} className="text-[#8e1a28]" /> Examination Administration
          </span>
        </div>

        {/* Tabs */}
        <div role="tablist" className="mt-5 mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-white p-1 shadow-sm">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/40 ${
                  active ? "bg-[#8e1a28] text-white shadow-md shadow-[#8e1a28]/30" : "text-slate-500 hover:text-[#14234b]"
                }`}
              >
                <Icon size={15} /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === "papers" ? (
          <PapersTab papers={papers} data={data} loading={loading} problem={problem} reload={refresh} notify={notify} />
        ) : (
          <StudentsTab students={students} loading={loading} problem={problem} />
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-6 right-6 z-[60] rounded-xl bg-[#14234b] px-5 py-3 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}