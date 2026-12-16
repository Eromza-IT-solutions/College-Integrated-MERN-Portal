
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  FileCheck,
  FileText,
  X,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  ClipboardList,
  ClipboardCheck,
  ShieldCheck,
  AlertCircle,
  Wallet,
  PauseCircle,
  Undo2,
  Mail,
  Phone,
  MapPin,
} from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import {
  approveApplication,
  approveDocuments,
  approveSubjects,
  cancelApplication,
  createStudentFromApplication,
  downloadApplicationPdf,
  exportApplicationsCsv,
  fetchAdmissionOptions,
  fetchAdmissionStats,
  fetchApplication,
  fetchApplicationDocuments,
  fetchApplications,
  openAdmissionDocument,
  receiveHardCopy,
  rejectApplication,
  returnApplication,
  verifyDocument,
  waitlistApplication,
} from "../../../services/admissionAdminApi";
import ApplicationDetails from "./ApplicationDetails";
import {
  academicYearLabel,
  askReason,
  documentState,
  JOURNEY_FILTERS,
  JOURNEY_STEPS,
  journeyLabel,
  OFFICE_STATUSES,
  REVIEWABLE_STATUSES,
  statusActionsFor,
  toApplicationRow,
  toDocumentList,
} from "./admissionData";
import ApplicationFormViewer from "./ApplicationFormViewer";
import { downloadApplicationFormPdf } from "./applicationFormPdf";

/*
 * One screen for the whole review of an admission form. It replaces the three separate pages the office used
 * (Manage Applications for the submitted details, Verify Documents, Admission Status): the list shows each
 * application's documents and stage together, and "Review" opens one panel with the submitted details, the
 * documents to verify and the status decision side by side.
 */

