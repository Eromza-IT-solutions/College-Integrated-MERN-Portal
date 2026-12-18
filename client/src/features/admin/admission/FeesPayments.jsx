
import { useId, useMemo, useState } from "react";
import {
  Wallet,
  IndianRupee,
  CheckCircle,
  Clock,
  Search,
  Eye,
  X,
  Download,
  TrendingUp,
  CreditCard,
  GraduationCap,
  CalendarDays,
  Filter,
  ArrowUpRight,
  ChevronDown,
  Plus,
  Receipt,
} from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import {
  downloadAdmissionReceipt,
  exportAdmissionPaymentsCsv,
  fetchAdmissionFeeSummary,
  fetchAdmissionPayments,
  fetchAdmissionStats,
  requestAdmissionRefund,
} from "../../../services/admissionAdminApi";
import AddFeeStructure from "./AddFeeStructure";
import { academicYearLabel, formatDay, rupeesOf, studentName } from "./admissionData";
import FeeStructuresManager from "./FeeStructuresManager";

const METHOD_LABELS = { upi: "UPI", card: "Card", netbanking: "Net Banking", wallet: "Wallet", emi: "EMI", other: "Other" };

function paymentStatus(p) {
  if (p.status === "refunded") return "Refunded";
  if (p.status === "paid") {
    if (p.refundedPaise > 0 && p.refundedPaise >= p.amountPaise) return "Refunded";
    if (p.refundedPaise > 0) return "Partly Refunded";
    return "Paid";
  }
  if (p.status === "failed") return "Failed";
  return "Pending";
}

// One payment as the table shows it. Amounts are worked out by the server; this only converts paise to rupees.
function toPaymentRow(p) {
  const paid = p.status === "paid" || p.status === "refunded";
  return {
    id: p.receiptNumber || p.gatewayPaymentId || p.gatewayOrderId || String(p._id).slice(-8).toUpperCase(),
    key: String(p._id),
    name: studentName({ fullName: p.application?.studentName || p.payer?.fullName }),
    appId: p.application?.applicationNumber || "-",
    course: p.program?.name || p.program?.code || "-",
    amount: rupeesOf(p.amountPaise),
    paid: paid ? rupeesOf(p.amountPaise) : 0,
    refunded: rupeesOf(p.refundedPaise),
    date: paid ? formatDay(p.paidAt) : "-",
    method: paid ? METHOD_LABELS[p.gatewayMethod] || (p.gatewayMethod ? p.gatewayMethod : "Online") : "-",
    status: paymentStatus(p),
    raw: p,
  };
}

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

