import { useEffect, useMemo, useState } from "react";
import {
  Search, Plus, Eye, Pencil, Trash2,
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown,
  ArrowUpDown, X, Download, Undo2, CheckCircle2,
  SearchX, Clock, CheckCircle, GraduationCap,
  AlertTriangle, ClipboardList, Award, FileText, Ban,
} from "lucide-react";

import * as adminApi from "../../../services/adminApi";
import { useApiData } from "../../../hooks/useApiData";
import { gradeOf, MIN_INTERNAL_PERCENT } from "../../../utils/gradingRules";
import EnterMarksForm from "./EnterMarksForm";
import "../../../assets/styles/aisc-premium.css";

/* -------------------------------------------------------
   CALCULATIONS
   Grading rules: src/utils/gradingRules.js (the server decides the final result).
------------------------------------------------------- */

const MAX_INTERNAL = 40;
const MAX_EXTERNAL = 60;

// The Marks tab shows internal marks, so the internal pass mark applies (14 out of 40).
const passesInternal = (percent) => percent >= MIN_INTERNAL_PERCENT;
const getGrade = (percent) => {
  const { g } = gradeOf(percent);
  return g === "F" && passesInternal(percent) ? "P" : g;
};

const isBlank = (value) =>
  value === "" || value === null || value === undefined ||
  Number.isNaN(Number(value));

const deriveMark = (record) => {
  // A real marks entry is one assessment component (obtained / outOf).
  if (!isBlank(record.obtained) && Number(record.outOf) > 0) {
    const percent = (Number(record.obtained) / Number(record.outOf)) * 100;
    return {
      ...record,
      total: `${record.obtained} / ${record.outOf}`,
      grade: getGrade(percent),
      result: passesInternal(percent) ? "Pass" : "Fail",
    };
  }

  if (isBlank(record.internal) || isBlank(record.external)) {
    return { ...record, total: "—", grade: "—", result: "—" };
  }

  const total = Number(record.internal) + Number(record.external);
  const percent = (total / (MAX_INTERNAL + MAX_EXTERNAL)) * 100;

  return {
    ...record,
    total,
    grade: getGrade(percent),
    result: passesInternal(percent) ? "Pass" : "Fail",
  };
};

const OUTCOME_LABEL = { pass: "Pass", fail: "Fail", atkt: "A.T.K.T.", absent: "Absent" };

const deriveResult = (record) => {
  // Use the grade, percentage and outcome calculated by the server when present.
  if (record.percentage != null && record.percentage !== "—") {
    return {
      ...record,
      percentage: Number(Number(record.percentage).toFixed(2)),
      grade: record.finalGrade || "—",
      result: OUTCOME_LABEL[record.outcome] || record.outcome || "—",
    };
  }

  // Some subjects still have no marks: there is no percentage, grade or pass/fail yet.
  return { ...record, percentage: "—", grade: "—", result: "—" };
};

/* -------------------------------------------------------
   TAB CONFIGURATION
------------------------------------------------------- */

const SEMESTERS = ["I", "II", "III", "IV", "V", "VI"];

