import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarClock, CheckCircle, Clock, Eye, Inbox, Mail, X, XCircle } from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import { decideInstallmentRequest, fetchInstallmentRequests } from "../../../services/installmentsApi";
import { formatDay, rupeesOf } from "./admissionData";

const money = (paise) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(rupeesOf(paise));

const STATUS = {
  requested: { label: "Pending", style: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", style: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Rejected", style: "bg-red-50 text-red-700" },
  closed: { label: "Closed", style: "bg-slate-100 text-slate-700" },
};
const FILTERS = [["requested", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"], ["", "All"]];
const PAGE_SIZE = 10;

const StatusBadge = ({ status }) => (
  <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${STATUS[status].style}`}>{STATUS[status].label}</span>
);

// The student's email, with the approve / reject decision below it.
function RequestDialog({ request, onClose, onDecided }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const decide = async (approve) => {
    if (!approve && !note.trim()) {
      setError("Write the reason for rejecting. The student will see it.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await decideInstallmentRequest(request._id, { approve, note: note.trim() });
      onDecided(`Request ${approve ? "approved" : "rejected"}. ${request.studentName || "The student"} is informed by email and notification.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex min-h-full items-center justify-center">
        <div role="dialog" aria-modal="true" aria-label="Installment request" onClick={(event) => event.stopPropagation()} className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#172951] to-[#344B78] p-5 text-white">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/15 p-2.5"><Mail size={22} /></div>
              <div>
                <h3 className="font-bold">Installment Request</h3>
                <p className="text-xs text-blue-100">{request.applicationNumber} · {formatDay(request.createdAt)}</p>
              </div>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 transition hover:bg-white/15"><X size={20} /></button>
          </div>

          <div className="space-y-5 p-6">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <p className="text-slate-500">From <span className="font-semibold text-[#172951]">{request.studentName || "-"}</span> {request.email && `<${request.email}>`}</p>
              <p className="mt-1 text-slate-500">{request.program || "-"}</p>
              <p className="mt-3 font-bold text-[#172951]">{request.subject}</p>
              <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-700">{request.message}</p>
            </div>

            <dl className="grid grid-cols-2 gap-4">
              {[
                ["Applicant No.", request.applicationNumber || "-"],
                ["Registration ID", request.registrationId || "-"],
                ["Class", request.className || "-"],
                ["Roll No.", request.rollNumber || "Not assigned yet"],
                ["Enrollment No.", request.enrollmentNumber || "Not assigned yet"],
                ["Admission Fee", money(request.feeAmountPaise)],
                ["Installments Requested", request.installments],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="mt-1 break-words font-semibold text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            <ol className="flex flex-wrap gap-2">
              {request.amountsPaise.map((amount, index) => (
                <li key={index} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">{index + 1}. {money(amount)}</li>
              ))}
            </ol>

            {request.status === "requested" ? (
              <>
                <div>
                  <label htmlFor="installment-note" className="text-sm font-semibold text-[#172951]">Note to the student</label>
                  <textarea
                    id="installment-note" rows={3} maxLength={500} value={note}
                    onChange={(event) => { setNote(event.target.value); setError(""); }}
                    placeholder="Required when rejecting, optional when approving"
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none transition focus:border-[#243D70] focus:bg-white"
                  />
                </div>
                {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button type="button" disabled={busy} onClick={() => decide(false)} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-3 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60">
                    <XCircle size={17} /> Reject
                  </button>
                  <button type="button" disabled={busy} onClick={() => decide(true)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#8E0018] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#720014] disabled:opacity-60">
                    <CheckCircle size={17} /> Approve
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-slate-100 p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-600">Decided on {formatDay(request.decidedAt)}</span>
                  <StatusBadge status={request.status} />
                </div>
                {request.status === "approved" && <p className="mt-2 text-slate-600">Paid so far: <b className="text-emerald-700">{money(request.paidPaise)}</b> of {money(request.feeAmountPaise)}</p>}
                {request.status === "closed" && <p className="mt-2 text-slate-600">The fee was paid in full or the application was cancelled before a decision.</p>}
                {request.decisionNote && <p className="mt-2 text-slate-600">Note: {request.decisionNote}</p>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function InstallmentApproval() {
  const [status, setStatus] = useState("requested");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState("");
  const { data, loading, error, reload } = useApiData(
    () => fetchInstallmentRequests({ page, limit: PAGE_SIZE, ...(status ? { status } : {}) }),
    `${status}|${page}`,
  );
  const requests = data?.items || [];
  const counts = data?.meta?.counts || {};
  const totalPages = data?.meta?.totalPages || 1;

  const decided = (message) => {
    setSelected(null);
    setToast(message);
    window.setTimeout(() => setToast(""), 4000);
    if (requests.length === 1 && page > 1) setPage(page - 1);
    else reload();
  };

  const cards = [
    { title: "Pending Requests", value: counts.requested, description: "Waiting for your decision", icon: Clock, color: "bg-amber-50 text-amber-700" },
    { title: "Approved", value: counts.approved, description: "Paying in installments", icon: CheckCircle, color: "bg-emerald-50 text-emerald-700" },
    { title: "Rejected", value: counts.rejected, description: "Full fee payment required", icon: XCircle, color: "bg-red-50 text-red-700" },
  ];

  return (
    <div className="space-y-6 pb-8">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#172951] via-[#243D70] to-[#49315F] p-6 text-white shadow-lg">
        <div className="relative z-10">
          <div className="mb-3 flex items-center gap-2 text-sm text-blue-100">
            <CalendarClock size={17} />
            <span>Admission Administration / Installment Approval</span>
          </div>
          <h2 className="text-2xl font-bold md:text-3xl">Installment Approval</h2>
          <p className="mt-2 max-w-xl text-sm text-blue-100">
            Read students&apos; requests to pay the admission fee in installments, and approve or reject them.
          </p>
        </div>
        <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[35px] border-white/5" />
        <div className="absolute -bottom-28 right-48 h-64 w-64 rounded-full border-[35px] border-white/5" />
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map(({ title, value, description, icon: Icon, color }) => (
          <div key={title} className="group rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg">
            <div className="flex items-center justify-between">
              <div className={`rounded-xl p-3 ${color}`}><Icon size={22} /></div>
              <ArrowUpRight size={19} className="text-slate-300 transition group-hover:text-[#8E0018]" />
            </div>
            <p className="mt-4 text-sm font-medium text-slate-500">{title}</p>
            <h3 className="mt-1 text-2xl font-bold text-[#172951]">{value ?? "-"}</h3>
            <p className="mt-1 text-xs text-slate-400">{description}</p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center">
          <div>
            <h3 className="text-lg font-bold text-[#172951]">Student Requests</h3>
            <p className="mt-1 text-sm text-slate-500">Open a request to read the student&apos;s message</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {FILTERS.map(([key, label]) => (
              <button
                key={label} type="button" aria-pressed={status === key}
                onClick={() => { setStatus(key); setPage(1); }}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${status === key ? "bg-[#172951] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <p role="alert" className="p-8 text-center text-sm text-red-700">{error.message}</p>
        ) : loading && !data ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading requests...</p>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center text-slate-500">
            <Inbox size={34} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm">No installment requests here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>{["Student", "Course", "Admission Fee", "Installments", "Requested On", "Status", ""].map((h) => <th key={h} className="px-5 py-4 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((request) => (
                  <tr key={request._id} className="transition hover:bg-slate-50">
                    <td className="px-5 py-4"><p className="font-bold text-[#172951]">{request.studentName || "-"}</p><p className="text-xs text-slate-500">{request.applicationNumber}</p></td>
                    <td className="px-5 py-4 text-slate-600">{request.program || "-"}</td>
                    <td className="px-5 py-4 font-semibold text-slate-800">{money(request.feeAmountPaise)}</td>
                    <td className="px-5 py-4 text-slate-600">{request.installments}</td>
                    <td className="px-5 py-4 text-slate-600">{formatDay(request.createdAt)}</td>
                    <td className="px-5 py-4"><StatusBadge status={request.status} /></td>
                    <td className="px-5 py-4 text-right">
                      <button type="button" onClick={() => setSelected(request)} className="inline-flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-100">
                        <Eye size={15} /> {request.status === "requested" ? "Review" : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 p-4 text-sm text-slate-500">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Previous</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>

      {selected && <RequestDialog request={selected} onClose={() => setSelected(null)} onDecided={decided} />}
      {toast && <div role="status" className="fixed bottom-6 right-6 z-[110] max-w-sm rounded-xl bg-[#172951] px-5 py-4 text-sm font-medium text-white shadow-xl">{toast}</div>}
    </div>
  );
}

export default InstallmentApproval;
