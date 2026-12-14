import { afterEach, describe, expect, it } from "vitest";
import {
  PROGRAM_LEVELS,
  STEPS,
  fieldsOf,
  isRequired,
  optionsOf,
  setAdmissionClasses,
  sheetRows,
} from "./AdmissionSchema";

const admissionStep = () => STEPS.find((s) => s.id === "admission");
const fieldOf = (id) => admissionStep().fields.find((f) => f.id === id);

const classes = [
  { id: "1", name: "B.A. English", level: "Undergraduate", section: "Arts" },
  { id: "2", name: "B.Com.", level: "Undergraduate", section: "Commerce" },
  { id: "3", name: "M.A. English", level: "Post Graduate", section: "Arts" },
  { id: "4", name: "Ph.D. English", level: "Ph.D.", section: "Arts" },
  { id: "5", name: "Certificate in French", level: "Certificate Course", section: "Arts" },
  { id: "6", name: "Diploma in German", level: "UG Diploma", section: "Arts" },
];

const optionsFor = (label) => optionsOf(fieldOf("class"), { programLevel: label });

afterEach(() => setAdmissionClasses([]));

describe("admission form: Select Program -> Select Class", () => {
  it("offers UG, PG, Certificate and Diploma as the first choice", () => {
    expect(PROGRAM_LEVELS.map((p) => p.label)).toEqual(["UG (Undergraduate)", "PG (Post Graduate)", "Certificate", "Diploma"]);
    expect(admissionStep().fields[0].id).toBe("programLevel");
    expect(fieldOf("programLevel").options).toEqual(PROGRAM_LEVELS.map((p) => p.label));
  });

  it("shows no classes until a program is selected", () => {
    setAdmissionClasses(classes);
    expect(optionsFor("")).toEqual([]);
  });

  it("shows only the classes that belong to the selected program", () => {
    setAdmissionClasses(classes);
    expect(optionsFor("UG (Undergraduate)")).toEqual(["B.A. English", "B.Com."]);
    expect(optionsFor("PG (Post Graduate)")).toEqual(["M.A. English", "Ph.D. English"]);
    expect(optionsFor("Certificate")).toEqual(["Certificate in French"]);
    expect(optionsFor("Diploma")).toEqual(["Diploma in German"]);
  });
});

describe("admission form: documents", () => {
  it("makes the local address proof a required upload", () => {
    // The upload fields come from the server's document rules; addressProof is required for every applicant.
    const rules = [
      { type: "aadhaar", label: "Aadhar Card", required: false },
      { type: "addressProof", label: "Local Address Proof", required: true },
    ];
    const documents = fieldsOf(STEPS.find((s) => s.id === "documents"), rules);
    const addressProof = documents.find((f) => f.id === "docAddress");
    expect(addressProof.label).toBe("2) Local Address Proof");
    expect(isRequired(addressProof, {})).toBe(true);
  });
});

describe("admission form: review rows", () => {
  const subjects = (values) => sheetRows(values).find((s) => s.id === "subjects");
  const pick = (code, name) => ({ id: code, code, name });

  it("lists each group of selected subjects in a readable structure", () => {
    const section = subjects({
      mainGroup: "English",
      nep: { major: [pick("CS101", "Programming")], minor: [pick("CS102", "Mathematics")] },
    });
    expect(section.rows).toEqual([
      ["Main Group", "English"],
      ["Major subjects", "CS101 – Programming"],
      ["Minor subjects", "CS102 – Mathematics"],
    ]);
  });

  it("says so when no subject was picked", () => {
    expect(subjects({ mainGroup: "English" }).rows).toEqual([
      ["Main Group", "English"],
      ["Subjects", "—"],
    ]);
  });

  it("never shows an empty group as a picked subject", () => {
    expect(subjects({ mainGroup: "English", nep: { major: [], minor: [] } }).rows).toEqual([
      ["Main Group", "English"],
      ["Subjects", "—"],
    ]);
  });
});
