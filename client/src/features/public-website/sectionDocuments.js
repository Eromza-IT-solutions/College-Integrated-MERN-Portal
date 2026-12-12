import { useApiData } from "../../hooks/useApiData";
import { fetchAllPublic } from "./publicContent";

// Where a document belongs, shared by the Website Admin screen and the public pages.
// The keys are stored in WebsiteContent.meta.section / meta.subsection, so the admin
// dropdown and the public lookup can never drift apart.
export const SECTIONS = [
  {
    key: "admissions",
    label: "Admissions / Prospectus",
    route: "/prospectus",
    subsections: [
      { key: "eligibility", label: "Eligibility & Documents" },
      { key: "programmes", label: "Programmes Offered" },
      { key: "outcomes", label: "Programme Outcomes" },
      { key: "diploma", label: "Diploma & Certificate Courses" },
      { key: "scholarships", label: "Scholarships" },
      { key: "abc", label: "ABC ID Creation Steps" },
      { key: "katta", label: "Career Katta" },
      { key: "insurance", label: "Insurance" },
    ],
  },
  {
    key: "examinations",
    label: "Examinations",
    route: "/examination",
    subsections: [
      { key: "handbook", label: "Examination Handbook" },
      { key: "notice", label: "Notices / Circulars" },
      { key: "timetable", label: "Examination Timetable" },
      { key: "internal-marks", label: "Internal Marks" },
      { key: "result", label: "Results" },
      { key: "credit", label: "Credit & Grade Point Sheet" },
    ],
  },
  {
    key: "syllabus",
    label: "Syllabus",
    route: "/syllabus",
    subsections: [
      { key: "2026", label: "Syllabus 2026", note: "NEP 2.0 – First Year / Part I" },
      { key: "2023", label: "Syllabus 2023", note: "NEP 2023 pattern" },
    ],
  },
  {
    key: "naac",
    label: "NAAC",
    route: "/iqac/naac",
    subsections: [
      { key: "composition", label: "Composition of the IQAC" },
      { key: "calendar", label: "Academic Calender" },
      { key: "aqar", label: "Annual Quality Assurance Report (AQAR)" },
      { key: "minutes", label: "Minutes of Meeting" },
      { key: "accreditation", label: "Accreditation Details" },
      { key: "third", label: "Third Cycle" },
      { key: "practices", label: "Best Practices and Institutional Distinctiveness" },
      { key: "videos", label: "NAAC Visit Videos" },
      { key: "results", label: "NAAC Results" },
      { key: "aqardocs", label: "AQAR Documents" },
      { key: "survey", label: "Student Satisfaction Survey" },
    ],
  },
  {
    key: "nirf",
    label: "NIRF",
    route: "/iqac/nirf",
    subsections: [
      { key: "2026", label: "NIRF 2026" },
      { key: "2025", label: "NIRF 2025" },
      { key: "2024", label: "NIRF 2024" },
      { key: "general", label: "General" },
    ],
  },
];

const FALLBACK_ORDER = 1000;

const normalise = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function sectionByKey(key) {
  return SECTIONS.find((section) => section.key === key) ?? null;
}

export function sectionLabel(key) {
  return sectionByKey(key)?.label ?? key ?? "";
}

export function subsectionLabel(sectionKey, subsectionKey) {
  const section = sectionByKey(sectionKey);
  return section?.subsections.find((subsection) => subsection.key === subsectionKey)?.label ?? subsectionKey ?? "";
}

/** One public document item, in the shape the pages render. */
export function toDocumentItem(item) {
  const file = item?.attachments?.[0] ?? null;
  return {
    id: item?.id,
    section: item?.meta?.section ?? "",
    subsection: item?.meta?.subsection ?? "",
    programme: item?.meta?.programme ?? "",
    year: item?.meta?.year ?? "",
    faculty: item?.meta?.faculty ?? "",
    linkLabel: item?.meta?.linkLabel ?? "",
    order: Number(item?.meta?.order) || FALLBACK_ORDER,
    label: item?.title ?? "",
    description: item?.summary ?? "",
    date: item?.publishedAt ?? item?.updatedAt ?? null,
    url: file?.url ?? item?.imageUrl ?? "",
    mimeType: file?.mimeType ?? "",
    sizeBytes: Number(file?.sizeBytes ?? 0),
    source: "database",
    raw: item,
  };
}

const keyOf = (item) => normalise(item?.programme || item?.label);

/**
 * Published database documents for one section/subsection, with the page's built-in
 * list as fallback. A database item replaces a fallback with the same programme/label;
 * otherwise it is appended. Sorted by meta.order, then label.
 *
 * @param {string} section canonical section key
 * @param {string} [subsection] canonical subsection key; omit for the whole section
 * @param {Array} items all loaded document items (already mapped or raw API items)
 * @param {Array} fallback [{ label, url, programme?, description?, order? }]
 */
export function mergeSectionDocuments(section, subsection, items = [], fallback = []) {
  const databaseItems = (items ?? [])
    .map((item) => (item?.section === undefined ? toDocumentItem(item) : item))
    .filter((item) => item.section === section && (!subsection || item.subsection === subsection) && item.url);

  const used = new Set();
  const merged = (fallback ?? []).map((entry) => {
    const match = databaseItems.find((item) => !used.has(item) && keyOf(item) === keyOf(entry));
    if (match) {
      used.add(match);
      return match;
    }
    return { order: FALLBACK_ORDER, programme: "", description: "", source: "static", ...entry };
  });

  for (const item of databaseItems) {
    if (!used.has(item)) merged.push(item);
  }

  return merged.sort(
    (a, b) => (a.order ?? FALLBACK_ORDER) - (b.order ?? FALLBACK_ORDER)
      || String(a.label ?? "").localeCompare(String(b.label ?? "")),
  );
}

/** Published documents for a section (all subsections), plus the initial-load flag. */
export function useSectionDocumentsState(section) {
  const { data, loading } = useApiData(
    () => fetchAllPublic("document")
      .then((items) => (items ?? []).map(toDocumentItem))
      .catch(() => []),
    section,
  );
  return { documents: (data ?? []).filter((item) => item.section === section && item.url), loading };
}

/** Published documents for a section (all subsections), for the public pages. */
export function useSectionDocuments(section) {
  return useSectionDocumentsState(section).documents;
}
