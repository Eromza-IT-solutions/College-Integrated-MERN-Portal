// After the admission is confirmed the student keeps the application they were admitted with: its own number, answers
// and id (the id is what the Download Form page needs to fetch the PDF).
import { beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchStudentOverview: vi.fn(), fetchMyProfile: vi.fn(async () => ({})), isApplicantMode: vi.fn(() => false) }));
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("./studentApi", () => api);
vi.mock("./http", () => ({ default: http }));

import { loadAdmissionWorkspace } from "./studentPortalApi";

const ID = "65a000000000000000000001";
const APPLICATION = {
  _id: ID, applicationNumber: "APP-1", status: "admitted", submittedAt: "2026-12-10T05:00:00.000Z", updatedAt: "2026-12-10T05:00:00.000Z",
  program: { name: "B.Com. Marketing Management" }, student: { fullName: "Demo Student" }, isEditable: false,
};
const answer = (routes) => http.get.mockImplementation(async (url) => {
  if (!(url in routes)) throw new Error(`no answer for ${url}`);
  return { data: { success: true, data: routes[url] } };
});

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchStudentOverview.mockResolvedValue({
    user: { fullName: "Demo Student" }, admissionYear: { label: "2026-27" }, program: { name: "B.Com. Marketing Management" },
    student: { applicationId: ID, enrollmentNumber: "ENR-1", admittedAt: "2026-12-20T05:00:00.000Z" },
  });
});

it("loads the application the student was admitted with", async () => {
  answer({
    "/admissions/options": { academicYears: [], programs: [] }, "/auth/me": { user: { fullName: "Demo Student" } },
    [`/admissions/applications/${ID}`]: APPLICATION, [`/admissions/applications/${ID}/documents`]: { checklist: [] },
  });
  const { application, academicYear } = await loadAdmissionWorkspace();
  expect(application).toMatchObject({ id: ID, ref: "APP-1", status: "admitted", statusIndex: 5, submittedOn: APPLICATION.submittedAt, isEditable: false });
  expect(application.values.class).toBe("B.Com. Marketing Management");
  expect(academicYear).toBe("2026-27");
});

it("still knows the application's id when its details cannot be read", async () => {
  answer({});
  expect((await loadAdmissionWorkspace()).application).toMatchObject({ id: ID, ref: "ENR-1", statusIndex: 5 });
});
