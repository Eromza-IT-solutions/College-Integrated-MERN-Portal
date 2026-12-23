
// import { useState } from "react";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
// import StudentSidebar from "./StudentSidebar";
import StudentSidebar, { menuItems } from "./StudentSidebar";
import StudentTopbar from "./StudentTopbar";
import StudentDashboard from "./StudentDashboard";
import StudentProfile from "./Profile";
import StudentAttendance from "./Attendance";
import StudentTimetable from "./Timetable";
import StudentHallTickets from "./HallTickets";
import StudentResults from "./Results";
import StudentNotices from "./Notices";
import StudentExaminations from "./Examinations";
import StudentFees from "./Fees";
import ExamDashboard from "./examinations/ExamDashboard";
import ExamForm from "./examinations/ExamForm";
import ExamFeePayment from "./examinations/ExamFeePayment";
import ExamAbcId from "./examinations/ExamAbcId";
import ExamUploadPhoto from "./examinations/ExamUploadPhoto";
import ExamRevaluation from "./examinations/ExamRevaluation";
import { ExamProvider } from "./examinations/ExamShared";
import AdmissionFillForm from "./admission/AdmissionFillForm";
import AdmissionUpdateForm from "./admission/AdmissionUpdateForm";
import AdmissionPrintForm from "./admission/AdmissionPrintForm";
import AdmissionDownloadForm from "./admission/AdmissionDownloadForm";
import AdmissionSubmissionDates from "./admission/AdmissionSubmissionDates";
import AdmissionFeeDetails from "./admission/AdmissionFeeDetails";
import AdmissionMyInfo from "./admission/AdmissionMyInfo";
import { AdmissionProvider } from "./admission/AdmissionShared";
import { useAuth } from "../../hooks/useAuth";
import { useApiData } from "../../hooks/useApiData";
import { useNotifications } from "../../hooks/useNotifications";
import {
  loadExamWorkspace, loadPaymentsWorkspace, loadAdmissionWorkspace, submitExamFormSelection, payExamFormFee,
  saveMyAbcId, uploadMyPhoto, requestRevaluation, payStudentDues,
} from "../../services/studentPortalApi";
import { requestInstallments } from "../../services/installmentsApi";
import { setApplicantMode } from "../../services/studentApi";
import { saveApplicantApplication, saveApplicantDraft } from "../../services/admissionFormApi";
import { PaymentsProvider } from "./payments/PaymentsShared";
import BrochureCodes from "./payments/BrochureCodes";
import PayAdmissionFee from "./payments/PayAdmissionFee";
import PayPendingFee from "./payments/PayPendingFee";
import PayMiscFee from "./payments/PayMiscFee";
import DownloadPaymentReceipts from "./payments/DownloadPaymentReceipts";
import DownloadCollegeReceipts from "./payments/DownloadCollegeReceipts";

