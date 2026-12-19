// EnquiryContacts.jsx — College Website Administration module
//
// Styled to match the Notices & Announcements page: gradient hero banner,
// white stat cards, search + filter bar and a white list card with tinted
// action buttons.
// The rows come from the database (/enquiry-contacts/manage); every add, edit, (de)activate and delete is saved there.
// The public Contact page shows the active rows.
//
// Render this inside the existing Website Admin layout (sidebar + topbar come from it).

import { useMemo, useRef, useState } from "react";
import { useApiData } from "../../../hooks/useApiData";
import {
  listManagedEnquiryContacts,
  createEnquiryContact,
  updateEnquiryContact,
  deleteEnquiryContact,
  apiErrorMessage,
  apiFieldErrors,
} from "../../../services/enquiryApi";
import {
  Plus,
  Search,
  Filter,
  ChevronDown,
  PhoneCall,
  CheckCircle2,
  PauseCircle,
  GraduationCap,
  Pencil,
  Power,
  Trash2,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Constants & data mapping                                            */
/* ------------------------------------------------------------------ */

const SERIF = { fontFamily: "'Playfair Display', 'Libre Baskerville', Georgia, serif" };

const LEVELS = ["Undergraduate", "Post Graduate"];

// The server stores the public tab as UG / PG; this page shows the level names.
const LEVEL_OF = { UG: "Undergraduate", PG: "Post Graduate" };
const SECTION_OF = { Undergraduate: "UG", "Post Graduate": "PG" };

/** A database row (/enquiry-contacts/manage) in the shape this page works with. */
const fromApi = (r) => ({
  id: r.id,
  course: r.courseName,
  level: LEVEL_OF[r.section] ?? r.section,
  order: r.displayOrder ?? 0,
  incharges: r.inCharges ?? [],
  phones: r.contacts ?? [],
  active: Boolean(r.isActive),
});

// Server field names -> the form's field names, so a server message shows under the right field.
const FORM_FIELD = { courseName: "course", section: "level", programId: "level", inCharges: "incharges", contacts: "phones", displayOrder: "order" };

const EMPTY_FORM = { course: "", level: "Post Graduate", order: "", incharges: "", phones: "", active: true };

const splitLines = (s) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

// "98220 00000", "9822-000000" and "+91 9822000000" are all saved as 9822000000, as the server does.
const cleanPhone = (p) => p.replace(/[\s-]/g, "").replace(/^(\+91|0091)/, "");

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

// ariaLabel names the row for screen readers ("Edit M.Com"); the visible label stays short.
const ActionButton = ({ icon: Icon, label, ariaLabel, onClick, tone, iconOnly }) => {
  const tones = {
    amber: "bg-orange-50 text-orange-600 hover:bg-orange-100",
    green: "bg-emerald-50 text-emerald-600 hover:bg-emerald-100",
    red: "bg-red-50 text-red-600 hover:bg-red-100",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || label}
      title={label}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/40 ${tones[tone]}`}
    >
      <Icon size={14} />
      {!iconOnly && label}
    </button>
  );
};

const StatusPill = ({ active }) => (
  <span
    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
      active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
    }`}
  >
    {active ? "Active" : "Inactive"}
  </span>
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

const PrimaryButton = ({ children, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="h-10 rounded-xl bg-[#8e1a28] px-5 text-sm font-semibold text-white shadow-md shadow-[#8e1a28]/25 transition hover:bg-[#7a1522] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8e1a28]/50"
  >
    {children}
  </button>
);

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8e1a28]/30";

const Field = ({ label, hint, error, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-semibold text-[#14234b]">{label}</span>
    {children}
    {hint && !error && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    {error && <span className="mt-1 block text-[11px] font-medium text-red-600">{error}</span>}
  </label>
);

/* ------------------------------------------------------------------ */
/* Add / edit form                                                     */
/* ------------------------------------------------------------------ */

const ContactForm = ({ initial, onSave, onError, onClose }) => {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const saving = useRef(false); // one save at a time, however often the button is clicked
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (saving.current) return;
    const incharges = splitLines(form.incharges);
    const phones = splitLines(form.phones).map(cleanPhone);
    const e = {};
    if (!form.course.trim()) e.course = "Enter the course name.";
    if (!(Number(form.order) > 0)) e.order = "Enter an order above 0.";
    if (incharges.length === 0) e.incharges = "Add at least one in-charge.";
    if (phones.length === 0) e.phones = "Add at least one phone number.";
    else if (phones.some((p) => !/^[2-9]\d{9}$/.test(p))) e.phones = "Each phone number must be 10 digits.";
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    saving.current = true;
    try {
      // onSave saves to the server; on a refusal it throws and the server's messages go under their fields.
      await onSave({ ...form, course: form.course.trim(), order: Number(form.order), incharges, phones });
    } catch (err) {
      const fields = {};
      for (const [field, message] of Object.entries(apiFieldErrors(err))) {
        const key = FORM_FIELD[field.split(".")[0]];
        if (key && !fields[key]) fields[key] = message;
      }
      setErrors(fields);
      if (Object.keys(fields).length === 0) onError(err); // nothing to show in the form: the page shows the message
    } finally {
      saving.current = false;
    }
  };

  return (
    <Modal
      title={initial.id ? "Edit Contact" : "Add Contact"}
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit}>{initial.id ? "Save changes" : "Add contact"}</PrimaryButton>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Course name" error={errors.course}>
            <input className={`${inputCls} h-11`} value={form.course} onChange={(e) => set("course", e.target.value)} placeholder="M.Sc Maths" />
          </Field>
        </div>
        <Field label="Level">
          <select className={`${inputCls} h-11`} value={form.level} onChange={(e) => set("level", e.target.value)}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Display order" error={errors.order}>
          <input type="number" min="1" className={`${inputCls} h-11`} value={form.order} onChange={(e) => set("order", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="In-charge" hint="One name per line." error={errors.incharges}>
            <textarea rows={3} className={`${inputCls} py-2.5`} value={form.incharges} onChange={(e) => set("incharges", e.target.value)} placeholder="Dr Sadia Merchant" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Contact numbers" hint="One 10-digit number per line." error={errors.phones}>
            <textarea rows={3} className={`${inputCls} py-2.5`} value={form.phones} onChange={(e) => set("phones", e.target.value)} placeholder="9850814515" />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-[#14234b] sm:col-span-2">
          <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} className="h-4 w-4 accent-[#8e1a28]" />
          Show on the public Contact page
        </label>
      </div>
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function EnquiryContacts() {
  const list = useApiData(listManagedEnquiryContacts);
  const contacts = useMemo(() => (list.data ?? []).map(fromApi), [list.data]);
  const busy = useRef(new Set()); // rows with a change on its way, so a double click sends it once
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [level, setLevel] = useState("all");
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState("");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter(
        (c) =>
          (status === "all" || (status === "active") === c.active) &&
          (level === "all" || c.level === level) &&
          (!q || [c.course, ...c.incharges, ...c.phones].some((v) => v.toLowerCase().includes(q)))
      )
      .sort((a, b) => a.level.localeCompare(b.level) * -1 || a.order - b.order); // Post Graduate first, then by order
  }, [contacts, query, status, level]);

  // Throws when the server refuses; the form shows the server's messages.
  const saveContact = async (data) => {
    const body = {
      courseName: data.course,
      section: SECTION_OF[data.level],
      inCharges: data.incharges,
      contacts: data.phones,
      displayOrder: data.order,
      isActive: data.active,
    };
    if (data.id) await updateEnquiryContact(data.id, body);
    else await createEnquiryContact(body);
    notify(data.id ? "Contact updated." : "Contact added.");
    setForm(null);
    list.refresh();
  };

  const showError = (err) => notify(apiErrorMessage(err));

  // Runs one change for a row and reloads the list; a second click while it runs does nothing.
  const change = async (id, request, done) => {
    if (busy.current.has(id)) return;
    busy.current.add(id);
    try {
      await request();
      notify(done);
      list.refresh();
    } catch (err) {
      showError(err);
    } finally {
      busy.current.delete(id);
    }
  };

  const toggleActive = (c) =>
    change(c.id, () => updateEnquiryContact(c.id, { isActive: !c.active }), c.active ? "Contact deactivated." : "Contact activated.");

  const confirmDelete = () => {
    const { id } = deleting;
    setDeleting(null);
    change(id, () => deleteEnquiryContact(id), "Contact deleted.");
  };

  const openEdit = (c) => setForm({ ...c, order: String(c.order), incharges: c.incharges.join("\n"), phones: c.phones.join("\n") });

  const stats = [
    { label: "Total Contacts", value: contacts.length, icon: PhoneCall, tint: "bg-purple-50 text-purple-600" },
    { label: "Active", value: contacts.filter((c) => c.active).length, icon: CheckCircle2, tint: "bg-emerald-50 text-emerald-600" },
    { label: "Inactive", value: contacts.filter((c) => !c.active).length, icon: PauseCircle, tint: "bg-orange-50 text-orange-500" },
    { label: "Post Graduate", value: contacts.filter((c) => c.level === "Post Graduate").length, icon: GraduationCap, tint: "bg-blue-50 text-blue-600" },
  ];

  return (
    <div className="min-h-full space-y-6 bg-[#fbf6f4] px-4 py-6 sm:px-8">
      {/* Hero banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#1e3a64] via-[#3d2a52] to-[#7d0016] px-6 py-7 shadow-lg sm:px-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium uppercase text-white/80">Website Management / Public Website</p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl" style={SERIF}>
              Enquiry Contacts
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85">
              The course in-charges and phone numbers shown on the public Contact page. Only active rows are shown there.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm({ ...EMPTY_FORM, order: String(Math.max(0, ...contacts.map((c) => c.order)) + 1) })}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-[#14234b] shadow-md transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:self-center"
          >
            <Plus size={18} /> Add Contact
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
            placeholder="Search by course, in-charge or phone number…"
            className={`${inputCls} h-12 pl-11 pr-4`}
          />
        </div>
        <div className="relative lg:w-52">
          <Filter size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} h-12 appearance-none pl-11 pr-9`}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
        <div className="relative lg:w-52">
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${inputCls} h-12 appearance-none px-4 pr-9`}>
            <option value="all">All Levels</option>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </section>

      {/* List header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#14234b]" style={SERIF}>
            All Contacts
          </h2>
          <p className="mt-1 text-sm text-slate-500">Manage the contacts shown on the public Contact page</p>
        </div>
        <p className="text-sm text-slate-500">
          {rows.length} {rows.length === 1 ? "result" : "results"}
        </p>
      </div>

      {/* Contacts table */}
      <section className="overflow-hidden rounded-2xl bg-white shadow-[0_2px_14px_rgba(20,35,75,0.07)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-6 py-4">Course Name</th>
                <th className="px-6 py-4">In-charge</th>
                <th className="px-6 py-4">Contact</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-14 text-center text-sm text-slate-500" role={list.error ? "alert" : undefined}>
                    {list.loading
                      ? "Loading contacts…"
                      : list.error
                        ? `Could not load the contacts: ${apiErrorMessage(list.error)}`
                        : "No contacts match your search. Clear the filters or add a new contact."}
                  </td>
                </tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className={`align-top transition hover:bg-[#fbf6f4] ${c.active ? "" : "opacity-70"}`}>
                    <td className="px-6 py-4">
                      <p className="font-semibold text-[#14234b]">{c.course}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {c.level} · order {c.order}
                      </p>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-700">
                      {c.incharges.map((n) => (
                        <p key={n} className="leading-6">
                          {n}
                        </p>
                      ))}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-700">
                      {c.phones.map((p) => (
                        <p key={p} className="leading-6">
                          {p}
                        </p>
                      ))}
                    </td>
                    <td className="px-6 py-4">
                      <StatusPill active={c.active} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <ActionButton icon={Pencil} label="Edit" ariaLabel={`Edit ${c.course}`} tone="amber" onClick={() => openEdit(c)} />
                        <ActionButton
                          icon={Power}
                          label={c.active ? "Deactivate" : "Activate"}
                          ariaLabel={`${c.active ? "Deactivate" : "Activate"} ${c.course}`}
                          tone={c.active ? "red" : "green"}
                          onClick={() => toggleActive(c)}
                        />
                        <ActionButton icon={Trash2} label="Delete" ariaLabel={`Delete ${c.course}`} tone="red" iconOnly onClick={() => setDeleting(c)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modals */}
      {form && <ContactForm initial={form} onSave={saveContact} onError={showError} onClose={() => setForm(null)} />}

      {deleting && (
        <Modal
          title="Delete contact?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <GhostButton onClick={() => setDeleting(null)}>Cancel</GhostButton>
              <button type="button" onClick={confirmDelete} className="h-10 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700">
                Delete contact
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-[#14234b]">{deleting.course}</span> will be removed from the Contact page. This can't be undone. To hide it without deleting, use Deactivate instead.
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