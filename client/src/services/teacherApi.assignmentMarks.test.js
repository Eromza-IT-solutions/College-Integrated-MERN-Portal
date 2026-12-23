import { describe, expect, it } from "vitest";
import { prefillAssignmentMarks } from "./teacherApi";

describe("prefillAssignmentMarks", () => {
  it("averages the marked assignments out of 10 and never replaces saved marks", () => {
    const marks = { c1: { s2: { assign: "4" } } };
    prefillAssignmentMarks({
      marks,
      classes: [{ id: "c1" }],
      studentsByClass: { c1: [{ id: "s1" }, { id: "s2" }, { id: "s3" }] },
      assignments: [
        { classId: "c1", max: 20, subs: { s1: { marks: 15 }, s2: { marks: 20 } } },
        { classId: "c1", max: 10, subs: { s1: { marks: 9 }, s3: { marks: null } } },
        { classId: "other", max: 10, subs: { s1: { marks: 0 } } },
      ],
    });
    expect(marks.c1.s1.assign).toBe("8.5");
    expect(marks.c1.s2.assign).toBe("4");
    expect(marks.c1.s3).toBeUndefined();
  });
});