const stageStyles = {
  "Application Submitted": "bg-blue-50 text-blue-700 border-blue-200",
  "Under Review": "bg-amber-50 text-amber-700 border-amber-200",
  "Documents Verified": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Fee Pending": "bg-orange-50 text-orange-700 border-orange-200",
  "Fee Paid": "bg-teal-50 text-teal-700 border-teal-200",
  Admitted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
  "On Hold": "bg-slate-100 text-slate-700 border-slate-200",
  "Returned for Correction": "bg-orange-50 text-orange-700 border-orange-200",
  Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

const documentStatusStyles = {
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Verified: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
  Missing: "bg-slate-100 text-slate-600 border-slate-200",
};

// "Awaiting Decision" is the office's to-do list: forms still waiting for approve / hold / return / reject.
const STAGE_FILTERS = {
  "Awaiting Decision": { status: "submitted,waitlisted" },
  ...JOURNEY_FILTERS,
};
const DOC_FILTERS = { Pending: "pending", Verified: "verified", Rejected: "rejected" };

const ACTION_STYLES = {
  approve: "bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600",
  hardCopy: "bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600",
  return: "border-orange-200 text-orange-600 hover:bg-orange-50",
  waitlist: "border-slate-200 text-slate-700 hover:bg-slate-50",
  reject: "border-rose-200 text-rose-600 hover:bg-rose-50",
  cancel: "border-rose-200 text-rose-600 hover:bg-rose-50",
  subjects: "border-slate-200 text-[#172951] hover:bg-slate-50",
  student: "border-slate-200 text-[#172951] hover:bg-slate-50",
};
const ACTION_ICONS = {
  approve: CheckCircle,
  hardCopy: ShieldCheck,
  return: Undo2,
  waitlist: PauseCircle,
  reject: XCircle,
  cancel: XCircle,
  subjects: ClipboardCheck,
  student: UserCheck,
};

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const formatInstant = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";

function ManageApplications() {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState(() => {
    const stage = searchParams.get("stage");
    return stage && STAGE_FILTERS[stage] ? stage : "All";
  });
  const [docFilter, setDocFilter] = useState(() => {
    const documents = searchParams.get("documents");
    return documents && DOC_FILTERS[documents] ? documents : "All";
  });
  const [courseFilter, setCourseFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [selected, setSelected] = useState(null); // the row under review
  const [tab, setTab] = useState("details"); // the review panel's open tab: details | documents | status
  const [panelVersion, setPanelVersion] = useState(0);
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
    window.setTimeout(() => setToast(""), 4500);
  };

  const { data: options } = useApiData(() => fetchAdmissionOptions());
  const { data: counts, reload: reloadCounts } = useApiData(() => fetchAdmissionStats());
  const stage = STAGE_FILTERS[stageFilter];
  const listKey = JSON.stringify([query, stageFilter, docFilter, courseFilter, currentPage]);
  const { data: listData, loading, error, reload } = useApiData(
    () =>
      fetchApplications({
        status: stage ? stage.status : OFFICE_STATUSES.join(","),
        documentStatus: DOC_FILTERS[docFilter] || stage?.documentStatus,
        programId: courseFilter === "All" ? undefined : courseFilter,
        search: query || undefined,
        page: currentPage,
        limit: itemsPerPage,
      }),
    listKey,
  );

  // The full record and the document checklist of the application under review.
  const selectedKey = selected?.key || "";
  const detailData = useApiData(
    () => (selectedKey ? fetchApplication(selectedKey) : null),
    `detail|${selectedKey}|${panelVersion}`,
  );
  const docsData = useApiData(
    () => (selectedKey ? fetchApplicationDocuments(selectedKey) : null),
    `docs|${selectedKey}|${panelVersion}`,
  );
  const documents = useMemo(() => toDocumentList(docsData.data), [docsData.data]);

  const yearLabel = academicYearLabel(counts, options);
  const programs = options?.programs || [];

  const stats = {
    total: counts?.total || 0,
    pending: counts?.pending || 0,
    docsPending: counts?.documents?.pendingApplications || 0,
    admitted: counts?.admitted || 0,
  };

  const rows = useMemo(
    () =>
      (listData?.items || [])
        .map((row) => ({
          ...toApplicationRow(row),
          stage: journeyLabel(row),
          docState: documentState(row),
          docCounts: row.documents || { total: 0, verified: 0, pending: 0, rejected: 0 },
        }))
        // "Application Submitted" and "Under Review" share the server status "submitted".
        .filter(
          (row) =>
            !stage || stage.documentStatus || stage.status !== "submitted" || row.stage === stageFilter,
        ),
    [listData, stage, stageFilter],
  );
  const totalMatching = listData?.meta?.total || 0;
  const totalPages = Math.max(1, listData?.meta?.totalPages || 1);

  const raw = selected?.raw;
  const canReviewDocs = !!raw && REVIEWABLE_STATUSES.includes(raw.status) && !raw.documentsApprovedAt;
  const statusActions = raw ? statusActionsFor(raw) : [];
  // Read from the checklist just loaded, so verifying one file updates the badge at once.
  const panelDocState = !raw
    ? "Pending"
    : raw.documentsApprovedAt
      ? "Verified"
      : documents.some((doc) => doc.status === "Rejected")
        ? "Rejected"
        : selected.docState === "Rejected" && docsData.loading
          ? "Rejected"
          : "Pending";

  const setFilter = (setter) => (value) => {
    setter(value);
    setCurrentPage(1);
  };

  const openReview = (row) => {
    setSelected(row);
    setTab("details");
  };
  const closeReview = () => setSelected(null);

  // Keeps the panel in step with what the server now holds after an action.
  const mergeIntoSelected = (updated) => {
    if (!updated) return;
    setSelected((prev) => {
      if (!prev) return prev;
      const merged = { ...prev.raw, ...updated, id: prev.raw.id, program: prev.raw.program, documents: prev.raw.documents };
      return { ...prev, raw: merged, stage: journeyLabel(merged), docState: documentState(merged), reviewNote: merged.reviewNote };
    });
  };

  const refreshAll = () => {
    setPanelVersion((v) => v + 1);
    reload();
    reloadCounts();
  };

  // Runs one step on the server; shows the result (or the server's reason) and refreshes the list and the panel.
  const run = async (message, work) => {
    if (busy) return null;
    setBusy(true);
    try {
      const updated = await work();
      if (message) notify(message);
      if (updated && updated.status) mergeIntoSelected(updated);
      return updated;
    } catch (err) {
      notify(err.message);
      return null;
    } finally {
      setBusy(false);
      refreshAll();
    }
  };

  /* ---- Documents ---- */

  const verifyOne = (doc) =>
    run(`${doc.name} verified.`, () => verifyDocument(doc.docId, { approve: true }).then(() => null));

  const rejectOne = (doc) => {
    const note = askReason(`Why is the ${doc.name} rejected? (the applicant will see this)`);
    if (!note) return;
    run(`${doc.name} rejected. Send the form back for correction so the applicant can upload a new file.`, () =>
      verifyDocument(doc.docId, { approve: false, note }).then(() => null),
    );
  };

  // Verify every uploaded document, then approve the documents of the application.
  const verifyAll = () =>
    run("All documents verified and approved. Open Mark Status to approve the application.", async () => {
      for (const doc of documents) {
        if (doc.docId && doc.status !== "Verified") await verifyDocument(doc.docId, { approve: true });
      }
      const updated = await approveDocuments(selectedKey);
      mergeIntoSelected({ documentsApprovedAt: updated?.documentsApprovedAt || new Date().toISOString() });
      return null;
    });

  const rejectAll = () => {
    const note = askReason("Why are these documents rejected? (the applicant will see this)");
    if (!note) return;
    run("Documents rejected. Send the form back for correction so the applicant can upload new files.", async () => {
      for (const doc of documents) {
        if (doc.docId && doc.status !== "Rejected") await verifyDocument(doc.docId, { approve: false, note });
      }
      return null;
    });
  };

  const preview = (doc) => {
    if (!doc.docId) return;
    openAdmissionDocument(doc.docId).catch((err) => notify(err.message));
  };

  /* ---- Status ---- */

  const updateStatus = (actionKey) => {
    if (!raw || busy) return;
    const id = raw.id;
    switch (actionKey) {
      case "approve":
        if (!raw.documentsApprovedAt) {
          notify("Verify and approve this applicant's documents first.");
          return;
        }
        run("Application approved. The admission fee is now due.", async () => {
          if (!raw.subjectsApprovedAt) await approveSubjects(id);
          return approveApplication(id);
        });
        return;
      case "subjects":
        run("Subjects approved. The form is now Under Review.", () => approveSubjects(id));
        return;
      case "waitlist": {
        const note = window.prompt("Note for the waiting list (optional):");
        if (note === null) return;
        run("Application put on hold.", () => waitlistApplication(id, note.trim() || undefined));
        return;
      }
      case "return": {
        const note = askReason("What should the applicant correct? (required)");
        if (!note) return;
        run("Application sent back to the applicant for correction.", () => returnApplication(id, note));
        return;
      }
      case "reject": {
        const note = askReason("Reason for rejecting this application (the applicant will see it):");
        if (!note) return;
        run("Application rejected.", () => rejectApplication(id, note));
        return;
      }
      case "cancel": {
        const reason = askReason(
          "Reason for cancelling this admission (required). Any refund is requested separately on Fees & Payments.",
        );
        if (!reason) return;
        run("Admission cancelled.", () => cancelApplication(id, reason));
        return;
      }
      case "hardCopy":
        run(null, async () => {
          const updated = await receiveHardCopy(id);
          const rec = updated?.studentRecord;
          notify(
            rec
              ? `Hard copy received. Admission confirmed. Student record created: Roll No. ${rec.rollNumber || "—"}, Enrollment No. ${rec.enrollmentNumber}`
              : "Hard copy received. Admission confirmed. The student record could not be created; use Create Student Record.",
          );
          return updated;
        });
        return;
      case "student":
        run(null, async () => {
          const result = await createStudentFromApplication(id);
          const s = result?.student;
          notify(
            s
              ? `Student record created: Roll No. ${s.rollNumber || "—"}, Enrollment No. ${s.enrollmentNumber}`
              : "Student record created.",
          );
          mergeIntoSelected({ status: raw.status, studentRecord: s || true });
          return null;
        });
        return;
      default:
    }
  };

  // The complete application form as a PDF (same form the applicant prints). If the browser cannot draw it,
  // the server's text summary of the application is downloaded instead.
  const downloadPdf = async () => {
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
      change: "Show every application",
      apply: () => {
        setFilter(setStageFilter)("All");
        setDocFilter("All");
      },
    },
    {
      title: "Awaiting Decision",
      value: stats.pending,
      icon: Clock,
      color: "text-amber-600",
      bg: "bg-amber-50",
      change: "Approve, hold, send back or reject",
      apply: () => {
        setFilter(setStageFilter)("Awaiting Decision");
        setDocFilter("All");
      },
    },
    {
      title: "Documents to Verify",
      value: stats.docsPending,
      icon: FileCheck,
      color: "text-indigo-600",
      bg: "bg-indigo-50",
      change: "Uploaded files not yet checked",
      apply: () => {
        setFilter(setStageFilter)("Awaiting Decision");
        setDocFilter("Pending");
      },
    },
    {
      title: "Admitted",
      value: stats.admitted,
      icon: UserCheck,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      change: "Admission confirmed",
      apply: () => {
        setFilter(setStageFilter)("Admitted");
        setDocFilter("All");
      },
    },
  ];

  const journeyIndex = selected ? JOURNEY_STEPS.indexOf(selected.stage) : -1;
  // The review panel shows one tab at a time; a tick marks the steps already done for this application.
  const reviewTabs = raw
    ? [
        { key: "details", label: "Details", icon: ClipboardList, done: false },
        { key: "documents", label: "Documents", icon: FileCheck, done: !!raw.documentsApprovedAt },
        { key: "status", label: "Mark Status", icon: ClipboardCheck, done: !REVIEWABLE_STATUSES.includes(raw.status) },
      ]
    : [];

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
              Review the submitted form, verify the documents and update the
              admission status of every application from this one screen.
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
            Click a card to see those applications, then open one with Review.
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

      {/* Statistics Cards (each one applies its filter) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;

          return (
            <button
              type="button"
              key={card.title}
              onClick={card.apply}
              className="group rounded-2xl border border-slate-100 bg-white p-5 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${card.bg}`}>
                  <Icon size={23} className={card.color} />
                </div>
                <Filter
                  size={17}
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
            </button>
          );
        })}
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
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="relative">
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
                aria-label="Filter by admission status"
                value={stageFilter}
                onChange={(e) => setFilter(setStageFilter)(e.target.value)}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-9 pr-3 text-sm text-slate-600 outline-none focus:border-[#8E0018]"
              >
                <option value="All">All Status</option>
                {Object.keys(STAGE_FILTERS).map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <FileCheck
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                aria-label="Filter by documents"
                value={docFilter}
                onChange={(e) => setFilter(setDocFilter)(e.target.value)}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-9 pr-3 text-sm text-slate-600 outline-none focus:border-[#8E0018]"
              >
                <option value="All">All Documents</option>
                <option value="Pending">Documents Pending</option>
                <option value="Verified">Documents Verified</option>
                <option value="Rejected">Documents Rejected</option>
              </select>
            </div>

            <div className="relative">
              <GraduationCap
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                aria-label="Filter by course"
                value={courseFilter}
                onChange={(e) => setFilter(setCourseFilter)(e.target.value)}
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
          <table className="w-full min-w-[980px] text-left">
            <thead className="bg-slate-50">
              <tr className="text-xs uppercase tracking-wider text-slate-500">
                <th className="px-5 py-4 font-semibold">Student Details</th>
                <th className="px-5 py-4 font-semibold">Application ID</th>
                <th className="px-5 py-4 font-semibold">Course</th>
                <th className="px-5 py-4 font-semibold">Applied Date</th>
                <th className="px-5 py-4 font-semibold">Documents</th>
                <th className="px-5 py-4 font-semibold">Admission Status</th>
                <th className="px-5 py-4 text-center font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {rows.map((app) => {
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
                        {app.id}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                        {app.course}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-500">
                      {formatDate(app.date)}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${documentStatusStyles[app.docState]}`}>
                          {app.docState}
                        </span>
                        <span className="text-xs text-slate-500">
                          {verifiedCount}/{documentTotal}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${documentTotal ? (verifiedCount / documentTotal) * 100 : 0}%` }}
                        />
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${stageStyles[app.stage] || stageStyles.Cancelled}`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {app.stage}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-center">
                      <button
                        onClick={() => openReview(app)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:border-[#8E0018] hover:bg-[#8E0018] hover:text-white"
                      >
                        <Eye size={15} />
                        Review
                      </button>
                    </td>
                  </tr>
                );
              })}

              {rows.length === 0 && (
                <tr>
                  <td colSpan="7" className="px-5 py-14 text-center">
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
              aria-label="Previous page"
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
              aria-label="Next page"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* Review panel: submitted details | documents + status, side by side */}
      {selected && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-2 backdrop-blur-sm sm:p-4"
          onClick={closeReview}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Review application of ${selected.name}`}
            className="flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 bg-gradient-to-r from-[#172951] to-[#304C7C] p-4 text-white sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:flex ${selected.color}`}>
                    {selected.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-blue-100">APPLICATION REVIEW</p>
                    <h3 className="mt-0.5 truncate text-xl font-bold">{selected.name}</h3>
                    <p className="mt-0.5 text-xs text-blue-100">
                      {selected.id} · {selected.course} · Applied {formatDate(selected.date)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className={`hidden rounded-full border px-3 py-1.5 text-xs font-semibold sm:inline-flex ${stageStyles[selected.stage] || stageStyles.Cancelled}`}>
                    {selected.stage}
                  </span>
                  <button
                    onClick={closeReview}
                    className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20"
                    aria-label="Close application review"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Tabs */}
              <div role="tablist" aria-label="Application review" className="mt-4 flex gap-1 overflow-x-auto">
                {reviewTabs.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      id={`review-tab-${item.key}`}
                      aria-selected={active}
                      aria-controls="review-tab-panel"
                      onClick={() => setTab(item.key)}
                      className={`flex shrink-0 items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-semibold transition ${
                        active ? "bg-white text-[#172951]" : "text-blue-100 hover:bg-white/10"
                      }`}
                    >
                      <Icon size={16} />
                      {item.label}
                      {item.done && <CheckCircle size={14} className={active ? "text-emerald-600" : "text-emerald-300"} aria-label="done" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body: the open tab only */}
            <div
              id="review-tab-panel"
              role="tabpanel"
              aria-labelledby={`review-tab-${tab}`}
              className="min-h-0 flex-1 overflow-y-auto"
            >
             <div className="mx-auto max-w-5xl p-4 sm:p-6">

              {tab === "details" && (
              <section className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-[#172951]">Submitted Details</h4>
                    <p className="mt-1 text-xs text-slate-500">Everything the applicant filled in the admission form.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setFormFor(raw.id || raw._id)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:bg-slate-50"
                    >
                      <Eye size={15} />
                      View Full Form
                    </button>
                    <button
                      disabled={busy}
                      onClick={downloadPdf}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Download size={15} />
                      PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                  <Info icon={Mail} label="Email Address" value={selected.email} />
                  <Info icon={Phone} label="Phone Number" value={selected.phone} />
                  <Info icon={MapPin} label="City" value={selected.city} />
                  <Info icon={GraduationCap} label="Applied Course" value={selected.courseName} />
                  <Info icon={CheckCircle} label="Last Exam Percentage" value={selected.percentage} />
                  <Info icon={Users} label="Student Category" value={selected.category} />
                </div>

                <ApplicationDetails
                  application={detailData.data && !detailData.loading ? detailData.data : raw}
                  program={raw.program}
                  academicYear={{ label: yearLabel }}
                  loading={detailData.loading}
                  error={detailData.error ? `Could not load the full application: ${detailData.error.message}` : ""}
                />
              </section>
              )}

                {tab === "documents" && (
                <section className="min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-[#172951]">Verify Documents</h4>
                      <p className="mt-1 text-xs text-slate-500">
                        {raw.documentsApprovedAt
                          ? `Documents approved on ${formatInstant(raw.documentsApprovedAt)}.`
                          : canReviewDocs
                            ? "Open each file, then verify or reject it."
                            : "Documents can be reviewed while the form is submitted or on hold."}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${documentStatusStyles[panelDocState]}`}>
                      {panelDocState}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    {(docsData.loading || docsData.error || documents.length === 0) && (
                      <p className="rounded-lg border border-slate-100 p-3 text-sm text-slate-500">
                        {docsData.loading ? "Loading documents…" : docsData.error ? docsData.error.message : "No documents uploaded yet."}
                      </p>
                    )}
                    {!docsData.loading && documents.map((doc) => (
                      <div
                        key={doc.key}
                        data-testid={`document-${doc.key}`}
                        className="flex flex-col gap-2 rounded-lg border border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="rounded-lg bg-rose-50 p-2 text-[#8E0018]">
                            <FileText size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#172951]">{doc.name}</p>
                            <p className="mt-0.5 break-words text-xs text-slate-400">
                              {doc.docId ? `${doc.type} · ${doc.fileName}` : "Not uploaded yet"}
                              {doc.note ? ` · ${doc.note}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${documentStatusStyles[doc.status]}`}>
                            {doc.status}
                          </span>
                          <button
                            disabled={!doc.docId}
                            onClick={() => preview(doc)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-[#172951] disabled:opacity-40"
                            title="Open document"
                            aria-label={`Open ${doc.name}`}
                          >
                            <Eye size={15} />
                          </button>
                          {canReviewDocs && doc.docId && doc.status !== "Verified" && (
                            <button
                              disabled={busy}
                              onClick={() => verifyOne(doc)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Verify
                            </button>
                          )}
                          {canReviewDocs && doc.docId && doc.status !== "Rejected" && (
                            <button
                              disabled={busy}
                              onClick={() => rejectOne(doc)}
                              className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {canReviewDocs && (
                    <div className="mt-4 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                      <button
                        disabled={busy || docsData.loading}
                        onClick={rejectAll}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40"
                      >
                        <XCircle size={16} />
                        Reject All
                      </button>
                      <button
                        disabled={busy || docsData.loading}
                        onClick={verifyAll}
                        className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
                      >
                        <CheckCircle size={16} />
                        Verify All &amp; Approve Documents
                      </button>
                    </div>
                  )}
                </section>
                )}

                {tab === "status" && (
                <section className="min-w-0">
                  <h4 className="font-bold text-[#172951]">Mark Status</h4>
                  <p className="mt-1 text-xs text-slate-500">
                    Only the steps allowed from the current status are shown.
                  </p>

                  {journeyIndex >= 0 ? (
                    <ol className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      {JOURNEY_STEPS.map((step, index) => (
                        <li key={step} className="text-center">
                          <div
                            className={`h-1.5 rounded-full ${
                              index <= journeyIndex ? "bg-emerald-500" : "bg-slate-200"
                            }`}
                          />
                          <p
                            className={`mt-1.5 text-[10px] leading-tight ${
                              index === journeyIndex
                                ? "font-bold text-[#172951]"
                                : index < journeyIndex
                                  ? "text-slate-500"
                                  : "text-slate-400"
                            }`}
                          >
                            {step}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <div className="flex items-center gap-2 text-amber-700">
                        <AlertCircle size={17} />
                        <p className="text-sm font-bold">{selected.stage}</p>
                      </div>
                      <p className="mt-1 text-xs text-amber-700/80">
                        This application is outside the standard admission steps.
                      </p>
                    </div>
                  )}

                  {selected.reviewNote && (
                    <p className="mt-3 break-words rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                      <span className="font-semibold text-[#172951]">Review note: </span>
                      {selected.reviewNote}
                    </p>
                  )}

                  {REVIEWABLE_STATUSES.includes(raw.status) && !raw.documentsApprovedAt && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg bg-indigo-50 p-3 text-xs text-indigo-700">
                      <FileCheck size={15} className="mt-0.5 shrink-0" />
                      <span className="flex-1">Approve the documents before approving the application.</span>
                      <button
                        type="button"
                        onClick={() => setTab("documents")}
                        className="shrink-0 font-semibold underline underline-offset-2 hover:text-indigo-900"
                      >
                        Go to Documents
                      </button>
                    </p>
                  )}

                  {raw.status === "approved" && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg bg-orange-50 p-3 text-xs text-orange-700">
                      <Wallet size={15} className="mt-0.5 shrink-0" />
                      Waiting for the applicant to pay the admission fee.
                    </p>
                  )}

                  {statusActions.length ? (
                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {statusActions.map((action) => {
                        const Icon = ACTION_ICONS[action.key] || CheckCircle;
                        const blocked = action.key === "approve" && !raw.documentsApprovedAt;
                        return (
                          <button
                            key={action.key}
                            type="button"
                            disabled={busy || blocked}
                            onClick={() => updateStatus(action.key)}
                            className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                              ACTION_STYLES[action.key]
                            } ${action.key === "approve" || action.key === "hardCopy" ? "sm:col-span-2" : ""}`}
                          >
                            <Icon size={16} />
                            {action.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                      No further action for this status.
                    </p>
                  )}
                </section>
                )}
             </div>
            </div>
          </div>
        </div>
      )}

      {formFor && <ApplicationFormViewer applicationId={formFor} onClose={() => setFormFor(null)} />}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-[110] max-w-sm rounded-xl bg-[#142B50] px-5 py-3 text-sm font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function Info({ icon: Icon, label, value }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
        <Icon size={16} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-400">{label}</p>
        <p className="mt-0.5 break-words text-sm font-semibold text-[#172951]">
          {value}
        </p>
      </div>
    </div>
  );
}

export default ManageApplications;
