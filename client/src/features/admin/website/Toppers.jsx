// UniversityToppers.jsx — College Website Administration module
//
// Styled to match the Notices & Announcements page: gradient hero banner,
// white stat cards, search + filter bar and a list of white cards with
// tinted action buttons.
// Frontend-only: sample data + local state. No API calls.
//
// Render this inside the existing Website Admin layout (sidebar + topbar come from it).

import { useMemo, useState } from "react";
import {
  Plus,
  Search,
  Filter,
  ChevronDown,
  Award,
  Eye,
  Pencil,
  Trash2,
  X,
  Trophy,
  Home,
  Building2,
  Medal,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Constants & sample data                                             */
/* ------------------------------------------------------------------ */

const SERIF = { fontFamily: "'Playfair Display', 'Libre Baskerville', Georgia, serif" };

const LOCATIONS = ["Home Page", "Department"];
const SECTIONS = ["Arts", "Commerce", "Science", "M.Com."];

const INITIAL_TOPPERS = [
  {
    id: 1,
    name: "Fernandes Valerie Jerome",
    subName: "Alegaonkar Bandu Suvarna Smruti",
    section: "Arts",
    shownOn: "Home Page",
    course: "M.A. English II",
    year: "2018",
    rank: "Full Year · 1st Rank in order of the Merit(Gold Medalists)",
  },
  {
    id: 2,
    name: "Ahmed Tayyeba Irshad",
    subName: "",
    section: "Commerce",
    shownOn: "Home Page",
    course: "T.Y.B.B.A (C.A)",
    year: "2018",
    rank: "Full Year · 8th Rank in order of the Merit in SPPU",
  },
  {
    id: 3,
    name: "Memon Rooman",
    subName: "",
    section: "Science",
    shownOn: "Home Page",
    course: "M.Sc-II(Mathematics)",
    year: "2018",
    rank: "Full Year · 6th Rank in order of the Merit in SPPU",
  },
  {
    id: 4,
    name: "Pathan Asiya Mukhtar",
    subName: "",
    section: "M.Com.",
    shownOn: "Department",
    course: "ADVANCED COST ACCOUNTING & COST SYSTEM",
    year: "2020-21",
    rank: "Full Year · 1st rank in special subject 4th rank in M.COM, S.P.P.U.",
  },
];

const EMPTY_FORM = { name: "", subName: "", section: "Arts", shownOn: "Home Page", course: "", year: "", rank: "" };

const isFirstRank = (t) => /\b1st rank\b/i.test(t.rank);

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

const StatCard = ({ label, value, icon: Icon, tint }) => (
  <div className="flex items-center justify-between rounded-2xl bg-white p-5 shadow-[0_2px_14px_rgba(20,35,75,0.07)]">
    <div>
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-3 text-3xl font-bold text-[#14234b]" style={SERIF}>
        {value}
      </p>
    </div>
    <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${tint}`}>
      <Icon size={22} />
    </span>
  </div>
);

const ActionButton = ({ icon: Icon, label, onClick, tone }) => {
  const tones = {
    blue: "bg-blue-50 text-blue-600 hover:bg-blue-100",
    amber: "bg-orange-50 text-orange-600 hover:bg-orange-100",
    red: "bg-red-50 text-red-600 hover:bg-red-100",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/40 ${tones[tone]}`}
    >
      <Icon size={14} />
      {label !== "Delete" && label}
    </button>
  );
};

const Chip = ({ children, className }) => (
  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{children}</span>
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
  <button type="button" onClick={onClick} className="h-10 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-[#14234b] hover:bg-slate-50">
    {children}
  </button>
);

const PrimaryButton = ({ children, onClick, className = "" }) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-10 rounded-xl bg-[#8e1a28] px-5 text-sm font-semibold text-white shadow-md shadow-[#8e1a28]/25 transition hover:bg-[#7a1522] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/50 ${className}`}
  >
    {children}
  </button>
);

const inputCls =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30";

