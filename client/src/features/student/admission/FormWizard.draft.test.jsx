// The admission form's Save draft button and the automatic choice of the major subjects.
// Only the server calls are replaced: the subject list and document rules come from mocked API functions.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({ fetchOfferedSubjects: vi.fn(), fetchDocumentRules: vi.fn() }));
vi.mock("../../../services/admissionFormApi", () => api);

import FormWizard from "./FormWizard";
import { AdmissionProvider } from "./AdmissionShared";
import { setAdmissionClasses, setOfferedSubjects, STEPS } from "./AdmissionSchema";

const SUBJECT_STEP = STEPS.findIndex((s) => s.id === "subjects");

// GET /admissions/subjects for each class, grouped by category, as the server gives it.
const SUBJECTS = {
  p1: {
    major: [
      { _id: "m1", code: "BCA11MM", name: "C Programming" },
      { _id: "m2", code: "BCA12MM", name: "Database Management System" },
    ],
    minor: [{ _id: "n1", code: "BCA11MN", name: "Electronics Minor" }],
  },
  p2: { major: [{ _id: "m9", code: "STA11MM", name: "Descriptive Statistics" }] },
  p3: { minor: [{ _id: "n3", code: "ZO11MN", name: "Zoology Minor" }] },
  // A PG class with a compulsory major and two major electives.
  p4: {
    major: [
      { _id: "c1", code: "CS11MM", name: "React JS" },
      { _id: "e1", code: "CS11MEA", name: "NoSQL Databases", isElective: true },
      { _id: "e2", code: "CS11MEB", name: "Soft Computing", isElective: true },
    ],
  },
  p5: { major: [{ _id: "k1", code: "MK11MM", name: "Marketing" }], minor: [{ _id: "k2", code: "EC11MN", name: "Economics" }] },
};

function renderForm({ draft = {}, progress = { step: SUBJECT_STEP, furthestStep: SUBJECT_STEP }, onSaveDraft = vi.fn() } = {}) {
  render(
    <AdmissionProvider initialDraft={draft} initialDraftId={null} initialProgress={progress} onSaveDraft={onSaveDraft} onNavigate={() => {}}>
      <FormWizard />
    </AdmissionProvider>,
  );
  return { onSaveDraft };
}

const box = (name) => screen.getByRole("checkbox", { name: new RegExp(name) });
const group = (label) => screen.getByRole("group", { name: label });

beforeEach(() => {
  setAdmissionClasses([
    { id: "p1", name: "B.C.A. Science", section: "Science", mainGroup: "Science and Technology" },
    { id: "p2", name: "B.Sc. Statistics", section: "Science", mainGroup: "Science and Technology" },
    { id: "p3", name: "B.Sc. Zoology", section: "Science", mainGroup: "Science and Technology" },
    { id: "p4", name: "M.Sc. Computer Science", section: "Science", mainGroup: "Science and Technology" },
    { id: "p5", name: "B.Com. Marketing", section: "Commerce", mainGroup: "Commerce and Management" },
  ]);
  api.fetchOfferedSubjects.mockImplementation((programId) => Promise.resolve(SUBJECTS[programId] || {}));
  api.fetchDocumentRules.mockResolvedValue([]);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  setAdmissionClasses([]);
  setOfferedSubjects({});
});