const CONFIG = {
  marks: {
    label: "Marks",
    singular: "Marks Entry",
    noun: "marks entries",
    icon: ClipboardList,
    idPrefix: "MRK",
    derive: deriveMark,
    filterKey: "subject",
    filterAll: "All Subjects",
    filterLabel: "Filter by subject",
    filterText: (value) => value,
    defaultSort: { key: "rollNo", dir: "asc" },
    statuses: ["Verified", "Submitted", "Pending", "Draft"],
    stats: [
      ["All", "Total Entries", ClipboardList, "Show all"],
      ["Verified", "Verified Entries", CheckCircle, "Filter verified"],
      ["Submitted", "Submitted Entries", FileText, "Filter submitted"],
      ["Pending", "Pending Entries", Clock, "Filter pending"],
    ],
    columns: [
      ["_id", "Entry ID"],
      ["name", "Student"],
      ["subject", "Subject"],
      ["internal", "Component"],
      ["external", "Academic Year"],
      ["total", "Marks"],
      ["grade", "Grade"],
      ["status", "Status"],
    ],
    fields: [
      { key: "name", label: "Student Name", required: true, placeholder: "Enter student name" },
      { key: "rollNo", label: "Roll Number", required: true, placeholder: "Enter roll number" },
      { key: "programName", label: "Programme", required: true },
      { key: "semester", label: "Semester", options: SEMESTERS },
      { key: "term", label: "Academic Term", required: true, full: true },
      { key: "subject", label: "Subject", required: true, full: true, placeholder: "e.g. Cost Accounting" },
      { key: "internal", label: "Internal Marks (out of 40)", type: "number", required: true, min: 0, max: MAX_INTERNAL },
      { key: "external", label: "External Marks (out of 60)", type: "number", required: true, min: 0, max: MAX_EXTERNAL },
      { key: "status", label: "Entry Status", options: ["Verified", "Submitted", "Pending", "Draft"], full: true },
    ],
    blank: {
      name: "", rollNo: "", programName: "", semester: "V", term: "",
      subject: "", internal: "", external: "", status: "Draft",
    },
    details: [
      ["Roll Number", "rollNo"], ["Programme", "programName"],
      ["Semester", "semester"], ["Academic Term", "term"],
      ["Subject", "subject"], ["Internal Marks", "internal"],
      ["External Marks", "external"], ["Total", "total"],
      ["Grade", "grade"], ["Result", "result"], ["Status", "status"],
    ],
  },
  results: {
    label: "Results",
    singular: "Result",
    noun: "results",
    icon: Award,
    idPrefix: "RES",
    derive: deriveResult,
    filterKey: "term",
    filterAll: "All Academic Terms",
    filterLabel: "Filter by academic term",
    filterText: (value) => value,
    defaultSort: { key: "rollNo", dir: "asc" },
    statuses: ["Published", "Ready to publish", "Pending", "Withheld", "Draft"],
    stats: [
      ["All", "Total Results", Award, "Show all"],
      ["Published", "Published Results", CheckCircle, "Filter published"],
      ["Pending", "Pending Results", Clock, "Filter pending"],
      ["Withheld", "Withheld Results", Ban, "Filter withheld"],
    ],
    columns: [
      ["_id", "Result ID"],
      ["name", "Student"],
      ["obtained", "Marks Obtained"],
      ["percentage", "Percentage"],
      ["grade", "Grade"],
      ["result", "Result"],
      ["status", "Status"],
    ],
    fields: [
      { key: "name", label: "Student Name", required: true, placeholder: "Enter student name" },
      { key: "rollNo", label: "Roll Number", required: true, placeholder: "Enter roll number" },
      { key: "programName", label: "Programme", required: true },
      { key: "semester", label: "Semester", options: SEMESTERS },
      { key: "term", label: "Academic Term", required: true, full: true },
      { key: "obtained", label: "Marks Obtained", type: "number", required: true, min: 0 },
      { key: "totalMarks", label: "Total Marks", type: "number", required: true, min: 1 },
      { key: "status", label: "Result Status", options: ["Published", "Pending", "Withheld", "Draft"], full: true },
    ],
    blank: {
      name: "", rollNo: "", programName: "", semester: "V", term: "",
      obtained: "", totalMarks: 500, status: "Draft",
    },
    details: [
      ["Roll Number", "rollNo"], ["Programme", "programName"],
      ["Academic Year", "academicYear"], ["Year", "yearLabel"],
      ["Semester", "semester"], ["Academic Term", "term"],
      ["Marks Obtained", "obtained"], ["Total Marks", "totalMarks"],
      ["Percentage", "percentage"], ["Grade", "grade"],
      ["Result", "result"], ["Status", "status"],
    ],
  },
};

const STATUS_STYLE = {
  Verified: "bg-emerald-50 text-emerald-700",
  Published: "bg-emerald-50 text-emerald-700",
  "Ready to publish": "bg-amber-50 text-amber-700",
  Submitted: "bg-blue-50 text-blue-700",
  Pending: "bg-slate-100 text-slate-600",
  Withheld: "bg-rose-50 text-rose-700",
  Draft: "bg-amber-50 text-amber-700",
};

const STATUS_DOT = {
  Verified: "bg-emerald-500",
  Published: "bg-emerald-500",
  "Ready to publish": "bg-amber-500",
  Submitted: "bg-blue-500",
  Pending: "bg-slate-400",
  Withheld: "bg-rose-500",
  Draft: "bg-amber-500",
};

/* -------------------------------------------------------
   HELPERS
------------------------------------------------------- */

const pageList = (total, current) => {
  if (total <= 5) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const numbers = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((number) => number >= 1 && number <= total)
    .sort((a, b) => a - b);

  const result = [];

  numbers.forEach((number, index) => {
    if (index && number - numbers[index - 1] > 1) {
      result.push(`gap-${number}`);
    }
    result.push(number);
  });

  return result;
};

const displayValue = (key, value) => {
  if (value === "" || value === null || value === undefined) return "—";
  if (key === "percentage" && value !== "—") return `${value}%`;
  return value;
};

const shortId = (config, id) => `${config.idPrefix}-${String(id).slice(-6).toUpperCase()}`;

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const romanOf = (value) => (Number.isInteger(Number(value)) && ROMAN[Number(value)]) || (value ?? "—");

const YEAR_LABEL = { 1: "First Year", 2: "Second Year", 3: "Third Year", 4: "Fourth Year" };

const MARK_STATUS = { approved: "Verified", submitted: "Submitted", returned: "Pending", draft: "Draft" };

const resultStatusOf = (record) => {
  if (record.isPublished) return "Published";
  if (record.unpublishReason) return "Withheld";
  if (record.isComplete) return "Ready to publish";
  return "Pending";
};

/* Real internal-marks entries (GET /marks). Read-only for the Exam Admin. */
async function loadMarks() {
  const rows = (await adminApi.fetchMarks()) || [];
  return rows.map((record) => ({
    ...record,
    name: record.studentId?.fullName || record.studentId?.enrollmentNumber || "Student",
    rollNo: record.studentId?.rollNumber || record.studentId?.enrollmentNumber || "—",
    programName: record.programId?.name || "—",
    semester: romanOf(record.semester),
    term: record.component || "—",
    subject: record.subjectId?.name || record.subjectId?.code || "—",
    internal: record.component || "—",
    external: record.academicYearId?.label || "—",
    status: MARK_STATUS[record.status] || "Draft",
  }));
}

