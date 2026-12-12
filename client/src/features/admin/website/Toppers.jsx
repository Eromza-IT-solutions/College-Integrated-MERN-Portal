import { useEffect, useMemo, useState } from "react";
import { useApiData } from "../../../hooks/useApiData";
import {
  createTopper,
  deactivateTopper,
  listDepartments,
  listPrograms,
  listToppers,
  updateTopper,
  STREAMS,
  TOPPER_SEMESTERS,
} from "../../../services/catalogService";
import { Award, Pencil, Plus, RotateCcw, X } from "lucide-react";

const EMPTY = {
  name: "",
  course: "",
  stream: "",
  departmentId: "",
  academicYear: "",
  semester: "Full Year",
  rank: "",
  marks: "",
  year: "",
  award: "",
  imageUrl: "",
  displayOrder: 0,
};

const describe = (err) => {
  const list = err.cause?.response?.data?.error?.errors;
  return list?.length ? list.map((e) => `${e.field}: ${e.message}`).join(" | ") : err.message;
};

const input = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#a3203c] focus:ring-4 focus:ring-rose-100";

function TopperModal({ item, departments, programs, onClose, onSaved }) {
  const [scope, setScope] = useState(item?.departmentId ? "department" : "stream");
  const [form, setForm] = useState({
    name: item?.name ?? "",
    course: item?.course ?? "",
    stream: item?.stream ?? "",
    departmentId: item?.departmentId ? String(item.departmentId) : "",
    academicYear: item?.academicYear ?? "",
    semester: item?.semester || "Full Year",
    rank: item?.rank ?? "",
    marks: item?.marks ?? "",
    year: item?.year ?? "",
    award: item?.award ?? "",
    imageUrl: item?.imageUrl ?? "",
    displayOrder: item?.displayOrder ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const selectedDepartment = departments.find((d) => String(d._id) === form.departmentId);

  // Course suggestions come from the academic catalogue: the chosen department
  // first, otherwise every programme in the chosen stream.
  const courseOptions = useMemo(() => {
    const departmentIds = new Set(
      scope === "department"
        ? (form.departmentId ? [form.departmentId] : [])
        : form.stream
          ? departments.filter((d) => d.stream === form.stream).map((d) => String(d._id))
          : [],
    );
    const names = programs
      .filter((program) => !departmentIds.size || departmentIds.has(String(program.departmentId)))
      .map((program) => program.name);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  }, [departments, programs, scope, form.departmentId, form.stream]);

  const chooseScope = (next) => {
    setScope(next);
    setError("");
    if (next === "stream") setForm((f) => ({ ...f, departmentId: "" }));
    else setForm((f) => ({ ...f, stream: "" }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Enter the student's name");
      return;
    }
    if (scope === "stream" && !form.stream) {
      setError("Choose the stream this topper belongs to");
      return;
    }
    if (scope === "department" && !form.departmentId) {
      setError("Choose the department this topper belongs to");
      return;
    }
    if (scope === "department" && !form.academicYear.trim()) {
      setError("Enter the academic year, for example 2025-26");
      return;
    }

    setSaving(true);
    setError("");
    const body = {
      name: form.name.trim(),
      course: form.course.trim(),
      stream: scope === "department" ? selectedDepartment?.stream ?? null : form.stream,
      departmentId: scope === "department" ? form.departmentId : null,
      academicYear: scope === "department" ? form.academicYear.trim() : "",
      semester: scope === "department" ? form.semester || "Full Year" : "Full Year",
      rank: form.rank.trim(),
      marks: form.marks.trim(),
      year: form.year.trim(),
      award: form.award.trim(),
      imageUrl: form.imageUrl.trim(),
      displayOrder: Number(form.displayOrder) || 0,
    };
    try {
      if (item) await updateTopper(item._id, body);
      else await createTopper(body);
      onSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form onSubmit={submit} role="dialog" aria-modal="true" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="font-display text-2xl font-bold text-slate-900">{item ? "Edit topper" : "Add topper"}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-3 px-6 py-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Topper level</label>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => chooseScope("stream")}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                  scope === "stream"
                    ? "border-[#a3203c] bg-rose-50 text-[#a3203c]"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span className="block font-semibold">Stream topper</span>
                <span className="text-xs">Shown on the home page</span>
              </button>
              <button
                type="button"
                onClick={() => chooseScope("department")}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                  scope === "department"
                    ? "border-[#a3203c] bg-rose-50 text-[#a3203c]"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span className="block font-semibold">Department topper</span>
                <span className="text-xs">Shown only on that department page</span>
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Student name</label>
            <input value={form.name} onChange={set("name")} className={input} />
          </div>

          {scope === "stream" ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Stream</label>
              <select value={form.stream} onChange={set("stream")} className={input}>
                <option value="">Select a stream</option>
                {STREAMS.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Department</label>
              <select value={form.departmentId} onChange={set("departmentId")} className={input}>
                <option value="">Select a department</option>
                {departments.map((department) => (
                  <option key={department._id} value={department._id}>
                    {department.name}{department.stream ? ` · ${department.stream}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Course</label>
            <input
              value={form.course}
              onChange={set("course")}
              className={input}
              list="topper-course-options"
              placeholder="e.g. B.A. or B.B.A."
            />
            <datalist id="topper-course-options">
              {courseOptions.map((course) => <option key={course} value={course} />)}
            </datalist>
          </div>

          {scope === "department" && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Academic year</label>
                <input
                  value={form.academicYear}
                  onChange={set("academicYear")}
                  className={input}
                  placeholder="e.g. 2025-26"
                />
                <p className="mt-1 text-[11px] text-slate-400">One complete year · two semesters</p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Semester</label>
                <select value={form.semester} onChange={set("semester")} className={input}>
                  {TOPPER_SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
                </select>
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Rank</label>
            <input value={form.rank} onChange={set("rank")} className={input} placeholder="e.g. 1st Rank in SPPU" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Marks</label>
            <input value={form.marks} onChange={set("marks")} className={input} placeholder="e.g. 85.00%" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Year of passing</label>
            <input value={form.year} onChange={set("year")} className={input} placeholder="e.g. 2025" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Award</label>
            <input value={form.award} onChange={set("award")} className={input} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Photo URL</label>
            <input value={form.imageUrl} onChange={set("imageUrl")} className={input} placeholder="https://… or /assets/…" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Display order</label>
            <input type="number" min="0" value={form.displayOrder} onChange={set("displayOrder")} className={input} />
          </div>
          {error && <p role="alert" className="sm:col-span-2 text-xs text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-[#a3203c] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60">
            {saving ? "Saving..." : item ? "Save changes" : "Add topper"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Toppers() {
  const { data, loading, error, reload } = useApiData(() =>
    Promise.all([listToppers(), listDepartments(), listPrograms()])
  );
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const [topperData, departmentData, programData] = data ?? [];
  const rows = topperData?.rows ?? [];
  const departments = useMemo(
    () => [...(departmentData?.rows ?? [])].sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [departmentData],
  );
  const programs = programData?.rows ?? [];
  const departmentById = useMemo(
    () => new Map(departments.map((department) => [String(department._id), department])),
    [departments],
  );

  const toggle = async (row) => {
    try {
      if (row.isActive === false) await updateTopper(row._id, { isActive: true });
      else await deactivateTopper(row._id);
      setToast(`${row.name} ${row.isActive === false ? "shown on" : "removed from"} the public pages`);
      reload();
    } catch (err) {
      setToast(describe(err));
    }
  };

  return (
    <div className="px-1 pb-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-[#a3203c] uppercase">Public website</p>
          <h1 className="font-display text-3xl font-bold text-slate-900">University Toppers</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Stream toppers appear on the home page. Department toppers appear only on that department&apos;s profile page.
          </p>
        </div>
        <button onClick={() => setModal("new")} className="inline-flex items-center gap-2 rounded-lg bg-[#a3203c] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110">
          <Plus size={16} /> Add topper
        </button>
      </div>

      {toast && <p className="mb-4 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{toast}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-rose-600">{describe(error)}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading toppers...</p>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">No toppers yet. Add the first one.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Student</th>
                  <th className="px-5 py-3 font-semibold">Shown on</th>
                  <th className="px-5 py-3 font-semibold">Course</th>
                  <th className="px-5 py-3 font-semibold">Year / rank</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const department = row.departmentId ? departmentById.get(String(row.departmentId)) : null;
                  return (
                    <tr key={row._id} className="border-t border-slate-100">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#a3203c]/10 text-[#a3203c]">
                            <Award size={16} />
                          </span>
                          <div>
                            <p className="font-semibold text-slate-800">{row.name}</p>
                            <p className="text-xs text-slate-500">
                              {row.isActive === false ? "Inactive · " : ""}{row.award || row.marks || ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        {department ? (
                          <span className="inline-flex flex-col">
                            <span className="rounded-full bg-[#142448]/10 px-2.5 py-1 text-xs font-semibold text-[#142448]">
                              {department.name}
                            </span>
                            <span className="mt-1 text-[11px] uppercase tracking-wide text-slate-400">Department</span>
                          </span>
                        ) : (
                          <span className="inline-flex flex-col">
                            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                              {row.stream || "All streams"}
                            </span>
                            <span className="mt-1 text-[11px] uppercase tracking-wide text-slate-400">Home page</span>
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{row.course || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">
                        <p>{row.academicYear || row.year || "—"}</p>
                        <p className="text-xs text-slate-400">
                          {[row.semester, row.rank].filter(Boolean).join(" · ")}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => setModal(row)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label={`Edit ${row.name}`}>
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => toggle(row)} className={`rounded-lg p-2 hover:bg-slate-100 ${row.isActive === false ? "text-emerald-600" : "text-rose-500 hover:bg-rose-50"}`} aria-label={`${row.isActive === false ? "Show" : "Remove"} ${row.name}`}>
                            {row.isActive === false ? <RotateCcw size={16} /> : <X size={16} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <TopperModal
          item={modal === "new" ? null : modal}
          departments={departments}
          programs={programs}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setToast("Saved");
            reload();
          }}
        />
      )}
    </div>
  );
}
