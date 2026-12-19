import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Plus,
  Pencil,
  Ban,
  CheckCircle2,
  X,
  Building2,
  BookOpen,
  Layers,
  Inbox,
  GraduationCap,
} from "lucide-react";
import {
  CATEGORIES, LEVELS,
  listDepartments, createDepartment, updateDepartment, deactivateDepartment,
  listPrograms, createProgram, updateProgram, deactivateProgram,
  listSubjects, createSubject, updateSubject, deactivateSubject,
} from "../../../services/catalogService";

/* ----------------------------- config & seed ----------------------------- */

const ACCENT = "#a3203c";

// Matches the three public department pages; stored on the department and copied to
// its public website profile so the page knows where to list it.
const STREAMS = ["Arts", "Commerce", "Science"];

const TABS = [
  { key: "departments", label: "Departments", singular: "department", icon: Building2, parent: null },
  { key: "courses", label: "Courses", singular: "course", icon: BookOpen, parent: { key: "departments", label: "Department" } },
  { key: "subjects", label: "Subjects", singular: "subject", icon: Layers, parent: { key: "courses", label: "Course" } },
];

// Rows on this page: { id, code, name, parent (the parent's code), active, ...extra fields kept for editing }.
// They are built from the server records below.
const SEMESTERS = Array.from({ length: 12 }, (_, i) => i + 1);
const humanize = (v) => String(v).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const mapDepartment = (d) => ({
  id: d._id, code: d.code, name: d.name, stream: d.stream || "", active: d.isActive,
  tagline: d.tagline || "", summary: d.summary || "", description: d.description || "",
  imageUrl: d.imageUrl || "", profileImageUrl: d.profileImageUrl || "",
  location: d.location || "", contactEmail: d.contact?.email || "", contactPhone: d.contact?.phone || "",
  contactLocation: d.contact?.location || "",
  hodName: d.hod?.name || "", hodEducation: d.hod?.education || "", hodExperience: d.hod?.experience || "",
  hodEmail: d.hod?.email || "", hodPhone: d.hod?.phone || "", hodImageUrl: d.hod?.imageUrl || "",
  stats: (d.stats || []).map((s) => s.label).join("\n"),
  achievements: (d.achievements || []).map((a) => [a.name, a.cls, a.text, a.imageUrl].filter(Boolean).join(" | ")).join("\n"),
  displayOrder: d.displayOrder ?? 0,
});
const mapCourse = (p, deptById) => ({
  id: p._id, code: p.code, name: p.name, active: p.isActive,
  parent: deptById[p.departmentId]?.code ?? "", level: p.level, faculty: p.faculty, durationYears: p.durationYears,
  note: p.note || "", description: p.description || "", specialisation: p.specialisation || "",
  displayDuration: p.displayDuration || "", displayOrder: p.displayOrder ?? 0,
  admissionContacts: (p.admissionContacts || []).map((c) => [c.name, c.phone].filter(Boolean).join(" | ")).join("\n"),
});
const mapSubject = (s, courseById) => ({
  id: s._id, code: s.code, name: s.name, active: s.isActive,
  parent: courseById[s.programId]?.code ?? "", semester: s.semester, category: s.category, credits: s.credits,
});
const byId = (rows) => Object.fromEntries(rows.map((r) => [r._id, r]));

