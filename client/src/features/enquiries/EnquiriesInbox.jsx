import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Eye, X, ChevronLeft, ChevronRight, Inbox, Loader2, Phone, Mail } from "lucide-react";
import { useApiData } from "../../hooks/useApiData";
import { listEnquiries, getEnquiry, updateEnquiry, apiErrorMessage } from "../../services/enquiryApi";

/*
 * Enquiries sent from the public Contact page.
 * The same screen is used by the HOD (their department and section only) and the
 * Super Admin (every enquiry). The server decides what each user may see; this page never filters by role.
 * A notification links here with ?ref=<reference number>, which opens that enquiry directly.
 */

const STATUS_LABELS = {
  new: "New",
  assigned: "Assigned",
  needsAssignment: "Needs Assignment",
  inProgress: "In Progress",
  resolved: "Resolved",
};

const STATUS_STYLES = {
  new: "border-slate-200 bg-slate-50 text-slate-700",
  assigned: "border-blue-200 bg-blue-50 text-blue-700",
  needsAssignment: "border-amber-200 bg-amber-50 text-amber-800",
  inProgress: "border-indigo-200 bg-indigo-50 text-indigo-700",
  resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const PAGE_SIZE = 20;

const when = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status] || STATUS_STYLES.new}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export default function EnquiriesInbox({ title = "Student Enquiries" }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const reference = searchParams.get("ref") || "";
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const params = { page, limit: PAGE_SIZE, ...(status ? { status } : {}), ...(query ? { search: query } : {}), ...(reference ? { reference } : {}) };
  const list = useApiData(() => listEnquiries(params), JSON.stringify(params));
  const rows = list.data?.rows ?? [];
  const totalPages = Math.max(1, list.data?.meta?.totalPages || 1);

  // Opened from a notification: show that enquiry straight away.
  useEffect(() => {
    const found = list.data?.rows;
    if (reference && found?.length === 1) setOpenId(found[0]._id);
  }, [reference, list.data]);

  const clearReference = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("ref");
    setSearchParams(next, { replace: true });
  };

  const submitSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setQuery(search.trim());
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-7">
      <div>
       
        <p className="mt-1 text-sm text-slate-500">Enquiries sent through the public Contact page enquiry form.</p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <form onSubmit={submitSearch} className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, name, email or course"
            aria-label="Search enquiries"
            className="w-full rounded-xl border border-slate-200 bg-[#fbf7f0]/50 py-2.5 pl-9 pr-3 text-sm text-slate-700 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/10"
          />
        </form>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          aria-label="Filter by status"
          className="rounded-xl border border-slate-200 bg-[#fbf7f0]/50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/10"
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      {reference && (
        <p className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          Showing enquiry {reference}
          <button type="button" onClick={clearReference} className="font-semibold underline">Show all enquiries</button>
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {list.loading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" /> Loading enquiries…
          </p>
        ) : list.error ? (
          <p role="alert" className="py-14 text-center text-sm text-rose-700">Could not load enquiries: {list.error.message}</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-sm text-slate-500">
            <Inbox size={28} className="text-slate-300" />
            No enquiries found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#fbf7f0] text-xs uppercase tracking-wide text-[#14234b]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Reference</th>
                  <th className="px-5 py-3 font-semibold">Visitor</th>
                  <th className="px-5 py-3 font-semibold">Department / Course</th>
                  <th className="px-5 py-3 font-semibold">Submitted</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-center font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row._id} className="transition-colors hover:bg-[#fbf7f0]/70">
                    <td className="px-5 py-4 font-semibold text-[#14234b]">{row.referenceNumber || "—"}</td>
                    <td className="px-5 py-4 text-slate-700">{row.name}</td>
                    <td className="px-5 py-4 text-slate-600">
                      <div className="font-medium text-slate-700">{row.departmentName || "Other / General"}</div>
                      <div className="text-xs text-slate-500">{row.programName || "General enquiry"}</div>
                    </td>
                    <td className="px-5 py-4 text-slate-600">{when(row.createdAt)}</td>
                    <td className="px-5 py-4"><StatusBadge status={row.status} /></td>
                    <td className="px-5 py-4 text-center">
                      <button
                        type="button"
                        onClick={() => setOpenId(row._id)}
                        aria-label={`View enquiry ${row.referenceNumber || row.name}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#14234b]/20 bg-white px-3 py-2 text-xs font-semibold text-[#14234b] transition hover:border-[#8e1a28] hover:bg-[#8e1a28] hover:text-white"
                      >
                        <Eye size={15} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-slate-600">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page" className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
          Page {page} of {totalPages}
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page" className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
        </div>
      )}

      {openId && (
        <EnquiryDetail
          id={openId}
          onClose={() => setOpenId(null)}
          onSaved={() => list.refresh()}
        />
      )}
    </div>
  );
}

function EnquiryDetail({ id, onClose, onSaved }) {
  const detail = useApiData(() => getEnquiry(id), id);
  const [row, setRow] = useState(null);
  const [nextStatus, setNextStatus] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  useEffect(() => {
    if (detail.data) {
      setRow(detail.data);
      setNextStatus(detail.data.status);
    }
  }, [detail.data]);

  const save = async () => {
    if (!row) return;
    const body = {};
    if (nextStatus && nextStatus !== row.status) body.status = nextStatus;
    if (note.trim()) body.note = note.trim();
    if (!Object.keys(body).length) {
      setMessage({ type: "error", text: "Change the status or write a note first." });
      return;
    }
    setSaving(true);
    setMessage({ type: "", text: "" });
    try {
      const updated = await updateEnquiry(row._id, body);
      setRow(updated);
      setNextStatus(updated.status);
      setNote("");
      setMessage({ type: "success", text: "Saved." });
      onSaved();
    } catch (err) {
      setMessage({ type: "error", text: apiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Enquiry details"
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#14234b] p-5 text-white">
          <div>
            <h3 className="text-lg font-bold">New Student Enquiry</h3>
            <p className="text-sm text-white/80">{row?.referenceNumber || "Loading…"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close enquiry details" className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20">
            <X size={20} />
          </button>
        </div>

        {detail.loading && !row ? (
          <p role="status" className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>
        ) : detail.error && !row ? (
          <p role="alert" className="p-6 text-sm text-rose-700">Could not open this enquiry: {detail.error.message}</p>
        ) : row ? (
          <div className="space-y-5 p-5">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-slate-200 bg-[#fbf7f0]/70 p-4 sm:grid-cols-2">
              <Item label="Visitor" value={row.name} />
              <Item label="Status" value={<StatusBadge status={row.status} />} />
              <Item label="Mobile" value={row.phone ? <a className="inline-flex items-center gap-1 text-[#172951] hover:underline" href={`tel:+91${row.phone}`}><Phone size={13} />{row.phone}</a> : "—"} />
              <Item label="Email" value={<a className="inline-flex items-center gap-1 break-all text-[#172951] hover:underline" href={`mailto:${row.email}`}><Mail size={13} />{row.email}</a>} />
              <Item label="Department" value={row.departmentName || "Other / General"} />
              <Item label="Course of interest" value={row.programName || "General enquiry"} />
              <Item label="Submitted" value={when(row.createdAt)} />
              <Item label="Reference number" value={row.referenceNumber || "—"} />
            </dl>

            <div>
              <h4 className="mb-2 text-sm font-bold text-[#172951]">Enquiry message</h4>
              <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-100 p-4 text-sm text-slate-700">{row.message}</p>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-bold text-[#172951]">Internal notes <span className="font-normal text-slate-400">(not visible to the visitor)</span></h4>
              {row.notes?.length ? (
                <ul className="space-y-2">
                  {row.notes.map((n) => (
                    <li key={n._id} className="rounded-xl border border-slate-100 p-3 text-sm">
                      <p className="whitespace-pre-wrap break-words text-slate-700">{n.text}</p>
                      <p className="mt-1 text-xs text-slate-400">{n.byName || "Staff"} · {when(n.at)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-400">No notes yet.</p>
              )}
            </div>

            <div className="grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-[200px_1fr]">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-slate-500">Update status</span>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  aria-label="Update status"
                  className="w-full rounded-xl border border-slate-200 bg-[#fbf7f0]/50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/10"
                >
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-slate-500">Add an internal note (optional)</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  aria-label="Internal note"
                  className="w-full rounded-xl border border-slate-200 bg-[#fbf7f0]/50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/10"
                />
              </label>
            </div>

            {message.text && (
              <p role={message.type === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-2.5 text-sm ${message.type === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
                {message.text}
              </p>
            )}

            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50">Close</button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#14234b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#8e1a28] disabled:opacity-60"
              >
                {saving && <Loader2 size={15} className="animate-spin" />} Save
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Item({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-[#14234b]">{value}</dd>
    </div>
  );
}
