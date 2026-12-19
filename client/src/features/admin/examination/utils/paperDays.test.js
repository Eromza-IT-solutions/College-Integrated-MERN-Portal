import { describe, expect, it } from "vitest";
import { placePapers } from "./paperDays";

describe("placePapers", () => {
  it("puts one paper a day from the first day, skips Sundays, 10:00-13:00", () => {
    // 3 January 2027 is a Sunday.
    expect(placePapers(["a", "b", "c"], { from: "2027-01-01", to: "2027-01-10" })).toEqual([
      { subjectId: "a", date: "2027-01-01", startTime: "10:00", endTime: "13:00" },
      { subjectId: "b", date: "2027-01-02", startTime: "10:00", endTime: "13:00" },
      { subjectId: "c", date: "2027-01-04", startTime: "10:00", endTime: "13:00" },
    ]);
  });

  it("does not use days that already have a paper", () => {
    const placed = placePapers(["a", "b"], { from: "2027-01-01", to: "2027-01-10", takenDays: ["2027-01-01", "2027-01-04"] });
    expect(placed.map((p) => p.date)).toEqual(["2027-01-02", "2027-01-05"]);
  });

  it("refuses when the papers do not fit before the last day", () => {
    expect(() => placePapers(["a", "b", "c"], { from: "2027-01-01", to: "2027-01-01" })).toThrow(
      "Only 1 exam day (Sundays excluded) is free between 01 Jan 2027 and 01 Jan 2027 for 3 papers. Choose a later Papers end date or fewer subjects.",
    );
    // A range of only a Sunday has no free day at all.
    expect(() => placePapers(["a"], { from: "2027-01-03", to: "2027-01-03" })).toThrow(/Only 0 exam days/);
  });

  it("places nothing when no subject is given", () => {
    expect(placePapers([], { from: "2027-01-01", to: "2027-01-02" })).toEqual([]);
  });

  it("works on calendar days, whatever the time zone (31 March to 1 April, a month end)", () => {
    expect(placePapers(["a", "b"], { from: "2027-03-31", to: "2027-04-02" }).map((p) => p.date)).toEqual(["2027-03-31", "2027-04-01"]);
  });
});
