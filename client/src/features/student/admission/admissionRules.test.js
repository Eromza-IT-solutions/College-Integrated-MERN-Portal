// The rules of the admission form itself (no React): the ABC ID / APAAR ID, the generated full name, passport for foreign
// students, the compulsory / minor subjects and the Local Address Proof type. The server checks the same rules again.
import { afterEach, describe, expect, it } from "vitest";
import {
  NAME_FORMATS, STEPS, addressProofProblem, composeName, fullNameOf, getValue, isRequired, passportRequired, setAdmissionClasses,
  setOfferedSubjects, stepFields, subjectProblem, validateAll, validateStep, withCompulsory,
} from "./AdmissionSchema";

const step = (id) => STEPS.find((s) => s.id === id);
const field = (stepId, id) => step(stepId).fields.find((x) => x.id === id);
const AAFIYA = { surname: "Khan", firstName: "Aafiya", middleName: "Tauhid" };

afterEach(() => {
  setOfferedSubjects({});
  setAdmissionClasses([]);
});

describe("Step 1: ABC ID / APAAR ID", () => {
  it("is one required 12-digit field with the original label", () => {
    const ids = step("admission").fields.filter((x) => /abc|apaar/i.test(x.id));
    expect(ids.map((x) => [x.id, x.label])).toEqual([["abcId", "Acad. Bank of Credits (ABC ID) / APAAR ID"]]);
    expect(ids[0].req).not.toBe(false);
  });

  it("is refused when empty and accepted when filled", () => {
    expect(validateStep(step("admission"), {}).abcId).toBe("This field is required");
    expect(validateStep(step("admission"), { abcId: "444455556666" }).abcId).toBeUndefined();
  });

  it("must be 12 digits", () => {
    expect(validateStep(step("admission"), { abcId: "12AB" }).abcId).toBe("ABC ID / APAAR ID must be 12 digits");
  });
});

describe("Step 1: Aadhaar Card Number", () => {
  const aadhaar = () => step("admission").fields.find((x) => x.id === "aadhaar");

  it("is always marked required, even when a number is already saved", () => {
    expect(isRequired(aadhaar(), {})).toBe(true);
    expect(isRequired(aadhaar(), { aadhaarMasked: "XXXX XXXX 6787" })).toBe(true);
  });

  it("is refused when empty and nothing is saved; a saved number counts as filled in", () => {
    expect(validateStep(step("admission"), {}).aadhaar).toBe("This field is required");
    expect(validateStep(step("admission"), { aadhaarMasked: "XXXX XXXX 6787" }).aadhaar).toBeUndefined();
    expect(validateStep(step("admission"), { aadhaar: "123412341234" }).aadhaar).toBeUndefined();
    expect(validateStep(step("admission"), { aadhaar: "1234" }).aadhaar).toBe("Aadhaar must be 12 digits");
  });
});

describe("Step 2: the full name", () => {
  it("the format label says the name is as per the last mark sheet", () => {
    expect(field("student", "nameFormat").label).toBe("Full Name Format (name as per last mark sheet)");
    expect(field("student", "nameFormat").options).toEqual(NAME_FORMATS);
  });

  it.each([
    ["Surname First Middle", "Khan Aafiya Tauhid"],
    ["First Middle Surname", "Aafiya Tauhid Khan"],
    ["Surname First (no middle)", "Khan Aafiya"],
    ["First Surname (no middle)", "Aafiya Khan"],
  ])("%s gives %s", (nameFormat, expected) => {
    expect(composeName({ ...AAFIYA, nameFormat })).toBe(expected);
  });

  it("'I don't have middle name' leaves the middle name out", () => {
    expect(composeName({ ...AAFIYA, noMiddle: true, nameFormat: "Surname First Middle" })).toBe("Khan Aafiya");
    expect(composeName({ ...AAFIYA, noMiddle: true, nameFormat: "First Middle Surname" })).toBe("Aafiya Khan");
  });

  it("empty parts and extra spaces never show up", () => {
    expect(composeName({ surname: "  Khan ", firstName: "", middleName: " Tauhid  Ali ", nameFormat: "First Middle Surname" })).toBe("Tauhid Ali Khan");
    expect(composeName({ nameFormat: "Surname First Middle" })).toBe("");
    expect(composeName({ ...AAFIYA, nameFormat: undefined })).toBe("Khan Aafiya Tauhid");
  });

  it("the shown full name is generated until the applicant corrects it, then the correction is kept", () => {
    const fld = field("student", "fullName");
    // An empty saved value (old drafts) no longer hides the generated name.
    expect(getValue(fld, { ...AAFIYA, nameFormat: "First Middle Surname", fullName: "" })).toBe("Aafiya Tauhid Khan");
    expect(fullNameOf({ ...AAFIYA, nameFormat: "First Middle Surname", fullName: "AAFIYA T. KHAN", fullNameEdited: true })).toBe("AAFIYA T. KHAN");
    expect(validateStep(step("student"), { ...AAFIYA, nameFormat: "First Middle Surname" }).fullName).toBeUndefined();
  });
});

