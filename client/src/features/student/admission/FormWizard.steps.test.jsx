// The admission form screen for the fields changed in 2026-12: the ABC ID / APAAR ID (step 1), the generated full name
// (step 2), passport for foreign students (step 5), the Local Address Proof type (step 7) and the cropped photo and
// required signature (step 8). Only the server calls are replaced (document rules and subjects come from mocks).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ fetchOfferedSubjects: vi.fn(), fetchDocumentRules: vi.fn() }));
vi.mock("../../../services/admissionFormApi", () => api);

import FormWizard from "./FormWizard";
import { AdmissionProvider } from "./AdmissionShared";
import { STEPS, setAdmissionClasses, setOfferedSubjects } from "./AdmissionSchema";
import { jpegSize } from "./imageCrop";

const at = (id) => STEPS.findIndex((s) => s.id === id);
const RULES = [
  { type: "aadhaar", label: "Aadhaar Card", required: true, image: null },
  { type: "addressProof", label: "Local Address Proof", required: false, image: null },
  { type: "photo", label: "Passport Size Photo", required: true, image: { width: 80, height: 100 } },
  { type: "signature", label: "Scanned Signature", required: true, image: { width: 80, height: 50 } },
];

function renderAt(stepId, draft = {}, { onSaveDraft = vi.fn(), application = null } = {}) {
  const step = at(stepId);
  render(
    <AdmissionProvider
      initialDraft={draft} initialApplication={application} initialProgress={{ step, furthestStep: step }}
      onSaveDraft={onSaveDraft} onSubmitApplication={vi.fn(async (a) => a)} onNavigate={() => {}}
    >
      <FormWizard mode={application ? "update" : "fill"} />
    </AdmissionProvider>,
  );
  return { onSaveDraft };
}
const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next|Review)/ }));
const input = (label) => screen.getByLabelText(label);

beforeEach(() => {
  setAdmissionClasses([{ id: "p1", name: "B.A. English", section: "Arts", mainGroup: "Arts and Humanities" }]);
  api.fetchOfferedSubjects.mockResolvedValue({});
  api.fetchDocumentRules.mockResolvedValue(RULES);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  setAdmissionClasses([]);
  setOfferedSubjects({});
  vi.restoreAllMocks();
});

describe("Step 1: ABC ID / APAAR ID", () => {
  it("is one field, required before the next step", async () => {
    renderAt("admission", { class: "B.A. English" });
    expect(screen.queryByLabelText(/^APAAR ID/)).not.toBeInTheDocument();
    next();
    expect(await screen.findByText(/highlighted field/)).toBeInTheDocument();
    const id = input(/^Acad\. Bank of Credits \(ABC ID\) \/ APAAR ID/);
    expect(id).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(id, { target: { value: "1111 2222 3333" } }); // only digits are kept
    expect(id).toHaveValue("111122223333");
  });

  it("a draft saves the value", async () => {
    const onSaveDraft = vi.fn(async ({ values, progress }) => ({ draftId: "d1", progress, values }));
    renderAt("admission", { class: "B.A. English" }, { onSaveDraft });
    fireEvent.change(input(/^Acad\. Bank of Credits/), { target: { value: "444455556666" } });
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    expect(onSaveDraft.mock.calls[0][0].values).toMatchObject({ abcId: "444455556666" });
  });
});

