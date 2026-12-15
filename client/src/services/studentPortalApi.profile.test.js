// The student's Profile page: the roll number given at admission confirmation, the guardian's contact and readable
// document names. Only the student API and the HTTP client are replaced.
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchStudentOverview: vi.fn(),
  isApplicantMode: vi.fn(() => false),
}));
vi.mock("./studentApi", () => api);
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("./http", () => ({ default: http }));

import { loadStudentProfile } from "./studentPortalApi";

const PROFILE = {
  hasPhoto: false,
  personal: { fullName: "Sharma Riya", gender: "Female" },
  guardian: { fatherName: "Rakesh Sharma", motherName: "Sunita", contact: "9812345671" },
  address: { line1: "12 Camp Road", city: "Pune", state: "Maharashtra", pincode: "411001" },
  documents: [
    { type: "marksheet10", status: "verified" },
    { type: "originalLc", status: "verified" },
    { type: "addressProof", status: "pending" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  http.get.mockResolvedValue({ data: { success: true, data: PROFILE } });
  api.fetchStudentOverview.mockResolvedValue({
    user: { fullName: "Riya Sharma" },
    program: { name: "B.A. Economics" },
    student: { _id: "st1", currentSemester: 1, enrollmentNumber: "ENR-2026-27-000001", rollNumber: "BDPAEC-FY-001", status: "active" },
  });
});

describe("Student profile", () => {
  it("shows the class roll number, not the enrollment number, as the roll number", async () => {
    const { student } = await loadStudentProfile();

    expect(student.rollNo).toBe("BDPAEC-FY-001");
    expect(student.academic["Roll number"]).toBe("BDPAEC-FY-001");
    expect(student.academic["Enrollment number"]).toBe("ENR-2026-27-000001");
  });

  it("falls back to the enrollment number in the header for a student who has no roll number yet", async () => {
    api.fetchStudentOverview.mockResolvedValue({ student: { enrollmentNumber: "ENR-2025-26-000009" } });

    const { student } = await loadStudentProfile();

    expect(student.rollNo).toBe("ENR-2025-26-000009");
    expect(student.academic["Roll number"]).toBe("—");
  });

  it("shows the guardian's contact number and readable document names", async () => {
    const { student } = await loadStudentProfile();

    expect(student.guardian["Guardian contact"]).toBe("+91 9812345671");
    expect(student.documents).toEqual([
      { name: "10th marksheet", status: "Verified" },
      { name: "Original leaving certificate", status: "Verified" },
      { name: "Address proof", status: "Pending" },
    ]);
  });
});
