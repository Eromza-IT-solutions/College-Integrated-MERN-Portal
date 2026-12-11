
import { useEffect, useMemo, useState } from "react";
import {
  FileCheck,
  FileText,
  Clock,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  Eye,
  Download,
  GraduationCap,
  CalendarDays,
  User,
  Mail,
  X,
  ShieldCheck,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
} from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import {
  approveDocuments,
  fetchAdmissionOptions,
  fetchAdmissionStats,
  fetchApplicationDocuments,
  fetchApplications,
  openAdmissionDocument,
  verifyDocument,
} from "../../../services/admissionAdminApi";
import {
  academicYearLabel,
  askReason,
  DOCUMENT_LABELS,
  documentState,
  OFFICE_STATUSES,
  toApplicationRow,
} from "./admissionData";

const documentStatusStyles = {
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Verified: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
  Missing: "bg-slate-100 text-slate-600 border-slate-200",
};

const REVIEWABLE = ["submitted", "waitlisted"];
const DOC_FILTER = { Pending: "pending", Verified: "verified", Rejected: "rejected" };
const STATUS_LABEL = { pending: "Pending", verified: "Verified", rejected: "Rejected" };

function fileKind(mimeType = "") {
  if (mimeType.includes("pdf")) return "PDF";
  if (mimeType.includes("png")) return "PNG";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "JPG";
  return "File";
}

const reviewedText = (item) => {
  if (!item.reviewedAt || item.state === "pending") return "";
  const by = item.reviewedBy?.name ? ` by ${item.reviewedBy.name}` : "";
  return `${item.state === "rejected" ? "Rejected" : "Verified"}${by} on ${new Date(item.reviewedAt).toLocaleDateString("en-IN")}`;
};

// One line per document that applies to the application, from the server's checklist (the same rules the server
// checks): required documents, uploaded or missing, then optional documents the applicant chose to upload.
function toDocumentList(detail) {
  if (!detail) return [];
  if (Array.isArray(detail.checklist)) {
    return detail.checklist
      .filter((item) => item.required || item.uploaded)
      .map((item) => ({
        key: item.type,
        name: `${item.label || DOCUMENT_LABELS[item.type] || item.type}${item.required ? "" : " (optional)"}`,
        type: item.uploaded ? fileKind(item.mimeType) : "Not uploaded",
        status: item.uploaded ? STATUS_LABEL[item.state] || "Pending" : "Missing",
        docId: item.documentId || null,
        note: [item.state === "rejected" && item.reviewNote ? `Reason: ${item.reviewNote}` : "", reviewedText(item)].filter(Boolean).join(" · ") || null,
        fileName: item.fileName || null,
      }));
  }
  const byType = new Map((detail.documents || []).map((doc) => [doc.type, doc]));
  const types = [
    ...(detail.required || []).map((item) => item.type),
    ...(detail.documents || []).map((doc) => doc.type),
  ].filter((type, index, all) => all.indexOf(type) === index);
  return types.map((type) => {
    const doc = byType.get(type);
    return {
      key: type,
      name: DOCUMENT_LABELS[type] || type,
      type: doc ? fileKind(doc.mimeType) : "Not uploaded",
      status: doc ? STATUS_LABEL[doc.status] || "Pending" : "Missing",
      docId: doc ? doc._id : null,
      note: doc?.reviewNote || null,
      fileName: doc?.fileName || null,
    };
  });
}