describe("Step 2: the generated full name", () => {
  const NAMES = { surname: "Khan", firstName: "Aafiya", middleName: "Tauhid" };
  const fullName = () => input(/^Student's Full Name/);

  it("is built when the format is chosen and again when a name changes", async () => {
    renderAt("student", { ...NAMES, nameFormat: "Surname First Middle" });
    expect(screen.getByLabelText(/Full Name Format \(name as per last mark sheet\)/)).toBeInTheDocument();
    expect(fullName()).toHaveValue("Khan Aafiya Tauhid");
    fireEvent.change(input(/Full Name Format/), { target: { value: "First Middle Surname" } });
    expect(fullName()).toHaveValue("Aafiya Tauhid Khan");
    fireEvent.change(input(/^Student's First Name/), { target: { value: "Ayesha" } });
    expect(fullName()).toHaveValue("Ayesha Tauhid Khan");
    fireEvent.click(screen.getByRole("checkbox", { name: /I don't have middle name/ }));
    expect(fullName()).toHaveValue("Ayesha Khan");
  });

  it("an old draft with an empty saved full name still shows the generated one", async () => {
    renderAt("student", { ...NAMES, nameFormat: "First Middle Surname", fullName: "" });
    expect(fullName()).toHaveValue("Aafiya Tauhid Khan");
  });

  it("a hand correction stays when other fields change, and is what gets saved", async () => {
    const onSaveDraft = vi.fn(async ({ values, progress }) => ({ draftId: "d1", progress, values }));
    renderAt("student", { ...NAMES, nameFormat: "Surname First Middle" }, { onSaveDraft });
    fireEvent.change(fullName(), { target: { value: "KHAN AAFIYA TAUHEED" } });
    fireEvent.change(input(/^Gender/), { target: { value: "Female" } });
    fireEvent.change(input(/^Birth Place(?! Country)/), { target: { value: "Pune" } });
    expect(fullName()).toHaveValue("KHAN AAFIYA TAUHEED");
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    expect(onSaveDraft.mock.calls[0][0].values).toMatchObject({ fullName: "KHAN AAFIYA TAUHEED", fullNameEdited: true });
  });

  it("a reopened form with a corrected name keeps it", async () => {
    renderAt("student", { ...NAMES, nameFormat: "Surname First Middle", fullName: "KHAN AAFIYA T.", fullNameEdited: true });
    expect(fullName()).toHaveValue("KHAN AAFIYA T.");
  });
});

describe("Step 5: passport", () => {
  it.each(["FOREIGNER", "N.R.I.", "SAARC"])("%s: no 'not applicable' box and the passport details are required", async (feesCategory) => {
    renderAt("passport", { class: "B.A. English", feesCategory, passportNA: true });
    expect(screen.queryByRole("checkbox", { name: /Not Applicable/ })).not.toBeInTheDocument();
    expect(input(/^Passport Number/)).toBeInTheDocument();
    next();
    expect(await screen.findByText(/highlighted field/)).toBeInTheDocument();
    expect(input(/^Passport Number/)).toHaveAttribute("aria-invalid", "true");
  });

  it("PAYING: the 'not applicable' box is still there and skips the passport", async () => {
    renderAt("passport", { class: "B.A. English", feesCategory: "PAYING", passportNA: true });
    expect(screen.getByRole("checkbox", { name: /Not Applicable/ })).toBeChecked();
    expect(screen.queryByLabelText(/^Passport Number/)).not.toBeInTheDocument();
    next();
    expect(await screen.findByText(`Step ${at("subjects") + 1}: ${STEPS[at("subjects")].title}`)).toBeInTheDocument();
  });
});

describe("Step 7: Local Address Proof document type", () => {
  it("the type must be chosen before the file; only the three types are offered", async () => {
    renderAt("documents", { class: "B.A. English", docAadhaar: { name: "a.jpg", status: "pending" } });
    const type = await screen.findByLabelText(/Select Local Address Proof Document Type/);
    expect([...type.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Select", "Light Bill", "Aadhaar", "Ration Card"]);
    const choose = document.getElementById("f-docAddress");
    expect(choose).toBeDisabled();
    fireEvent.change(type, { target: { value: "Light Bill" } });
    expect(choose).toBeEnabled();
    // The dropdown belongs to the address proof only.
    expect(screen.getAllByLabelText(/Document Type/)).toHaveLength(1);
  });

  it("a saved address proof of another type must be uploaded again; the same type passes", async () => {
    renderAt("documents", {
      class: "B.A. English", docAadhaar: { name: "a.jpg", status: "pending" },
      docAddress: { name: "bill.jpg", status: "pending", proofType: "Light Bill" }, addressProofType: "Ration Card",
    });
    await screen.findByLabelText(/Select Local Address Proof Document Type/);
    next();
    expect(await screen.findByText(/uploaded as Light Bill/)).toBeInTheDocument();
    fireEvent.change(input(/Select Local Address Proof Document Type/), { target: { value: "Light Bill" } });
    next();
    expect(await screen.findByText(`Step ${at("photo") + 1}: ${STEPS[at("photo")].title}`)).toBeInTheDocument();
  });
});

describe("Step 8: photo and signature", () => {
  // jsdom has no image decoding or canvas: the browser parts are replaced by small fakes that behave the same way.
  function fakeBrowserImages() {
    class FakeImage {
      set src(value) {
        this._src = value;
        this.naturalWidth = 1200;
        this.naturalHeight = 900;
        setTimeout(() => this.onload?.(), 0);
      }
      get src() { return this._src; }
    }
    vi.stubGlobal("Image", FakeImage);
    const drawn = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function getContext() {
      return { drawImage: (...args) => drawn.push(args), fillRect() {}, fillStyle: "", imageSmoothingQuality: "" };
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function toBlob(cb) {
      const { width, height } = this;
      const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
      cb(new Blob([bytes], { type: "image/jpeg" }));
    });
    return drawn;
  }

  it("the signature is required: the review cannot be opened without it", async () => {
    renderAt("photo", { class: "B.A. English", photo: { name: "me.jpg", status: "pending" } });
    const label = await screen.findByText(/Upload Scanned Signature/);
    expect(label.parentElement.querySelector(".req")).not.toBeNull();
    next();
    expect(await screen.findByText("Please upload this document")).toBeInTheDocument();
    expect(screen.queryByText(/Review & submit/)).not.toBeInTheDocument();
  });

  it("a saved signature is kept and lets the applicant reach the review", async () => {
    renderAt("photo", { class: "B.A. English", photo: { name: "me.jpg", status: "pending" }, signature: { name: "sign.jpg", status: "pending" } });
    await screen.findByText(/Upload Scanned Signature/);
    next();
    expect(await screen.findByText(/Review & submit/)).toBeInTheDocument();
  });

  it.each([
    ["photo", "Passport Size Photo", 80, 100],
    ["signature", "Scanned Signature", 80, 50],
  ])("a chosen %s (%s) is cropped, resized to exactly %i x %i px and saved as a JPEG under 500 KB", async (id, label, width, height) => {
    const drawn = fakeBrowserImages();
    const onSaveDraft = vi.fn(async ({ values, progress }) => ({ draftId: "d1", progress, values }));
    renderAt("photo", { class: "B.A. English" }, { onSaveDraft });
    await screen.findByText(/Upload Scanned Signature/);

    const big = new File([new Uint8Array(900 * 1024)], "camera.PNG", { type: "image/png" }); // too big to upload as it is
    fireEvent.change(screen.getByLabelText(`Choose a file for Upload ${label}`), { target: { files: [big] } });
    const dialog = await screen.findByRole("dialog", { name: `Crop ${label}` });
    expect(dialog).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /Use this crop/ })).toBeEnabled());
    fireEvent.change(screen.getByRole("slider", { name: "Zoom" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Use this crop/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Drawn once at the target size, from an area with the target's aspect ratio (no stretching).
    const [, , , sw, sh, , , dw, dh] = drawn.at(-1);
    expect([dw, dh]).toEqual([width, height]);
    expect(sw / sh).toBeCloseTo(width / height, 3);
    expect(screen.getByText("camera.jpg")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Crop Upload ${label} again` })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    const file = onSaveDraft.mock.calls[0][0].values[id].file;
    expect(file.type).toBe("image/jpeg");
    expect(file.name).toBe("camera.jpg");
    expect(file.size).toBeLessThan(500 * 1024);
    const bytes = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsArrayBuffer(file); });
    expect(jpegSize(new Uint8Array(bytes))).toEqual({ width, height });
  });

  it("cancelling the crop keeps nothing", async () => {
    fakeBrowserImages();
    renderAt("photo", { class: "B.A. English" });
    await screen.findByText(/Upload Scanned Signature/);
    fireEvent.change(screen.getByLabelText("Choose a file for Upload Passport Size Photo"), { target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] } });
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText("No file chosen")).toHaveLength(2);
  });

  it("a file that is not a picture is refused before cropping", async () => {
    renderAt("photo", { class: "B.A. English" });
    await screen.findByText(/Upload Scanned Signature/);
    fireEvent.change(screen.getByLabelText("Choose a file for Upload Scanned Signature"), { target: { files: [new File(["%PDF"], "sign.pdf", { type: "application/pdf" })] } });
    expect(await screen.findByText(/Choose a JPEG/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Update Form of a form under review (locked)", () => {
  it("answers cannot change, but a missing signature still blocks; a missing ABC ID waits for the office", async () => {
    const application = { ref: "APP-1", statusIndex: 1, isEditable: false, values: { class: "B.A. English", feesCategory: "PAYING", docAadhaar: { name: "a.jpg", status: "pending" }, photo: { name: "me.jpg", status: "pending" } } };
    renderAt("admission", {}, { application });
    // Step 1 is not checked again (its answers are locked); the documents are.
    for (let i = 0; i < at("photo"); i += 1) {
      next();
      await screen.findByText(new RegExp(`^Step ${i + 2}:`));
    }
    next();
    expect(await screen.findByText("Please upload this document")).toBeInTheDocument();
  });
});