describe("Step 6: Main Group, Major Groups and Minor Groups", () => {
  it("the Main Group comes from the class chosen in step 1 and cannot be edited", async () => {
    renderForm({ draft: { class: "B.C.A. Science", mainGroup: "Commerce" } });
    await screen.findByText(/C Programming/);
    const main = screen.getByLabelText(/Main Group/);
    expect(main).toHaveValue("Science and Technology"); // not the old value typed into the draft
    expect(main).toBeDisabled();
    // No free choice of a group any more: no Major / Minor Groups dropdowns.
    expect(screen.queryByRole("combobox", { name: /Major Groups|Minor Groups|Main Group/ })).not.toBeInTheDocument();
  });

  it("another class has its own Main Group", async () => {
    renderForm({ draft: { class: "B.Com. Marketing" } });
    await screen.findByText(/MK11MM/);
    expect(screen.getByLabelText(/Main Group/)).toHaveValue("Commerce and Management");
  });

  it("every compulsory major subject is ticked automatically, marked Compulsory and cannot be unticked", async () => {
    renderForm({ draft: { class: "B.C.A. Science" } });
    await waitFor(() => expect(box("BCA11MM")).toBeChecked());
    expect(box("BCA12MM")).toBeChecked();
    expect(box("BCA11MM")).toBeDisabled();
    expect(within(group("Major Groups")).getAllByText("Compulsory")).toHaveLength(2);
    fireEvent.click(box("BCA11MM"));
    expect(box("BCA11MM")).toBeChecked();
    // Minors are the applicant's own choice: nothing is ticked for them.
    expect(within(group("Minor Groups")).getByRole("checkbox")).not.toBeChecked();
    expect(within(group("Minor Groups")).getByRole("checkbox")).toBeEnabled();
  });

  it("a minor subject can be ticked and unticked", async () => {
    renderForm({ draft: { class: "B.C.A. Science" } });
    await screen.findByText(/Electronics Minor/);
    fireEvent.click(box("BCA11MN"));
    expect(box("BCA11MN")).toBeChecked();
    fireEvent.click(box("BCA11MN"));
    expect(box("BCA11MN")).not.toBeChecked();
  });

  it("Next is refused until a minor subject is chosen, then the step can be left", async () => {
    renderForm({ draft: { class: "B.C.A. Science" } });
    await waitFor(() => expect(box("BCA11MM")).toBeChecked());
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(await screen.findByText("Choose at least one minor subject")).toBeInTheDocument();
    fireEvent.click(box("BCA11MN"));
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(await screen.findByText(`Step ${SUBJECT_STEP + 2}: ${STEPS[SUBJECT_STEP + 1].title}`)).toBeInTheDocument();
  });

  it("elective majors stay optional: only the compulsory one is ticked", async () => {
    renderForm({ draft: { class: "M.Sc. Computer Science" } });
    await waitFor(() => expect(box("CS11MM")).toBeChecked());
    expect(box("CS11MEA")).not.toBeChecked();
    expect(box("CS11MEA")).toBeEnabled();
    fireEvent.click(box("CS11MEA"));
    expect(box("CS11MEA")).toBeChecked();
  });

  it("a reopened form keeps its saved minor picks and still has every compulsory subject", async () => {
    renderForm({
      draft: {
        class: "B.C.A. Science",
        nep: { major: [{ id: "m1", code: "BCA11MM", name: "C Programming" }], minor: [{ id: "n1", code: "BCA11MN", name: "Electronics Minor" }] },
      },
    });
    await waitFor(() => expect(box("BCA12MM")).toBeChecked());
    expect(box("BCA11MM")).toBeChecked();
    expect(box("BCA11MN")).toBeChecked();
  });

  it("a new class drops the old class's picks and ticks the new compulsory subjects", async () => {
    const { onSaveDraft } = renderForm({ draft: { class: "B.C.A. Science" }, progress: { step: 0, furthestStep: SUBJECT_STEP } });
    fireEvent.change(await screen.findByLabelText(/Select Class/), { target: { value: "B.Sc. Statistics" } });
    await waitFor(() => expect(api.fetchOfferedSubjects).toHaveBeenLastCalledWith("p2"));
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    expect(onSaveDraft.mock.calls[0][0].values.nep.major.map((s) => s.id)).toEqual(["m9"]);
  });

  it("a class without major subjects says so instead of showing other subjects", async () => {
    renderForm({ draft: { class: "B.Sc. Zoology" } });
    await screen.findByText(/Zoology Minor/);
    expect(await screen.findByText(/No major subjects are listed for this class yet/)).toBeInTheDocument();
    expect(within(group("Minor Groups")).getByRole("checkbox")).not.toBeChecked();
  });
});

describe("Save draft", () => {
  it("sends the whole form and the current step to the server, then says it was saved", async () => {
    let finish;
    const onSaveDraft = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    renderForm({ draft: { class: "B.C.A. Science", surname: "Khan" }, onSaveDraft });
    await screen.findByText(/C Programming/);
    await waitFor(() => expect(box("BCA11MM")).toBeChecked());

    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    // While saving: the button is busy and cannot be pressed again.
    const busy = screen.getByRole("button", { name: /Saving/ });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(onSaveDraft).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/draft saved successfully/i)).not.toBeInTheDocument();

    const { values, progress } = onSaveDraft.mock.calls[0][0];
    expect(values).toMatchObject({ class: "B.C.A. Science", surname: "Khan" });
    expect(values.nep.major.map((s) => s.id)).toEqual(["m1", "m2"]);
    expect(progress).toEqual({ step: SUBJECT_STEP, furthestStep: SUBJECT_STEP });

    finish({ draftId: "d1", progress, values: { ...values } });
    expect(await screen.findByText(/Application draft saved successfully/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save draft/ })).toBeEnabled();
  });

  it("a failed save shows the server's reason, no success message, and keeps what was typed", async () => {
    const onSaveDraft = vi.fn().mockRejectedValue(new Error("Pincode must be 6 digits"));
    renderForm({ draft: { class: "B.C.A. Science" }, onSaveDraft });
    await screen.findByText(/C Programming/);
    fireEvent.click(box("BCA11MN"));
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    expect(await screen.findByText(/The draft could not be saved: Pincode must be 6 digits/)).toBeInTheDocument();
    expect(screen.queryByText(/draft saved successfully/i)).not.toBeInTheDocument();
    expect(box("BCA11MN")).toBeChecked();
  });

  it("the next save goes to the same draft id", async () => {
    const onSaveDraft = vi.fn(({ values, progress }) => Promise.resolve({ draftId: "d1", progress, values }));
    renderForm({ draft: { class: "B.C.A. Science" }, onSaveDraft });
    await screen.findByText(/C Programming/);
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await screen.findByText(/Application draft saved successfully/);
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(2));
    expect(onSaveDraft.mock.calls[0][0].draftId).toBeNull();
    expect(onSaveDraft.mock.calls[1][0].draftId).toBe("d1");
  });

  it("a saved draft opens on the step it was saved on", async () => {
    renderForm({ draft: { class: "B.C.A. Science" }, progress: { step: 2, furthestStep: 4 } });
    expect(await screen.findByText(`Step 3: ${STEPS[2].title}`)).toBeInTheDocument();
    // Steps up to the furthest one reached can be opened directly; later ones cannot.
    const stepper = screen.getByRole("list", { name: "Form steps" });
    expect(within(stepper).getByRole("button", { name: new RegExp(STEPS[4].short) })).toBeEnabled();
    expect(within(stepper).getByRole("button", { name: new RegExp(STEPS[5].short) })).toBeDisabled();
  });
});
