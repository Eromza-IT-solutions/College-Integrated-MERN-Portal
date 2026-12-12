// The admission form's document upload fields, subjects and printable form follow the server's document rules and
// the application's checklist. Only the HTTP layer is replaced: these tests check what the form sends and shows.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("./http", () => ({ default: http }));

import { loadApplicationForm, saveApplicantApplication, saveApplicantDraft } from "./admissionFormApi";
import { STEPS, fieldsOf, setDocumentRules, sheetRows, validateStep } from "../features/student/admission/AdmissionSchema";
import { buildHtml } from "../features/student/admission/ApplicationSheet";

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const step = (id) => STEPS.find((s) => s.id === id);

// Rules as GET /admissions/document-rules gives them for an OBC applicant.
const OBC_RULES = [
  { type: "photo", label: "Passport Size Photo", required: true, image: { width: 413, height: 531 } },
  { type: "aadhaar", label: "Aadhaar Card", required: true, image: null },
  { type: "casteCertificate", label: "Caste Certificate", required: true, image: null },
  { type: "nonCreamyLayer", label: "Non-Creamy Layer Certificate", required: true, image: null },
  { type: "signature", label: "Scanned Signature", required: false, image: { width: 300, height: 80 } },
  { type: "addressProof", label: "Address Proof", required: false, image: null },
];

beforeEach(() => {
  Object.values(http).forEach((fn) => fn.mockReset());
  globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
  globalThis.URL.revokeObjectURL = vi.fn();
  setDocumentRules(OBC_RULES);
});
afterEach(() => setDocumentRules([]));

describe("document upload fields from the server's rules", () => {
  it("shows exactly the documents that apply, required ones marked", () => {
    const docs = fieldsOf(step("documents"));
    expect(docs.map((x) => [x.id, x.req])).toEqual([
      ["docAadhaar", true],
      ["doc_casteCertificate", true],
      ["doc_nonCreamyLayer", true],
      ["docAddress", false],
    ]);
    expect(fieldsOf(step("photo")).map((x) => [x.id, x.req])).toEqual([["photo", true], ["signature", false]]);
  });

  it("blocks a missing required document and a rejected one not replaced, never an optional one", () => {
    const errors = validateStep(step("documents"), {
      docAadhaar: { name: "a.pdf", status: "rejected", reviewNote: "Blurred" },
      doc_casteCertificate: { name: "c.pdf", status: "pending" },
    });
    expect(errors.doc_nonCreamyLayer).toBe("Please upload this document");
    expect(errors.docAadhaar).toMatch(/Rejected: Blurred/);
    expect(errors.docAddress).toBeUndefined();
    expect(errors.doc_casteCertificate).toBeUndefined();
  });

  it("the printable form lists each document with its review state and marks optional ones", () => {
    const values = {
      class: "B.Com.",
      nep: { major: [{ id: "s1", code: "COM101", name: "Financial Accounting" }] },
      aadhaarMasked: "XXXX XXXX 1234",
      docAadhaar: { name: "aadhaar.pdf", status: "verified" },
      doc_casteCertificate: { name: "caste.pdf", status: "rejected", reviewNote: "Name does not match" },
    };
    const html = buildHtml({ ref: "AISC-2026-0001", submittedOn: "2026-06-01", values }, "2026-27", OBC_RULES);
    expect(html).toContain("Uploaded (aadhaar.pdf) — verified");
    expect(html).toContain("Uploaded (caste.pdf) — rejected: Name does not match");
    expect(html).toContain("Address Proof (optional)");
    expect(html).toContain("COM101 – Financial Accounting");
    expect(html).toContain("XXXX XXXX 1234");
    expect(html).not.toMatch(/SAMPLE/i);
    const rows = sheetRows(values).find((s) => s.id === "documents").files.map(([label]) => label);
    expect(rows).toContain("3) Non-Creamy Layer Certificate");
  });
});

