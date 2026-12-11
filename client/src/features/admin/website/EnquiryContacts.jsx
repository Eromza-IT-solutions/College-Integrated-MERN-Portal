import { useMemo, useState } from "react";
import { Plus, Pencil, X, Loader2, PhoneCall, Power } from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import {
  listManagedEnquiryContacts,
  createEnquiryContact,
  updateEnquiryContact,
  fetchEnquiryOptions,
  apiErrorMessage,
  apiFieldErrors,
} from "../../../services/enquiryApi";

/*
 * Website Admin > Enquiry Contacts: the "Course Name / In-charge / Contact" table on the public Contact page.
 * The public page reads exactly these rows (active ones only). Rows are deactivated, never deleted.
 * The in-charge listed here is who visitors phone; form enquiries go to the department HOD instead.
 */

const SECTION_LABELS = { UG: "Undergraduate", PG: "Post Graduate" };
const EMPTY = { courseName: "", section: "UG", programId: "", inCharges: "", contacts: "", displayOrder: "0", isActive: true };
const lines = (text) => text.split(/\r?\n|,/).map((v) => v.trim()).filter(Boolean);

export default function EnquiryContacts() {
  const list = useApiData(listManagedEnquiryContacts);
  const options = useApiData(fetchEnquiryOptions);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, row = edit
  const [filter, setFilter] = useState("All");
  const [toast, setToast] = useState({ type: "", text: "" });
  const [busyId, setBusyId] = useState(null);

  const rows = useMemo(() => {
    const all = list.data ?? [];
    return filter === "All" ? all : all.filter((r) => r.section === filter);
  }, [list.data, filter]);

  const notify = (type, text) => {
    setToast({ type, text });
    window.setTimeout(() => setToast({ type: "", text: "" }), 4000);
  };

  const toggleActive = async (row) => {
    setBusyId(row.id);
    try {
      await updateEnquiryContact(row.id, { isActive: !row.isActive });
      notify("success", row.isActive ? `"${row.courseName}" is now hidden from the public page.` : `"${row.courseName}" is now shown on the public page.`);
      list.refresh();
    } catch (err) {
      notify("error", apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold text-eromza-text">Enquiry Contacts</h1>
          <p className="mt-1 text-sm text-eromza-muted">
            The course in-charges and phone numbers shown on the public Contact page. Only active rows are shown there.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({})}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-eromza-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
        >
          <Plus size={16} /> Add contact
        </button>
      </div>

      {toast.text && (
        <p role={toast.type === "error" ? "alert" : "status"} className={`rounded-lg px-4 py-2.5 text-sm ${toast.type === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
          {toast.text}
        </p>
      )}

      <div className="rounded-card border border-eromza-border bg-white shadow-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-eromza-border px-4 py-3">
          {["All", "UG", "PG"].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filter === key ? "bg-eromza-accent text-white" : "bg-eromza-bg text-eromza-muted hover:text-eromza-text"}`}
            >
              {key === "All" ? "All" : SECTION_LABELS[key]}
            </button>
          ))}
        </div>

        {list.loading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-14 text-sm text-eromza-muted"><Loader2 size={16} className="animate-spin" /> Loading contacts…</p>
        ) : list.error ? (
          <p role="alert" className="py-14 text-center text-sm text-rose-700">Could not load the contact list: {list.error.message}</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-sm text-eromza-muted">
            <PhoneCall size={28} className="text-eromza-border" />
            No contacts yet. Add the verified course in-charges and their numbers.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-eromza-bg text-xs uppercase tracking-wide text-eromza-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Course Name</th>
                  <th className="px-4 py-3 font-semibold">In-charge</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-eromza-border">
                {rows.map((row) => (
                  <tr key={row.id} className={row.isActive ? "" : "bg-slate-50/70 text-eromza-muted"}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-eromza-text">{row.courseName}</div>
                      <div className="text-xs text-eromza-subtle">
                        {SECTION_LABELS[row.section]} · order {row.displayOrder}
                        {row.program ? ` · linked to ${row.program.name}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">{row.inCharges.map((n, i) => <div key={`${n}-${i}`}>{n}</div>)}</td>
                    <td className="px-4 py-3 align-top">
                      {row.contacts.map((c, i) => (
                        <div key={`${c}-${i}`}><a href={`tel:+91${c}`} className="hover:text-eromza-accent hover:underline">{c}</a></div>
                      ))}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${row.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {row.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(row)}
                          aria-label={`Edit ${row.courseName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-eromza-border px-2.5 py-1.5 text-xs font-semibold text-eromza-text hover:border-eromza-accent hover:text-eromza-accent"
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleActive(row)}
                          disabled={busyId === row.id}
                          aria-label={`${row.isActive ? "Deactivate" : "Activate"} ${row.courseName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-eromza-border px-2.5 py-1.5 text-xs font-semibold text-eromza-text hover:border-eromza-accent hover:text-eromza-accent disabled:opacity-50"
                        >
                          <Power size={13} /> {row.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <ContactModal
          row={editing.id ? editing : null}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); notify("success", text); list.refresh(); }}
        />
      )}
    </div>
  );
}

function ContactModal({ row, options, onClose, onSaved }) {
  const [form, setForm] = useState(() =>
    row
      ? {
          courseName: row.courseName,
          section: row.section,
          programId: row.program?.id || "",
          inCharges: row.inCharges.join("\n"),
          contacts: row.contacts.join("\n"),
          displayOrder: String(row.displayOrder ?? 0),
          isActive: row.isActive,
        }
      : EMPTY,
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const departments = options.data?.departments ?? [];
  const programs = options.data?.programs ?? [];
  const linked = programs.find((p) => p.id === form.programId);

  const set = (name) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => {
      const next = { ...f, [name]: value };
      if (name === "programId") {
        const program = programs.find((p) => p.id === value);
        if (program) next.section = program.section;
      }
      return next;
    });
    setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const save = async (e) => {
    e.preventDefault();
    const local = {};
    if (form.courseName.trim().length < 2) local.courseName = "Enter the course name.";
    if (!lines(form.inCharges).length) local.inCharges = "Add at least one in-charge.";
    const numbers = lines(form.contacts).map((c) => c.replace(/[\s-]/g, "").replace(/^\+91/, ""));
    if (!numbers.length) local.contacts = "Add at least one contact number.";
    else if (numbers.some((c) => !/^[2-9]\d{9}$/.test(c))) local.contacts = "Each number must have 10 digits.";
    setErrors(local);
    if (Object.keys(local).length) return;

    const body = {
      courseName: form.courseName.trim(),
      inCharges: lines(form.inCharges),
      contacts: numbers,
      displayOrder: Number(form.displayOrder) || 0,
      isActive: form.isActive,
      programId: form.programId || null,
      ...(form.programId ? {} : { section: form.section }),
    };
    setSaving(true);
    setFormError("");
    try {
      if (row) await updateEnquiryContact(row.id, body);
      else await createEnquiryContact(body);
      onSaved(row ? "Contact updated." : "Contact added.");
    } catch (err) {
      const fields = apiFieldErrors(err);
      const mapped = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k.split(".")[0], v]));
      setErrors(mapped);
      // Field problems are shown under their fields; the banner carries the general message.
      setFormError(Object.keys(mapped).length ? err.message : apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const input = (name) =>
    `w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-eromza-accent ${errors[name] ? "border-rose-400" : "border-eromza-border"}`;
  const Err = ({ name }) => (errors[name] ? <p className="mt-1 text-xs text-rose-600">{errors[name]}</p> : null);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={row ? "Edit contact" : "Add contact"}
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-card bg-white p-6 shadow-card"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-eromza-text">{row ? "Edit contact" : "Add contact"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-eromza-muted hover:bg-eromza-bg"><X size={18} /></button>
        </div>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-eromza-text">Course name (as shown on the website)</span>
          <input value={form.courseName} onChange={set("courseName")} maxLength={160} className={input("courseName")} />
          <Err name="courseName" />
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-eromza-text">Linked programme (optional)</span>
          <select value={form.programId} onChange={set("programId")} className={input("programId")}>
            <option value="">Not linked</option>
            {departments.map((d) => {
              const own = programs.filter((p) => p.departmentId === d.id);
              return own.length ? (
                <optgroup key={d.id} label={d.name}>
                  {own.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              ) : null;
            })}
          </select>
          {options.error && <p className="mt-1 text-xs text-eromza-muted">Programmes could not be loaded; you can still save without a link.</p>}
          <Err name="programId" />
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-eromza-text">Public tab</span>
          <select value={form.section} onChange={set("section")} disabled={Boolean(linked)} className={input("section")}>
            <option value="UG">Undergraduate</option>
            <option value="PG">Post Graduate</option>
          </select>
          {linked && <p className="mt-1 text-xs text-eromza-muted">Set from the linked programme ({linked.level}).</p>}
          <Err name="section" />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-eromza-text">In-charge (one per line)</span>
            <textarea rows={3} value={form.inCharges} onChange={set("inCharges")} className={input("inCharges")} />
            <Err name="inCharges" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-eromza-text">Contact numbers (one per line)</span>
            <textarea rows={3} value={form.contacts} onChange={set("contacts")} inputMode="tel" className={input("contacts")} />
            <Err name="contacts" />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-eromza-text">Display order</span>
            <input type="number" min={0} max={9999} value={form.displayOrder} onChange={set("displayOrder")} className={input("displayOrder")} />
          </label>
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium text-eromza-text">
            <input type="checkbox" checked={form.isActive} onChange={set("isActive")} className="h-4 w-4" />
            Show on the public Contact page
          </label>
        </div>

        {formError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-eromza-border px-4 py-2.5 text-sm font-semibold text-eromza-muted hover:bg-eromza-bg">Cancel</button>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-eromza-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {saving && <Loader2 size={15} className="animate-spin" />} {row ? "Save changes" : "Add contact"}
          </button>
        </div>
      </form>
    </div>
  );
}
