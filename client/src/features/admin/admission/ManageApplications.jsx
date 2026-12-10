
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  Clock,
  CheckCircle,
  XCircle,
  Search,
  Eye,
  Download,
  Filter,
  GraduationCap,
  CalendarDays,
  ArrowUpRight,
  FileCheck,
  X,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  ClipboardList,
} from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import {
  approveApplication,
  approveSubjects,
  downloadApplicationPdf,
  exportApplicationsCsv,
  fetchAdmissionOptions,
  fetchAdmissionStats,
  fetchApplication,
  fetchApplicationDocuments,
  fetchApplications,
  rejectApplication,
  returnApplication,
} from "../../../services/admissionAdminApi";
import ApplicationDetails from "./ApplicationDetails";
import {
  academicYearLabel,
  askReason,
  DECISION_FILTERS,
  decisionLabel,
  documentState,
  toApplicationRow,
} from "./admissionData";
import ApplicationFormViewer from "./ApplicationFormViewer";
import { downloadApplicationFormPdf } from "./applicationFormPdf";

const statusStyles = {
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
  Waitlisted: "bg-slate-100 text-slate-700 border-slate-200",
  Returned: "bg-orange-50 text-orange-700 border-orange-200",
  Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

const REVIEWABLE = ["submitted", "waitlisted"];

function ManageApplications() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [courseFilter, setCourseFilter] = useState("All");
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [detail, setDetail] = useState(null);
  const detailRequest = useRef(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [formFor, setFormFor] = useState(null); // application id whose complete form is open

  const itemsPerPage = 5;

  // Wait until typing pauses before asking the server.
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
        status: (DECISION_FILTERS[statusFilter] || DECISION_FILTERS.All).join(","),
        programId: courseFilter === "All" ? undefined : courseFilter,
        search: query || undefined,
        page: currentPage,
        limit: itemsPerPage,
      }),
    listKey,
  );

  const yearLabel = academicYearLabel(counts, options);
  const programs = options?.programs || [];

  const stats = {
    total: counts?.total || 0,
    pending: counts?.pending || 0,
    approved: counts?.approved || 0,
    rejected: counts?.rejected || 0,
  };

  const processedCount = stats.approved + stats.rejected;

  const completionPercentage = stats.total
    ? Math.round((processedCount / stats.total) * 100)
    : 0;

  const paginatedApplications = useMemo(
    () =>
      (listData?.items || []).map((row) => ({
        ...toApplicationRow(row),
        status: decisionLabel(row.status),
        documents: documentState(row),
      })),
    [listData],
  );
  const totalMatching = listData?.meta?.total || 0;
  const totalPages = Math.max(1, listData?.meta?.totalPages || 1);

  // Opens the full application: the table only carries the columns needed for the list,
  // so the rest of the submitted details are fetched on demand.
  const openApplication = (app) => {
    const request = detailRequest.current + 1;
    detailRequest.current = request;
    setSelectedApplication(app);
    setDetail({ application: app.raw, documents: null, loading: true, error: "" });
    Promise.all([
      fetchApplication(app.key),
      fetchApplicationDocuments(app.key).catch(() => null),
    ])
      .then(([application, documents]) => {
        if (detailRequest.current !== request) return;
        setDetail({ application, documents, loading: false, error: "" });
      })
      .catch((err) => {
        if (detailRequest.current !== request) return;
        setDetail({
          application: app.raw,
          documents: null,
          loading: false,
          error: `Could not load the full application: ${err.message}`,
        });
      });
  };

  const closeApplication = () => {
    detailRequest.current += 1;
    setSelectedApplication(null);
    setDetail(null);
  };

  // Runs one workflow step on the server, then refreshes the table and the counts.
  const runAction = async (message, action) => {
    if (!selectedApplication || busy) return;
    setBusy(true);
    try {
      const updated = await action(selectedApplication.raw);
      notify(message);
      reload();
      reloadCounts();
      if (updated) {
        setSelectedApplication((prev) => {
          if (!prev) return prev;
          const raw = { ...prev.raw, ...updated, id: prev.raw.id, program: prev.raw.program, documents: prev.raw.documents };
          return { ...prev, raw, status: decisionLabel(raw.status), reviewNote: raw.reviewNote };
        });
        setDetail((prev) => {
          if (!prev) return prev;
          const application = { ...prev.application, ...updated, _id: prev.application._id, id: prev.application.id };
          return { ...prev, application };
        });
      }
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Approving the application also accepts the subjects the applicant chose; documents must be approved first.
  const approveSelected = () =>
    runAction("Application approved. The admission fee is now due.", async (raw) => {
      if (!raw.documentsApprovedAt) {
        throw new Error("Verify and approve this applicant's documents first (Verify Documents page).");
      }
      if (!raw.subjectsApprovedAt) await approveSubjects(raw.id);
      return approveApplication(raw.id);
    });

  const rejectSelected = () => {
    const note = askReason("Reason for rejecting this application (the applicant will see it):");
    if (!note) return;
    runAction("Application rejected.", (raw) => rejectApplication(raw.id, note));
  };

  const returnSelected = () => {
    const note = askReason("What should the applicant correct? (required)");
    if (!note) return;
    runAction("Application returned to the applicant for correction.", (raw) => returnApplication(raw.id, note));
  };

  // The complete application form as a PDF (same form the applicant prints). If the browser cannot draw it,
  // the server's text summary of the application is downloaded instead.
  const downloadPdf = async () => {
    const raw = selectedApplication.raw;
    setBusy(true);
    try {
      await downloadApplicationFormPdf(raw.id || raw._id);
    } catch {
      await downloadApplicationPdf(raw).catch((err) => notify(err.message));
    } finally {
      setBusy(false);
    }
  };

  const exportCSV = () => {
    exportApplicationsCsv().catch((err) => notify(err.message));
  };

  const statCards = [
    {
      title: "Total Applications",
      value: stats.total,
      icon: Users,
      color: "text-blue-600",
      bg: "bg-blue-50",
      change: "All received applications",
    },
    {
      title: "Pending Review",
      value: stats.pending,
      icon: Clock,
      color: "text-amber-600",
      bg: "bg-amber-50",
      change: "Awaiting decision",
    },
    {
      title: "Approved",
      value: stats.approved,
      icon: CheckCircle,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      change: "Successfully accepted",
    },
    {
      title: "Rejected",
      value: stats.rejected,
      icon: XCircle,
      color: "text-rose-600",
      bg: "bg-rose-50",
      change: "Not accepted",
    },
  ];

  return (
    <div className="space-y-6 pb-8">

      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#172951] via-[#243F70] to-[#8E0018] p-6 text-white shadow-lg">
        <div className="relative z-10 flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <p className="mb-2 text-sm font-medium text-blue-100">
              ADMISSION MANAGEMENT / APPLICATIONS
            </p>
            <h2 className="text-2xl font-bold md:text-3xl">
              Manage Applications
            </h2>
            <p className="mt-2 max-w-xl text-sm text-blue-100">
              Review student applications, monitor admission progress and
              manage application decisions from one place.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
                Academic Year {yearLabel}
              </span>
              <span className="flex items-center gap-2 rounded-full bg-emerald-400/20 px-3 py-1.5 text-emerald-100">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Admission Portal Active
              </span>
            </div>
          </div>

          <div className="hidden h-28 w-28 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 md:flex">
            <ClipboardList size={55} strokeWidth={1.3} />
          </div>
        </div>

        <div className="absolute -right-10 -top-20 h-56 w-56 rounded-full border-[25px] border-white/5" />
        <div className="absolute -bottom-24 right-32 h-52 w-52 rounded-full bg-white/5 blur-2xl" />
      </section>

      {/* Page Heading */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-[#172951]">
            Application Overview
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Track and manage all student admission applications.
          </p>
        </div>

        <button
          onClick={exportCSV}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#8E0018] px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#700014] hover:shadow-lg"
        >
          <Download size={17} />
          Export Applications
        </button>
      </div>

      {/* Statistics Cards */}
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
                <ArrowUpRight
                  size={19}
                  className="text-slate-300 transition group-hover:text-[#8E0018]"
                />
              </div>

              <p className="mt-4 text-sm font-medium text-slate-500">
                {card.title}
              </p>
              <h3 className="mt-1 text-3xl font-bold text-[#172951]">
                {card.value.toLocaleString()}
              </h3>
              <p className="mt-2 text-xs text-slate-400">
                {card.change}
              </p>
            </div>
          );
        })}
      </section>

      {/* Application Progress */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">

        {/* Admission Processing */}
        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-[#172951]">
                Admission Processing
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Current application status distribution
              </p>
            </div>
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <FileCheck size={20} />
            </div>
          </div>

          <div className="mt-6 space-y-5">
            {[
              {
                label: "Approved Applications",
                count: stats.approved,
                color: "bg-emerald-500",
                text: "text-emerald-600",
              },
              {
                label: "Pending Applications",
                count: stats.pending,
                color: "bg-amber-400",
                text: "text-amber-600",
              },
              {
                label: "Rejected Applications",
                count: stats.rejected,
                color: "bg-rose-500",
                text: "text-rose-600",
              },
            ].map((item) => {
              const percentage =
                stats.total > 0
                  ? Math.round((item.count / stats.total) * 100)
                  : 0;

              return (
                <div key={item.label}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-600">
                      {item.label}
                    </span>
                    <span className={`text-sm font-bold ${item.text}`}>
                      {item.count} ({percentage}%)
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

        {/* New Processing Overview Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:shadow-md">

          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-[#172951]">
                Processing Overview
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Admission performance summary
              </p>
            </div>

            <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Live Overview
            </span>
          </div>

          {/* Mini Statistics */}
          <div className="mt-5 grid grid-cols-2 gap-3">

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-blue-600 shadow-sm">
                <UserCheck size={19} />
              </div>

              <h3 className="mt-3 text-3xl font-bold text-[#172951]">
                {processedCount}
              </h3>

              <p className="mt-1 text-[11px] font-medium text-slate-600">
                Applications Processed
              </p>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-emerald-600 shadow-sm">
                <CheckCircle size={19} />
              </div>

              <h3 className="mt-3 text-3xl font-bold text-emerald-700">
                {completionPercentage}%
              </h3>

              <p className="mt-1 text-[11px] font-medium text-slate-600">
                Overall Completion
              </p>
            </div>

          </div>

          {/* Processing Progress */}
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Processing Progress
              </span>

              <span className="text-sm font-bold text-emerald-600">
                {completionPercentage}%
              </span>
            </div>

            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-700"
                style={{
                  width: `${completionPercentage}%`,
                }}
              />
            </div>

            <p className="mt-2 text-[11px] text-slate-400">
              Based on approved and rejected applications
            </p>
          </div>
        </div>
      </section>

      {/* Applications Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <h3 className="text-lg font-bold text-[#172951]">
                All Applications
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Search, filter and review student applications.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CalendarDays size={15} />
              Academic Year {yearLabel}
            </div>
          </div>

          {/* Search and Filters */}
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="relative md:col-span-1">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Search name, ID or email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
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
                {Object.keys(DECISION_FILTERS).map((label) => (
                  <option key={label} value={label}>
                    {label === "All" ? "All Status" : label}
                  </option>
                ))}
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
                <th className="px-5 py-4 font-semibold">Student Details</th>
                <th className="px-5 py-4 font-semibold">Application ID</th>
                <th className="px-5 py-4 font-semibold">Course</th>
                <th className="px-5 py-4 font-semibold">Applied Date</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 text-center font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {paginatedApplications.map((app) => (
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
                      {app.id}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                      {app.course}
                    </span>
                  </td>

                  <td className="px-5 py-4 text-sm text-slate-500">
                    {new Date(`${app.date}T00:00:00`).toLocaleDateString(
                      "en-IN",
                      { day: "2-digit", month: "short", year: "numeric" }
                    )}
                  </td>

                  <td className="px-5 py-4">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${statusStyles[app.status]}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {app.status}
                    </span>
                  </td>

                  <td className="px-5 py-4 text-center">
                    <button
                      onClick={() => openApplication(app)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:border-[#8E0018] hover:bg-[#8E0018] hover:text-white"
                    >
                      <Eye size={15} />
                      View
                    </button>
                  </td>
                </tr>
              ))}

              {paginatedApplications.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-5 py-14 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                      <Search size={24} />
                    </div>
                    <p className="mt-3 font-semibold text-slate-700">
                      {loading ? "Loading applications…" : error ? "Could not load applications" : "No applications found"}
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      {error ? error.message : loading ? "Please wait." : "Try changing your search or filter."}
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
            {totalMatching === 0
              ? 0
              : (currentPage - 1) * itemsPerPage + 1}
            {" "}to{" "}
            {Math.min(currentPage * itemsPerPage, totalMatching)}
            {" "}of {totalMatching} applications
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={17} />
            </button>

            <span className="rounded-lg bg-[#172951] px-3.5 py-2 text-xs font-bold text-white">
              {currentPage} / {totalPages}
            </span>

            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* Application Details Modal */}
      {selectedApplication && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={closeApplication}
        >
          <div
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#172951] to-[#304C7C] p-5 text-white">
              <div>
                <p className="text-xs text-blue-100">
                  APPLICATION DETAILS
                </p>
                <h3 className="mt-1 text-xl font-bold">
                  {selectedApplication.name}
                </h3>
                <p className="mt-1 text-xs text-blue-100">
                  {selectedApplication.id}
                </p>
              </div>
              <button
                onClick={closeApplication}
                className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20"
                aria-label="Close application details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4">
                <div>
                  <p className="text-xs text-slate-500">Application Status</p>
                  <span className={`mt-2 inline-flex rounded-full border px-3 py-1.5 text-xs font-semibold ${statusStyles[selectedApplication.status]}`}>
                    {selectedApplication.status}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Applied Date</p>
                  <p className="mt-1 text-sm font-semibold text-[#172951]">
                    {new Date(`${selectedApplication.date}T00:00:00`).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Documents</p>
                  <p className="mt-1 text-sm font-semibold text-[#172951]">
                    {selectedApplication.documents}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Student Category</p>
                  <p className="mt-1 text-sm font-semibold text-[#172951]">
                    {selectedApplication.category}
                  </p>
                </div>
                {selectedApplication.reviewNote && (
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Review Note</p>
                    <p className="mt-1 break-words text-sm font-semibold text-[#172951]">
                      {selectedApplication.reviewNote}
                    </p>
                  </div>
                )}
              </div>

              <ApplicationDetails
                application={detail?.application || selectedApplication.raw}
                program={selectedApplication.raw.program}
                academicYear={{ label: yearLabel }}
                documents={detail?.documents}
                loading={detail?.loading}
                error={detail?.error}
              />

              <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row">
                <button
                  onClick={closeApplication}
                  className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Close
                </button>

                <button
                  onClick={() => setFormFor(selectedApplication.raw.id || selectedApplication.raw._id)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-[#172951] transition hover:bg-slate-50"
                >
                  <Eye size={17} />
                  View Full Form
                </button>

                <button
                  disabled={busy}
                  onClick={downloadPdf}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-[#172951] transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <Download size={17} />
                  PDF
                </button>

                {REVIEWABLE.includes(selectedApplication.raw.status) && (
                  <button
                    disabled={busy}
                    onClick={returnSelected}
                    className="flex items-center justify-center gap-2 rounded-xl border border-orange-200 px-5 py-2.5 text-sm font-semibold text-orange-600 transition hover:bg-orange-50 disabled:opacity-50"
                  >
                    <ClipboardList size={17} />
                    Return for Correction
                  </button>
                )}

                {REVIEWABLE.includes(selectedApplication.raw.status) && (
                  <button
                    disabled={busy}
                    onClick={rejectSelected}
                    className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    <XCircle size={17} />
                    Reject
                  </button>
                )}

                {REVIEWABLE.includes(selectedApplication.raw.status) && (
                  <button
                    disabled={busy}
                    onClick={approveSelected}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle size={17} />
                    Approve Application
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {formFor && <ApplicationFormViewer applicationId={formFor} onClose={() => setFormFor(null)} />}

      {toast && (
        <div className="fixed bottom-6 right-6 z-[110] rounded-xl bg-[#142B50] px-5 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default ManageApplications;
