import { describe, expect, it } from "vitest";
import { mergeContent } from "./useDepartmentContent";

const legacy = {
  title: "Faculty of Arts",
  departments: [{ id: 101, name: "ENGLISH" }],
  details: {
    101: {
      title: "DEPARTMENT OF ENGLISH",
      displayName: "English",
      tagline: "Legacy tagline",
      profile: "Legacy profile",
      coverImg: "https://example.test/legacy-cover.jpg",
      programs: [{ name: "B.A. English", level: "Undergraduate", duration: "3 Years", note: "Legacy note" }],
      teachers: [{ name: "Legacy Teacher", education: "MA", experience: "10 years", photo: "https://example.test/photo.jpg" }],
      events: [{ name: "Legacy event", date: "2019-01-01", details: "Legacy details" }],
      stats: [{ value: "5", label: "Faculty" }],
      achievements: [],
      contact: { email: "english@example.test" },
    },
  },
};

const fromDb = {
  departments: [
    {
      id: "db-english",
      title: "English",
      summary: "Department tagline from the admin panel",
      category: "Arts",
      meta: { code: "ENG", profile: "Profile saved in the database" },
    },
    {
      id: "db-philosophy",
      title: "Philosophy",
      summary: "A newly added department",
      category: "Arts",
      meta: { code: "PHI" },
    },
    { id: "db-physics", title: "Physics", category: "Science", meta: { code: "PHY" } },
  ],
  courses: [
    {
      id: "c1",
      title: "B.A. English (updated)",
      summary: "Updated course",
      meta: { departmentRef: "db-english", level: "Postgraduate", duration: "2 Years" },
    },
    {
      id: "c2",
      title: "M.A. Philosophy",
      summary: "New course",
      meta: { departmentRef: "db-philosophy" },
    },
  ],
  faculty: [
    {
      id: "f1",
      title: "Legacy Teacher",
      category: "English",
      meta: { departmentRef: "db-english", qualification: "PhD", experience: "12 years" },
    },
    {
      id: "f2",
      title: "New Teacher",
      category: "Philosophy",
      meta: { departmentRef: "db-philosophy", qualification: "MA" },
    },
  ],
  events: [
    {
      id: "e1",
      title: "Event from the database",
      startsAt: "2024-02-03T00:00:00.000Z",
      summary: "Database details",
      category: "English",
      meta: { departmentRef: "db-english", incharge: "Prof. Example" },
    },
  ],
};

describe("mergeContent", () => {
  it("uses the built-in content until the database has any", () => {
    const result = mergeContent(legacy, "Arts", null);
    expect(result.details["101"].displayName).toBe("English");
    expect(result.details["101"].profile).toBe("Legacy profile");
    expect(result.details["101"].programs[0].name).toBe("B.A. English");
    expect(result.departments).toEqual([{ id: "101", name: "ENGLISH" }]);
  });

  it("merges the published department over the built-in one and keeps the rest as fallback", () => {
    const result = mergeContent(legacy, "Arts", fromDb);
    const english = result.details["101"];

    expect(result.details["db-philosophy"]).toBeUndefined();
    expect(result.departments.find((d) => d.id === "101").name).toBe("ENGLISH");
    expect(english.displayName).toBe("English");
    expect(english.tagline).toBe("Department tagline from the admin panel");
    expect(english.profile).toBe("Profile saved in the database");
    expect(english.coverImg).toBe("https://example.test/legacy-cover.jpg");
    expect(english.programs).toEqual([
      { name: "B.A. English (updated)", level: "Postgraduate", duration: "2 Years", note: "Updated course" },
    ]);
    expect(english.teachers).toEqual([
      {
        name: "Legacy Teacher",
        education: "PhD",
        experience: "12 years",
        email: undefined,
        phone: undefined,
        photo: "https://example.test/photo.jpg",
      },
    ]);
    expect(english.events.map((event) => event.name)).toEqual(["Event from the database", "Legacy event"]);
    expect(english.events[0].incharge).toBe("Prof. Example");
    expect(english.stats).toEqual([{ value: "5", label: "Faculty" }]);
    expect(english.contact).toEqual({ email: "english@example.test" });
  });

  it("adds a department that only exists in the database, with a stable non-numeric address", () => {
    const result = mergeContent(legacy, "Arts", fromDb);
    const philosophy = result.details.PHI;

    expect(result.departments).toContainEqual({ id: "PHI", name: "PHILOSOPHY" });
    expect(philosophy.displayName).toBe("Philosophy");
    expect(philosophy.profile).toBe("A newly added department");
    expect(philosophy.programs.map((program) => program.name)).toEqual(["M.A. Philosophy"]);
    expect(philosophy.teachers.map((teacher) => teacher.name)).toEqual(["New Teacher"]);
  });

  it("leaves another stream's departments on its own page", () => {
    const result = mergeContent(legacy, "Arts", fromDb);
    expect(Object.values(result.details).some((detail) => detail.displayName === "Physics")).toBe(false);
  });
});
