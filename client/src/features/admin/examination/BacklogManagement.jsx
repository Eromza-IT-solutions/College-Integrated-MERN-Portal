// client/src/features/admin/examination/BacklogManagement.jsx
//
// Backlog Management — Examination Admin module.
// Frontend-only: sample data + local state. No API calls.
//
// Theme (same as the Revaluation page):
//   navy   #14234b   maroon #8e1a28   gold #f2c230   cream #fbf7f0
//
// NOTE: Render this page inside your existing Examination Admin layout
// (the sidebar + topbar with the bell and "Exam Admin" chip come from that layout).
// This file only renders the page content, so no existing dashboard file is touched.

import { useMemo, useState } from "react";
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
  ClipboardList,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Constants & sample data                                             */
/* ------------------------------------------------------------------ */

const SERIF = { fontFamily: "'Playfair Display', 'Libre Baskerville', Georgia, serif" };

const SEMESTERS = ["I", "II", "III", "IV", "V", "VI"];
const EXAMINATIONS = ["Backlog Exam – Dec 2026", "Backlog Exam – Jun 2026", "Supplementary – Nov 2026"];

const PAPER_STATUSES = ["Open", "Scheduled", "Completed", "Cancelled"];
const STUDENT_STATUSES = ["Pending", "Registered", "Cleared", "Not Eligible"];

const INITIAL_PAPERS = [
  { id: "BP-001", code: "BCOM-301", subject: "Cost Accounting", semester: "III", examination: "Backlog Exam – Dec 2026", examDate: "2026-12-28", maxMarks: 100, fee: 300, status: "Open" },
  { id: "BP-002", code: "BCA-302", subject: "Java Programming", semester: "III", examination: "Backlog Exam – Dec 2026", examDate: "2026-12-30", maxMarks: 100, fee: 300, status: "Scheduled" },
  { id: "BP-003", code: "BCOM-402", subject: "Business Taxation", semester: "IV", examination: "Backlog Exam – Dec 2026", examDate: "2027-01-02", maxMarks: 100, fee: 300, status: "Scheduled" },
  { id: "BP-004", code: "BCA-201", subject: "Data Structures", semester: "II", examination: "Backlog Exam – Jun 2026", examDate: "2026-06-18", maxMarks: 100, fee: 250, status: "Completed" },
  { id: "BP-005", code: "BCOM-101", subject: "Financial Accounting", semester: "I", examination: "Supplementary – Nov 2026", examDate: "2026-11-12", maxMarks: 100, fee: 250, status: "Cancelled" },
  { id: "BP-006", code: "BCA-503", subject: "Operating Systems", semester: "V", examination: "Backlog Exam – Dec 2026", examDate: "2027-01-05", maxMarks: 100, fee: 350, status: "Open" },
];

const INITIAL_STUDENTS = [
  { id: "BS-001", name: "Demo Student 01", roll: "DEMO-001", course: "B.Com", semester: "V", subjects: ["Cost Accounting", "Business Taxation"], status: "Pending" },
  { id: "BS-002", name: "Demo Student 02", roll: "DEMO-002", course: "BCA", semester: "III", subjects: ["Java Programming"], status: "Registered" },
  { id: "BS-003", name: "Demo Student 03", roll: "DEMO-003", course: "B.Com", semester: "IV", subjects: ["Business Taxation", "Financial Accounting", "Cost Accounting"], status: "Pending" },
  { id: "BS-004", name: "Demo Student 04", roll: "DEMO-004", course: "BCA", semester: "II", subjects: ["Data Structures"], status: "Cleared" },
  { id: "BS-005", name: "Demo Student 05", roll: "DEMO-005", course: "BCA", semester: "V", subjects: ["Operating Systems"], status: "Registered" },
  { id: "BS-006", name: "Demo Student 06", roll: "DEMO-006", course: "B.Com", semester: "I", subjects: ["Financial Accounting"], status: "Not Eligible" },
  { id: "BS-007", name: "Demo Student 07", roll: "DEMO-007", course: "BCA", semester: "III", subjects: ["Java Programming", "Data Structures"], status: "Pending" },
];

