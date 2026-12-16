import { useState } from "react";
import { Plus, Pencil, XCircle, Save, RefreshCw } from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import { fetchAdmissionOptions, fetchFeeStructures, createFeeStructure, updateFeeStructure, deactivateFeeStructure } from "../../../services/admissionAdminApi";

const PURPOSES = ["admission", "exam"];
const DIVISIONS = ["png", "grantable"];
const CATS = ["paying", "nri"];

function rupees(paise) { return Number(paise || 0) / 100; }
function paise(rupeesValue) { const n = Math.round(Number(rupeesValue || 0) * 100); return Number.isFinite(n) ? n : 0; }

const empty = () => ({ purpose: "admission", academicYearId: "", programId: "", yearOfStudy: 1, divisionType: "png", feesCategory: "paying", amountRupees: "", classLabel: "", label: "", isActive: true });

export default function FeeStructuresManager() {
  const { data: options } = useApiData(() => fetchAdmissionOptions());
  const { data, loading, error, reload } = useApiData(() => fetchFeeStructures({ limit: 100 }));
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const years = options?.academicYears || [];
  const programs = options?.programs || [];
  const rows = data?.items || [];

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const startCreate = () => { setEditing("new"); setForm(empty()); setMsg(""); };
  const startEdit = (r) => {
    setEditing(r._id);
    setForm({
      purpose: r.purpose || "admission",
      academicYearId: r.academicYearId?._id || r.academicYearId || "",
      programId: r.programId?._id || r.programId || "",
      yearOfStudy: r.yearOfStudy || 1,
      divisionType: r.divisionType || "png",
      feesCategory: r.feesCategory || "paying",
      amountRupees: rupees(r.amountPaise),
      classLabel: r.classLabel || "",
      label: r.label || "",
      isActive: r.isActive !== false,
    });
    setMsg("");
  };
  const cancel = () => { setEditing(null); setForm(empty()); };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg("");
    try {
      const payload = {
        purpose: form.purpose,
        academicYearId: form.academicYearId,
        programId: form.programId,
        yearOfStudy: Number(form.yearOfStudy || 1),
        divisionType: form.divisionType,
        feesCategory: form.feesCategory,
        amountPaise: paise(form.amountRupees),
        classLabel: form.classLabel || undefined,
        label: form.label || undefined,
        isActive: !!form.isActive,
      };
      if (editing === "new") await createFeeStructure(payload);
      else await updateFeeStructure(editing, payload);
      setMsg("Saved. If an existing fee was already used by payments/applications, a new version was created and the old one was kept for history.");
      setEditing(null);
      reload();
    } catch (err) {
      setMsg(err?.response?.data?.error?.message || err?.message || "Could not save fee structure.");
    } finally { setBusy(false); }
  };

  const deactivate = async (id) => {
    if (busy || !window.confirm("Deactivate this fee structure? Existing snapshots/payments will remain unchanged.")) return;
    setBusy(true); setMsg("");
    try { await deactivateFeeStructure(id); setMsg("Fee structure deactivated."); reload(); }
    catch (err) { setMsg(err?.response?.data?.error?.message || err?.message || "Could not deactivate."); }
    finally { setBusy(false); }
  };

  const nameOfYear = (id) => years.find((y) => String(y._id) === String(id))?.label || String(id || "-").slice(-6);
  const nameOfProgram = (id) => { const p = programs.find((x) => String(x._id) === String(id)); return p ? (p.code ? `${p.code} - ${p.name}` : p.name) : String(id || "-").slice(-6); };

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#172951]">Fee Structures</h3>
          <p className="mt-1 text-sm text-slate-500">Manage admission/exam fee structures. Amounts are stored in paise; existing paid/approved snapshots are preserved.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={reload} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={14}/>Refresh</button>
          <button type="button" onClick={startCreate} className="inline-flex items-center gap-2 rounded-lg bg-[#172951] px-3 py-2 text-sm font-semibold text-white"><Plus size={14}/>Add fee structure</button>
        </div>
      </div>
      {msg && <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{msg}</div>}
      {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message || "Failed to load fee structures."}</div>}

      {editing && (
        <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-3">
          <label className="text-sm">Purpose<select className="mt-1 w-full rounded-lg border px-3 py-2" value={form.purpose} onChange={(e)=>set('purpose',e.target.value)}>{PURPOSES.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
          <label className="text-sm">Academic year<select className="mt-1 w-full rounded-lg border px-3 py-2" value={form.academicYearId} onChange={(e)=>set('academicYearId',e.target.value)} required><option value="">Select</option>{years.map(y=><option key={y._id} value={y._id}>{y.label || y.name}</option>)}</select></label>
          <label className="text-sm">Program<select className="mt-1 w-full rounded-lg border px-3 py-2" value={form.programId} onChange={(e)=>set('programId',e.target.value)} required><option value="">Select</option>{programs.map(p=><option key={p._id} value={p._id}>{p.code ? `${p.code} - ${p.name}` : p.name}</option>)}</select></label>
          <label className="text-sm">Year of study<input type="number" min="1" max="10" className="mt-1 w-full rounded-lg border px-3 py-2" value={form.yearOfStudy} onChange={(e)=>set('yearOfStudy',e.target.value)} /></label>
          <label className="text-sm">Division<select className="mt-1 w-full rounded-lg border px-3 py-2" value={form.divisionType} onChange={(e)=>set('divisionType',e.target.value)}>{DIVISIONS.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
          <label className="text-sm">Fees category<select className="mt-1 w-full rounded-lg border px-3 py-2" value={form.feesCategory} onChange={(e)=>set('feesCategory',e.target.value)}>{CATS.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
          <label className="text-sm">Amount (INR)<input type="number" min="0" step="0.01" className="mt-1 w-full rounded-lg border px-3 py-2" value={form.amountRupees} onChange={(e)=>set('amountRupees',e.target.value)} required /></label>
          <label className="text-sm">Class label<input className="mt-1 w-full rounded-lg border px-3 py-2" value={form.classLabel} onChange={(e)=>set('classLabel',e.target.value)} placeholder="e.g. F.Y. B.A." /></label>
          <label className="text-sm">Label<input className="mt-1 w-full rounded-lg border px-3 py-2" value={form.label} onChange={(e)=>set('label',e.target.value)} placeholder="optional" /></label>
          <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" checked={form.isActive} onChange={(e)=>set('isActive',e.target.checked)} /> Active</label>
          <div className="md:col-span-3 flex gap-2">
            <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white"><Save size={14}/>{busy ? 'Saving...' : 'Save'}</button>
            <button type="button" onClick={cancel} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead><tr className="border-b text-left text-slate-500"><th className="py-2 pr-3">Purpose</th><th className="py-2 pr-3">Program</th><th className="py-2 pr-3">Year</th><th className="py-2 pr-3">Category</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Version</th><th className="py-2 pr-3">Status</th><th className="py-2">Actions</th></tr></thead>
          <tbody>
            {loading && <tr><td className="py-3 text-slate-500" colSpan={8}>Loading...</td></tr>}
            {!loading && rows.length === 0 && <tr><td className="py-3 text-slate-500" colSpan={8}>No fee structures found.</td></tr>}
            {rows.map((r) => (
              <tr key={r._id} className="border-b last:border-0">
                <td className="py-2 pr-3 capitalize">{r.purpose}</td>
                <td className="py-2 pr-3">{nameOfProgram(r.programId?._id || r.programId)}<div className="text-xs text-slate-400">{nameOfYear(r.academicYearId?._id || r.academicYearId)} {r.classLabel ? `? ${r.classLabel}` : ""}</div></td>
                <td className="py-2 pr-3">FY{r.yearOfStudy || 1} / {r.divisionType || 'png'}</td>
                <td className="py-2 pr-3 uppercase">{r.feesCategory}</td>
                <td className="py-2 pr-3 font-medium">?{rupees(r.amountPaise).toLocaleString('en-IN')}</td>
                <td className="py-2 pr-3">v{r.version || 1}</td>
                <td className="py-2 pr-3">{r.isActive ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">Active</span> : <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">Inactive</span>}</td>
                <td className="py-2">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => startEdit(r)} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs"><Pencil size={12}/>Edit</button>
                    {r.isActive && <button type="button" onClick={() => deactivate(r._id)} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs text-red-700"><XCircle size={12}/>Deactivate</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