export default function StudentLayout() {
 const { logout, user } = useAuth();
  // A registered applicant (not admitted yet) uses this portal to fill the admission form and follow it.
  // Set before the pages below load their data, so student-only calls answer "nothing yet" for them.
  const isApplicant = user?.role === "applicant";
  setApplicantMode(isApplicant);
  // const [activePage, setActivePage] = useState("dashboard");
  const { pathname } = useLocation();
  const routePage = pathname.startsWith("/student/") ? pathname.slice("/student/".length) : "dashboard";
  const [activePage, setActivePage] = useState(routePage);
  const [menuOpen, setMenuOpen] = useState(false); // sidebar drawer on phones
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useEffect(() => { setActivePage(routePage); }, [routePage]);
  // Real data for the Examinations, Payments and Admission sections (the student's own records only).
  const [chosenExamId, setChosenExamId] = useState(""); // only when there is more than one exam to work on
  const examWs = useApiData(() => loadExamWorkspace(chosenExamId), `student-exams:${chosenExamId}`);
  const payWs = useApiData(() => loadPaymentsWorkspace(), "student-payments");
  const admWs = useApiData(() => loadAdmissionWorkspace(), "student-admission");
  // Checked every minute so timetable changes made by the HOD show up without a page reload.
  const notifications = useNotifications({ refreshMs: 60000 });
  // A notification opens its page (link "/student/timetable" -> page "timetable") and is marked read.
  const openNotification = (n) => {
    notifications.markRead(n.id).catch(() => {});
    if (n.link?.startsWith("/student/")) setActivePage(n.link.slice("/student/".length));
  };
  const ex = examWs.data;
  const reloadMoney = () => { examWs.reload(); payWs.reload(); };
  const examActions = {
    submitForm: (subjectIds) => submitExamFormSelection(ex, subjectIds).then(reloadMoney),
    payFee: () => payExamFormFee(ex).then(reloadMoney),
    saveAbc: (abc) => saveMyAbcId(abc),
    uploadPhoto: (file) => uploadMyPhoto(file),
    requestReval: ({ codes, reason }) => {
      const subjectIds = (ex?.resultExams || []).filter((e) => codes.includes(e.code)).map((e) => e.id);
      if (!ex?.latestResult?._id) return Promise.reject(new Error("You have no published result to request revaluation for."));
      return requestRevaluation({ resultId: ex.latestResult._id, subjectIds, reason }).then(() => examWs.reload());
    },
  };
  const pageTitle = menuItems.find((item) => item.id === activePage)?.label
    ?? activePage.split("/").pop().replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  return (
<PaymentsProvider
  key={payWs.data ? "pay-ready" : "pay-loading"}
  student={payWs.data?.student}
  initialDues={payWs.data?.dues}
  initialAdmission={payWs.data?.admission}
  initialPayments={payWs.data?.payments}
  brochures={[]}
  miscCatalogue={[]}
  collegeReceipts={[]}
  onRequestInstallments={(body) => requestInstallments(body).then(() => payWs.refresh())}
  onPay={(payment) => payStudentDues(payment).then((paid) => { reloadMoney(); return paid; })}
  onNavigate={(id) =>
    setActivePage(
      id === "brochures" ? "payments/view-brochure-codes" :
      id === "admission" ? "payments/pay-admission-fee" :
      id === "pending" ? "payments/pay-pending-fee" :
      id === "misc" ? "payments/pay-miscellaneous-fee" :
      id === "receipts" ? "payments/download-payment-receipts" :
      id === "college" ? "payments/download-college-receipts" :
      "payments/view-brochure-codes"
    )
  }
>

   <AdmissionProvider
  key={admWs.data ? "adm-ready" : "adm-loading"}
  student={admWs.data?.student}
  academicYear={admWs.data?.academicYear}
  initialApplication={admWs.data?.application || null}
  initialDraft={admWs.data?.draft || null}
  initialDraftId={admWs.data?.draftId || null}
  initialProgress={admWs.data?.draftProgress || null}
  onSaveDraft={(payload) =>
    isApplicant
      ? saveApplicantDraft(payload)
      : Promise.reject(new Error("Your admission is already confirmed. Please contact the admission office to change your details."))
  }
  fees={admWs.data?.fees}
  dates={admWs.data?.dates}
  onPayFee={() => setActivePage("payments/pay-admission-fee")}
  onSubmitApplication={(app) =>
    isApplicant
      ? saveApplicantApplication({ values: app.values, previous: app.id ? app : null, draftId: app.draftId || admWs.data?.draftId }).then((saved) => {
          payWs.reload();
          return saved;
        })
      : Promise.reject(new Error("Your admission is already confirmed. Please contact the admission office to change your details."))
  }
  onNavigate={(id) =>
    setActivePage(
      id === "fill" ? "admission/fill-form" :
      id === "update" ? "admission/update-form" :
      id === "print" ? "admission/print-form" :
      id === "download" ? "admission/download-form" :
      id === "dates" ? "admission/form-submission-dates" :
      id === "fee" ? "admission/view-fee-details" :
      id === "info" ? "admission/my-admission-info" :
      "admission/fill-form"
    )
  }
>
  <ExamProvider
  key={ex ? `exam-ready:${ex.exam?._id ?? ""}` : "exam-loading"}
  student={ex?.student}
  session={ex?.session}
  exam={ex?.exam}
  examChoices={ex?.examChoices}
  onChooseExam={setChosenExamId}
  exams={ex?.exams}
  deadlines={ex?.deadlines}
  initialStatus={ex?.initialStatus}
  feeItems={ex?.form?.feeAmountPaise ? [{ label: `Examination fee (${ex.form.subjects?.length || ex.exams.length} subjects)`, amount: ex.feeAmount }] : []}
  resultExams={ex?.resultExams}
  hallTicket={ex?.hallTicket}
  actions={examActions}
  onNavigate={(id) =>
    setActivePage(
      id === "form" ? "examinations/examination-form" :
      id === "fee" ? "examinations/form-fee-payment" :
      id === "abc" ? "examinations/abc-id" :
      id === "photo" ? "examinations/upload-student-photo" :
      id === "admissionFee" ? "payments/pay-admission-fee" :
      id === "reval" ? "examinations/revaluation-form" :
      "examinations/dashboard"
    )
  }
>
    <div className="flex h-screen overflow-hidden bg-[#f5f6fa] lg:pl-64">

      {/* Sidebar */}
      <StudentSidebar
        open={menuOpen}
        onClose={closeMenu}
        activePage={activePage}
        onNavigate={setActivePage}
        onLogout={async () => {
  await logout();
  window.location.href = "/login";
}}
      />

      {/* Right Section */}
      <div className="flex min-w-0 flex-1 flex-col h-screen">

        {/* Fixed Topbar */}
        <div className="shrink-0">
     <StudentTopbar
 onMenuClick={() => setMenuOpen(true)}
 title={
  activePage.startsWith("admission/")
    ? "Admission"
    : activePage.startsWith("examinations/")
      ? "Examinations"
      : activePage.startsWith("payments/")
        ? "Payments"
        : pageTitle
}
  student={{
    name: user?.name || "Student",
    rollNo: ex?.student?.roll || payWs.data?.student?.roll || "N/A",
  }}
  notifications={notifications.items}
  onNavigate={setActivePage}
  onOpenNotification={openNotification}
  onProfile={() => setActivePage("profile")}
  onMarkRead={() => notifications.markAllRead().catch(() => {})}
  onLogout={async () => {
    await logout();
    window.location.href = "/login";
  }}
/>
        </div>

        {/* Scrollable Main Content */}
        <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
       {activePage === "dashboard" ? (
  <StudentDashboard onNavigate={setActivePage} />
) : activePage === "profile" ? (
  <StudentProfile />
) : activePage === "attendance" ? (
  <StudentAttendance />
) : activePage === "timetable" ? (
  <StudentTimetable />
) : activePage === "hall-tickets" ? (
  <StudentHallTickets />
) : activePage === "results" ? (
  <StudentResults onNavigate={setActivePage} />
) : activePage === "notices" ? (
  <StudentNotices />
) : activePage === "examinations" ? (
  <StudentExaminations />
) : activePage === "fees" ? (
  <StudentFees />
  ) : activePage === "admission/fill-form" ? (
  <AdmissionFillForm />
) : activePage === "admission/update-form" ? (
  <AdmissionUpdateForm />
) : activePage === "admission/print-form" ? (
  <AdmissionPrintForm />
) : activePage === "admission/download-form" ? (
  <AdmissionDownloadForm />
) : activePage === "admission/form-submission-dates" ? (
  <AdmissionSubmissionDates />
) : activePage === "admission/view-fee-details" ? (
  <AdmissionFeeDetails />
) : activePage === "admission/my-admission-info" ? (
  <AdmissionMyInfo />
  ) : activePage === "examinations/dashboard" ? (
  <ExamDashboard />
) : activePage === "examinations/examination-form" ? (
  <ExamForm />
) : activePage === "examinations/form-fee-payment" ? (
  <ExamFeePayment />
) : activePage === "examinations/abc-id" ? (
  <ExamAbcId />
) : activePage === "examinations/upload-student-photo" ? (
  <ExamUploadPhoto />
) : activePage === "examinations/revaluation-form" ? (
  <ExamRevaluation />
) : activePage === "payments/view-brochure-codes" ? (
  <BrochureCodes />
) : activePage === "payments/pay-admission-fee" ? (
  <PayAdmissionFee />
) : activePage === "payments/pay-pending-fee" ? (
  <PayPendingFee />
) : activePage === "payments/pay-miscellaneous-fee" ? (
  <PayMiscFee />
) : activePage === "payments/download-payment-receipts" ? (
  <DownloadPaymentReceipts />
) : activePage === "payments/download-college-receipts" ? (
  <DownloadCollegeReceipts />
) : (
  <div className="p-6">
    <h1 className="text-2xl font-bold text-[#14264b]">
      {activePage}
    </h1>
  </div>
)}
        </main>

      </div>
    </div>
  </ExamProvider>
</AdmissionProvider>
</PaymentsProvider>

  );
}