/* Real result sheets (GET /results), labelled with their examination. */
async function loadResults() {
  const [rows, exams, reference] = await Promise.all([adminApi.fetchResults(), adminApi.fetchExams(), adminApi.fetchExamReference()]);
  const examById = new Map((exams || []).map((exam) => [String(exam._id), exam]));
  const programById = new Map((reference?.programs || []).map((program) => [String(program._id), program.name]));
  const yearById = new Map((reference?.academicYears || []).map((year) => [String(year._id), year.label]));
  return (rows || []).map((record) => {
    const exam = examById.get(String(record.examId?._id || record.examId));
    return {
      ...record,
      name: record.fullName || "Student",
      rollNo: record.rollNumber || record.enrollmentNumber || "—",
      // Sheets opened before the class was stored on them take it from their exam.
      programName: programById.get(String(record.programId || exam?.programId)) || "—",
      academicYear: yearById.get(String(record.academicYearId || exam?.academicYearId)) || "—",
      yearLabel: YEAR_LABEL[record.yearOfStudy || Math.ceil(Number(record.semester) / 2)] || "—",
      semester: romanOf(record.semester),
      term: exam?.name || "—",
      obtained: record.totalObtained ?? "—",
      totalMarks: record.totalMax ?? "—",
      status: resultStatusOf(record),
    };
  });
}

/* -------------------------------------------------------
   REUSABLE COMPONENTS
------------------------------------------------------- */

function StatusBadge({ status }) {
  const label = status || "Draft";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
        STATUS_STYLE[label] || STATUS_STYLE.Draft
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          STATUS_DOT[label] || STATUS_DOT.Draft
        }`}
      />
      {label}
    </span>
  );
}

function Modal({ title, onClose, children, wide = false, extraWide = false }) {
  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        className="fade fixed inset-0 cursor-default bg-[#14234b]/60 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close modal"
      />

      <div
        className={`pop relative my-auto w-full ${
          extraWide ? "max-w-3xl" : wide ? "max-w-xl" : "max-w-md"
        } overflow-hidden rounded-3xl bg-white shadow-2xl`}
      >
        <div className="h-1.5 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />

        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="font-['Playfair_Display',serif] text-xl font-bold text-[#14234b]">
            {title}
          </h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={18} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function StatItem({ icon: Icon, label, value, hint, selected, onClick }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className="group relative flex w-full items-center gap-4 bg-[#14234b]/70 px-5 py-5 text-left backdrop-blur-sm transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f2c200] sm:px-6"
      >
        <span
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ring-1 transition duration-300 group-hover:scale-110 ${
            selected
              ? "bg-[#f2c200] text-[#14234b] ring-[#f2c200]"
              : "bg-white/10 text-[#f2c200] ring-white/20 group-hover:bg-[#f2c200] group-hover:text-[#14234b]"
          }`}
        >
          <Icon size={22} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-semibold tracking-wider text-white/60 uppercase sm:text-[11px]">
            {label}
          </span>

          <span className="mt-1 block font-['Playfair_Display',serif] text-3xl font-bold leading-none tabular-nums text-white">
            {value}
          </span>
        </span>

        <span className="hidden text-[11px] font-medium text-white/50 xl:block">
          {hint}
        </span>

        <span
          className={`absolute inset-x-0 bottom-0 h-[3px] origin-left bg-[#f2c200] transition-transform duration-300 ${
            selected ? "scale-x-100" : "scale-x-0"
          }`}
        />
      </button>
    </li>
  );
}

/* -------------------------------------------------------
   ADD / EDIT FORM
------------------------------------------------------- */