// The editor takes statistics and achievements one per line, which keeps the form simple.
const lines = (text) => String(text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const parseAchievements = (text) => lines(text)
  .map((line) => {
    const [name, cls, award, imageUrl] = line.split("|").map((part) => part.trim());
    return { name, cls, text: award, imageUrl };
  })
  .filter((row) => row.name);
const parseAdmissionContacts = (text) => lines(text)
  .map((line) => {
    const [name, phone] = line.split("|").map((part) => part.trim());
    return { name: name || "", phone: phone || "" };
  })
  .filter((row) => row.name || row.phone);

// The server sends field-by-field errors for a bad form; show them instead of just "Invalid request".
const describe = (err) => {
  const list = err.cause?.response?.data?.error?.errors;
  return list?.length ? list.map((e) => `${e.field}: ${e.message}`).join(" | ") : err.message;
};

/* -------------------------------- helpers -------------------------------- */

function Highlight({ text, query }) {
  if (!query) return text;
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i === -1) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-amber-100 px-0.5 text-inherit">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

function StatusBadge({ active }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-300 ${
        active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-400"}`} />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

/* --------------------------------- modal --------------------------------- */

function EditorModal({ tab, parentOptions, item, existingCodes, onSave, onClose }) {
  const isEdit = Boolean(item);
  const [form, setForm] = useState({
    code: item?.code ?? "",
    name: item?.name ?? "",
    stream: item?.stream ?? "",
    parent: item?.parent ?? parentOptions[0]?.code ?? "",
    level: item?.level ?? "",
    semester: item?.semester ? String(item.semester) : "1",
    category: item?.category ?? "major",
    // public profile (departments) and programme details (courses)
    tagline: item?.tagline ?? "",
    summary: item?.summary ?? "",
    description: item?.description ?? "",
    imageUrl: item?.imageUrl ?? "",
    profileImageUrl: item?.profileImageUrl ?? "",
    location: item?.location ?? "",
    contactEmail: item?.contactEmail ?? "",
    contactPhone: item?.contactPhone ?? "",
    contactLocation: item?.contactLocation ?? "",
    hodName: item?.hodName ?? "",
    hodEducation: item?.hodEducation ?? "",
    hodExperience: item?.hodExperience ?? "",
    hodEmail: item?.hodEmail ?? "",
    hodPhone: item?.hodPhone ?? "",
    hodImageUrl: item?.hodImageUrl ?? "",
    stats: item?.stats ?? "",
    achievements: item?.achievements ?? "",
    displayOrder: item?.displayOrder ?? 0,
    note: item?.note ?? "",
    specialisation: item?.specialisation ?? "",
    displayDuration: item?.displayDuration ?? "",
    admissionContacts: item?.admissionContacts ?? "",
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const codeRef = useRef(null);

  useEffect(() => {
    codeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    const next = {};
    if (!code) next.code = "Enter a code";
    else if (existingCodes.includes(code)) next.code = "This code is already in use";
    if (!name) next.name = "Enter a name";
    if (tab.key === "departments" && !isEdit && !form.stream) next.stream = "Choose a faculty / stream";
    if (tab.parent && !form.parent) next.parent = `Choose a ${tab.parent.label.toLowerCase()}`;
    if (tab.key === "courses" && !form.level) next.level = "Choose a level";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    setServerError("");
    try {
      await onSave({
        code, name, parent: tab.parent ? form.parent : undefined,
        stream: tab.key === "departments" ? form.stream || undefined : undefined,
        level: form.level, semester: Number(form.semester), category: form.category,
        tagline: form.tagline, summary: form.summary, description: form.description,
        imageUrl: form.imageUrl, profileImageUrl: form.profileImageUrl, location: form.location,
        contactEmail: form.contactEmail, contactPhone: form.contactPhone, contactLocation: form.contactLocation,
        hodName: form.hodName, hodEducation: form.hodEducation, hodExperience: form.hodExperience,
        hodEmail: form.hodEmail, hodPhone: form.hodPhone, hodImageUrl: form.hodImageUrl,
        stats: form.stats, achievements: form.achievements, displayOrder: Number(form.displayOrder) || 0,
        note: form.note, specialisation: form.specialisation, displayDuration: form.displayDuration,
        admissionContacts: form.admissionContacts,
      });
    } catch (err) {
      setServerError(describe(err)); // the page keeps the form open so nothing typed is lost
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (err) =>
    `w-full rounded-lg border bg-white px-3 py-2.5 text-sm outline-none transition focus:ring-4 ${
      err
        ? "border-rose-300 focus:border-rose-400 focus:ring-rose-100"
        : "border-slate-200 focus:border-[#a3203c] focus:ring-rose-100"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-2xl origin-bottom animate-[pop_.18s_ease-out] overflow-y-auto rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {isEdit ? `Edit ${tab.singular}` : `Add ${tab.singular}`}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Code</label>
            <input
              ref={codeRef}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="e.g. CSC"
              className={inputCls(errors.code)}
            />
            {errors.code && <p className="mt-1 text-xs text-rose-600">{errors.code}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={`Name of the ${tab.singular}`}
              className={inputCls(errors.name)}
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name}</p>}
          </div>

          {tab.key === "departments" && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Faculty / Stream</label>
              <select
                value={form.stream}
                onChange={(e) => setForm({ ...form, stream: e.target.value })}
                className={inputCls(errors.stream)}
              >
                <option value="">Not set</option>
                {STREAMS.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Chooses which public department page (Arts, Commerce or Science) lists this department.
              </p>
              {errors.stream && <p className="mt-1 text-xs text-rose-600">{errors.stream}</p>}
            </div>
          )}

          {tab.key === "departments" && (
            <div className="space-y-4 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-800">Public profile</h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Shown on the department page. Leave a field empty to hide it.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Tagline</label>
                  <input value={form.tagline} onChange={set("tagline")} className={inputCls(false)} placeholder="Short line under the department name" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Summary</label>
                  <textarea value={form.summary} onChange={set("summary")} rows={2} className={inputCls(false)} placeholder="One or two sentences for listings" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Full profile</label>
                  <textarea value={form.description} onChange={set("description")} rows={5} className={inputCls(false)} placeholder="About the department, its history and facilities" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Cover image URL</label>
                  <input value={form.imageUrl} onChange={set("imageUrl")} className={inputCls(false)} placeholder="https://… or /assets/…" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Profile image URL</label>
                  <input value={form.profileImageUrl} onChange={set("profileImageUrl")} className={inputCls(false)} placeholder="https://… or /assets/…" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Location</label>
                  <input value={form.location} onChange={set("location")} className={inputCls(false)} placeholder="Building / floor" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Contact email</label>
                  <input value={form.contactEmail} onChange={set("contactEmail")} className={inputCls(false)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Contact phone</label>
                  <input value={form.contactPhone} onChange={set("contactPhone")} className={inputCls(false)} />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Contact location</label>
                  <input value={form.contactLocation} onChange={set("contactLocation")} className={inputCls(false)} />
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-slate-800">Head of Department</h4>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Name</label>
                    <input value={form.hodName} onChange={set("hodName")} className={inputCls(false)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Qualification</label>
                    <input value={form.hodEducation} onChange={set("hodEducation")} className={inputCls(false)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Experience</label>
                    <input value={form.hodExperience} onChange={set("hodExperience")} className={inputCls(false)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Photo URL</label>
                    <input value={form.hodImageUrl} onChange={set("hodImageUrl")} className={inputCls(false)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Email</label>
                    <input value={form.hodEmail} onChange={set("hodEmail")} className={inputCls(false)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Phone</label>
                    <input value={form.hodPhone} onChange={set("hodPhone")} className={inputCls(false)} />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Statistics (one per line)</label>
                  <textarea value={form.stats} onChange={set("stats")} rows={4} className={inputCls(false)} placeholder={"15 Faculty members\n3 Laboratories"} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">
                    Achievements (Name | Class | Award | Photo URL)
                  </label>
                  <textarea value={form.achievements} onChange={set("achievements")} rows={4} className={inputCls(false)} placeholder={"Student name | T.Y.B.A. | 1st Rank | https://…"} />
                </div>
              </div>

              <div className="w-40">
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Display order</label>
                <input type="number" min="0" value={form.displayOrder} onChange={set("displayOrder")} className={inputCls(false)} />
              </div>
            </div>
          )}

          {tab.key === "courses" && (
            <div className="space-y-4 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-800">Programme details</h4>
                <p className="mt-0.5 text-xs text-slate-500">Shown on the department page under the programme list.</p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Note</label>
                <input value={form.note} onChange={set("note")} className={inputCls(false)} placeholder="Intake, eligibility or a short note" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Description</label>
                <textarea value={form.description} onChange={set("description")} rows={3} className={inputCls(false)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Specialisation</label>
                  <input value={form.specialisation} onChange={set("specialisation")} className={inputCls(false)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">Duration shown</label>
                  <input value={form.displayDuration} onChange={set("displayDuration")} className={inputCls(false)} placeholder="e.g. 3 Years" />
                </div>
              </div>
              <div className="w-40">
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Display order</label>
                <input type="number" min="0" value={form.displayOrder} onChange={set("displayOrder")} className={inputCls(false)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Admission contacts</label>
                <textarea
                  value={form.admissionContacts}
                  onChange={set("admissionContacts")}
                  rows={3}
                  className={inputCls(false)}
                  placeholder={"Ms. Sana Shaikh | 8446451754\nAdmission office | 020-12345678"}
                />
                <p className="mt-1 text-xs text-slate-500">One person per line: name | phone. Shown on the public Contact page.</p>
              </div>
            </div>
          )}

          {tab.parent && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">{tab.parent.label}</label>
              <select
                value={form.parent}
                onChange={(e) => setForm({ ...form, parent: e.target.value })}
                className={inputCls(errors.parent)}
              >
                {parentOptions.length === 0 && <option value="">No {tab.parent.label.toLowerCase()} available</option>}
                {parentOptions.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
              {errors.parent && <p className="mt-1 text-xs text-rose-600">{errors.parent}</p>}
            </div>
          )}

          {tab.key === "courses" && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Level</label>
              <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className={inputCls(errors.level)}>
                <option value="">Select a level...</option>
                {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              {errors.level && <p className="mt-1 text-xs text-rose-600">{errors.level}</p>}
            </div>
          )}

          {tab.key === "subjects" && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Semester</label>
                <select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className={inputCls(false)}>
                  {SEMESTERS.map((n) => <option key={n} value={n}>Semester {n}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls(false)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
                </select>
              </div>
            </div>
          )}

          {serverError && <p role="alert" className="text-xs text-rose-600">{serverError}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{ backgroundColor: ACCENT }}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-[.98]"
          >
            {saving ? "Saving..." : isEdit ? "Save changes" : `Add ${tab.singular}`}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------------------------- page --------------------------------- */

// "website" gives the page the Website Admin look (banner, stat cards, search card); the data and actions are the same.
export default function AcademicData({ website = false }) {
  const [data, setData] = useState({ departments: [], courses: [], subjects: [] });
  const [totals, setTotals] = useState({ subjects: 0 }); // the subjects list is long, so only a page of it is loaded
  const [overall, setOverall] = useState(null); // full counts for the stat cards; a search does not change them
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [activeKey, setActiveKey] = useState("departments");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // { item? }
  const [toast, setToast] = useState(null);

  const tab = TABS.find((t) => t.key === activeKey);
  const rows = data[activeKey];

  /* sliding tab underline */
  const tabRefs = useRef({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const el = tabRefs.current[activeKey];
    if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
  }, [activeKey]);

  /* load departments, courses and the first page of subjects from the server */
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError("");
    (async () => {
      try {
        const [d, p, s] = await Promise.all([listDepartments(), listPrograms(), listSubjects()]);
        if (!alive) return;
        const deptById = byId(d.rows);
        const courseRows = p.rows.map((x) => mapCourse(x, deptById));
        const courseById = byId(p.rows);
        setData({
          departments: d.rows.map(mapDepartment),
          courses: courseRows,
          subjects: s.rows.map((x) => mapSubject(x, courseById)),
        });
        setTotals({ subjects: s.meta?.total ?? s.rows.length });
        setOverall({
          departments: d.meta?.total ?? d.rows.length,
          activeDepartments: d.rows.filter((x) => x.isActive).length,
          courses: p.meta?.total ?? p.rows.length,
          subjects: s.meta?.total ?? s.rows.length,
        });
      } catch (err) {
        if (alive) setLoadError(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadKey]);

  /* subjects are searched on the server, because there are far too many to load at once */
  useEffect(() => {
    if (activeKey !== "subjects") return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const q = query.trim();
        const [p, s] = await Promise.all([listPrograms(), listSubjects(q ? { search: q } : {})]);
        if (!alive) return;
        const courseById = byId(p.rows);
        setData((d) => ({ ...d, subjects: s.rows.map((x) => mapSubject(x, courseById)) }));
        setTotals({ subjects: s.meta?.total ?? s.rows.length });
      } catch (err) {
        if (alive) setToast(describe(err));
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [activeKey, query]);

  /* auto-dismiss toast */
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const switchTab = (key) => {
    setActiveKey(key);
    setQuery("");
    setStatusFilter("all");
  };

  const counts = useMemo(
    () => ({
      all: rows.length,
      active: rows.filter((r) => r.active).length,
      inactive: rows.filter((r) => !r.active).length,
    }),
    [rows]
  );

  const parentName = (code) => {
    if (!tab.parent) return "";
    return data[tab.parent.key].find((p) => p.code === code)?.name ?? code;
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "active" && !r.active) return false;
      if (statusFilter === "inactive" && r.active) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (tab.parent && parentName(r.parent).toLowerCase().includes(q))
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, query, statusFilter, tab]);

  const apiFor = {
    departments: { create: createDepartment, update: updateDepartment, deactivate: deactivateDepartment },
    courses: { create: createProgram, update: updateProgram, deactivate: deactivateProgram },
    subjects: { create: createSubject, update: updateSubject, deactivate: deactivateSubject },
  }[activeKey];
  const idOfParent = (code) => {
    const list = tab.parent.key === "departments" ? dataRef.current.departments : dataRef.current.courses;
    return list.find((r) => r.code === code)?.id;
  };

  // Deactivate = DELETE (the record is kept, only switched off); Activate = PATCH isActive.
  const toggleStatus = async (row) => {
    try {
      if (row.active) await apiFor.deactivate(row.id);
      else await apiFor.update(row.id, { isActive: true });
      setToast(`${row.name} ${row.active ? "deactivated" : "activated"}`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setToast(describe(err)); // for example: a department that still has active courses cannot be switched off
    }
  };

  // Throws on a server error; the form shows it and stays open.
  const save = async (values) => {
    const editing = modal?.item;
    const body = { code: values.code, name: values.name };
    if (activeKey === "departments") {
      if (values.stream) body.stream = values.stream;
      Object.assign(body, {
        tagline: values.tagline.trim(),
        summary: values.summary.trim(),
        description: values.description.trim(),
        imageUrl: values.imageUrl.trim(),
        profileImageUrl: values.profileImageUrl.trim(),
        location: values.location.trim(),
        contact: {
          email: values.contactEmail.trim(),
          phone: values.contactPhone.trim(),
          location: values.contactLocation.trim(),
        },
        hod: {
          name: values.hodName.trim(),
          education: values.hodEducation.trim(),
          experience: values.hodExperience.trim(),
          email: values.hodEmail.trim(),
          phone: values.hodPhone.trim(),
          imageUrl: values.hodImageUrl.trim(),
        },
        stats: lines(values.stats).map((label) => ({ label })),
        achievements: parseAchievements(values.achievements),
        displayOrder: values.displayOrder,
      });
    }
    if (activeKey === "courses") {
      Object.assign(body, {
        departmentId: idOfParent(values.parent), level: values.level,
        note: values.note.trim(), description: values.description.trim(),
        specialisation: values.specialisation.trim(), displayDuration: values.displayDuration.trim(),
        displayOrder: values.displayOrder,
        admissionContacts: parseAdmissionContacts(values.admissionContacts),
      });
    }
    if (activeKey === "subjects") Object.assign(body, { programId: idOfParent(values.parent), semester: values.semester, category: values.category });
    if (editing) await apiFor.update(editing.id, body);
    else await apiFor.create(body);
    setToast(editing ? `${values.name} updated` : `${values.name} added`);
    setModal(null);
    setReloadKey((k) => k + 1);
  };

  const cols = tab.parent ? "110px 1.6fr 1.3fr 120px 220px" : "140px 1.6fr 140px 220px";
  const headers = tab.parent
    ? ["Code", "Name", tab.parent.label, "Status", "Actions"]
    : ["Code", "Name", "Status", "Actions"];

  const existingCodes = rows
    .filter((r) => r.id !== modal?.item?.id)
    .map((r) => r.code.toUpperCase());

  const stats = [
    { title: "Departments", value: overall?.departments, icon: Building2, color: "bg-purple-50 text-purple-700" },
    { title: "Active Departments", value: overall?.activeDepartments, icon: CheckCircle2, color: "bg-green-50 text-green-700" },
    { title: "Courses", value: overall?.courses, icon: GraduationCap, color: "bg-amber-50 text-amber-700" },
    { title: "Subjects", value: overall?.subjects, icon: Layers, color: "bg-blue-50 text-blue-700" },
  ];

  const filters = (
    <div className={`flex flex-wrap items-center gap-3 ${
        website ? "rounded-2xl border border-gray-100 bg-white p-4 shadow-sm" : "border-t border-slate-100 px-6 py-4"
      }`}>
      <div className="relative min-w-[240px] flex-1">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${tab.label.toLowerCase()}`}
          className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2.5 pl-10 pr-9 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#a3203c] focus:bg-white focus:ring-4 focus:ring-rose-100"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="flex rounded-lg bg-slate-100 p-1">
        {["all", "active", "inactive"].map((f) => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
              statusFilter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {f} <span className="ml-0.5 text-slate-400">{counts[f]}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className={website ? "w-full space-y-6 pb-8" : "px-6 pb-10"}>
      {website && (
        <>
          {/* Page Header */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#142B50] via-[#243E65] to-[#7D0015] p-6 text-white shadow-lg md:flex-row md:items-center">
            <div>
              <p className="mb-2 text-sm font-medium text-white/70">WEBSITE MANAGEMENT / ACADEMICS</p>
              <h1 className="text-2xl font-bold md:text-3xl">Academic Records</h1>
              <p className="mt-2 max-w-xl text-sm text-white/75">
                Manage the departments, courses and subjects that the college website and portals use.
              </p>
            </div>
            <button
              onClick={() => setModal({})}
              className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-[#142B50] shadow transition hover:bg-gray-100"
            >
              <Plus size={19} />
              Add {tab.singular}
            </button>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map(({ title, value, icon: Icon, color }) => (
              <div key={title} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-500">{title}</p>
                    <h2 className="mt-2 text-3xl font-bold text-[#142B50]">{value ?? "–"}</h2>
                  </div>
                  <div className={`rounded-xl p-3 ${color}`}>
                    <Icon size={24} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ------------------------------- tabs ------------------------------- */}
      <div className={`relative flex gap-2 border-b border-slate-200 ${website ? "overflow-x-auto overflow-y-hidden" : "mb-6"}`}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const on = t.key === activeKey;
          return (
            <button
              key={t.key}
              ref={(el) => (tabRefs.current[t.key] = el)}
              onClick={() => switchTab(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium transition-colors ${
                on ? "text-[#a3203c]" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon size={16} />
              {t.label}
              <span
                className={`rounded-full px-1.5 py-px text-[11px] font-semibold transition-colors ${
                  on ? "bg-rose-50 text-[#a3203c]" : "bg-slate-100 text-slate-500"
                }`}
              >
                {data[t.key].length}
              </span>
            </button>
          );
        })}
        <span
          className="absolute -bottom-px h-0.5 rounded-full transition-all duration-300 ease-out"
          style={{ left: indicator.left, width: indicator.width, backgroundColor: ACCENT }}
        />
      </div>

      {website && filters}

      {/* ------------------------------- card ------------------------------- */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        {/* card header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">{tab.label}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {activeKey === "subjects" && totals.subjects > rows.length
                ? `Showing the first ${rows.length} of ${totals.subjects} subjects. Type in the search box to find any other.`
                : visible.length === rows.length
                  ? `${rows.length} in total`
                  : `Showing ${visible.length} of ${rows.length}`}
            </p>
            {loadError && <p role="alert" className="mt-1 text-xs text-rose-600">{loadError}</p>}
          </div>
          {!website && (
            <button
              onClick={() => setModal({})}
              style={{ backgroundColor: ACCENT }}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-[.98]"
            >
              <Plus size={16} />
              Add {tab.singular}
            </button>
          )}
        </div>

        {!website && filters}

        {/* table */}
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div
              className="grid items-center gap-4 border-y border-slate-100 bg-slate-50/70 px-6 py-3 text-xs font-semibold text-slate-700"
              style={{ gridTemplateColumns: cols }}
            >
              {headers.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>

            {loading ? (
              [...Array(4)].map((_, i) => (
                <div key={i} className="grid gap-4 border-b border-slate-100 px-6 py-5" style={{ gridTemplateColumns: cols }}>
                  {headers.map((h) => (
                    <div key={h} className="h-4 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ))
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                <div className="rounded-full bg-slate-100 p-3 text-slate-400">
                  <Inbox size={22} />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  {rows.length === 0 ? `No ${tab.label.toLowerCase()} yet` : "Nothing matches your search"}
                </p>
                <p className="text-xs text-slate-500">
                  {rows.length === 0
                    ? `Add your first ${tab.singular} to get started.`
                    : "Try a different keyword or change the status filter."}
                </p>
                {rows.length > 0 && (
                  <button
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("all");
                    }}
                    className="mt-2 text-xs font-semibold text-[#a3203c] hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              visible.map((r) => (
                <div
                  key={r.id}
                  className={`group grid items-center gap-4 border-b border-slate-100 px-6 py-4 transition-colors last:border-b-0 hover:bg-rose-50/40 ${
                    r.active ? "" : "bg-slate-50/40"
                  }`}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span className="text-sm font-semibold text-slate-900">
                    <Highlight text={r.code} query={query.trim()} />
                  </span>
                  <span className={`text-sm transition-colors ${r.active ? "text-slate-700" : "text-slate-400"}`}>
                    <Highlight text={r.name} query={query.trim()} />
                  </span>
                  {tab.parent && (
                    <span className="text-sm text-slate-500">
                      <Highlight text={parentName(r.parent)} query={query.trim()} />
                    </span>
                  )}
                  <span>
                    <StatusBadge active={r.active} />
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setModal({ item: r })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      <Pencil size={13} />
                      Edit
                    </button>
                    <button
                      onClick={() => toggleStatus(r)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                        r.active
                          ? "text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          : "text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {r.active ? <Ban size={13} /> : <CheckCircle2 size={13} />}
                      {r.active ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* ------------------------------ modal ------------------------------- */}
      {modal && (
        <EditorModal
          key={modal.item?.id ?? "new"}
          tab={tab}
          parentOptions={tab.parent ? data[tab.parent.key].filter((p) => p.active) : []}
          item={modal.item}
          existingCodes={existingCodes}
          onSave={save}
          onClose={() => setModal(null)}
        />
      )}

      {/* ------------------------------ toast ------------------------------- */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 animate-[pop_.2s_ease-out] items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg"
        >
          <CheckCircle2 size={16} className="text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}