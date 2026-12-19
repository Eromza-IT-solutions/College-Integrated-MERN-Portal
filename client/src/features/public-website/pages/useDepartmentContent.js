import { useMemo } from "react";
import { useApiData } from "../../../hooks/useApiData";
import { fetchPublicCatalog, fetchPublicToppers } from "../publicCatalogApi";
import { fetchAllPublic } from "../publicContent";

// The public department pages are built from the academic catalogue
// (/public-catalog): departments and the programmes they offer. Faculty and events
// are website content, linked to a department by name or by departmentRef.

const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/^department of\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const durationOf = (program) => {
  if (program.displayDuration) return program.displayDuration;
  if (program.durationYears) return `${program.durationYears} Years`;
  return "";
};

const toProgram = (program) => ({
  name: program.name,
  level: program.level,
  duration: durationOf(program),
  note: program.note || program.description || "",
});

const toTeacher = (faculty) => ({
  name: faculty.title,
  education: faculty.meta?.qualification || "",
  experience: faculty.meta?.experience || "",
  email: faculty.meta?.email || undefined,
  phone: faculty.meta?.phone || undefined,
  photo: faculty.imageUrl || faculty.meta?.photo || undefined,
});

const toEvent = (event) => ({
  name: event.title,
  date: event.startsAt || "",
  venue: event.venue || "",
  incharge: event.meta?.incharge || "",
  details: event.body || event.summary || "",
  img: event.imageUrl || undefined,
});

// Department toppers are scoped to one department profile; stream toppers stay
// on the home page and are never mixed into a department's own list.
const toTopper = (topper) => ({
  id: topper.id,
  name: topper.name,
  subName: topper.subName || "",
  course: topper.course || "",
  rank: topper.rank || "",
  marks: topper.marks || "",
  year: topper.year || "",
  academicYear: topper.academicYear || "",
  semester: topper.semester || "",
  award: topper.award || "",
  imageUrl: topper.imageUrl || undefined,
});

const belongsTo = (item, department) => {
  if (item.meta?.departmentRef && String(item.meta.departmentRef) === String(department.id)) return true;
  return norm(item.category) === norm(department.name);
};

/**
 * Turn the catalogue + website content into the shape DepartmentsPage renders:
 * { title, departments: [{ id, name }], details: { [id]: {...} } }.
 */
export function buildStreamContent(stream, { departments = [], faculty = [], events = [] } = {}) {
  const details = {};
  const list = departments
    .filter((department) => department && department.name)
    .map((department) => {
      const id = String(department.legacyId || department.code);
      const teachers = faculty.filter((person) => belongsTo(person, department)).map(toTeacher);
      const departmentEvents = events.filter((event) => belongsTo(event, department)).map(toEvent);

      details[id] = {
        title: `DEPARTMENT OF ${String(department.name).toUpperCase()}`,
        displayName: department.name,
        tagline: department.tagline || department.summary || "",
        profile: department.description || department.summary || "",
        coverImg: department.imageUrl || undefined,
        profileImg: department.profileImageUrl || undefined,
        stats: department.stats ?? [],
        contact: department.contact ?? {},
        hod: department.hod ?? null,
        location: department.location || department.contact?.location || "",
        programs: (department.programs ?? []).map(toProgram),
        achievements: (department.achievements ?? []).map((achievement) => ({
          name: achievement.name,
          img: achievement.imageUrl || undefined,
          cls: achievement.cls || "",
          text: achievement.text || "",
        })),
        teachers,
        events: departmentEvents,
        toppers: (department.toppers ?? []).map(toTopper),
      };

      return { id, name: String(department.name).toUpperCase() };
    });

  return { title: stream ? `${stream} Faculty` : "Departments", departments: list, details };
}

/** Departments, faculty, events and toppers for one public stream page. */
export function useDepartmentContent(stream) {
  const { data } = useApiData(
    () =>
      Promise.all([
        fetchPublicCatalog(stream),
        fetchAllPublic("faculty"),
        fetchAllPublic("event"),
        fetchPublicToppers(stream),
      ])
        .then(([departments, faculty, events, toppers]) => ({ departments, faculty, events, toppers }))
        .catch(() => null),
    stream,
  );

  return useMemo(() => {
    const content = buildStreamContent(stream, data ?? {});
    return { ...content, toppers: data?.toppers ?? [] };
  }, [stream, data]);
}
