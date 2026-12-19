import { useEffect, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import Modal from "../../../components/ui/Modal";
import { useApiData } from "../../../hooks/useApiData";
import { addAdmissionFeeStructure, fetchAdmissionOptions, fetchCourseSubjects } from "../../../services/admissionAdminApi";

/*
 * Fees & Payments > "+": add the admission fee of a course in two steps. First the subjects of the course (it needs at
 * least one; its own subjects are listed with the Major ones ticked, and a missing one can be typed), then the fee amount. Nothing is saved until the last button; the server saves subjects and fee together.
 */

// The same lists as server/src/utils/constants.js (the server refuses any other value).
const DIVISIONS = ["P.N.G.", "Grantable"];
const FEES_CATEGORIES = ["PAYING", "OTHER STATE", "N.R.I.", "SAARC", "FOREIGNER", "PM J&K SCH."];
const FREE_CATEGORY = "PM J&K SCH.";
const CATEGORIES = {
  major: "Major", minor: "Minor", openElective: "Open Elective (OE)", vsc: "Vocational Skill (VSC)", sec: "Skill Enhancement (SEC)",
  aec: "Ability Enhancement (AEC)", iks: "Indian Knowledge System (IKS)", vec: "Value Education (VEC)", ccProject: "Co-curricular / Project (CC)",
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#8E0018] focus:ring-2 focus:ring-red-100 disabled:bg-slate-50";

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}

export default function AddFeeStructure({ onClose, onSaved }) {
  const { data: options, loading, error: optionsError } = useApiData(() => fetchAdmissionOptions());
  const [step, setStep] = useState(1);
  const [programId, setProgramId] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState(1);
  const [subjects, setSubjects] = useState(null); // the subjects of the course and year; null while not known
  const [picked, setPicked] = useState([]); // ids ticked in the list
  const [added, setAdded] = useState([]); // typed by hand
  const [typing, setTyping] = useState(false);
  const [semester, setSemester] = useState(1); // the semester whose list is shown
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [draft, setDraft] = useState({ code: "", name: "", semester: 1, category: "major" });
  const [fee, setFee] = useState({ academicYearId: "", divisionType: DIVISIONS[0], feesCategory: FEES_CATEGORIES[0], amount: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const programs = options?.programs || [];
  const years = options?.academicYears || [];
  const program = programs.find((p) => String(p._id) === programId);
  const academicYearId = fee.academicYearId || String((years.find((y) => y.status === "current") || years[0])?._id || "");
  const semesters = [yearOfStudy * 2 - 1, yearOfStudy * 2];
  const chosen = [...(subjects || []).filter((s) => picked.includes(s.id)), ...added];
  const inSemester = (subjects || []).filter((s) => s.semester === semester);
  const query = search.trim().toLowerCase();
  const shown = inSemester.filter((s) =>
    (!type || s.category === type) && (!query || [s.code, s.name].some((text) => text.toLowerCase().includes(query))));

  useEffect(() => {
    if (!programId) return undefined;
    let live = true;
    setSubjects(null);
    fetchCourseSubjects({ programId, yearOfStudy })
      .then((list) => {
        if (!live) return;
        setSubjects(list);
        setPicked(list.filter((s) => s.category === "major").map((s) => s.id));
        setTyping(list.length === 0); // nothing to tick: the subjects have to be typed
      })
      .catch((err) => live && setError(err.message));
    return () => { live = false; };
  }, [programId, yearOfStudy]);

  // Subjects typed for one course or year do not belong to another.
  const chooseClass = (nextProgram, nextYear) => {
    setProgramId(nextProgram);
    setYearOfStudy(nextYear);
    setAdded([]);
    setPicked([]);
    setSemester(nextYear * 2 - 1);
    setSearch("");
    setType("");
    setDraft((d) => ({ ...d, semester: nextYear * 2 - 1 }));
    setError("");
  };

  const toggle = (id) => {
    setError("");
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };

  const addSubject = () => {
    const code = draft.code.trim().toUpperCase();
    const name = draft.name.trim();
    if (!code || name.length < 2) return setError("Enter the subject code and name.");
    if ([...subjects, ...added].some((s) => s.code === code && s.semester === draft.semester)) return setError(`${code} is already in the list for that semester.`);
    setAdded([...added, { ...draft, code, name }]);
    setDraft({ ...draft, code: "", name: "" });
    return setError("");
  };

  const next = () => {
    if (!programId) return setError("Choose a course.");
    if (!subjects) return undefined; // still loading
    if (draft.code.trim() || draft.name.trim()) return setError('Press "Add subject" to add the subject you typed, or clear it.');
    if (!chosen.length) return setError(subjects.length ? "Tick at least one subject." : "Add at least one subject first. The fee is added after it.");
    setError("");
    return setStep(2);
  };

  const save = async () => {
    const amountPaise = Math.round(Number(fee.amount) * 100);
    const free = fee.feesCategory === FREE_CATEGORY;
    if (fee.amount === "" || !Number.isFinite(amountPaise) || amountPaise < (free ? 0 : 1)) return setError("Enter the fee amount in rupees.");
    setError("");
    setSaving(true);
    try {
      await addAdmissionFeeStructure({
        academicYearId, programId, yearOfStudy, divisionType: fee.divisionType, feesCategory: fee.feesCategory, amountPaise,
        subjectIds: picked, subjects: added,
      });
      onSaved(program.name);
    } catch (err) {
      const details = err.cause?.response?.data?.error?.errors;
      setError(details?.length ? details.map((d) => d.message).join(" ") : err.message);
      setSaving(false);
    }
    return undefined;
  };

  const secondary = "rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100";
  const primary = "rounded-xl bg-[#8E0018] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#720014] disabled:opacity-60";

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Add fee structure"
      description={step === 1 ? "Step 1 of 2: the course and its subjects" : "Step 2 of 2: the fee amount"}
      footer={step === 1 ? (
        <>
          <button type="button" className={secondary} onClick={onClose}>Cancel</button>
          <button type="button" className={primary} onClick={next} disabled={loading || (programId && !subjects)}>Next: fee amount</button>
        </>
      ) : (
        <>
          <button type="button" className={secondary} onClick={() => { setStep(1); setError(""); }} disabled={saving}>Back</button>
          <button type="button" className={primary} onClick={save} disabled={saving}>{saving ? "Saving..." : "Save fee structure"}</button>
        </>
      )}
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto p-1">
        {step === 1 ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
              <Field label="Course *">
                <select className={inputClass} value={programId} onChange={(e) => chooseClass(e.target.value, 1)}>
                  <option value="">{loading ? "Loading courses..." : "Select a course"}</option>
                  {programs.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="Year of study *">
                <select className={inputClass} value={yearOfStudy} disabled={!program} onChange={(e) => chooseClass(programId, Number(e.target.value))}>
                  {Array.from({ length: program?.durationYears || 1 }, (_, i) => i + 1).map((y) => <option key={y} value={y}>Year {y}</option>)}
                </select>
              </Field>
            </div>

            {programId && !subjects && !error && <p className="text-sm text-slate-500">Loading subjects...</p>}

            {programId && subjects && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#172951]">Subjects of {program.name}, Year {yearOfStudy}</p>
                  <div className="flex gap-1.5">
                    {semesters.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={semester === s}
                        onClick={() => setSemester(s)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${semester === s ? "bg-[#172951] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                      >
                        Semester {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input aria-label="Search subjects" className={`${inputClass} pl-9`} placeholder="Search by code or subject" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                  <select aria-label="Filter by subject type" className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">All subject types</option>
                    {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                {shown.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500">
                    {inSemester.length ? "No subject matches your search." : `This course has no subjects in semester ${semester} yet.`}
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100">
                    {shown.map((s) => (
                      <li key={s.id}>
                        <label className="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                          <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#8E0018]" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
                          <span className="min-w-0">
                            <span className="block text-slate-800"><span className="font-semibold text-[#172951]">{s.code}</span> - {s.name}</span>
                            <span className="block text-xs text-slate-500">
                              {CATEGORIES[s.category]}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-slate-500">{semesters.map((s) => `Semester ${s}: ${chosen.filter((x) => x.semester === s).length} selected`).join(" · ")}. Major subjects are already ticked. Only ticked subjects are listed under this fee.</p>
                {added.length > 0 && (
                  <ul aria-label="Subjects added by hand" className="flex flex-wrap gap-1.5">
                    {added.map((s) => (
                      <li key={`${s.semester}-${s.code}`} className="inline-flex items-center gap-1 rounded-full bg-red-50 py-1 pl-3 pr-1 text-xs font-semibold text-[#8E0018]">
                        {s.code} - {s.name} (Sem {s.semester})
                        <button type="button" aria-label={`Remove ${s.name}`} onClick={() => setAdded(added.filter((x) => x !== s))} className="rounded-full p-1 hover:bg-red-100">
                          <X size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {!typing && (
                  <button type="button" onClick={() => setTyping(true)} className="text-xs font-semibold text-[#8E0018] underline">Subject not in the list? Add it by hand</button>
                )}
              </div>
            )}

            {programId && subjects && typing && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                <p className="text-sm font-bold text-[#172951]">New subject</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_2fr]">
                  <Field label="Subject code">
                    <input className={inputClass} maxLength={30} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
                  </Field>
                  <Field label="Subject name">
                    <input className={inputClass} maxLength={160} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                  </Field>
                  <Field label="Semester">
                    <select className={inputClass} value={draft.semester} onChange={(e) => setDraft({ ...draft, semester: Number(e.target.value) })}>
                      {semesters.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                    </select>
                  </Field>
                  <Field label="Subject type">
                    <select className={inputClass} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                      {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </Field>
                </div>
                <button type="button" onClick={addSubject} className="inline-flex items-center gap-1.5 rounded-lg border border-[#8E0018] px-3 py-2 text-xs font-semibold text-[#8E0018] hover:bg-red-50">
                  <Plus size={14} /> Add subject
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-bold text-[#172951]">{program.name}, Year {yearOfStudy}</p>
              <p className="mt-1 text-xs text-slate-500">
                Subjects: {chosen.map((s) => `${s.code} - ${s.name}`).join(", ")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Academic year *">
                <select className={inputClass} value={academicYearId} onChange={(e) => setFee({ ...fee, academicYearId: e.target.value })}>
                  {years.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}
                </select>
              </Field>
              <Field label="Division *">
                <select className={inputClass} value={fee.divisionType} onChange={(e) => setFee({ ...fee, divisionType: e.target.value })}>
                  {DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Fees category *">
                <select className={inputClass} value={fee.feesCategory} onChange={(e) => setFee({ ...fee, feesCategory: e.target.value })}>
                  {FEES_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Fee amount for the year (₹) *">
                <input className={inputClass} type="number" min="0" step="0.01" value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} />
              </Field>
            </div>
          </>
        )}
        {(error || optionsError) && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error || optionsError.message}</p>
        )}
      </div>
    </Modal>
  );
}
