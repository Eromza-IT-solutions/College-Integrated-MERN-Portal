import { useMemo, useState } from "react";
import { useApiData } from "../../hooks/useApiData";
import { fetchTimetableReference } from "../../services/academicsService";
import { classesOf } from "../../utils/classYears";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#8f0014] focus:ring-4 focus:ring-[#8f0014]/10 disabled:bg-slate-100";

function Field({ label, full, children }) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#14234b]">{label} *</span>
      {children}
    </label>
  );
}

/** Give a subject of one class division to a teacher. onSave gets { academicYearId, programId, semester, division, subjectId, teacherUserId }. */
export default function AllocationForm({ initial, onSave, onClose }) {
  const [form, setForm] = useState(() => ({
    academicYearId: initial?.academicYearId || "",
    classKey: initial ? `${initial.programId}:${Math.ceil(initial.semester / 2)}` : "",
    semester: initial ? String(initial.semester) : "",
    division: initial?.division || "A",
    subjectId: initial?.subjectId || "",
    teacherUserId: initial?.teacherUserId || "",
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const programId = form.classKey.split(":")[0];
  // Subjects and teachers arrive once a class is chosen.
  const reference = useApiData(
    () => fetchTimetableReference(programId ? { programId, semester: form.semester } : {}),
    `${programId}|${form.semester}`,
  );
  const years = reference.data?.academicYears ?? [];
  const classes = useMemo(() => classesOf(reference.data?.programs ?? []), [reference.data]);
  const semesters = classes.find((c) => c.key === form.classKey)?.semesters ?? (form.semester ? [Number(form.semester)] : []);
  const loaded = Boolean(programId) && !reference.loading;
  const subjects = loaded ? reference.data?.subjects ?? [] : [];
  const teachers = loaded ? reference.data?.teachers ?? [] : [];
  const academicYearId = form.academicYearId || (years.find((y) => y.status === "current") ?? years[0])?._id || "";

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const chooseClass = (classKey) =>
    set({ classKey, semester: String(classes.find((c) => c.key === classKey)?.semesters[0] ?? ""), subjectId: "", teacherUserId: "" });

  const submit = async (event) => {
    event.preventDefault();
    const allocation = {
      academicYearId, programId, semester: Number(form.semester), division: form.division.trim(),
      subjectId: form.subjectId, teacherUserId: form.teacherUserId,
    };
    if (Object.values(allocation).some((value) => !value)) {
      setError("Please complete all required fields.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSave(allocation, subjects.find((s) => s._id === form.subjectId)?.name);
    } finally {
      setSaving(false);
    }
  };

  const hint = (list, choose, none) => {
    if (!programId) return "Select a class first...";
    if (reference.loading) return "Loading...";
    return list.length ? choose : none;
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 px-6 pb-6 pt-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Academic Year">
          <select className={inputClass} value={academicYearId} onChange={(e) => set({ academicYearId: e.target.value })}>
            {years.map((y) => <option key={y._id} value={y._id}>{y.label}{y.status === "current" ? " (current)" : ""}</option>)}
          </select>
        </Field>
        <Field label="Division">
          <input className={inputClass} value={form.division} maxLength={3} onChange={(e) => set({ division: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Class">
          <select className={inputClass} value={form.classKey} onChange={(e) => chooseClass(e.target.value)}>
            <option value="">Select a class...</option>
            {classes.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Semester">
          <select className={inputClass} value={form.semester} disabled={!programId} onChange={(e) => set({ semester: e.target.value, subjectId: "" })}>
            {!programId && <option value="">Select a class first...</option>}
            {semesters.map((n) => <option key={n} value={n}>Semester {n}</option>)}
          </select>
        </Field>
        <Field label="Teacher" full>
          <select className={inputClass} value={loaded ? form.teacherUserId : ""} disabled={!loaded} onChange={(e) => set({ teacherUserId: e.target.value })}>
            <option value="">{hint(teachers, "Select a teacher...", "No active teachers in this department")}</option>
            {teachers.map((t) => <option key={t._id} value={t._id}>{t.fullName}</option>)}
          </select>
        </Field>
        <Field label="Subject" full>
          <select className={inputClass} value={loaded ? form.subjectId : ""} disabled={!loaded} onChange={(e) => set({ subjectId: e.target.value })}>
            <option value="">{hint(subjects, "Select a subject...", "No subjects in this semester")}</option>
            {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} - {s.name}</option>)}
          </select>
        </Field>
      </div>

      {(error || reference.error) && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">{error || reference.error.message}</p>
      )}

      <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
        Only allocated subjects can be given to this teacher in the timetable.
      </p>

      <div className="flex justify-end gap-3 pt-1">
        <button type="button" onClick={onClose} className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100">Cancel</button>
        <button type="submit" disabled={saving} className="rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8f0014]/20 transition hover:brightness-110 disabled:opacity-60">
          {saving ? "Saving..." : initial ? "Save Changes" : "Add Allocation"}
        </button>
      </div>
    </form>
  );
}
