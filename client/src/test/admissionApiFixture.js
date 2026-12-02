import { vi } from "vitest";

// API-shaped data for the Admission Admin pages (what the server's list/stats/payment endpoints return).
export const admissionFixtures = {
  options: {
    academicYears: [{ _id: "year-1", label: "2026-27", status: "current" }],
    programs: [{ _id: "prog-1", name: "Bachelor of Computer Applications", code: "BCA" }],
  },
  stats: {
    academicYear: "2026-27",
    total: 3,
    drafts: 1,
    byStatus: { submitted: 2, approved: 1 },
    pending: 2,
    approved: 1,
    rejected: 0,
    returned: 0,
    cancelled: 0,
    admitted: 0,
    stages: { submitted: 1, underReview: 0, documentsVerified: 1, feePending: 1, feePaid: 0, admitted: 0 },
    documents: {
      awaitingVerification: 1,
      verifiedApplications: 2,
      rejectedApplications: 0,
      pendingApplications: 1,
      pendingFiles: 8,
      verifiedFiles: 16,
      rejectedFiles: 0,
    },
  },
  applications: [
    {
      id: "app-1",
      applicationNumber: "ADM2026001",
      status: "submitted",
      programId: "prog-1",
      program: { name: "Bachelor of Computer Applications", code: "BCA" },
      yearOfStudy: 1,
      student: { fullName: "Aarav Sharma", email: "aarav@mail.test", mobile: "9876543210", casteCategory: "OPEN", city: "Pune" },
      lastExam: { qualifiedExam: "HSC", percentage: 89 },
      feesCategory: "PAYING",
      submittedAt: "2026-11-12T05:00:00.000Z",
      documentsApprovedAt: "2026-11-13T05:00:00.000Z",
      documents: { total: 8, pending: 0, verified: 8, rejected: 0 },
    },
    {
      id: "app-2",
      applicationNumber: "ADM2026002",
      status: "submitted",
      programId: "prog-1",
      program: { name: "Bachelor of Computer Applications", code: "BCA" },
      yearOfStudy: 1,
      student: { fullName: "Rahul Patil", email: "rahul@mail.test" },
      lastExam: {},
      submittedAt: "2026-11-10T05:00:00.000Z",
      documents: { total: 8, pending: 8, verified: 0, rejected: 0 },
    },
  ],
  documents: {
    required: [{ type: "photo", uploaded: true, status: "pending" }, { type: "aadhaar", uploaded: false, status: null }],
    missing: ["aadhaar"],
    notVerified: ["photo"],
    documents: [{ _id: "doc-1", type: "photo", fileName: "photo.jpg", mimeType: "image/jpeg", status: "pending" }],
  },
  feeSummary: {
    totals: {
      expectedPaise: 9000000, collectedPaise: 4500000, duePaise: 4500000, dueCount: 1,
      paidCount: 1, createdCount: 1, failedCount: 0, refundsRequested: 0, refundsApproved: 0, refundedPaise: 0,
    },
    programs: [{ programId: "prog-1", name: "Bachelor of Computer Applications", code: "BCA", feeFromPaise: 4500000, expectedPaise: 9000000, collectedPaise: 4500000 }],
  },
  payments: [
    {
      _id: "pay-1", purpose: "admission", status: "paid", amountPaise: 4500000, reservedRefundPaise: 0, refundedPaise: 0,
      receiptNumber: "RCPT-0001", gatewayPaymentId: "pay_fake_1", gatewayMethod: "upi", paidAt: "2026-11-14T05:00:00.000Z",
      application: { applicationNumber: "ADM2026001", studentName: "Aarav Sharma" }, program: { code: "BCA" }, refunds: [],
    },
    {
      _id: "pay-2", purpose: "admission", status: "created", amountPaise: 4500000, reservedRefundPaise: 0, refundedPaise: 0,
      gatewayOrderId: "order_fake_2", application: { applicationNumber: "ADM2026003", studentName: "Zoya Shaikh" }, program: { code: "BCA" }, refunds: [],
    },
  ],
};

export function createAdmissionApiMock() {
  const f = admissionFixtures;
  const page = (items) => ({ items, meta: { page: 1, limit: 5, total: items.length, totalPages: 1 } });
  return {
    fetchAdmissionOptions: vi.fn(async () => f.options),
    fetchAdmissionStats: vi.fn(async () => f.stats),
    fetchAdmissionFeeSummary: vi.fn(async () => f.feeSummary),
    fetchApplications: vi.fn(async () => page(f.applications)),
    fetchApplication: vi.fn(async () => f.applications[0]),
    fetchApplicationDocuments: vi.fn(async () => f.documents),
    verifyDocument: vi.fn(async () => ({})),
    approveDocuments: vi.fn(async () => ({ documentsApprovedAt: new Date().toISOString() })),
    approveSubjects: vi.fn(async () => ({ ...f.applications[0], subjectsApprovedAt: new Date().toISOString() })),
    approveApplication: vi.fn(async () => ({ ...f.applications[0], status: "approved" })),
    waitlistApplication: vi.fn(async () => ({ ...f.applications[0], status: "waitlisted" })),
    returnApplication: vi.fn(async () => ({ ...f.applications[0], status: "returned" })),
    rejectApplication: vi.fn(async () => ({ ...f.applications[0], status: "rejected" })),
    cancelApplication: vi.fn(async () => ({ ...f.applications[0], status: "cancelled" })),
    receiveHardCopy: vi.fn(async () => ({ ...f.applications[0], status: "admitted" })),
    createStudentFromApplication: vi.fn(async () => ({ student: { enrollmentNumber: "2026BCA001" } })),
    downloadApplicationPdf: vi.fn(async () => {}),
    exportApplicationsCsv: vi.fn(async () => {}),
    openAdmissionDocument: vi.fn(async () => {}),
    fetchAdmissionPayments: vi.fn(async () => page(f.payments)),
    exportAdmissionPaymentsCsv: vi.fn(async () => {}),
    downloadAdmissionReceipt: vi.fn(async () => {}),
    requestAdmissionRefund: vi.fn(async () => ({ status: "requested" })),
  };
}