const Field = ({ label, error, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-semibold text-[#14234b]">{label}</span>
    {children}
    {error && <span className="mt-1 block text-[11px] font-medium text-red-600">{error}</span>}
  </label>
);

/* ------------------------------------------------------------------ */
/* Add / edit form                                                     */
/* ------------------------------------------------------------------ */

const TopperForm = ({ initial, onSave, onClose }) => {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Enter the student's name.";
    if (!form.course.trim()) e.course = "Enter the course.";
    if (!form.year.trim()) e.year = "Enter the year.";
    if (!form.rank.trim()) e.rank = "Enter the rank details.";
    setErrors(e);
    if (Object.keys(e).length === 0) onSave(form);
  };

  return (
    <Modal
      title={initial.id ? "Edit Topper" : "Add Topper"}
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit}>{initial.id ? "Save changes" : "Add topper"}</PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Student name" error={errors.name}>
            <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Memon Rooman" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Additional name (optional)">
            <input className={inputCls} value={form.subName} onChange={(e) => set("subName", e.target.value)} />
          </Field>
        </div>
        <Field label="Shown on">
          <select className={inputCls} value={form.shownOn} onChange={(e) => set("shownOn", e.target.value)}>
            {LOCATIONS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Stream / department">
          <select className={inputCls} value={form.section} onChange={(e) => set("section", e.target.value)}>
            {SECTIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Course" error={errors.course}>
            <input className={inputCls} value={form.course} onChange={(e) => set("course", e.target.value)} placeholder="M.Sc-II(Mathematics)" />
          </Field>
        </div>
        <Field label="Year" error={errors.year}>
          <input className={inputCls} value={form.year} onChange={(e) => set("year", e.target.value)} placeholder="2018 or 2020-21" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Rank details" error={errors.rank}>
            <input className={inputCls} value={form.rank} onChange={(e) => set("rank", e.target.value)} placeholder="Full Year · 1st Rank in order of the Merit" />
          </Field>
        </div>
      </div>
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function UniversityToppers() {
  const [toppers, setToppers] = useState(INITIAL_TOPPERS);
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("all");
  const [section, setSection] = useState("all");
  const [form, setForm] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState("");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return toppers.filter(
      (t) =>
        (location === "all" || t.shownOn === location) &&
        (section === "all" || t.section === section) &&
        (!q || [t.name, t.subName, t.course, t.year, t.rank, t.section].some((v) => v.toLowerCase().includes(q)))
    );
  }, [toppers, query, location, section]);

  const saveTopper = (data) => {
    if (data.id) {
      setToppers((l) => l.map((t) => (t.id === data.id ? data : t)));
      notify("Topper updated.");
    } else {
      setToppers((l) => [{ ...data, id: Math.max(0, ...l.map((t) => t.id)) + 1 }, ...l]);
      notify("Topper added.");
    }
    setForm(null);
  };

  const confirmDelete = () => {
    setToppers((l) => l.filter((t) => t.id !== deleting.id));
    notify("Topper deleted.");
    setDeleting(null);
  };

  const stats = [
    { label: "Total Toppers", value: toppers.length, icon: Award, tint: "bg-purple-50 text-purple-600" },
    { label: "On Home Page", value: toppers.filter((t) => t.shownOn === "Home Page").length, icon: Home, tint: "bg-emerald-50 text-emerald-600" },
    { label: "On Department Pages", value: toppers.filter((t) => t.shownOn === "Department").length, icon: Building2, tint: "bg-orange-50 text-orange-500" },
    { label: "First Rank", value: toppers.filter(isFirstRank).length, icon: Medal, tint: "bg-blue-50 text-blue-600" },
  ];

  return (
    <div className="min-h-full space-y-6 bg-[#fbf6f4] px-4 py-6 sm:px-8">
      {/* Hero banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#1e3a64] via-[#3d2a52] to-[#7d0016] px-6 py-7 shadow-lg sm:px-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium uppercase text-white/80">Website Management / Public Website</p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl" style={SERIF}>
              University Toppers
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85">
              Stream toppers appear on the home page. Department toppers appear only on that department's profile page.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm(EMPTY_FORM)}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-[#14234b] shadow-md transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:self-center"
          >
            <Plus size={18} /> Add Topper
          </button>
        </div>
      </section>

      {/* Stat cards */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </section>

      {/* Search + filters */}
      <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-[0_2px_14px_rgba(20,35,75,0.07)] lg:flex-row">
        <div className="relative flex-1">
          <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search toppers by name, course or rank…"
            className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30"
          />
        </div>
        <div className="relative lg:w-52">
          <Filter size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <select
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-11 pr-9 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30"
          >
            <option value="all">All Locations</option>
            {LOCATIONS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
        <div className="relative lg:w-52">
          <select
            value={section}
            onChange={(e) => setSection(e.target.value)}
            className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white px-4 pr-9 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30"
          >
            <option value="all">All Categories</option>
            {SECTIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </section>

      {/* List header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#14234b]" style={SERIF}>
            All Toppers
          </h2>
          <p className="mt-1 text-sm text-slate-500">Manage your university toppers</p>
        </div>
        <p className="text-sm text-slate-500">
          {rows.length} {rows.length === 1 ? "result" : "results"}
        </p>
      </div>

      {/* Topper cards */}
      <section className="space-y-4">
        {rows.length === 0 ? (
          <div className="rounded-2xl bg-white px-6 py-14 text-center shadow-[0_2px_14px_rgba(20,35,75,0.07)]">
            <Trophy size={30} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm text-slate-500">No toppers match your search. Clear the filters or add a new topper.</p>
          </div>
        ) : (
          rows.map((t) => (
            <article
              key={t.id}
              className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-[0_2px_14px_rgba(20,35,75,0.07)] lg:flex-row lg:items-start"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fbe9ea] text-[#8e1a28]">
                <Award size={22} />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip className={t.shownOn === "Home Page" ? "bg-[#fdf1c8] text-[#9a6b00]" : "bg-slate-100 text-slate-600"}>{t.section}</Chip>
                  <Chip className="bg-emerald-50 text-emerald-700">{t.shownOn}</Chip>
                  <Chip className="bg-slate-100 text-slate-600">{t.year}</Chip>
                  {isFirstRank(t) && <Chip className="bg-purple-50 text-purple-700">1st Rank</Chip>}
                </div>
                <h3 className="mt-3 text-xl font-bold text-[#14234b]" style={SERIF}>
                  {t.name}
                </h3>
                {t.subName && <p className="mt-0.5 text-sm text-slate-500">{t.subName}</p>}
                <p className="mt-2 text-sm font-medium text-slate-700">{t.course}</p>
                <p className="mt-1 text-sm text-slate-500">{t.rank}</p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                <ActionButton icon={Eye} label="View" tone="blue" onClick={() => setViewing(t)} />
                <ActionButton icon={Pencil} label="Edit" tone="amber" onClick={() => setForm(t)} />
                <ActionButton icon={Trash2} label="Delete" tone="red" onClick={() => setDeleting(t)} />
              </div>
            </article>
          ))
        )}
      </section>

      {/* Modals */}
      {form && <TopperForm initial={form} onSave={saveTopper} onClose={() => setForm(null)} />}

      {viewing && (
        <Modal title="Topper Details" onClose={() => setViewing(null)} footer={<GhostButton onClick={() => setViewing(null)}>Close</GhostButton>}>
          {[
            ["Student", viewing.name],
            ["Additional name", viewing.subName || "—"],
            ["Shown on", `${viewing.shownOn} · ${viewing.section}`],
            ["Course", viewing.course],
            ["Year", viewing.year],
            ["Rank", viewing.rank],
          ].map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-6 border-b border-slate-100 py-2.5 last:border-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{k}</span>
              <span className="text-right text-sm font-medium text-[#14234b]">{v}</span>
            </div>
          ))}
        </Modal>
      )}

      {deleting && (
        <Modal
          title="Delete topper?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <GhostButton onClick={() => setDeleting(null)}>Cancel</GhostButton>
              <button type="button" onClick={confirmDelete} className="h-10 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700">
                Delete topper
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-[#14234b]">{deleting.name}</span> will be removed from the {deleting.shownOn.toLowerCase()}. This can't be undone.
          </p>
        </Modal>
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 right-6 z-[60] rounded-xl bg-[#14234b] px-5 py-3 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}