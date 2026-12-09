import { describe, expect, it } from "vitest";
import { mergeSectionDocuments, sectionByKey, subsectionLabel, toDocumentItem } from "./sectionDocuments";

const apiDocument = (over) => ({
  id: "doc1",
  title: "Handbook",
  summary: null,
  category: "Examinations",
  publishedAt: "2026-12-01T00:00:00.000Z",
  meta: { section: "examinations", subsection: "handbook" },
  attachments: [{ name: "handbook.pdf", url: "/api/v1/website/files/a.pdf", mimeType: "application/pdf", sizeBytes: 1024 }],
  ...over,
});

describe("sectionDocuments", () => {
  it("exposes the registry for the admin dropdown and the public lookup", () => {
    expect(sectionByKey("examinations")?.label).toBe("Examinations");
    expect(subsectionLabel("examinations", "handbook")).toBe("Examination Handbook");
    expect(sectionByKey("nope")).toBeNull();
  });

  it("maps a stored document to the row the pages render", () => {
    const row = toDocumentItem(apiDocument({ meta: { section: "examinations", subsection: "handbook", programme: "BA", order: "5" } }));
    expect(row).toMatchObject({
      section: "examinations",
      subsection: "handbook",
      programme: "BA",
      order: 5,
      label: "Handbook",
      url: "/api/v1/website/files/a.pdf",
      sizeBytes: 1024,
      source: "database",
    });
  });

  it("replaces a fallback row with the same programme and appends new documents", () => {
    const documents = [
      toDocumentItem(apiDocument({ id: "d1", title: "BA Handbook 2026", meta: { section: "examinations", subsection: "handbook", programme: "BA" } })),
      toDocumentItem(apiDocument({ id: "d2", title: "New Programme Handbook", meta: { section: "examinations", subsection: "handbook", programme: "B.Sc." } })),
    ];
    const fallback = [
      { label: "BA", url: "", programme: "BA" },
      { label: "MA", url: "", programme: "MA" },
    ];

    const merged = mergeSectionDocuments("examinations", "handbook", documents, fallback);
    const labels = merged.map((row) => row.label);

    expect(labels).toContain("BA Handbook 2026"); // database replaced the BA fallback
    expect(labels).not.toContain("BA");
    expect(labels).toContain("MA"); // fallback kept
    expect(labels).toContain("New Programme Handbook"); // added
  });

  it("sorts by meta.order and then label, and ignores other sections", () => {
    const documents = [
      toDocumentItem(apiDocument({ id: "late", title: "Later", meta: { section: "examinations", subsection: "handbook", order: "20" } })),
      toDocumentItem(apiDocument({ id: "early", title: "Earlier", meta: { section: "examinations", subsection: "handbook", order: "10" } })),
      toDocumentItem(apiDocument({ id: "other", title: "Other section", meta: { section: "nirf", subsection: "2026" } })),
    ];

    const rows = mergeSectionDocuments("examinations", "handbook", documents, []);
    expect(rows.map((row) => row.label)).toEqual(["Earlier", "Later"]);
  });
});