describe("Step 5: passport for foreign students", () => {
  const passportFields = (v) => stepFields(step("passport"), v).map((x) => x.id);

  it.each(["FOREIGNER", "N.R.I.", "SAARC"])("%s: no 'not applicable' box and every passport field is required", (feesCategory) => {
    expect(passportRequired({ feesCategory })).toBe(true);
    const v = { feesCategory, passportNA: true }; // even with the box still ticked from before
    expect(passportFields(v)).not.toContain("passportNA");
    expect(passportFields(v)).toEqual(expect.arrayContaining(["passportNo", "visaNo", "fsisId"]));
    const er = validateStep(step("passport"), v);
    expect(er.passportNo).toBe("This field is required");
    expect(er.ppExpiry).toBe("This field is required");
  });

  it("other categories keep 'not applicable': ticked, nothing is asked", () => {
    const v = { feesCategory: "PAYING", passportNA: true };
    expect(passportFields(v)).toEqual(["passportNA"]);
    expect(validateStep(step("passport"), v)).toEqual({});
    expect(passportFields({ feesCategory: "PAYING", passportNA: false })).toContain("passportNo");
  });

  it("changing the fees category in step 1 changes the passport step at once", () => {
    const v = { feesCategory: "PAYING", passportNA: true };
    expect(Object.keys(validateAll(v))).not.toContain("passportNo");
    expect(Object.keys(validateAll({ ...v, feesCategory: "FOREIGNER" }))).toContain("passportNo");
  });
});

describe("Step 6: subjects", () => {
  const OFFERED = {
    major: [
      { _id: "c1", code: "CS11MM", name: "Core" },
      { _id: "e1", code: "CS11MEA", name: "Elective", isElective: true },
    ],
    minor: [{ _id: "n1", code: "ST11MN", name: "Statistics" }],
  };

  it("the Main Group is the class's own and read-only", () => {
    setAdmissionClasses([{ id: "p1", name: "B.A. English", section: "Arts", mainGroup: "Arts and Humanities" }]);
    const fld = field("subjects", "mainGroup");
    expect(fld.readOnly).toBe(true);
    expect(getValue(fld, { class: "B.A. English", mainGroup: "Commerce" })).toBe("Arts and Humanities");
    expect(step("subjects").fields.map((x) => x.id)).toEqual(["mainGroup", "nep"]);
  });

  it("withCompulsory adds every compulsory major, never an elective, and keeps the other picks", () => {
    setOfferedSubjects(OFFERED);
    const next = withCompulsory({ minor: [{ id: "n1" }], major: [{ id: "e1" }] });
    expect(next.major.map((s) => s.id)).toEqual(["e1", "c1"]);
    expect(next.minor).toEqual([{ id: "n1" }]);
  });

  it("a missing compulsory subject or no minor is refused", () => {
    setOfferedSubjects(OFFERED);
    expect(subjectProblem({ minor: [{ id: "n1" }] })).toBe("Compulsory subject missing: CS11MM");
    expect(subjectProblem({ major: [{ id: "c1" }] })).toBe("Choose at least one minor subject");
    expect(subjectProblem({ major: [{ id: "c1" }], minor: [{ id: "n1" }] })).toBe("");
    expect(validateStep(step("subjects"), { nep: { major: [{ id: "c1" }] } }).nep).toBe("Choose at least one minor subject");
  });

  it("a class without minors does not ask for one", () => {
    setOfferedSubjects({ major: OFFERED.major });
    expect(subjectProblem({ major: [{ id: "c1" }] })).toBe("");
  });
});

describe("Step 7: Local Address Proof document type", () => {
  it("no file, no question", () => {
    expect(addressProofProblem(null, "")).toBe("");
  });
  it("a file needs one of the three types", () => {
    const file = { file: new File(["x"], "p.jpg"), name: "p.jpg" };
    expect(addressProofProblem(file, "")).toBe("Select the Local Address Proof document type");
    expect(addressProofProblem(file, "Passport")).toBe("Select the Local Address Proof document type");
    for (const type of ["Light Bill", "Aadhaar", "Ration Card"]) expect(addressProofProblem(file, type)).toBe("");
  });
  it("a file already on the server keeps its type; another type needs that document uploaded", () => {
    const saved = { name: "bill.jpg", status: "pending", proofType: "Light Bill" };
    expect(addressProofProblem(saved, "Light Bill")).toBe("");
    expect(addressProofProblem(saved, "Ration Card")).toMatch(/uploaded as Light Bill/);
    // An older upload without a type must be uploaded again with its type.
    expect(addressProofProblem({ name: "old.jpg", status: "pending" }, "Aadhaar")).toMatch(/Choose the Aadhaar file again/);
  });
});
