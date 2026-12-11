// What the admission form sends to the server and gets back for the fields changed in 2026-12: the ABC ID / APAAR ID,
// the full name, passport for foreign students, the Main Group and the Local Address Proof type.
// Only the HTTP layer is replaced.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("./http", () => ({ default: http }));

import { loadApplicantAdmission, saveApplicantApplication, saveApplicantDraft } from "./admissionFormApi";
import { CLASSES, getValue, setAdmissionClasses, setDocumentRules, STEPS } from "../features/student/admission/AdmissionSchema";

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const OPTIONS = {
  programs: [{ _id: "p1", name: "B.A. English", mainGroup: "Arts and Humanities", departmentId: "d1" }],
  academicYears: [{ _id: "y1", status: "current", label: "2026-27" }],
};

// A server that answers the calls of one draft "d1", with `app` as GET /admissions/applications/d1.
function server(app, checklist = []) {
  http.get.mockImplementation((url) => {
    if (url === "/admissions/options") return ok(OPTIONS);
    if (url === "/admin/departments") return ok([]);
    if (url === "/auth/me") return ok({ user: { fullName: "Aafiya Khan" } });
    if (url === "/admissions/applications") return ok([{ id: "d1", status: app.status }]);
    if (url === "/admissions/applications/d1") return ok({ _id: "d1", program: { name: "B.A. English" }, ...app });
    if (url === "/admissions/applications/d1/documents") return ok({ checklist });
    if (url.startsWith("/admissions/documents/")) return Promise.resolve({ data: new Blob(["img"]) });
    throw new Error(`unexpected GET ${url}`);
  });
  http.post.mockImplementation((url) => (url === "/admissions/applications" ? ok({ _id: "d1", status: "draft" }) : ok({})));
  http.patch.mockImplementation(() => ok({}));
  http.put.mockImplementation(() => ok({}));
}

beforeEach(() => {
  Object.values(http).forEach((fn) => fn.mockReset());
  globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
  globalThis.URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  setDocumentRules([]);
  setAdmissionClasses([]);
});

const created = () => http.post.mock.calls.find(([url]) => url === "/admissions/applications")[1];

describe("sending the form", () => {
  it("the ABC ID / APAAR ID goes to the server as the one abcId field", async () => {
    server({ status: "draft" });
    await saveApplicantDraft({ values: { class: "B.A. English", abcId: "444455556666" }, draftId: null });
    expect(created()).toMatchObject({ abcId: "444455556666" });
    expect(created()).not.toHaveProperty("apaarId");
  });

  it("the full name sent is the generated one, or the applicant's correction", async () => {
    server({ status: "draft" });
    const names = { surname: "Khan", firstName: "Aafiya", middleName: "Tauhid", nameFormat: "First Middle Surname" };
    await saveApplicantDraft({ values: { class: "B.A. English", ...names, fullName: "" }, draftId: null });
    expect(created().student).toMatchObject({ fullName: "Aafiya Tauhid Khan", nameCombination: "First Middle Surname" });

    http.post.mockClear();
    await saveApplicantDraft({ values: { class: "B.A. English", ...names, fullName: "AAFIYA T KHAN", fullNameEdited: true }, draftId: null });
    expect(created().student.fullName).toBe("AAFIYA T KHAN");
  });

  it("a FOREIGNER never sends 'not applicable' for the passport; others still can", async () => {
    server({ status: "draft" });
    await saveApplicantDraft({ values: { class: "B.A. English", feesCategory: "FOREIGNER", passportNA: true, passportNo: "P1" }, draftId: null });
    expect(created().passport).toMatchObject({ notApplicable: false, number: "P1" });

    http.post.mockClear();
    await saveApplicantDraft({ values: { class: "B.A. English", feesCategory: "PAYING", passportNA: true }, draftId: null });
    expect(created().passport).toEqual({ notApplicable: true });
  });

  it("the Main Group sent is always the class's own, never an old typed value; group texts are not sent", async () => {
    server({ status: "draft" });
    await saveApplicantDraft({ values: { class: "B.A. English", mainGroup: "Commerce", majorGroup: "X", minorGroup: "Y" }, draftId: null });
    expect(created().subjects).toEqual({ mainGroup: "Arts and Humanities" });
  });

  it("the Local Address Proof is uploaded with its document type; other documents without one", async () => {
    server({ status: "draft" });
    setDocumentRules([
      { type: "addressProof", label: "Local Address Proof", required: false, image: null },
      { type: "signature", label: "Scanned Signature", required: true, image: { width: 80, height: 50 } },
    ]);
    const file = (name) => new File(["x"], name, { type: "image/jpeg" });
    await saveApplicantDraft({
      values: {
        class: "B.A. English", addressProofType: "Ration Card",
        docAddress: { file: file("ration.jpg"), name: "ration.jpg" }, signature: { file: file("sign.jpg"), name: "sign.jpg" },
      },
      draftId: null,
    });
    const uploads = http.post.mock.calls.filter(([url]) => url.endsWith("/documents")).map(([, form]) => form);
    const proof = uploads.find((form) => form.get("type") === "addressProof");
    expect(proof.get("proofType")).toBe("Ration Card");
    expect(uploads.find((form) => form.get("type") === "signature").get("proofType")).toBeNull();
  });
});

