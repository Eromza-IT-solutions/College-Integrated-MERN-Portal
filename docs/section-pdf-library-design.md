# Section PDF Library — Design

Status: Phase 1 and Phase 2 implemented (frontend only); Phases 3–4 are still proposals.
Scope: let the Website Admin upload a PDF (or link an existing one) for a specific
public section and have it appear, and be downloadable, in exactly that section.

Implementation notes:
- Phase 1: `client/src/features/public-website/sectionDocuments.js`
  (registry + merge + hook), `client/src/features/admin/website/SectionPdfLibrary.jsx`
  (new `/website-admin/documents` screen), and the Examinations public page.
- Phase 2: the same hook now also feeds Prospectus/admissions, Syllabus, NAAC and NIRF;
  Syllabus documents carry an optional `meta.year` (fy/sy/ty) so they land in the right
  column. No backend, schema, route or permission change was needed.

## 1. Why

Today the download links on the public pages are hard-coded in the page files:

| Page | Route | Source of the files |
|---|---|---|
| Prospectus / admissions | `/prospectus` | `TABS[].file` in `Prospectus.jsx` (external `PDF_BASE`) |
| Examinations | `/examination` | `HANDBOOKS`, `NOTICES`, `TIMETABLES`, `INTERNAL_MARKS`, `RESULTS` in `Examination.jsx` |
| Syllabus | `/syllabus` | `syllabusData.js` (year × programme links) |
| NAAC | `/iqac/naac` | `TABS[].docs[]` in `NAACPage.jsx` |
| NIRF | `/iqac/nirf` | `DOCS[]` in `NIRFPage.jsx` |

The Website Admin can upload documents (`GalleryAndDocuments.jsx` → `WebsiteContent` type
`document`), but **no public page reads them**. So an uploaded PDF currently goes nowhere.
This design closes that gap without changing the model or the backend.

Key finding: `WebsiteContent` type `document` already stores everything needed
(`title`, `summary`, `category`, `attachments[]`, `meta`, publish state). Documents are
served from `/api/v1/website/files/:name` and are already validated on upload (magic-byte
check, type allowlist, 10 MB limit). **No backend, schema, route or permission change is
required.**

## 2. Decisions

1. Reuse `WebsiteContent` type `document`; do not add a new content type.
2. Put the routing in `meta`, not in `category` (`category` stays a human label):
   - `meta.section` — canonical public section key.
   - `meta.subsection` — canonical tab/group key inside that section.
   - `meta.programme` — optional programme/course name (syllabus, exam handbooks).
   - `meta.order` — optional display order (numeric string, lower first).
3. One file per document (`attachments[0]`). A second PDF is a second document.
4. Section/subsection keys come from one shared registry so the admin dropdown and the
   public lookup can never drift apart.
5. The public pages keep their current hard-coded lists as a fallback and merge published
   DB documents over them, exactly like `useDepartmentContent` does today.
6. The admin UI is a dedicated **Section PDF Library** screen (recommended) rather than a
   third tab inside Gallery & Documents, because grouping + ordering + subsections do not
   fit the flat media table.

## 3. Data model (existing `WebsiteContent`, type `document`)

Example document:

```json
{
  "type": "document",
  "title": "B.A. English Syllabus 2026",
  "summary": "NEP 2.0 - First Year / Part I",
  "category": "Syllabus",
  "attachments": [
    {
      "name": "ba-english-2026.pdf",
      "url": "/api/v1/website/files/3f9a....pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133
    }
  ],
  "meta": {
    "section": "syllabus",
    "subsection": "2026",
    "programme": "B.A. English",
    "order": "10"
  },
  "status": "published",
  "isPublic": true,
  "publishedAt": "2026-12-01T00:00:00.000Z"
}
```

Field rules:
- `title` = the label shown on the public page (required).
- `attachments[0].url` = either an uploaded file path (`/api/v1/website/files/...`) or an
  `https://` link to an existing college PDF. Both pass the model's URL validator.
- `status: published` + `isPublic: true` + `publishedAt <= now` = visible.
- `meta.order` sorts items; missing sorts last. `isPinned` sorts first if used.

## 4. Section registry (single source of truth)

New module: `client/src/features/public-website/sectionDocuments.js`.