describe("saving the form", () => {
  it("a returned application: saves the form, the chosen subjects, every new file, then submits again", async () => {
    http.get.mockImplementation((url) => {
      if (url === "/admissions/options") return ok({ programs: [{ _id: "p1", name: "B.Com." }], academicYears: [{ _id: "y1", status: "current", label: "2026-27" }] });
      if (url === "/admin/departments") return ok([]);
      if (url === "/admissions/applications/a1") return ok({ _id: "a1", status: "submitted", applicationNumber: "AISC-1", aadhaarMasked: "XXXX XXXX 1234" });
      if (url === "/admissions/applications/a1/documents") return ok({ documents: [], checklist: [] });
      throw new Error(`unexpected GET ${url}`);
    });
    http.patch.mockImplementation(() => ok({}));
    http.put.mockImplementation(() => ok({}));
    http.post.mockImplementation(() => ok({}));

    const pdf = new File(["x"], "caste.pdf", { type: "application/pdf" });
    const values = {
      class: "B.Com.",
      nep: { major: [{ id: "s1" }], minor: [{ id: "s2" }] },
      doc_casteCertificate: { file: pdf, name: "caste.pdf" },
      docAadhaar: { name: "old.pdf", status: "pending" }, // already uploaded: not sent again
      doc_incomeCertificate: { file: pdf, name: "income.pdf" }, // no longer applies to this applicant
    };
    await saveApplicantApplication({ values, previous: { id: "a1", status: "returned", values } });

    expect(http.put).toHaveBeenCalledWith("/admissions/applications/a1/subjects", expect.objectContaining({ major: ["s1"], minor: ["s2"], vsc: [] }));
    const uploads = http.post.mock.calls.filter(([url]) => url.endsWith("/documents"));
    expect(uploads).toHaveLength(1);
    expect(uploads[0][1].get("type")).toBe("casteCertificate");
    const order = [...http.patch.mock.invocationCallOrder, ...http.put.mock.invocationCallOrder, ...http.post.mock.invocationCallOrder];
    expect(order).toEqual([...order].sort((a, b) => a - b)); // form, subjects, files, submit
    expect(http.post.mock.calls.at(-1)[0]).toBe("/admissions/applications/a1/submit");
  });
});

describe("saving a draft", () => {
  const options = () => ok({ programs: [{ _id: "p1", name: "B.C.A. Science" }, { _id: "p2", name: "B.Sc. Statistics" }], academicYears: [{ _id: "y1", status: "current", label: "2026-27" }] });

  it("first save: creates the draft with the form, progress, subjects and files, and never submits", async () => {
    http.get.mockImplementation((url) => {
      if (url === "/admissions/options") return options();
      if (url === "/admin/departments") return ok([]);
      if (url === "/admissions/applications/d1") {
        return ok({
          _id: "d1", status: "draft", program: { name: "B.C.A. Science" }, formProgress: { step: 5, furthestStep: 5 },
          student: { surname: "Khan" }, subjects: { mainGroup: "BCA (Science)", majorGroup: "Computer Science" },
          subjectChoices: { major: [{ id: "s1", code: "BCA11MM", name: "C Programming" }] },
        });
      }
      if (url === "/admissions/applications/d1/documents") {
        return ok({ checklist: [{ type: "photo", label: "Photo", required: true, uploaded: true, state: "pending", documentId: "doc1", fileName: "me.jpg", sizeBytes: 2048 }] });
      }
      if (url.startsWith("/admissions/documents/")) return Promise.resolve({ data: new Blob(["img"]) });
      throw new Error(`unexpected GET ${url}`);
    });
    http.post.mockImplementation((url) => (url === "/admissions/applications" ? ok({ _id: "d1", status: "draft" }) : ok({})));
    http.put.mockImplementation(() => ok({}));
    setDocumentRules([{ type: "photo", label: "Photo", required: true, image: null }]);

    const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
    const values = {
      class: "B.C.A. Science", surname: "Khan", mainGroup: "BCA (Science)", majorGroup: "Computer Science",
      nep: { major: [{ id: "s1" }] }, photo: { file: photo, name: "me.jpg" },
    };
    const saved = await saveApplicantDraft({ values, draftId: null, progress: { step: 5, furthestStep: 5 } });

    const create = http.post.mock.calls.find(([url]) => url === "/admissions/applications");
    expect(create[1]).toMatchObject({ programId: "p1", academicYearId: "y1", formProgress: { step: 5, furthestStep: 5 }, student: expect.objectContaining({ surname: "Khan" }) });
    expect(http.put).toHaveBeenCalledWith("/admissions/applications/d1/subjects", expect.objectContaining({ major: ["s1"], minor: [] }));
    expect(http.post.mock.calls.filter(([url]) => url.endsWith("/documents"))).toHaveLength(1);
    expect(http.post.mock.calls.some(([url]) => url.endsWith("/submit"))).toBe(false);
    expect(saved.draftId).toBe("d1");
    expect(saved.progress).toEqual({ step: 5, furthestStep: 5 });
    expect(saved.values.nep.major).toEqual([{ id: "s1", code: "BCA11MM", name: "C Programming" }]);
    // The uploaded file comes back as a server reference (no File), so the next save does not upload it again.
    expect(saved.values.photo).toMatchObject({ documentId: "doc1", status: "pending", name: "me.jpg" });
    expect(saved.values.photo.file).toBeUndefined();
  });

  it("next saves: updates the same draft (PATCH, with a changed class), never creates or submits", async () => {
    http.get.mockImplementation((url) => {
      if (url === "/admissions/options") return options();
      if (url === "/admin/departments") return ok([]);
      if (url === "/admissions/applications/d1") return ok({ _id: "d1", status: "draft", program: { name: "B.Sc. Statistics" } });
      if (url === "/admissions/applications/d1/documents") return ok({ checklist: [] });
      throw new Error(`unexpected GET ${url}`);
    });
    http.patch.mockImplementation(() => ok({}));
    http.put.mockImplementation(() => ok({}));
    http.post.mockImplementation(() => ok({}));

    await saveApplicantDraft({ values: { class: "B.Sc. Statistics", nep: {} }, draftId: "d1", progress: { step: 2, furthestStep: 4 } });

    expect(http.patch).toHaveBeenCalledWith("/admissions/applications/d1", expect.objectContaining({ programId: "p2", formProgress: { step: 2, furthestStep: 4 } }));
    expect(http.post).not.toHaveBeenCalled();
  });

  it("a refused save rejects (so the form never reports success)", async () => {
    http.get.mockImplementation((url) => {
      if (url === "/admissions/options") return options();
      if (url === "/admin/departments") return ok([]);
      throw new Error(`unexpected GET ${url}`);
    });
    http.patch.mockImplementation(() => Promise.reject(new Error("Pincode must be 6 digits")));
    await expect(saveApplicantDraft({ values: { class: "B.C.A. Science" }, draftId: "d1" })).rejects.toThrow("Pincode must be 6 digits");
  });
});