const STATUS_STYLE = {
  Open: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Registered: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Scheduled: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Pending: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Completed: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Cleared: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Cancelled: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" },
  "Not Eligible": { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const formatDate = (iso) =>
  iso
    ? new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const todayLabel = () => {
  const d = new Date();
  const weekday = d.toLocaleDateString("en-GB", { weekday: "long" });
  const rest = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return `${weekday}, ${rest}`;
};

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

const DemoBadge = () => (
  <span className="rounded-md bg-[#fdeec0] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#9a6b00]">DEMO</span>
);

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
    className={`rounded-lg p-1.5 text-slate-500 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/40 ${
      danger ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-[#14234b]/10 hover:text-[#14234b]"
    }`}
  >
    <Icon size={17} />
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

const PrimaryButton = ({ children, onClick, icon: Icon }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#8e1a28] px-5 text-xs font-bold text-white shadow-md shadow-[#8e1a28]/25 transition hover:bg-[#7a1522] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/50"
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

const EMPTY_PAPER = { code: "", subject: "", semester: "I", examination: EXAMINATIONS[0], examDate: "", maxMarks: 100, fee: 300, status: "Open" };

const PaperForm = ({ initial, onSave, onClose }) => {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const e = {};
    if (!form.code.trim()) e.code = "Enter the paper code.";
    if (!form.subject.trim()) e.subject = "Enter the subject name.";
    if (!form.examDate) e.examDate = "Choose the exam date.";
    if (!(Number(form.maxMarks) > 0)) e.maxMarks = "Marks must be above 0.";
    if (Number(form.fee) < 0 || form.fee === "") e.fee = "Enter the fee.";
    setErrors(e);
    if (Object.keys(e).length === 0) onSave({ ...form, maxMarks: Number(form.maxMarks), fee: Number(form.fee) });
  };

  return (
    <Modal
      title={initial.id ? "Edit Backlog Paper" : "Add Backlog Paper"}
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit}>{initial.id ? "Save changes" : "Add paper"}</PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Paper code" error={errors.code}>
          <input className={inputCls} value={form.code} onChange={(e) => set("code", e.target.value)} placeholder="BCOM-301" />
        </Field>
        <Field label="Semester">
          <select className={inputCls} value={form.semester} onChange={(e) => set("semester", e.target.value)}>
            {SEMESTERS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Subject" error={errors.subject}>
            <input className={inputCls} value={form.subject} onChange={(e) => set("subject", e.target.value)} placeholder="Cost Accounting" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Examination">
            <select className={inputCls} value={form.examination} onChange={(e) => set("examination", e.target.value)}>
              {EXAMINATIONS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Exam date" error={errors.examDate}>
          <input type="date" className={inputCls} value={form.examDate} onChange={(e) => set("examDate", e.target.value)} />
        </Field>
        <Field label="Status">
          <select className={inputCls} value={form.status} onChange={(e) => set("status", e.target.value)}>
            {PAPER_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Maximum marks" error={errors.maxMarks}>
          <input type="number" min="1" className={inputCls} value={form.maxMarks} onChange={(e) => set("maxMarks", e.target.value)} />
        </Field>
        <Field label="Fee (₹)" error={errors.fee}>
          <input type="number" min="0" className={inputCls} value={form.fee} onChange={(e) => set("fee", e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
};

const PapersTab = ({ papers, setPapers, notify }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [exam, setExam] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "examDate", dir: "desc" });
  const [form, setForm] = useState(null); // paper object for add/edit
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const count = (s) => papers.filter((p) => p.status === s).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = papers.filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (exam === "all" || p.examination === exam) &&
        (!q || [p.id, p.code, p.subject, p.examination].some((v) => v.toLowerCase().includes(q)))
    );
    return sortRows(filtered, sort);
  }, [papers, statusFilter, exam, query, sort]);

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  const savePaper = (data) => {
    if (data.id) {
      setPapers((ps) => ps.map((p) => (p.id === data.id ? data : p)));
      notify("Backlog paper updated.");
    } else {
      const next = Math.max(0, ...papers.map((p) => parseInt(p.id.split("-")[1], 10))) + 1;
      setPapers((ps) => [{ ...data, id: `BP-${String(next).padStart(3, "0")}` }, ...ps]);
      notify("Backlog paper added.");
    }
    setForm(null);
  };

  const confirmDelete = () => {
    setPapers((ps) => ps.filter((p) => p.id !== deleting.id));
    notify("Backlog paper deleted.");
    setDeleting(null);
  };

  const exportCSV = () =>
    downloadCSV(
      "backlog-papers.csv",
      ["Paper ID", "Code", "Subject", "Semester", "Examination", "Exam Date", "Max Marks", "Fee", "Status"],
      rows.map((p) => [p.id, p.code, p.subject, p.semester, p.examination, p.examDate, p.maxMarks, p.fee, p.status])
    );

  const stats = [
    { key: "all", label: "Total Papers", value: papers.length, icon: FileText, hint: "Show all" },
    { key: "Open", label: "Open", value: count("Open"), icon: ClipboardList, hint: "Filter open" },
    { key: "Scheduled", label: "Scheduled", value: count("Scheduled"), icon: CalendarClock, hint: "Filter scheduled" },
    { key: "Completed", label: "Completed", value: count("Completed"), icon: CheckCircle2, hint: "Filter completed" },
    { key: "Cancelled", label: "Cancelled", value: count("Cancelled"), icon: Ban, hint: "Filter cancelled" },
  ];
  const chips = [{ key: "all", label: "All", count: papers.length }, ...PAPER_STATUSES.map((s) => ({ key: s, label: s, count: count(s) }))];

  const columns = [
    {
      key: "id",
      label: "Paper ID",
      render: (p) => (
        <div className="flex items-center gap-3">
          <RowIcon icon={FileText} />
          <span className="font-bold text-[#14234b]">{p.id}</span>
        </div>
      ),
    },
    {
      key: "subject",
      label: "Subject",
      render: (p) => (
        <div>
          <div className="font-medium text-slate-700">{p.subject}</div>
          <div className="text-[11px] text-slate-400">{p.code}</div>
        </div>
      ),
    },
    { key: "semester", label: "Semester", render: (p) => `Sem ${p.semester}` },
    { key: "examination", label: "Examination", render: (p) => p.examination },
    { key: "examDate", label: "Exam Date", render: (p) => formatDate(p.examDate) },
    { key: "maxMarks", label: "Max Marks", render: (p) => p.maxMarks },
    { key: "fee", label: "Fee (₹)", render: (p) => p.fee },
    {
      key: "status",
      label: "Status",
      render: (p) => (
        <div className="flex items-center gap-2">
          <StatusPill status={p.status} />
          <DemoBadge />
        </div>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      align: "right",
      render: (p) => (
        <div className="flex justify-end gap-1">
          <IconButton title="View" icon={Eye} onClick={() => setViewing(p)} />
          <IconButton title="Edit" icon={Pencil} onClick={() => setForm(p)} />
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
            <SelectBox value={exam} onChange={setExam} options={EXAMINATIONS} allLabel="All Examinations" />
            <SearchBox value={query} onChange={setQuery} placeholder="Search paper or subject" />
            <ExportButton onClick={exportCSV} />
            <PrimaryButton icon={Plus} onClick={() => setForm(EMPTY_PAPER)}>
              Add Paper
            </PrimaryButton>
          </div>
        </div>
        <DataTable columns={columns} rows={rows} sort={sort} onSort={onSort} emptyText="No backlog papers match your filters." />
      </section>

      {form && <PaperForm initial={form} onSave={savePaper} onClose={() => setForm(null)} />}

      {viewing && (
        <Modal title="Backlog Paper Details" onClose={() => setViewing(null)} footer={<GhostButton onClick={() => setViewing(null)}>Close</GhostButton>}>
          <DetailRow label="Paper ID">{viewing.id}</DetailRow>
          <DetailRow label="Paper code">{viewing.code}</DetailRow>
          <DetailRow label="Subject">{viewing.subject}</DetailRow>
          <DetailRow label="Semester">Sem {viewing.semester}</DetailRow>
          <DetailRow label="Examination">{viewing.examination}</DetailRow>
          <DetailRow label="Exam date">{formatDate(viewing.examDate)}</DetailRow>
          <DetailRow label="Max marks">{viewing.maxMarks}</DetailRow>
          <DetailRow label="Fee">₹{viewing.fee}</DetailRow>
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
                className="h-10 rounded-xl bg-red-600 px-5 text-xs font-bold text-white hover:bg-red-700"
              >
                Delete paper
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-[#14234b]">
              {deleting.id} · {deleting.subject}
            </span>{" "}
            will be removed from the list. This can't be undone.
          </p>
        </Modal>
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Backlog Students                                                    */
/* ------------------------------------------------------------------ */

const StudentsTab = ({ students, setStudents, notify }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [semester, setSemester] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "name", dir: "asc" });
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null);
  const [newStatus, setNewStatus] = useState("Pending");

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

  const openEdit = (s) => {
    setEditing(s);
    setNewStatus(s.status);
  };

  const saveStatus = () => {
    setStudents((list) => list.map((s) => (s.id === editing.id ? { ...s, status: newStatus } : s)));
    notify("Student status updated.");
    setEditing(null);
  };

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
      render: (s) => (
        <div className="flex items-center gap-2">
          <StatusPill status={s.status} />
          <DemoBadge />
        </div>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      align: "right",
      render: (s) => (
        <div className="flex justify-end gap-1">
          <IconButton title="View" icon={Eye} onClick={() => setViewing(s)} />
          <IconButton title="Update status" icon={Pencil} onClick={() => openEdit(s)} />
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
            <SelectBox value={semester} onChange={setSemester} options={SEMESTERS} allLabel="All Semesters" />
            <SearchBox value={query} onChange={setQuery} placeholder="Search student or subject" />
            <ExportButton onClick={exportCSV} />
          </div>
        </div>
        <DataTable columns={columns} rows={rows} sort={sortView} onSort={sortAdapter} emptyText="No backlog students match your filters." minWidth="min-w-[860px]" />
      </section>

      {viewing && (
        <Modal title="Backlog Student Details" onClose={() => setViewing(null)} footer={<GhostButton onClick={() => setViewing(null)}>Close</GhostButton>}>
          <DetailRow label="Student">{viewing.name}</DetailRow>
          <DetailRow label="Roll number">{viewing.roll}</DetailRow>
          <DetailRow label="Course">{viewing.course}</DetailRow>
          <DetailRow label="Semester">Sem {viewing.semester}</DetailRow>
          <DetailRow label="Backlog subjects">
            <span className="flex flex-col items-end gap-1">
              {viewing.subjects.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </span>
          </DetailRow>
          <DetailRow label="Status">
            <StatusPill status={viewing.status} />
          </DetailRow>
        </Modal>
      )}

      {editing && (
        <Modal
          title="Update Status"
          onClose={() => setEditing(null)}
          footer={
            <>
              <GhostButton onClick={() => setEditing(null)}>Cancel</GhostButton>
              <PrimaryButton onClick={saveStatus}>Save changes</PrimaryButton>
            </>
          }
        >
          <p className="mb-4 text-sm text-slate-600">
            <span className="font-semibold text-[#14234b]">{editing.name}</span> · {editing.roll}
          </p>
          <Field label="Backlog status">
            <select className={inputCls} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {STUDENT_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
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
  const [papers, setPapers] = useState(INITIAL_PAPERS);
  const [students, setStudents] = useState(INITIAL_STUDENTS);
  const [toast, setToast] = useState("");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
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
              Manage backlog papers, track students with pending backlogs and update their clearance status.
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
          <PapersTab papers={papers} setPapers={setPapers} notify={notify} />
        ) : (
          <StudentsTab students={students} setStudents={setStudents} notify={notify} />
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