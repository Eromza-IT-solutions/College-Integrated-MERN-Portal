// Links to files the API serves (uploaded syllabus PDFs, gallery photos ...) must still open when the website and
// the API are hosted on different addresses.
import { describe, expect, it } from "vitest";
import { fileUrl, withFileUrls } from "./apiBase";

const PDF = "/api/v1/website/files/59fb2f2d405c885fd350a719.pdf";

describe("fileUrl", () => {
  it("leaves the link alone when the website and the API share one address", () => {
    expect(fileUrl(PDF, "/api/v1")).toBe(PDF);
    expect(fileUrl(PDF, "/api/v1/")).toBe(PDF);
  });

  it("points the link at the API server when the API has its own address", () => {
    expect(fileUrl(PDF, "https://api.college.edu/api/v1")).toBe("https://api.college.edu/api/v1/website/files/59fb2f2d405c885fd350a719.pdf");
    expect(fileUrl(PDF, "https://college.edu/backend/api/v1/")).toBe("https://college.edu/backend/api/v1/website/files/59fb2f2d405c885fd350a719.pdf");
  });

  it("never changes other links", () => {
    const base = "https://api.college.edu/api/v1";
    for (const link of ["https://old-site.edu/syllabus.pdf", "/assets/logo.png", "/api/v10/x", "api/v1/website/files/a.pdf", "", null, undefined]) {
      expect(fileUrl(link, base)).toBe(link);
    }
  });
});

describe("withFileUrls", () => {
  it("rewrites every server file link inside an API answer and keeps everything else", () => {
    const base = "https://api.college.edu/api/v1";
    const answer = {
      items: [
        {
          id: "1",
          title: "Arabic FY",
          meta: { section: "syllabus", order: 2 },
          attachments: [{ url: PDF, sizeBytes: 1200 }],
          imageUrl: "/assets/arabic.jpg",
          publishedAt: "2026-12-12T00:00:00.000Z",
        },
      ],
      total: 1,
    };

    const out = withFileUrls(answer, base);

    expect(out.items[0].attachments[0].url).toBe("https://api.college.edu/api/v1/website/files/59fb2f2d405c885fd350a719.pdf");
    expect(out.items[0].imageUrl).toBe("/assets/arabic.jpg");
    expect(out.items[0].meta).toEqual({ section: "syllabus", order: 2 });
    expect(out.total).toBe(1);
    expect(answer.items[0].attachments[0].url).toBe(PDF); // the original answer is not changed
  });
});