describe("the admission office's complete form", () => {
  it("uses programme and year names, the checklist states, and fetches only the photo and signature", async () => {
    http.get.mockImplementation((url) => {
      if (url === "/admissions/applications/a1") {
        return ok({
          _id: "a1", status: "submitted", applicationNumber: "AISC-1", submittedAt: "2026-06-01",
          program: { id: "p1", name: "B.Com." }, academicYear: { id: "y1", label: "2026-27" }, aadhaarMasked: "XXXX XXXX 1234",
          subjectChoices: { major: [{ id: "s1", code: "COM101", name: "Financial Accounting" }] },
        });
      }
      if (url === "/admissions/applications/a1/documents") {
        return ok({
          checklist: [
            { type: "photo", label: "Passport Size Photo", required: true, uploaded: true, state: "verified", documentId: "d1", fileName: "me.jpg", sizeBytes: 2048 },
            { type: "aadhaar", label: "Aadhaar Card", required: true, uploaded: true, state: "rejected", reviewNote: "Blurred", documentId: "d2", fileName: "a.pdf" },
            { type: "casteCertificate", label: "Caste Certificate", required: true, uploaded: false, state: "missing" },
          ],
        });
      }
      if (url.startsWith("/admissions/documents/")) return Promise.resolve({ data: new Blob(["img"]) });
      throw new Error(`unexpected GET ${url}`);
    });

    const form = await loadApplicationForm("a1");
    expect(form.academicYear).toBe("2026-27");
    expect(form.application.values.class).toBe("B.Com.");
    expect(form.application.values.photo).toMatchObject({ status: "verified", data: "blob:preview" });
    expect(form.application.values.docAadhaar).toMatchObject({ status: "rejected", reviewNote: "Blurred", data: "" });
    expect(form.rules.map((r) => r.type)).toEqual(["photo", "aadhaar", "casteCertificate"]);
    const downloads = http.get.mock.calls.filter(([url]) => url.startsWith("/admissions/documents/"));
    expect(downloads.map(([url]) => url)).toEqual(["/admissions/documents/d1/download"]);

    const html = buildHtml(form.application, form.academicYear, form.rules);
    expect(html).toContain("B.Com.");
    expect(html).toContain("2026-27");
    expect(html).not.toContain("p1");
    form.release();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });
});