describe("opening a saved form again (Update Form / resume)", () => {
  const checklist = [
    { type: "addressProof", label: "Local Address Proof", required: false, uploaded: true, state: "pending", documentId: "a1", fileName: "bill.jpg", sizeBytes: 2048, proofType: "Light Bill" },
    { type: "signature", label: "Scanned Signature", required: true, uploaded: true, state: "pending", documentId: "s1", fileName: "sign.jpg", sizeBytes: 1024 },
  ];

  it("restores the ABC ID / APAAR ID, the address proof type and the uploaded signature", async () => {
    server({ status: "draft", abcId: "444455556666", student: { surname: "Khan" } }, checklist);
    const { draft } = await loadApplicantAdmission();
    expect(draft).toMatchObject({ abcId: "444455556666", addressProofType: "Light Bill" });
    expect(draft.docAddress).toMatchObject({ name: "bill.jpg", proofType: "Light Bill" });
    expect(draft.signature).toMatchObject({ name: "sign.jpg", documentId: "s1" });
  });

  it("an older application keeps its saved ID as it is", async () => {
    server({ status: "draft", abcId: "ABC-1234" });
    const { draft } = await loadApplicantAdmission();
    expect(draft.abcId).toBe("ABC-1234");
    expect(draft).not.toHaveProperty("apaarId");
  });

  it("a saved name equal to the generated one keeps following the name parts; a corrected one is kept", async () => {
    const student = { surname: "Khan", firstName: "Aafiya", middleName: "Tauhid", nameCombination: "Surname First Middle" };
    server({ status: "draft", student: { ...student, fullName: "Khan Aafiya Tauhid" } });
    const generated = (await loadApplicantAdmission()).draft;
    expect(generated.fullNameEdited).toBe(false);

    server({ status: "draft", student: { ...student, fullName: "KHAN AAFIYA T." } });
    const corrected = (await loadApplicantAdmission()).draft;
    expect(corrected.fullNameEdited).toBe(true);
    const fld = STEPS.find((s) => s.id === "student").fields.find((x) => x.id === "fullName");
    expect(getValue(fld, corrected)).toBe("KHAN AAFIYA T.");
    expect(getValue(fld, { ...corrected, nameFormat: "First Middle Surname", fullNameEdited: false })).toBe("Aafiya Tauhid Khan");
  });

  it("the class list carries each class's Main Group from the server", async () => {
    server({ status: "draft" });
    await loadApplicantAdmission();
    expect(CLASSES).toEqual([expect.objectContaining({ name: "B.A. English", mainGroup: "Arts and Humanities" })]);
  });
});

describe("updating a submitted form", () => {
  it("replacing a document of a form under review is allowed; the address proof type is not a form change", async () => {
    server({ status: "submitted", applicationNumber: "APP-1" }, []);
    setDocumentRules([{ type: "signature", label: "Scanned Signature", required: true, image: { width: 80, height: 50 } }]);
    const previous = { id: "d1", status: "submitted", values: { class: "B.A. English", surname: "Khan", addressProofType: "" } };
    const values = { ...previous.values, addressProofType: "Aadhaar", signature: { file: new File(["x"], "s.jpg", { type: "image/jpeg" }), name: "s.jpg" } };
    await saveApplicantApplication({ values, previous });
    expect(http.patch).not.toHaveBeenCalled();
    expect(http.post.mock.calls.filter(([url]) => url.endsWith("/documents"))).toHaveLength(1);

    // A changed answer of a locked form is refused before anything is sent.
    await expect(saveApplicantApplication({ values: { ...values, surname: "Changed" }, previous })).rejects.toThrow(/under review/);
  });
});
