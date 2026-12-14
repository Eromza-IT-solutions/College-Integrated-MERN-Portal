import { describe, expect, it } from "vitest";
import { buildStreamContent } from "./useDepartmentContent";

const department = {
  id: "db-english",
  legacyId: "101",
  code: "ENG",
  name: "English",
  stream: "Arts",
  tagline: "Read widely",
  summary: "Literature and language",
  description: "The English department profile",
  imageUrl: "https://example.test/cover.jpg",
  profileImageUrl: "https://example.test/profile.jpg",
  location: "First floor",
  contact: { email: "english@example.test", phone: "020-0000", location: "First floor" },
  hod: {
    name: "Dr Example",
    education: "PhD",
    experience: "20 years",
    email: "hod@example.test",
    phone: "9999999999",
    imageUrl: "https://example.test/hod.jpg",
  },
  stats: [{ label: "15 Faculty members" }],
  achievements: [{ name: "Student One", cls: "T.Y.B.A.", text: "1st Rank", imageUrl: "https://example.test/a.jpg" }],
  programs: [
    {
      name: "B.A. English",
      level: "Undergraduate",
      displayDuration: "3 Years",
      note: "Intake 60",
    },
  ],
};

const faculty = [
  {
    id: "f1",
    title: "Teacher One",
    category: "English",
    meta: { departmentRef: "db-english", qualification: "MA", experience: "8 years" },
  },
  {
    id: "f2",
    title: "Teacher Two",
    category: "Department of English",
    meta: { qualification: "PhD" },
  },
  { id: "f3", title: "Other Teacher", category: "Physics" },
];

const events = [
  {
    id: "e1",
    title: "Department event",
    startsAt: "2024-02-03T00:00:00.000Z",
    venue: "Seminar hall",
    summary: "Event details",
    category: "English",
  },
  { id: "e2", title: "Physics event", category: "Physics" },
];

describe("buildStreamContent", () => {
  it("builds the department list and detail from the academic catalogue", () => {
    const result = buildStreamContent("Arts", { departments: [department], faculty, events });

    expect(result.title).toBe("Arts Faculty");
    expect(result.departments).toEqual([{ id: "101", name: "ENGLISH" }]);

    const detail = result.details["101"];
    expect(detail.displayName).toBe("English");
    expect(detail.title).toBe("DEPARTMENT OF ENGLISH");
    expect(detail.tagline).toBe("Read widely");
    expect(detail.profile).toBe("The English department profile");
    expect(detail.coverImg).toBe("https://example.test/cover.jpg");
    expect(detail.contact.email).toBe("english@example.test");
    expect(detail.hod.name).toBe("Dr Example");
    expect(detail.programs).toEqual([
      { name: "B.A. English", level: "Undergraduate", duration: "3 Years", note: "Intake 60" },
    ]);
    expect(detail.achievements).toEqual([
      { name: "Student One", img: "https://example.test/a.jpg", cls: "T.Y.B.A.", text: "1st Rank" },
    ]);
  });

  it("matches faculty and events to a department by reference or name", () => {
    const result = buildStreamContent("Arts", { departments: [department], faculty, events });
    const detail = result.details["101"];

    expect(detail.teachers.map((teacher) => teacher.name)).toEqual(["Teacher One", "Teacher Two"]);
    expect(detail.teachers[0]).toMatchObject({ education: "MA", experience: "8 years" });
    expect(detail.events.map((event) => event.name)).toEqual(["Department event"]);
    expect(detail.events[0]).toMatchObject({ venue: "Seminar hall", details: "Event details" });
  });

  it("uses the department code when there is no legacy number", () => {
    const result = buildStreamContent("Science", {
      departments: [{ id: "db-chemistry", code: "CHE", name: "Chemistry", programs: [] }],
    });

    expect(result.departments).toEqual([{ id: "CHE", name: "CHEMISTRY" }]);
    expect(result.details.CHE.displayName).toBe("Chemistry");
    expect(result.details.CHE.programs).toEqual([]);
  });

  it("returns an empty page when the catalogue has nothing", () => {
    const result = buildStreamContent("Commerce", {});
    expect(result.departments).toEqual([]);
    expect(result.details).toEqual({});
  });
});