```js
export const SECTIONS = [
  { key: "admissions",   label: "Admissions / Prospectus", route: "/prospectus",
    subsections: [
      { key: "eligibility",  label: "Eligibility & Documents" },
      { key: "programmes",   label: "Programmes Offered" },
      { key: "outcomes",     label: "Programme Outcomes" },
      { key: "diploma",      label: "Diploma & Certificate Courses" },
      { key: "scholarships", label: "Scholarships" },
      { key: "abc",          label: "ABC ID Creation Steps" },
      { key: "katta",        label: "Career Katta" },
      { key: "insurance",    label: "Insurance" },
    ] },
  { key: "examinations", label: "Examinations", route: "/examination",
    subsections: [
      { key: "handbook",       label: "Handbook" },
      { key: "notice",         label: "Notices" },
      { key: "timetable",      label: "Timetables" },
      { key: "internal-marks", label: "Internal Marks" },
      { key: "result",         label: "Results" },
    ] },
  { key: "syllabus", label: "Syllabus", route: "/syllabus",
    subsections: [
      { key: "2026", label: "Syllabus 2026" },
      { key: "2023", label: "Syllabus 2023" },
    ] },
  { key: "naac", label: "NAAC", route: "/iqac/naac",
    subsections: [
      { key: "composition",  label: "Composition of the IQAC" },
      { key: "calendar",     label: "Academic Calender" },
      { key: "aqar",         label: "Annual Quality Assurance Report (AQAR)" },
      { key: "minutes",      label: "Minutes of Meeting" },
      { key: "accreditation",label: "Accreditation Details" },
      { key: "third",        label: "Third Cycle" },
      { key: "practices",    label: "Best Practices and Institutional Distinctiveness" },
      { key: "videos",       label: "NAAC Visit Videos" },
      { key: "results",      label: "NAAC Results" },
      { key: "aqardocs",     label: "AQAR Documents" },
      { key: "survey",       label: "Student Satisfaction Survey" },
    ] },
  { key: "nirf", label: "NIRF", route: "/iqac/nirf",
    subsections: [
      { key: "2026", label: "NIRF 2026" },
      { key: "2025", label: "NIRF 2025" },
      { key: "2024", label: "NIRF 2024" },
      { key: "general", label: "General" },
    ] },
];
```

Helpers exported by the same module:
- `sectionByKey(key)`, `subsectionLabel(sectionKey, subsectionKey)`.
- `useSectionDocuments(section, subsection?)` — loads published `document` content, filters
  by `meta.section`/`meta.subsection`, merges with an optional static fallback list, sorts.

## 5. Admin screen

Route: `/website-admin/documents` (new nav item "Section PDF Library"). Reuses the existing
`CHeader`/`CSidebar` shell and the visual language of Gallery & Documents.

```
+--------------------------------------------------------------------------------------+
|  Section PDF Library                                            [+ Upload PDF]        |
|  Put a PDF under the exact public section where visitors should find it.             |
+--------------------------------------------------------------------------------------+
| Sections                 |  Examinations                         Search [________]  |
|  Admissions / Prospectus |  Sub-section: [All v]  Status: [All v]                   |
|  Examinations      (12)  |----------------------------------------------------------|
|  Syllabus          (40)  |  Title                      Section > Sub   Size  Order  |
|  IQAC              (8)   |  B.A. Handbook 2026         Examinations 1.2MB  10     |
|  NAAC              (15)  |    [Download] [Preview] [Edit] [Unpublish] [Delete]      |
|  NIRF              (5)   |  Exam Timetable Oct 2026    Examinations  300KB  20     |
|                          |    ...                                                    |
+--------------------------------------------------------------------------------------+
```

Upload / edit dialog:
1. **Section** (required select, from `SECTIONS`).
2. **Sub-section** (select, options follow the chosen section).
3. **Label** (required; `title`).
4. **Programme / course** (optional; shown for syllabus and exam handbooks).
5. **Description** (optional; `summary`).
6. **File** (required): drag-drop or pick. Uses the existing `POST /website/uploads`
   and stores `attachments:[{ name,url,mimeType,sizeBytes }]`. Or paste an `https://` URL.
7. **Display order** (optional number; `meta.order`).
8. **Publish now** toggle (`status published` vs `draft`).
9. Save → `POST/PATCH /website/content`.

Behaviours:
- List grouped/collapsible by section, then sub-section, ordered by `meta.order`.
- Row actions: Download, Preview (existing preview modal/new tab), Edit, Publish/Unpublish,
  Delete (with confirm). Uses the existing `publishContent`/`unpublishContent`/`removeContent`.