function RecordForm({ config, initial, onSave, onClose }) {
  const [form, setForm] = useState(() => {
    if (!initial) return { ...config.blank };

    return Object.fromEntries(
      Object.keys(config.blank).map((key) => [key, initial[key] ?? ""])
    );
  });

  const [error, setError] = useState("");

  const set = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#8f0014] focus:ring-4 focus:ring-[#8f0014]/10";

  const submit = (event) => {
    event.preventDefault();

    const missing = config.fields.some(
      (field) => field.required && !String(form[field.key]).trim()
    );

    if (missing) {
      setError("Please complete all required fields.");
      return;
    }

    const invalidNumber = config.fields.some(
      (field) =>
        field.type === "number" &&
        (Number(form[field.key]) < field.min ||
          (field.max !== undefined && Number(form[field.key]) > field.max))
    );

    if (invalidNumber) {
      setError("Please enter valid numbers.");
      return;
    }

    if (
      form.totalMarks !== undefined &&
      Number(form.obtained) > Number(form.totalMarks)
    ) {
      setError("Marks obtained cannot be more than total marks.");
      return;
    }

    setError("");

    const cleaned = { ...form };

    config.fields.forEach((field) => {
      if (field.type === "number") {
        cleaned[field.key] = Number(form[field.key]);
      } else if (typeof cleaned[field.key] === "string") {
        cleaned[field.key] = cleaned[field.key].trim();
      }
    });

    onSave(cleaned);
  };

  return (
    <Modal
      title={`${initial ? "Edit" : "Add"} ${config.singular}`}
      onClose={onClose}
      wide
    >
      <form onSubmit={submit} noValidate className="space-y-4 px-6 pb-6 pt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {config.fields.map((field) => (
            <label
              key={field.key}
              className={`block ${field.full ? "sm:col-span-2" : ""}`}
            >
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#14234b]">
                {field.label}
                {field.required ? " *" : ""}
              </span>

              {field.options ? (
                <select
                  className={inputClass}
                  value={form[field.key]}
                  onChange={(event) => set(field.key, event.target.value)}
                >
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {field.key === "semester"
                        ? `Semester ${option}`
                        : option}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={field.type || "text"}
                  min={field.min}
                  max={field.max}
                  className={inputClass}
                  value={form[field.key]}
                  placeholder={field.placeholder}
                  onChange={(event) => set(field.key, event.target.value)}
                />
              )}
            </label>
          ))}
        </div>

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
            {error}
          </p>
        )}

        <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
          Changes are saved to the college database.
        </p>

        <div className="flex justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            Cancel
          </button>

          <button
            type="submit"
            className="rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8f0014]/20 transition hover:brightness-110"
          >
            {initial ? "Save Changes" : `Add ${config.singular}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------
   MAIN COMPONENT
------------------------------------------------------- */

export default function MarksAndResults() {
  const marksResource = useApiData(
    () => loadMarks(),
    "examination-marks"
  );

  const resultsResource = useApiData(
    () => loadResults(),
    "examination-results"
  );

  const [tab, setTab] = useState("results");


  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [dropdownFilter, setDropdownFilter] = useState("All");
  const [sort, setSort] = useState(CONFIG.marks.defaultSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);

  const config = CONFIG[tab];
  const TabIcon = config.icon;

  const resource = tab === "marks" ? marksResource : resultsResource;
  const apiData = resource.data;
  const loading = resource.loading;
  const loadError = resource.error;

  /* Only real database records are shown */

  const allRecords = useMemo(
    () => (Array.isArray(apiData) ? apiData : []).map(config.derive),
    [apiData, config]
  );

  /* Statistics */

  const counts = useMemo(
    () =>
      Object.fromEntries([
        ["All", allRecords.length],
        ...config.statuses.map((status) => [
          status,
          allRecords.filter((item) => item.status === status).length,
        ]),
      ]),
    [allRecords, config]
  );

  /* Dropdown options */

  const dropdownOptions = useMemo(
    () =>
      [
        ...new Set(
          allRecords
            .map((item) => String(item[config.filterKey] ?? ""))
            .filter((value) => value && value !== "—")
        ),
      ].sort((a, b) =>
        config.filterKey === "semester"
          ? SEMESTERS.indexOf(a) - SEMESTERS.indexOf(b)
          : a.localeCompare(b)
      ),
    [allRecords, config]
  );

  /* Search, filter and sorting */

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    const result = allRecords.filter((item) => {
      const statusMatch =
        statusFilter === "All" || item.status === statusFilter;

      const dropdownMatch =
        dropdownFilter === "All" ||
        String(item[config.filterKey]) === dropdownFilter;

      const searchMatch =
        !q ||
        [
          item._id,
          shortId(config, item._id),
          item.name,
          item.rollNo,
          item.subject,
          item.grade,
          item.result,
          item.programName,
          item.semester,
          item.term,
          item.status,
        ].some((value) =>
          String(value ?? "").toLowerCase().includes(q)
        );

      return statusMatch && dropdownMatch && searchMatch;
    });

    return result.sort((a, b) => {
      const comparison = String(a[sort.key] ?? "").localeCompare(
        String(b[sort.key] ?? ""),
        undefined,
        { numeric: true, sensitivity: "base" }
      );

      return sort.dir === "asc" ? comparison : -comparison;
    });
  }, [allRecords, query, statusFilter, dropdownFilter, sort, config]);

  /* Pagination */

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const start = (page - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  useEffect(() => {
    setPage(1);
  }, [tab, query, statusFilter, dropdownFilter, pageSize]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  /* Toast notifications */

  const dismissToast = (id) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  };

  const toast = (message, undo) => {
    const id = Date.now() + Math.random();

    setToasts((current) => [...current, { id, message, undo }]);

    window.setTimeout(() => dismissToast(id), 5500);
  };

  /* Filters and tabs */

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("All");
    setDropdownFilter("All");
  };

  const switchTab = (key) => {
    if (key === tab) return;

    setTab(key);
    clearFilters();
    setSort(CONFIG[key].defaultSort);
    setPage(1);
    setModal(null);
  };

  const filtersActive =
    Boolean(query) || statusFilter !== "All" || dropdownFilter !== "All";

  const toggleSort = (key) => {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" }
    );
  };

  /* Add / Edit */

  const MARKS_INFO =
    "Internal marks are entered by teachers and approved by the HOD. The Exam Admin can review them here.";

  const info = (message) => setModal({ type: "info", message });

  // "Add" on the Results tab opens result sheets for every approved exam form that does not have one yet.
  const openAdd = async () => {
    if (tab === "marks") {
      info(MARKS_INFO);
      return;
    }
    try {
      const approved = (await adminApi.fetchExamForms({ status: "approved" })) || [];
      const opened = new Set((apiData || []).map((row) => String(row.examFormId)));
      const pending = approved.filter((form) => !opened.has(String(form._id)));
      if (pending.length === 0) {
        toast("Every approved exam form already has a result sheet.");
        return;
      }
      let created = 0;
      for (const form of pending) {
        try {
          await adminApi.openResult(form._id);
          created += 1;
        } catch {
          /* counted below */
        }
      }
      await resource.reload();
      toast(`Opened ${created} result sheet${created === 1 ? "" : "s"}${created < pending.length ? ` (${pending.length - created} could not be opened)` : ""}.`);
    } catch (error) {
      toast(error?.message || "Could not open result sheets.");
    }
  };

  const openEdit = (record) => {
    if (tab === "marks") return info(MARKS_INFO);
    if (record.isPublished) return info("This result is published. Click its Published status to withhold it before changing marks.");
    return setModal({ type: "enter-marks", record });
  };

  const saveRecord = () => setModal(null);

  /* Status: publish a ready result, or withhold (unpublish) a published one */

  const changeStatus = async (record) => {
    if (tab === "marks") return info(MARKS_INFO);
    if (record.isPublished) {
      const reason = window.prompt(`Reason for withholding ${record.name}'s result:`);
      if (reason === null) return;
      try {
        await adminApi.unpublishResult(record._id, reason.trim());
        await resource.reload();
        toast(`${record.name}'s result was withheld.`);
      } catch (error) {
        toast(error?.message || "Could not withhold the result.");
      }
      return;
    }
    if (record.isComplete) return setModal({ type: "publish-result", record });
    return info("Enter all marks for this result sheet before publishing it.");
  };

  const downloadPdf = async (record) => {
    try {
      await adminApi.downloadAdminResultPdf(record);
      toast(`Result PDF download started for ${record.name}.`);
    } catch (error) {
      toast(error?.message || "Could not download the result PDF.");
    }
  };

  const deleteInfo = () =>
    tab === "marks"
      ? MARKS_INFO
      : "Result sheets are never deleted. Click a Published status to withhold the result instead.";

  /* CSV Export */

  const exportCsv = () => {
    const escapeCsv = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const columns = [
      [`${config.singular} ID`, "_id"],
      [`${config.singular} Name`, "name"],
      ...config.details.map(([label, key]) => [label, key]),
    ];

    const csv = [
      columns.map(([label]) => label)
        .map(escapeCsv)
        .join(","),

      ...filtered.map((item) =>
        columns.map(([, key]) => item[key])
          .map(escapeCsv)
          .join(",")
      ),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `aisc-${tab}.csv`;
    anchor.click();

    URL.revokeObjectURL(url);

    toast(`Exported ${filtered.length} ${config.noun}.`);
  };

  const inputClass =
    "rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 outline-none transition focus:border-[#8f0014] focus:ring-4 focus:ring-[#8f0014]/10";


  /* Returns the error text when the marks could not be saved, so the window can show it. */
  const saveMarks = async (entries) => {
    try {
      const sheet = await adminApi.enterMarks(modal.record._id, entries);
      toast(sheet?.isComplete ? "Marks saved. The result is ready to publish." : "Marks saved. Fill the remaining subjects before publishing.");
      setModal(null);
      resource.reload();
      return "";
    } catch (error) {
      return error?.message || "Unable to save marks.";
    }
  };

  const confirmPublishResult = async () => {
    try {
      await adminApi.publishResult(modal.record._id);
      toast("Result published. The student gets an app notification and an email.");
      setModal(null);
      resource.reload();
    } catch (error) {
      toast(error?.message || "Unable to publish result.");
    }
  };
  /* Table cell content */

  const renderCell = (record, key) => {
    if (key === "_id") {
      return (
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#14234b] to-[#4a5a86] text-xs font-bold text-white shadow ring-2 ring-white transition group-hover:scale-105">
            <TabIcon size={16} />
          </span>
          <span className="font-semibold tabular-nums text-[#14234b]">
            {shortId(config, record._id)}
          </span>
        </div>
      );
    }

    if (key === "name") {
      return (
        <>
          <span className="block max-w-[230px] truncate font-semibold text-[#14234b]">
            {record.name}
          </span>
          <span className="mt-0.5 block text-[10px] text-slate-400">
            <span>{record.rollNo}</span><span> · {record.programName || "Programme not specified"}</span>
          </span>
        </>
      );
    }

    if (key === "status") {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => changeStatus(record)}
            title={
              tab === "results"
                ? record.isPublished
                  ? "Click to withhold this result"
                  : "Click to publish"
                : "Database status"
            }
            className="rounded-full transition hover:scale-105"
          >
            <StatusBadge status={record.status} />
          </button>
        </div>
      );
    }

    return displayValue(key, record[key]);
  };

  return (
    <div className="exam-sessions-page relative flex min-h-screen w-full flex-col overflow-hidden bg-[#f7f3ef] font-['Poppins',sans-serif] text-slate-700">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800&family=Poppins:wght@400;500;600;700&display=swap');

        @keyframes rise {
          from { opacity: 0; transform: translateY(14px) }
          to { opacity: 1; transform: none }
        }

        @keyframes rowIn {
          from { opacity: 0; transform: translateY(8px) }
          to { opacity: 1; transform: none }
        }

        @keyframes pop {
          from { opacity: 0; transform: translateY(10px) scale(.97) }
          to { opacity: 1; transform: none }
        }

        @keyframes fade {
          from { opacity: 0 }
          to { opacity: 1 }
        }

        @keyframes toastIn {
          from { opacity: 0; transform: translateX(24px) }
          to { opacity: 1; transform: none }
        }

        .exam-sessions-page .rise {
          animation: rise .55s cubic-bezier(.2,.7,.2,1) both;
        }

        .exam-sessions-page .row-in {
          animation: rowIn .35s ease both;
        }

        .exam-sessions-page .pop {
          animation: pop .25s cubic-bezier(.2,.7,.2,1) both;
        }

        .exam-sessions-page .fade {
          animation: fade .2s ease both;
        }

        .exam-sessions-page .toast-in {
          animation: toastIn .3s ease both;
        }

        .exam-sessions-page button:focus-visible,
        .exam-sessions-page input:focus-visible,
        .exam-sessions-page select:focus-visible {
          outline: 2px solid #f2c200;
          outline-offset: 2px;
        }

        @media (prefers-reduced-motion: reduce) {
          .exam-sessions-page .rise,
          .exam-sessions-page .row-in,
          .exam-sessions-page .pop,
          .exam-sessions-page .fade,
          .exam-sessions-page .toast-in {
            animation: none;
          }
        }
      `}</style>

      {/* Background decoration */}

      <div
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#8f0014]/10 blur-3xl"
        aria-hidden="true"
      />

      <div
        className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-[#14234b]/10 blur-3xl"
        aria-hidden="true"
      />

      <main className="relative flex w-full flex-1 flex-col px-4 py-6 sm:px-6 lg:px-8">

        {/* Page heading */}

        <header className="rise mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] font-bold tracking-[.22em] text-[#8f0014] uppercase">
              Examination Cell · Read to Lead
            </p>

           
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500">
              Enter, verify and publish student marks and examination
              results across semesters and programmes.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-[#f2c200]/50 bg-white/80 px-4 py-2 text-xs font-semibold text-[#14234b] shadow-sm">
            <GraduationCap size={16} className="text-[#8f0014]" />
            Examination Administration
          </div>
        </header>

        {/* Marks / Results switch */}

        <div
          className="rise mb-4 inline-flex self-start rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-100"
          role="group"
          aria-label="Choose section"
        >
          {Object.entries(CONFIG).map(([key, item]) => (
            <button
              type="button"
              key={key}
              onClick={() => switchTab(key)}
              aria-pressed={tab === key}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                tab === key
                  ? "bg-gradient-to-b from-[#a30018] to-[#6d000f] text-white shadow-md shadow-[#8f0014]/30"
                  : "text-slate-500 hover:text-[#14234b]"
              }`}
            >
              <item.icon size={16} />
              {item.label}
            </button>
          ))}
        </div>

        {/* Statistics */}

        <section className="rise relative overflow-hidden rounded-3xl bg-[#14234b] shadow-xl">
          <div
            className="absolute inset-0 bg-gradient-to-br from-[#14234b]/95 via-[#1b2f63]/90 to-[#3a1230]/90"
            aria-hidden="true"
          />

          <span
            className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#8f0014]/30"
            aria-hidden="true"
          />

          <ul
            className="relative grid grid-cols-2 gap-px bg-white/10 lg:grid-cols-4"
            aria-label={`${config.label} statistics`}
          >
            {config.stats.map(([status, label, icon, hint]) => (
              <StatItem
                key={status}
                icon={icon}
                label={label}
                value={counts[status]}
                hint={hint}
                selected={statusFilter === status}
                onClick={() =>
                  setStatusFilter(statusFilter === status ? "All" : status)
                }
              />
            ))}
          </ul>

          <div className="relative h-1 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />
        </section>

        {/* Main table panel */}

        <section
          className="rise mt-6 flex flex-1 flex-col overflow-hidden rounded-3xl bg-white shadow-lg ring-1 ring-slate-100"
          style={{ animationDelay: "120ms" }}
        >
          <div className="h-1.5 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />

          {/* Toolbar */}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="flex flex-wrap rounded-xl bg-slate-100 p-1"
                role="group"
                aria-label="Filter by status"
              >
                {["All", ...config.statuses].map((status) => (
                  <button
                    type="button"
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    aria-pressed={statusFilter === status}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                      statusFilter === status
                        ? "bg-white text-[#14234b] shadow"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {status}
                    <span className="ml-1 tabular-nums text-slate-400">
                      {counts[status]}
                    </span>
                  </button>
                ))}
              </div>

              {filtersActive && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#8f0014] transition hover:bg-[#8f0014]/10"
                >
                  <X size={13} />
                  Clear filters
                </button>
              )}
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
              <select
                value={dropdownFilter}
                onChange={(event) => setDropdownFilter(event.target.value)}
                aria-label={config.filterLabel}
                className={`${inputClass} max-w-full sm:max-w-[210px]`}
              >
                <option value="All">{config.filterAll}</option>

                {dropdownOptions.map((value) => (
                  <option key={value} value={value}>
                    {config.filterText(value)}
                  </option>
                ))}
              </select>

              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 transition focus-within:border-[#8f0014] focus-within:ring-4 focus-within:ring-[#8f0014]/10 sm:w-48 sm:flex-none">
                <Search size={16} className="shrink-0 text-slate-400" />

                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={`Search ${config.noun}...`}
                  aria-label={`Search ${config.noun}`}
                  className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-400"
                />

                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={exportCsv}
                disabled={!filtered.length}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#14234b] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={16} />
                Export
              </button>

              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-3.5 py-2 text-sm font-semibold text-white shadow-lg shadow-[#8f0014]/25 transition hover:-translate-y-0.5 hover:brightness-110"
              >
                <Plus size={16} />
                Add {config.singular}
              </button>
            </div>
          </div>

          {/* Table */}

          <div className="flex-1 overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead>
                <tr className="bg-[#14234b]/[0.04] text-xs tracking-wide text-[#14234b]/70 uppercase">
                  {config.columns.map(([key, label]) => (
                    <th key={key} scope="col" className="px-5 py-3.5 font-semibold">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1.5 uppercase transition hover:text-[#8f0014]"
                      >
                        {label}

                        {sort.key === key ? (
                          sort.dir === "asc" ? (
                            <ChevronUp size={14} className="text-[#8f0014]" />
                          ) : (
                            <ChevronDown size={14} className="text-[#8f0014]" />
                          )
                        ) : (
                          <ArrowUpDown size={12} className="opacity-40" />
                        )}
                      </button>
                    </th>
                  ))}

                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading &&
                  Array.from({ length: pageSize }).map((_, index) => (
                    <tr key={`loading-${index}`}>
                      {Array.from({ length: config.columns.length + 1 }).map((__, cell) => (
                        <td key={cell} className="px-5 py-4">
                          <div
                            className="h-4 animate-pulse rounded bg-slate-100"
                            style={{
                              width: `${55 + ((index + cell) % 4) * 12}%`,
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}

                {!loading &&
                  rows.map((record, index) => (
                    <tr
                      key={`${tab}-${record._id}`}
                      className="row-in group transition hover:bg-[#14234b]/[0.03]"
                      style={{ animationDelay: `${index * 40}ms` }}
                    >
                      {config.columns.map(([key]) => (
                        <td key={key} className="px-5 py-3.5 text-slate-500">
                          {renderCell(record, key)}
                        </td>
                      ))}

                      {/* Actions */}

                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                                                    {tab === "results" && record.isPublished && (
                            <button type="button" title="Download PDF" onClick={() => downloadPdf(record)} className="rounded-lg p-2 text-emerald-600 transition hover:bg-emerald-50">
                              <Download size={17} />
                            </button>
                          )}
                          {tab === "results" && !record.isPublished && (
                            <>
                              <button type="button" title="Enter marks" onClick={() => setModal({ type: "enter-marks", record })} className="rounded-lg p-2 text-slate-500 transition hover:bg-[#f2c200]/25 hover:text-[#946500]">
                                <Pencil size={17} />
                              </button>
                              <button type="button" title="Publish result" onClick={() => changeStatus(record)} className="rounded-lg p-2 text-emerald-600 transition hover:bg-emerald-50">
                                <Award size={17} />
                              </button>
                            </>
                          )}<button
                            type="button"
                            onClick={() => setModal({ type: "view", record })}
                            aria-label={`View ${record.name}`}
                            title="View"
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-[#14234b]/10 hover:text-[#14234b]"
                          >
                            <Eye size={17} />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(record)}
                            aria-label={`Edit ${record.name}`}
                            title={record.isPublished ? "A published result cannot be edited" : "Edit"}
                            disabled={record.isPublished}
                            className="rounded-lg p-2 text-slate-500 transition enabled:hover:bg-[#f2c200]/25 enabled:hover:text-[#946500] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Pencil size={17} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setModal({ type: "delete", record, message: deleteInfo() })}
                            aria-label={`Delete ${record.name}`}
                            title="Delete"
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>

            {/* Empty state */}

            {!loading && rows.length === 0 && (
              <div className="grid place-items-center px-6 py-16 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-400">
                  <SearchX size={28} />
                </span>

                <p className="mt-4 font-['Playfair_Display',serif] text-lg font-bold text-[#14234b]">
                  {loadError ? `Could not load ${config.noun}` : `No ${config.noun} found`}
                </p>

                <p className="mt-1 max-w-sm text-sm text-slate-500">
                  {loadError
                    ? loadError.message
                    : filtersActive
                    ? "Try a different search or clear the filters."
                    : tab === "results"
                    ? "No result sheets yet. Use Add to open sheets for approved exam forms."
                    : "No internal marks have been entered yet."}
                </p>

                {filtersActive && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Pagination */}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-4 sm:px-5">
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>
                {filtered.length === 0
                  ? "No results"
                  : `Showing ${start + 1}–${Math.min(
                      start + pageSize,
                      filtered.length
                    )} of ${filtered.length} ${config.noun}`}
              </span>

              <label className="flex items-center gap-2">
                <span className="sr-only">Rows per page</span>

                <select
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 outline-none focus:ring-2 focus:ring-[#8f0014]/20"
                >
                  {[5, 10, 20].map((number) => (
                    <option key={number} value={number}>
                      {number} / page
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <nav className="flex items-center gap-1.5" aria-label="Pagination">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page === 1}
                aria-label="Previous page"
                className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>

              {pageList(totalPages, page).map((number) =>
                typeof number === "string" ? (
                  <span key={number} className="px-1 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    type="button"
                    key={number}
                    onClick={() => setPage(number)}
                    aria-current={number === page ? "page" : undefined}
                    className={`grid h-9 min-w-9 place-items-center rounded-lg px-2 text-sm font-semibold transition ${
                      number === page
                        ? "bg-gradient-to-b from-[#a30018] to-[#6d000f] text-white shadow-md shadow-[#8f0014]/30"
                        : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {number}
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
                disabled={page === totalPages}
                aria-label="Next page"
                className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
            </nav>
          </div>
        </section>

        <p className="mt-3 text-center text-[10px] text-slate-400">
          Showing {config.noun} stored in the college database.
        </p>
      </main>
      {modal?.type === "enter-marks" && (
        <Modal title="Enter marks" onClose={() => setModal(null)} extraWide>
          <EnterMarksForm record={modal.record} onSave={saveMarks} onCancel={() => setModal(null)} />
        </Modal>
      )}

      {modal?.type === "publish-result" && (
        <Modal title="Publish result" onClose={() => setModal(null)}>
          <div className="space-y-4 px-6 pb-6 pt-4">
            <p className="text-sm text-slate-600">Publish the result for <strong>{modal.record.name}</strong>?</p>
            {modal.record.failedSubjects > 0 && (
              <p className="text-sm text-rose-700">
                Failed in {modal.record.failedSubjects} subject{modal.record.failedSubjects === 1 ? "" : "s"}, to be cleared as backlog.
              </p>
            )}
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setModal(null)} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
              <button type="button" onClick={confirmPublishResult} className="rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-5 py-2 text-sm font-semibold text-white">Publish result</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit */}

      {(modal?.type === "info" || modal?.type === "edit") &&
        (modal.type === "info" ? (
          <Modal title="Database Record" onClose={() => setModal(null)}>
            <div className="px-6 pb-6 pt-4">
              <div className="flex gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-600">
                  <AlertTriangle size={22} />
                </span>

                <p className="text-sm leading-relaxed text-slate-600">
                  {modal.message}
                </p>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl bg-[#14234b] px-5 py-2.5 text-sm font-semibold text-white hover:brightness-110"
                >
                  Got it
                </button>
              </div>
            </div>
          </Modal>
        ) : (
          <RecordForm
            config={config}
            initial={modal.record}
            onSave={saveRecord}
            onClose={() => setModal(null)}
          />
        ))}

      {/* View details */}

      {modal?.type === "view" && (
        <Modal
          title={`${config.singular} Details`}
          onClose={() => setModal(null)}
          wide
        >
          <div className="px-6 pb-6 pt-5">
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-[#14234b] to-[#4a5a86] text-xl font-bold text-white shadow-lg ring-4 ring-[#f2c200]/40">
                <TabIcon size={28} />
              </span>

              <div className="min-w-0 flex-1">
                <h3 className="font-['Playfair_Display',serif] text-2xl font-bold text-[#14234b]">
                  {modal.record.name}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  {modal.record.programName} · Semester{" "}
                  {modal.record.semester}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={modal.record.status} />
                </div>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[[`${config.singular} ID`, "_id"], ...config.details].map(
                ([label, key]) => (
                  <div key={label} className="min-w-0 rounded-xl bg-slate-50 p-3">
                    <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      {label}
                    </p>

                    <p className="mt-1 break-words text-sm font-bold text-[#14234b]">
                      {displayValue(key, modal.record[key])}
                    </p>
                  </div>
                )
              )}
            </div>

            {modal.record.lines?.length > 0 && (
              <ul aria-label="Subject marks" className="mt-4 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 text-sm">
                {modal.record.lines.map((line) => (
                  <li key={line.subjectId} className="flex items-center justify-between gap-4 px-3 py-2">
                    <span className="min-w-0 text-slate-600">
                      <span className="font-semibold text-[#14234b]">{line.code}</span> · {line.name}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-slate-600">
                      {line.absent
                        ? "Absent"
                        : `${line.internalMarks ?? "—"}/${line.maxInternal} + ${line.externalMarks ?? "—"}/${line.maxExternal}`}
                      {line.grade ? ` · ${line.grade}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() =>
                  openEdit(modal.record)
                }
                disabled={modal.record.isPublished}
                title={modal.record.isPublished ? "A published result cannot be edited" : undefined}
                className="disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-5 py-2.5 text-sm font-semibold text-white hover:brightness-110"
              >
                <Pencil size={15} />
                Edit
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete confirmation */}

      {modal?.type === "delete" && (
        <Modal
          title={`Delete ${config.singular.toLowerCase()}?`}
          onClose={() => setModal(null)}
        >
          <div className="px-6 pb-6 pt-4">
            <div className="flex gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600">
                <Trash2 size={22} />
              </span>

              <p className="text-sm leading-relaxed text-slate-600">
                {modal.message}
              </p>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Toast notifications */}

      <div
        className="fixed bottom-5 right-5 z-[90] flex w-80 max-w-[calc(100vw-2.5rem)] flex-col gap-2"
        aria-live="polite"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            className="toast-in flex items-center gap-3 rounded-xl bg-[#14234b] px-4 py-3 text-sm text-white shadow-2xl ring-1 ring-[#f2c200]/30"
          >
            <CheckCircle2 size={18} className="shrink-0 text-[#6ee7a0]" />

            <span className="flex-1">{item.message}</span>

            {item.undo && (
              <button
                type="button"
                onClick={() => {
                  item.undo();
                  dismissToast(item.id);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold transition hover:bg-white/25"
              >
                <Undo2 size={13} />
                Undo
              </button>
            )}

            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Dismiss notification"
              className="text-white/60 hover:text-white"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