// One course of the fee list. The row shows the fee and how much was collected; opening it shows the subjects.
function CourseFeeRow({ course }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const percent = course.total ? Math.min(100, Math.round((course.collected / course.total) * 100)) : 0;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3.5 text-left transition hover:bg-slate-50"
      >
        <span className="min-w-[200px] flex-1 font-bold text-[#172951]">{course.name}</span>
        <span className="w-32">
          <span className="block text-xs text-slate-500">Annual Course Fee</span>
          <span className="font-bold text-[#172951]">{formatCurrency(course.fee)}</span>
        </span>
        <span className="w-40">
          <span className="flex justify-between text-xs text-slate-500">
            <span>{formatCurrency(course.collected)} collected</span>
            <span className="font-semibold text-emerald-700">{percent}%</span>
          </span>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-200">
            <span className="block h-full rounded-full bg-[#243D70]" style={{ width: `${percent}%` }} />
          </span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-[#8E0018] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={panelId} className="border-t border-slate-100 bg-slate-50/70 px-4 py-4">
          {course.subjects.length === 0 ? (
            <p className="text-sm text-slate-500">No subjects added yet.</p>
          ) : (
            <>
              <p className="text-xs font-semibold text-slate-500">Subjects ({course.subjects.length})</p>
              <ul className="mt-2 grid list-disc grid-cols-1 gap-x-8 gap-y-1 pl-4 text-sm text-slate-700 sm:grid-cols-2 xl:grid-cols-3">
                {course.subjects.map((subject) => (
                  <li key={subject}>{subject}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function FeesPayments() {
  const [addingFee, setAddingFee] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [courseFilter, setCourseFilter] = useState("All");
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  };

  const { data: listData, loading, error, reload } = useApiData(() => fetchAdmissionPayments());
  const { data: summary, reload: reloadSummary } = useApiData(() => fetchAdmissionFeeSummary());
  const { data: counts } = useApiData(() => fetchAdmissionStats());
  const yearLabel = academicYearLabel(counts);

  const payments = useMemo(() => (listData?.items || []).map(toPaymentRow), [listData]);
  const totalRecords = listData?.meta?.total || payments.length;

  const totals = summary?.totals || {};
  const stats = {
    total: rupeesOf(totals.expectedPaise),
    collected: rupeesOf(totals.collectedPaise),
    pending: rupeesOf(totals.duePaise),
    transactions: totals.paidCount || 0,
  };

  const courseFees = (summary?.programs || []).map((program) => ({
    id: program.programId,
    name: program.name,
    subjects: program.subjects || [],
    fee: rupeesOf(program.feeFromPaise),
    collected: rupeesOf(program.collectedPaise),
    total: rupeesOf(program.expectedPaise),
  }));

  const courseOptions = [...new Set(payments.map((p) => p.course).filter((c) => c && c !== "-"))];

  const filteredPayments = payments.filter((payment) => {
    const query = search.toLowerCase();
    const matchesSearch =
      payment.name.toLowerCase().includes(query) ||
      payment.appId.toLowerCase().includes(query) ||
      payment.id.toLowerCase().includes(query);

    const matchesStatus =
      statusFilter === "All" || payment.status === statusFilter;

    const matchesCourse =
      courseFilter === "All" || payment.course === courseFilter;

    return matchesSearch && matchesStatus && matchesCourse;
  });

  const refundable = (payment) =>
    payment.raw.status === "paid" && payment.raw.amountPaise - (payment.raw.reservedRefundPaise || 0) > 0;

  // The Admission Admin only REQUESTS a refund; the Super Admin approves or rejects it.
  const requestRefund = async (payment) => {
    if (busy) return;
    const maxPaise = payment.raw.amountPaise - (payment.raw.reservedRefundPaise || 0);
    const amountText = window.prompt(`Refund amount in rupees (up to ${formatCurrency(rupeesOf(maxPaise))}):`, String(rupeesOf(maxPaise)));
    if (amountText === null) return;
    const amountPaise = Math.round(Number(amountText) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 1 || amountPaise > maxPaise) {
      notify("Enter an amount greater than zero and not more than the refundable amount.");
      return;
    }
    const reason = window.prompt("Reason for the refund (at least 3 letters):");
    if (reason === null) return;
    if (reason.trim().length < 3) {
      notify("Give a reason for the refund (at least 3 letters).");
      return;
    }
    setBusy(true);
    try {
      await requestAdmissionRefund({ paymentId: payment.raw._id, amountPaise, reason: reason.trim() });
      notify("Refund requested. It will be sent after the Super Admin approves it.");
      setSelectedPayment(null);
      reload();
      reloadSummary();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = (payment) =>
    downloadAdmissionReceipt(payment.raw).catch((err) => notify(err.message));

  const exportPayments = () => exportAdmissionPaymentsCsv().catch((err) => notify(err.message));

  const statusStyle = (status) => {
    if (status === "Paid") return "bg-emerald-50 text-emerald-700";
    if (status === "Pending" || status === "Partly Refunded") return "bg-amber-50 text-amber-700";
    if (status === "Refunded") return "bg-slate-100 text-slate-700";
    return "bg-red-50 text-red-700";
  };

  const summaryCards = [
    {
      title: "Total Fee Amount",
      value: formatCurrency(stats.total),
      description: "Total expected collection",
      icon: Wallet,
      color: "bg-blue-50 text-blue-700",
    },
    {
      title: "Collected Fees",
      value: formatCurrency(stats.collected),
      description: "Successfully received",
      icon: CheckCircle,
      color: "bg-emerald-50 text-emerald-700",
    },
    {
      title: "Pending Fees",
      value: formatCurrency(stats.pending),
      description: "Remaining fee amount",
      icon: Clock,
      color: "bg-amber-50 text-amber-700",
    },
    {
      title: "Transactions",
      value: stats.transactions,
      description: "Payments received",
      icon: CreditCard,
      color: "bg-purple-50 text-purple-700",
    },
  ];

  return (
    <div className="space-y-6 pb-8">

      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#172951] via-[#243D70] to-[#49315F] p-6 text-white shadow-lg">
        <div className="relative z-10 flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm text-blue-100">
              <Wallet size={17} />
              <span>Admission Administration / Fees & Payments</span>
            </div>
            <h2 className="text-2xl font-bold md:text-3xl">
              Fees & Payments Management
            </h2>
            <p className="mt-2 max-w-xl text-sm text-blue-100">
              Track student fee collections, monitor pending payments and
              manage admission transactions from one place.
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/10 px-5 py-4 backdrop-blur-sm">
            <CalendarDays size={25} className="text-yellow-300" />
            <div>
              <p className="text-xs text-blue-100">Academic Year</p>
              <p className="text-lg font-bold">{yearLabel}</p>
            </div>
          </div>
        </div>
        <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[35px] border-white/5" />
        <div className="absolute -bottom-28 right-48 h-64 w-64 rounded-full border-[35px] border-white/5" />
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="group rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className={`rounded-xl p-3 ${card.color}`}>
                  <Icon size={22} />
                </div>
                <ArrowUpRight
                  size={19}
                  className="text-slate-300 transition group-hover:text-[#8E0018]"
                />
              </div>
              <p className="mt-4 text-sm font-medium text-slate-500">
                {card.title}
              </p>
              <h3 className="mt-1 text-2xl font-bold text-[#172951]">
                {card.value}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {card.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Collection Overview */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#172951]">
                Fee Collection Overview
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Overall collection performance
              </p>
            </div>
            <span className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
              Academic Year {yearLabel}
            </span>
          </div>

          <div className="mt-7 grid grid-cols-1 items-center gap-7 sm:grid-cols-2">
            <div className="flex justify-center">
              <div
                className="relative flex h-48 w-48 items-center justify-center rounded-full"
                style={{
                  background: `conic-gradient(#16845B 0% ${
                    stats.total ? (stats.collected / stats.total) * 100 : 0
                  }%, #F1B94B ${
                    stats.total ? (stats.collected / stats.total) * 100 : 0
                  }% 100%)`,
                }}
              >
                <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full bg-white">
                  <span className="text-xs text-slate-500">Collected</span>
                  <span className="mt-1 text-2xl font-bold text-[#172951]">
                    {stats.total
                      ? Math.round((stats.collected / stats.total) * 100)
                      : 0}%
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Fee collection
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600">
                    Collected Amount
                  </span>
                  <span className="font-bold text-emerald-700">
                    {formatCurrency(stats.collected)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{
                      width: `${
                        stats.total
                          ? (stats.collected / stats.total) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600">
                    Pending Amount
                  </span>
                  <span className="font-bold text-amber-700">
                    {formatCurrency(stats.pending)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{
                      width: `${
                        stats.total
                          ? (stats.pending / stats.total) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-5 pt-1 text-xs">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Collected
                </span>
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  Pending
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Payment Highlights */}
        <div className="rounded-2xl bg-gradient-to-br from-[#8E0018] to-[#B52B45] p-6 text-white shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
            <TrendingUp size={23} />
          </div>
          <h3 className="mt-5 text-lg font-bold">Payment Highlights</h3>
          <p className="mt-1 text-sm text-red-100">
            Current payment activity
          </p>

          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/20 pb-3">
              <span className="text-sm text-red-100">Paid Transactions</span>
              <span className="text-xl font-bold">
                {stats.transactions}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-white/20 pb-3">
              <span className="text-sm text-red-100">Refund Requests</span>
              <span className="text-xl font-bold">
                {totals.refundsRequested || 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-red-100">Pending Payments</span>
              <span className="text-xl font-bold">
                {totals.dueCount || 0}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Course Fee Overview */}
      <section className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700">
            <GraduationCap size={22} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#172951]">
              Course-wise Fee Overview
            </h3>
            <p className="text-sm text-slate-500">
              Fee collection by academic programme
            </p>
          </div>
          <button
            type="button"
            aria-label="Add fee structure"
            title="Add fee structure"
            onClick={() => setAddingFee(true)}
            className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#8E0018] text-white transition hover:bg-[#720014]"
          >
            <Plus size={20} />
          </button>
        </div>

        {courseFees.length === 0 ? (
          <p className="text-sm text-slate-500">No admission fees are set up for the current academic year yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
            {courseFees.map((course) => (
              <CourseFeeRow key={course.id} course={course} />
            ))}
          </ul>
        )}
      </section>

      {/* Payments Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center">
          <div>
            <h3 className="text-lg font-bold text-[#172951]">
              Student Payment Records
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              View and manage student admission fee payments
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student or ID..."
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-[#243D70] sm:w-56"
              />
            </div>

            <div className="relative">
              <Filter
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-sm outline-none focus:border-[#243D70]"
              >
                <option value="All">All Status</option>
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
                <option value="Failed">Failed</option>
                <option value="Partly Refunded">Partly Refunded</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>

            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#243D70]"
            >
              <option value="All">All Courses</option>
              {courseOptions.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>

            <button
              onClick={exportPayments}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-[#172951] transition hover:bg-slate-50"
            >
              <Download size={15} />
              Export
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-4">Student</th>
                <th className="px-5 py-4">Application ID</th>
                <th className="px-5 py-4">Course</th>
                <th className="px-5 py-4">Total Fee</th>
                <th className="px-5 py-4">Paid Amount</th>
                <th className="px-5 py-4">Payment Status</th>
                <th className="px-5 py-4">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredPayments.map((payment) => (
                <tr
                  key={payment.key}
                  className="transition hover:bg-slate-50/80"
                >
                  <td className="px-5 py-4">
                    <div className="font-semibold text-[#172951]">
                      {payment.name}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {payment.id}
                    </div>
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-600">
                    {payment.appId}
                  </td>
                  <td className="px-5 py-4">
                    <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                      {payment.course}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-sm font-semibold text-slate-700">
                    {formatCurrency(payment.amount)}
                  </td>
                  <td className="px-5 py-4 text-sm font-semibold text-emerald-700">
                    {formatCurrency(payment.paid)}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(
                        payment.status
                      )}`}
                    >
                      {payment.status}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <button
                      onClick={() => setSelectedPayment(payment)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172951] transition hover:border-[#8E0018] hover:bg-red-50 hover:text-[#8E0018]"
                    >
                      <Eye size={15} />
                      View
                    </button>
                  </td>
                </tr>
              ))}

              {filteredPayments.length === 0 && (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    {loading ? "Loading payment records…" : error ? `Could not load payments: ${error.message}` : "No payment records found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-slate-100 px-5 py-4 text-xs text-slate-500 sm:flex-row">
          <span>
            Showing {filteredPayments.length} of {totalRecords} payment
            records
          </span>
          <span>Academic Year {yearLabel}</span>
        </div>
      </section>

      {addingFee && (
        <AddFeeStructure
          onClose={() => setAddingFee(false)}
          onSaved={(courseName) => {
            setAddingFee(false);
            notify(`Fee structure added for ${courseName}.`);
            reloadSummary();
          }}
        />
      )}

      {/* Payment Details Modal */}
      {selectedPayment && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#172951] to-[#344B78] p-5 text-white">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-white/15 p-2.5">
                  <Receipt size={22} />
                </div>
                <div>
                  <h3 className="font-bold">Payment Details</h3>
                  <p className="text-xs text-blue-100">
                    Transaction ID: {selectedPayment.raw.gatewayPaymentId || selectedPayment.raw.gatewayOrderId || selectedPayment.id}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPayment(null)}
                className="rounded-lg p-2 transition hover:bg-white/15"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs text-slate-500">Student Name</p>
                <p className="mt-1 text-lg font-bold text-[#172951]">
                  {selectedPayment.name}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedPayment.appId}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-slate-500">Course</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedPayment.course}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Payment Method</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedPayment.method}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total Fee</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {formatCurrency(selectedPayment.amount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Paid Amount</p>
                  <p className="mt-1 font-semibold text-emerald-700">
                    {formatCurrency(selectedPayment.paid)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Remaining Amount</p>
                  <p className="mt-1 font-semibold text-red-600">
                    {formatCurrency(
                      selectedPayment.amount - selectedPayment.paid
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Payment Date</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedPayment.date}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Receipt Number</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedPayment.raw.receiptNumber || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Refunded Amount</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {formatCurrency(selectedPayment.refunded)}
                  </p>
                </div>
              </div>

              {(selectedPayment.raw.refunds || []).length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-100 p-4">
                  <p className="text-sm font-medium text-slate-600">Refund History</p>
                  {selectedPayment.raw.refunds.map((refund) => (
                    <div key={refund._id} className="flex items-center justify-between gap-3 text-xs text-slate-500">
                      <span>
                        {formatCurrency(rupeesOf(refund.amountPaise))} · {refund.reason}
                        {refund.decisionNote ? ` · ${refund.decisionNote}` : ""}
                      </span>
                      <span className="font-semibold capitalize text-slate-700">{refund.status}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-slate-100 p-4">
                <span className="text-sm font-medium text-slate-600">
                  Payment Status
                </span>
                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(
                    selectedPayment.status
                  )}`}
                >
                  {selectedPayment.status}
                </span>
              </div>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row">
                {refundable(selectedPayment) && (
                  <button
                    disabled={busy}
                    onClick={() => requestRefund(selectedPayment)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#8E0018] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#700014] disabled:opacity-50"
                  >
                    <CheckCircle size={17} />
                    Request Refund
                  </button>
                )}

                {selectedPayment.raw.status === "paid" ? (
                  <button
                    onClick={() => downloadReceipt(selectedPayment)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-[#172951] transition hover:bg-slate-50"
                  >
                    <Download size={17} />
                    Download Receipt
                  </button>
                ) : (
                  <button
                    onClick={() => window.print()}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-[#172951] transition hover:bg-slate-50"
                  >
                    <Download size={17} />
                    Print Details
                  </button>
                )}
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

export default FeesPayments;
