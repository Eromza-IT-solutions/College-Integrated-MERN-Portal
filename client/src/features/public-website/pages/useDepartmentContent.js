import { useMemo } from "react";
import { useApiData } from "../../../hooks/useApiData";
import { fetchAllPublic } from "../publicContent";

// The departments/courses/faculty/events that the Website Admin edits are stored as
// website content. The pages still carry the original content as a fallback, so the
// site looks the same before the one-time import is run and when the API is offline.
// Once the database has content, it is merged over the built-in content.

const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/^department of\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function normalizeLegacy(legacy) {
  const details = {};
  for (const [id, detail] of Object.entries(legacy.details ?? {})) {
    details[String(id)] = detail;
  }
  return {
    ...legacy,
    departments: (legacy.departments ?? []).map((dept) => ({ ...dept, id: String(dept.id) })),
    details,
  };
}

function legacyKeyOf(dbDepartment, legacy) {
  const legacyId = dbDepartment.meta?.legacyId;
  if (legacyId && legacy.details[legacyId]) return String(legacyId);

  const title = norm(dbDepartment.title);
  return (
    Object.keys(legacy.details).find((id) => {
      const detail = legacy.details[id];
      return detail && (norm(detail.displayName) === title || norm(detail.title) === title);
    }) ?? null
  );
}

const belongsToDepartment = (item, dbDepartment, legacyDetail) => {
  if (item.meta?.departmentRef && String(item.meta.departmentRef) === String(dbDepartment.id)) return true;
  const category = norm(item.category);
  if (!category) return false;
  return [dbDepartment.title, legacyDetail?.displayName, legacyDetail?.title]
    .filter(Boolean)
    .some((name) => norm(name) === category);
};

const toProgram = (course) => ({
  name: course.title,
  level: course.meta?.level || "Undergraduate",
  duration: course.meta?.duration || "",
  note: course.summary || "",
});

const toTeacher = (faculty, photos) => ({
  name: faculty.title,
  education: faculty.meta?.qualification || "",
  experience: faculty.meta?.experience || "",
  email: faculty.meta?.email || undefined,
  phone: faculty.meta?.phone || undefined,
  photo: photos.get(norm(faculty.title)),
});

const toEvent = (event) => ({
  name: event.title,
  date: event.startsAt || "",
  venue: event.venue || "",
  incharge: event.meta?.incharge || "",
  details: event.body || event.summary || "",
  img: event.imageUrl || undefined,
});

// The imported events cover the legacy events that had a date; keep the
// undated ones, and let a database version win when both exist.
function mergeEvents(legacyEvents, dbEvents) {
  const seen = new Set();
  const merged = [];
  for (const event of [...dbEvents, ...legacyEvents]) {
    if (!event?.name) continue;
    const key = `${norm(event.name)}|${String(event.date ?? "").slice(0, 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }
  return merged;
}

export function mergeContent(legacy, stream, data) {
  const base = normalizeLegacy(legacy);
  if (!data) return base;

  const streamName = norm(stream);
  const dbDepartments = (data.departments ?? []).filter((department) => {
    const category = norm(department.category);
    return category ? category === streamName : Boolean(legacyKeyOf(department, base));
  });
  if (dbDepartments.length === 0) return base;

  const departments = [...base.departments];
  const details = { ...base.details };

  for (const dbDepartment of dbDepartments) {
    const legacyKey = legacyKeyOf(dbDepartment, base);
    const legacyDetail = legacyKey ? base.details[legacyKey] : null;
    const id = legacyKey || String(dbDepartment.meta?.legacyId || dbDepartment.meta?.code || dbDepartment.id);

    const dbPrograms = (data.courses ?? [])
      .filter((course) => String(course.meta?.departmentRef) === String(dbDepartment.id))
      .map(toProgram);
    const programs = dbPrograms.length ? dbPrograms : legacyDetail?.programs ?? [];

    const teacherPhotos = new Map(
      (legacyDetail?.teachers ?? []).filter((t) => t.photo).map((t) => [norm(t.name), t.photo]),
    );
    const dbTeachers = (data.faculty ?? [])
      .filter((person) => belongsToDepartment(person, dbDepartment, legacyDetail))
      .map((person) => toTeacher(person, teacherPhotos));
    const teachers = dbTeachers.length ? dbTeachers : legacyDetail?.teachers ?? [];

    const events = mergeEvents(
      legacyDetail?.events ?? [],
      (data.events ?? [])
        .filter(
          (event) =>
            String(event.meta?.departmentRef) === String(dbDepartment.id) ||
            belongsToDepartment(event, dbDepartment, legacyDetail),
        )
        .map(toEvent),
    );

    details[id] = {
      ...(legacyDetail ?? {}),
      title: legacyDetail?.title || `DEPARTMENT OF ${String(dbDepartment.title).toUpperCase()}`,
      displayName: dbDepartment.title || legacyDetail?.displayName,
      tagline: dbDepartment.summary || legacyDetail?.tagline || "",
      profile: dbDepartment.meta?.profile || dbDepartment.body || legacyDetail?.profile || dbDepartment.summary || "",
      coverImg: dbDepartment.imageUrl || legacyDetail?.coverImg,
      programs,
      teachers,
      events,
      stats: legacyDetail?.stats ?? [],
      achievements: legacyDetail?.achievements ?? [],
      contact: legacyDetail?.contact ?? {},
    };

    const listed = departments.find((department) => department.id === id);
    if (listed) listed.name = String(dbDepartment.title || listed.name).toUpperCase();
    else departments.push({ id, name: String(dbDepartment.title || "").toUpperCase() });
  }

  return { ...base, departments, details };
}

/** Built-in department content merged with what the Website Admin has published. */
export function useDepartmentContent(stream, legacy) {  const { data } = useApiData(
    () =>
      Promise.all([
        fetchAllPublic("department"),
        fetchAllPublic("course"),
        fetchAllPublic("faculty"),
        fetchAllPublic("event"),
      ])
        .then(([departments, courses, faculty, events]) => ({ departments, courses, faculty, events }))
        .catch(() => null),
    stream,
  );

  return useMemo(() => mergeContent(legacy, stream, data), [legacy, stream, data]);
}
