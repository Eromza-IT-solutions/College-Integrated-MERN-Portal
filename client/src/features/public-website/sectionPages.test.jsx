// Public pages merge Section PDF Library documents with their built-in lists.
// Only the HTTP layer is replaced, so these tests also cover the real API module.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("../../services/http", () => ({ default: http }));

import NAACPage from "./pages/NAACPage";
import NIRFPage from "./pages/NIRFPage";
import ProspectusPage from "./pages/Prospectus";
import SyllabusPage from "./pages/Syllabus";

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const documentItem = (over) => ({
  id: "doc1",
  type: "document",
  title: "Document",
  slug: "document",
  summary: null,
  imageUrl: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  meta: {},
  attachments: [{ name: "file.pdf", url: "/api/v1/website/files/a.pdf", mimeType: "application/pdf", sizeBytes: 1024 }],
  ...over,
});

// The hook always asks for type=document; every document carries its section in meta.
let documents = [];

beforeEach(() => {
  documents = [];
  http.get.mockImplementation((url, config) => {
    if (url === "/website/public") {
      const items = config.params.type === "document" ? documents : [];
      return ok({ items, total: items.length, page: 1, limit: 50 });
    }
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("section documents on the public pages", () => {
  it("adds a published NIRF document to the built-in list", async () => {
    documents = [
      documentItem({
        id: "n1",
        title: "NIRF 2026 Data",
        meta: { section: "nirf", subsection: "2026" },
      }),
    ];
    render(<MemoryRouter><NIRFPage /></MemoryRouter>);

    expect(await screen.findByText("NIRF 2026 Data")).toBeInTheDocument();
    expect(screen.getByText("Submitted Institute Data for NIRF '2022'")).toBeInTheDocument();
  });

  it("shows a published NAAC upload under its tab", async () => {
    documents = [
      documentItem({
        id: "a1",
        title: "NAAC Certificate 2026",
        meta: { section: "naac", subsection: "composition" },
      }),
    ];
    render(<MemoryRouter><NAACPage /></MemoryRouter>);

    expect(await screen.findByText("NAAC Certificate 2026")).toBeInTheDocument();
    expect(screen.getByText("IQAC COMPOSITION 2018-2019")).toBeInTheDocument();
  });

  it("shows an uploaded admissions PDF on the eligibility tab", async () => {
    documents = [
      documentItem({
        id: "e1",
        title: "Updated Eligibility List",
        meta: { section: "admissions", subsection: "eligibility" },
      }),
    ];
    render(<MemoryRouter><ProspectusPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Eligibility & Documents" }));

    expect(await screen.findByRole("link", { name: "Updated Eligibility List" })).toBeInTheDocument();
  });

  it("puts a syllabus document in the matching programme and year cell", async () => {
    documents = [
      documentItem({
        id: "s1",
        title: "BA English Updated 2026",
        meta: { section: "syllabus", subsection: "2026", faculty: "Faculty of Arts", programme: "BA English", year: "fy" },
      }),
    ];
    render(<MemoryRouter><SyllabusPage /></MemoryRouter>);

    // The faculty panels are built from the asynchronously loaded documents, so wait
    // for the button before clicking it.
    fireEvent.click(await screen.findByRole("button", { name: /Faculty of Arts/i }));

    expect(await screen.findByText("BA English Updated 2026")).toBeInTheDocument();
  });

  it("says nothing is published yet instead of showing an empty search message", async () => {
    render(<MemoryRouter><SyllabusPage /></MemoryRouter>);

    expect(await screen.findByText(/No syllabus documents have been published yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/No programme matches/i)).not.toBeInTheDocument();
  });

  it("keeps the search empty state when published syllabus documents exist", async () => {
    documents = [
      documentItem({
        id: "s2",
        title: "BSc Physics 2026",
        meta: { section: "syllabus", subsection: "2026", faculty: "Faculty of Science", programme: "BSc Physics", year: "fy" },
      }),
    ];
    render(<MemoryRouter><SyllabusPage /></MemoryRouter>);

    await screen.findByRole("button", { name: /Faculty of Science/i });
    fireEvent.change(screen.getByRole("searchbox", { name: /search programme/i }), {
      target: { value: "Chemistry" },
    });

    expect(await screen.findByText(/No programme matches “Chemistry”/i)).toBeInTheDocument();
  });
});