function VerifyDocuments() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [courseFilter, setCourseFilter] = useState("All");
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [docsVersion, setDocsVersion] = useState(0);

  const itemsPerPage = 5;

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  };

  const { data: options } = useApiData(() => fetchAdmissionOptions());
  const { data: counts, reload: reloadCounts } = useApiData(() => fetchAdmissionStats());
  const listKey = JSON.stringify([query, statusFilter, courseFilter, currentPage]);
  const { data: listData, loading, error, reload } = useApiData(
    () =>
      fetchApplications({
        status: OFFICE_STATUSES.join(","),
        documentStatus: DOC_FILTER[statusFilter],
        programId: courseFilter === "All" ? undefined : courseFilter,
        search: query || undefined,
        page: currentPage,
        limit: itemsPerPage,
      }),
    listKey,
  );
  const selectedKey = selectedApplication?.key || "";
  const { data: docDetail, loading: docsLoading, error: docsError } = useApiData(
    () => (selectedKey ? fetchApplicationDocuments(selectedKey) : null),
    `${selectedKey}|${docsVersion}`,
  );
  const selectedDocuments = useMemo(() => toDocumentList(docDetail), [docDetail]);

  const yearLabel = academicYearLabel(counts, options);
  const programs = options?.programs || [];

  const stats = {
    total: counts?.total || 0,
    verified: counts?.documents?.verifiedApplications || 0,
    pending: counts?.documents?.pendingApplications || 0,
    rejected: counts?.documents?.rejectedApplications || 0,
  };

  const visibleApplications = useMemo(
    () =>
      (listData?.items || []).map((row) => ({
        ...toApplicationRow(row),
        status: documentState(row),
        docCounts: row.documents || { total: 0, verified: 0, pending: 0, rejected: 0 },
      })),
    [listData],
  );
  const totalMatching = listData?.meta?.total || 0;
  const totalPages = Math.max(1, listData?.meta?.totalPages || 1);
  const canReview =
    !!selectedApplication &&
    REVIEWABLE.includes(selectedApplication.raw.status) &&
    !selectedApplication.raw.documentsApprovedAt;

  const refreshAll = () => {
    setDocsVersion((v) => v + 1);
    reload();
    reloadCounts();
  };

  const run = async (message, work) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      notify(message);
      return result;
    } catch (err) {
      notify(err.message);
      return null;
    } finally {
      setBusy(false);
      refreshAll();
    }
  };

  const updateDocumentStatus = (doc, newStatus) => {
    if (!doc.docId) return;
    if (newStatus === "Verified") {
      run(`${doc.name} verified.`, () => verifyDocument(doc.docId, { approve: true }));
      return;
    }
    const note = askReason(`Why is the ${doc.name} rejected? (the applicant will see this)`);
    if (!note) return;
    run(`${doc.name} rejected.`, () => verifyDocument(doc.docId, { approve: false, note }));
  };

  // Verify every uploaded document, then approve the documents of the application (step 2 of 3).
  const verifyAll = () =>
    run("All documents verified and approved.", async () => {
      for (const doc of selectedDocuments) {
        if (doc.docId && doc.status !== "Verified") await verifyDocument(doc.docId, { approve: true });
      }
      const updated = await approveDocuments(selectedApplication.key);
      setSelectedApplication((prev) => (prev ? { ...prev, status: "Verified", raw: { ...prev.raw, documentsApprovedAt: updated.documentsApprovedAt } } : prev));
      return updated;
    });

  const rejectAll = () => {
    const note = askReason("Why are these documents rejected? (the applicant will see this)");
    if (!note) return;
    run("Documents rejected. Return the application so the applicant can upload new files.", async () => {
      for (const doc of selectedDocuments) {
        if (doc.docId && doc.status !== "Rejected") await verifyDocument(doc.docId, { approve: false, note });
      }
    });
  };

  const preview = (doc) => {
    if (!doc.docId) return;
    openAdmissionDocument(doc.docId).catch((err) => notify(err.message));
  };

  const statCards = [
    {
      title: "Total Applications",
      value: stats.total,
      icon: FileText,
      color: "text-blue-600",
      bg: "bg-blue-50",
      description: "Applications received",
    },
    {
      title: "Pending Verification",
      value: stats.pending,
      icon: Clock,
      color: "text-amber-600",
      bg: "bg-amber-50",
      description: "Require document review",
    },
    {
      title: "Verified",
      value: stats.verified,
      icon: CheckCircle,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      description: "Documents approved",
    },
    {
      title: "Rejected",
      value: stats.rejected,
      icon: XCircle,
      color: "text-rose-600",
      bg: "bg-rose-50",
      description: "Need correction",
    },
  ];

  return (
    <div className="space-y-6 pb-8">

      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#172951] via-[#243F70] to-[#8E0018] p-6 text-white shadow-lg">
        <div className="relative z-10 flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <p className="mb-2 text-sm font-medium text-blue-100">
              ADMISSION MANAGEMENT / DOCUMENTS
            </p>
            <h2 className="text-2xl font-bold md:text-3xl">
              Verify Student Documents
            </h2>
            <p className="mt-2 max-w-xl text-sm text-blue-100">
              Review submitted student documents, verify important records
              and manage document approval status.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
                Academic Year {yearLabel}
              </span>
              <span className="flex items-center gap-2 rounded-full bg-emerald-400/20 px-3 py-1.5 text-emerald-100">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Verification Centre Active
              </span>
            </div>
          </div>

          <div className="hidden h-28 w-28 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 md:flex">
            <ShieldCheck size={55} strokeWidth={1.3} />
          </div>
        </div>

        <div className="absolute -right-10 -top-20 h-56 w-56 rounded-full border-[25px] border-white/5" />
        <div className="absolute -bottom-24 right-32 h-52 w-52 rounded-full bg-white/5 blur-2xl" />
      </section>

      {/* Heading */}
      <div>
        <h2 className="text-xl font-bold text-[#172951]">
          Document Verification Overview
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Monitor document verification progress and student records.
        </p>
      </div>

      {/* Statistics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.title}
              className="group rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${card.bg}`}>
                  <Icon size={23} className={card.color} />
                </div>
                <ClipboardCheck
                  size={19}
                  className="text-slate-300 transition group-hover:text-[#8E0018]"
                />
              </div>

              <p className="mt-4 text-sm font-medium text-slate-500">
                {card.title}
              </p>
              <h3 className="mt-1 text-3xl font-bold text-[#172951]">
                {card.value}
              </h3>
              <p className="mt-2 text-xs text-slate-400">
                {card.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Verification Progress */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-[#172951]">
                Verification Progress
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Overall student document verification status
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <FileCheck size={21} />
            </div>
          </div>

          <div className="mt-6 space-y-5">
            {[
              {
                label: "Verified Applications",
                value: stats.verified,
                color: "bg-emerald-500",
                text: "text-emerald-600",
              },
              {
                label: "Pending Applications",
                value: stats.pending,
                color: "bg-amber-400",
                text: "text-amber-600",
              },
              {
                label: "Rejected Applications",
                value: stats.rejected,
                color: "bg-rose-500",
                text: "text-rose-600",
              },
            ].map((item) => {
              const percentage = stats.total
                ? Math.round((item.value / stats.total) * 100)
                : 0;

              return (
                <div key={item.label}>
                  <div className="mb-2 flex justify-between gap-2">
                    <span className="text-sm font-medium text-slate-600">
                      {item.label}
                    </span>
                    <span className={`text-sm font-bold ${item.text}`}>
                      {item.value} ({percentage}%)
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${item.color}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#172951] to-[#304C7C] p-5 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <div className="rounded-xl bg-white/10 p-3">
              <ShieldCheck size={23} />
            </div>
            <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-200">
              Verification
            </span>
          </div>

          <p className="mt-5 text-sm text-blue-100">
            Verified Applications
          </p>
          <h3 className="mt-1 text-4xl font-bold">
            {stats.verified}
          </h3>
          <p className="mt-2 text-xs text-blue-200">
            Applications with all documents approved
          </p>

          <div className="mt-6 border-t border-white/15 pt-4">
            <div className="flex justify-between text-sm">
              <span className="text-blue-100">Verification rate</span>
              <span className="font-bold">
                {stats.total
                  ? Math.round((stats.verified / stats.total) * 100)
                  : 0}%
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                style={{
                  width: `${
                    stats.total
                      ? (stats.verified / stats.total) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Student Documents Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-lg font-bold text-[#172951]">
                Student Document Records
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                View and verify documents submitted by applicants.
              </p>
            </div>

            <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CalendarDays size={15} />
              Academic Year {yearLabel}
            </span>
          </div>

          {/* Filters */}
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="relative">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search student or application ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-[#8E0018] focus:bg-white focus:ring-2 focus:ring-[#8E0018]/10"
              />
            </div>

            <div className="relative">
              <Filter
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-9 pr-3 text-sm text-slate-600 outline-none focus:border-[#8E0018]"
              >
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Verified">Verified</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>

            <div className="relative">
              <GraduationCap
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                value={courseFilter}
                onChange={(e) => {
                  setCourseFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-sm text-slate-600 outline-none focus:border-[#8E0018]"
              >
                <option value="All">All Courses</option>
                {programs.map((program) => (
                  <option key={program._id} value={program._id}>
                    {program.code || program.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left">
            <thead className="bg-slate-50">
              <tr className="text-xs uppercase tracking-wider text-slate-500">
                <th className="px-5 py-4 font-semibold">Student</th>
                <th className="px-5 py-4 font-semibold">Application ID</th>
                <th className="px-5 py-4 font-semibold">Course</th>
                <th className="px-5 py-4 font-semibold">Documents</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 text-center font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {visibleApplications.map((app) => {
                const verifiedCount = app.docCounts.verified || 0;
                const documentTotal = app.docCounts.total || 0;

                return (
                  <tr
                    key={app.key}
                    className="transition hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${app.color}`}>
                          {app.initials}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-[#172951]">
                            {app.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {app.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className="text-xs font-semibold text-[#8E0018]">
                        {app.applicationId}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                        {app.course}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <p className="text-sm font-semibold text-[#172951]">
                        {verifiedCount}/{documentTotal} Verified
                      </p>
                      <div className="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{
                            width: `${
                              documentTotal ? (verifiedCount / documentTotal) * 100 : 0
                            }%`,
                          }}
                        />
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${documentStatusStyles[app.status]}`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {app.status}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-center">
                      <button
                        onClick={() => setSelectedApplication(app)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:border-[#8E0018] hover:bg-[#8E0018] hover:text-white"
                      >
                        <Eye size={15} />
                        Review
                      </button>
                    </td>
                  </tr>
                );
              })}

              {visibleApplications.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-5 py-14 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                      <Search size={24} />
                    </div>
                    <p className="mt-3 font-semibold text-slate-700">
                      {loading ? "Loading records…" : error ? "Could not load records" : "No records found"}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      {error ? error.message : loading ? "Please wait." : "Try changing your search or filters."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <p className="text-xs text-slate-500">
            Showing{" "}
            {totalMatching
              ? (currentPage - 1) * itemsPerPage + 1
              : 0}
            {" "}to{" "}
            {Math.min(
              currentPage * itemsPerPage,
              totalMatching
            )}
            {" "}of {totalMatching} records
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((page) => page - 1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={17} />
            </button>

            <span className="rounded-lg bg-[#172951] px-3.5 py-2 text-xs font-bold text-white">
              {currentPage} / {totalPages}
            </span>

            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((page) => page + 1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* Document Review Modal */}
      {selectedApplication && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedApplication(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#172951] to-[#304C7C] p-5 text-white">
              <div>
                <p className="text-xs text-blue-100">
                  DOCUMENT VERIFICATION
                </p>
                <h3 className="mt-1 text-xl font-bold">
                  {selectedApplication.name}
                </h3>
                <p className="mt-1 text-xs text-blue-100">
                  {selectedApplication.applicationId}
                </p>
              </div>

              <button
                onClick={() => setSelectedApplication(null)}
                className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Student Details */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
                <div className="flex items-center gap-3">
                  <div className={`flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold ${selectedApplication.color}`}>
                    {selectedApplication.initials}
                  </div>
                  <div>
                    <p className="font-bold text-[#172951]">
                      {selectedApplication.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedApplication.email}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedApplication.course} · {selectedApplication.category}
                    </p>
                  </div>
                </div>

                <span className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${documentStatusStyles[selectedApplication.status]}`}>
                  {selectedApplication.status}
                </span>
              </div>

              {/* Document List */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-[#172951]">
                      Submitted Documents
                    </h4>
                    <p className="mt-1 text-xs text-slate-500">
                      Review each document and update its status.
                    </p>
                  </div>
                  <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                    {selectedDocuments.length} Documents
                  </span>
                </div>

                <div className="space-y-3">
                  {(docsLoading || docsError || selectedDocuments.length === 0) && (
                    <p className="rounded-xl border border-slate-100 p-4 text-sm text-slate-500">
                      {docsLoading ? "Loading documents…" : docsError ? docsError.message : "No documents uploaded yet."}
                    </p>
                  )}
                  {selectedDocuments.map((doc) => (
                    <div
                      key={doc.key}
                      className="flex flex-col gap-3 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-rose-50 p-3 text-[#8E0018]">
                          <FileText size={22} />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-[#172951]">
                            {doc.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {doc.docId ? `${doc.type} Document · ${doc.fileName}` : "Not uploaded yet"}{doc.note ? ` · ${doc.note}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${documentStatusStyles[doc.status]}`}>
                          {doc.status}
                        </span>

                        <button
                          disabled={!doc.docId}
                          onClick={() => preview(doc)}
                          className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-[#172951]"
                          title="Preview document"
                        >
                          <Eye size={16} />
                        </button>

                        {canReview && doc.docId && doc.status !== "Verified" && (
                          <button
                            disabled={busy}
                            onClick={() => updateDocumentStatus(doc, "Verified")}
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                          >
                            Verify
                          </button>
                        )}

                        {canReview && doc.docId && doc.status !== "Rejected" && (
                          <button
                            disabled={busy}
                            onClick={() => updateDocumentStatus(doc, "Rejected")}
                            className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Overall Actions */}
              <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row">
                <button
                  onClick={() => setSelectedApplication(null)}
                  className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Close
                </button>

                <button
                  disabled={!canReview || busy}
                  onClick={rejectAll}
                  className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <XCircle size={17} />
                  Reject All
                </button>

                <button
                  disabled={!canReview || busy}
                  onClick={verifyAll}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <CheckCircle size={17} />
                  Verify All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-[110] rounded-xl bg-[#142B50] px-5 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default VerifyDocuments;