- Empty state: "No PDFs in this section yet" + Upload.
- Validation: label + file required; section + sub-section must exist in the registry;
  file type/size enforced by the upload endpoint.
- Counts per section in the left rail.

No new API calls: `fetchContent("document")`, `createContent`, `updateContent`,
`publishContent`, `unpublishContent`, `removeContent`, `uploadWebsiteFile` all exist.

## 6. Public rendering

Shared component: `SectionDocumentList`.
- Inputs: `sectionKey`, `subsectionKey?`, `fallback[]`, `title?`.
- Renders a list of rows: file icon, label, optional description, size, **Download** button
  (`<a href={url} download>`), optional **Open** (new tab).
- If the subsection resolves to one document, it can render inline (reuse `PdfViewer` from
  `IQACShared.jsx`) and still show Download; if several, show the list.
- When the DB has no matching document, render `fallback` unchanged, so nothing disappears
  before the wizard is used.

Merge rules (mirror `useDepartmentContent`):
- Match key = normalised `meta.programme` when present, else normalised label
  (so a syllabus/handbook upload replaces the row for that programme).
- A DB document replaces a fallback item with the same key; otherwise it is appended.
- Sort: `Number(meta.order) || 1000`, then label.

Per-page mapping:
- **Prospectus** (`Prospectus.jsx`): for each `TABS` entry of `type:"pdf"`, look up
  `section="admissions"`, `subsection=tab.id`; show DB documents as the viewer source or a
  list; keep the static `file` as fallback.
- **Examinations**: `HANDBOOKS` → `subsection:"handbook"`, `meta.programme=course`;
  `NOTICES` → `"notice"`, `TIMETABLES` → `"timetable"`, `INTERNAL_MARKS` → `"internal-marks"`,
  `RESULTS` → `"result"`.
- **Syllabus**: join `meta.subsection` (year) × `meta.programme` into the existing
  `SYLLABUS_SETS` grid; unmatched programmes keep their static cells.
- **NAAC**: `TABS[].docs[]` → `section:"naac"`, `subsection:tab.id`,
  `meta.group` for the sub-heading.
- **NIRF**: `DOCS[]` → `section:"nirf"`, `meta.subsection=year`.

## 7. Download behaviour

- Uploaded PDFs are already served inline with `Content-Type: application/pdf` and
  `X-Content-Type-Options: nosniff`.
- The Download control uses `<a href={url} download>`; on the same origin this saves the
  file. For external `https://` fallbacks the browser may open it instead — acceptable.
- Non-PDF documents (docx/xlsx/pptx) are already sent as `attachment` by the file route.

## 8. Permissions and audit

- `document` already maps to the `publicPages` resource (`WEBSITE_CONTENT_RESOURCE`).
- `websiteAdmin` and `superAdmin` already hold `create`/`update`/`delete` scope `all` on
  `publicPages`. **No permission-matrix change.**
- Uploads and content changes are already audited (`websiteFileUploaded`,
  `websiteContentCreated/Updated`).

## 9. Rollout

1. **Phase 1 — pilot (frontend only).** Registry + `useSectionDocuments` + the admin
   Section PDF Library + wire the **Examinations** page. Verify upload → public render →
   download → unpublish removes it.
2. **Phase 2 — implemented.** Wire Prospectus/admissions, Syllabus, NAAC, NIRF to the
   same registry and hook, keeping each page's hard-coded list as fallback.
3. **Phase 3 (optional).** Backfill the current hard-coded PDFs as `document` records
   (external `https://` URLs) so the admin list starts populated; then remove the static
   lists when the DB is confirmed complete.
4. **Phase 4.** Ordering/pinning polish and empty-state copy.

## 10. Open decisions

- Dedicated screen (recommended) vs a third tab in Gallery & Documents.
- Final section/subsection keys — the table in §4 is the proposed starting list.
- Whether to copy the existing external PDFs locally (uploads) or link them as `https://`.
- Ordering by `meta.order` (proposed) or by `isPinned` + publish date only.

## 11. Acceptance criteria

- A Website Admin can upload a PDF, choose section + sub-section, and publish it.
- The PDF appears under exactly that section/sub-section on the public site and downloads.
- Unpublishing or deleting removes it from the public site.
- When the DB has no matching documents, the existing hard-coded files still render.
- No backend, schema, route or permission change is required for Phase 1–2.
- Client lint, tests and build pass; the existing gallery/documents screen keeps working.
