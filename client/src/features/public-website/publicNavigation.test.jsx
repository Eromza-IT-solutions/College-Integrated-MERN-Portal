import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PublicLayout from "./PublicLayout";
import { filterToppersByStream, groupProgrammes } from "./publicCatalogApi";

// The Departments menu stays a compact three-item faculty list. The individual
// departments are listed on each faculty page, not in the header.

describe("Departments menu", () => {
  it("shows only the three faculty links", async () => {
    window.scrollTo = vi.fn();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<div>home page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Departments/i }));

    const facultyLinks = screen.getAllByRole("link", { name: /^Faculty of/ });
    expect(facultyLinks).toHaveLength(3);
    expect(facultyLinks.map((link) => link.textContent.trim())).toEqual([
      "Faculty of Arts",
      "Faculty of Commerce",
      "Faculty of Science",
    ]);
    expect(facultyLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/departments/arts",
      "/departments/commerce",
      "/departments/science",
    ]);
  });
});

describe("home-page programme groups", () => {  it("puts every catalogue course in exactly one of the two admission tabs", () => {
    const groups = groupProgrammes([
      {
        programs: [
          { name: "B.Sc. Computer Science", level: "Undergraduate" },
          { name: "M.Sc. Computer Science", level: "Post Graduate" },
          { name: "Ph.D. in Physics", level: "Ph.D." },
          { name: "Certificate in Urdu", level: "Certificate Course" },
          { name: "Diploma in French", level: "UG Diploma" },
          { name: "Advanced Diploma", level: "PG Diploma" },
          { name: "Post-Doctoral Fellowship", level: "Post-Doctoral" },
        ],
      },
    ]);

    expect(groups.ug).toEqual([
      "B.Sc. Computer Science",
      "Certificate in Urdu",
      "Diploma in French",
    ]);
    expect(groups.pg).toEqual([
      "M.Sc. Computer Science",
      "Ph.D. in Physics",
      "Advanced Diploma",
      "Post-Doctoral Fellowship",
    ]);
    expect(groups.ug.length + groups.pg.length).toBe(7);
  });

  it("does not repeat the same course offered by two departments", () => {
    const groups = groupProgrammes([
      { programs: [{ name: "B.Com.", level: "Undergraduate" }] },
      { programs: [{ name: "B.Com.", level: "Undergraduate" }] },
    ]);
    expect(groups.ug).toEqual(["B.Com."]);
  });
});

describe("home-page topper filter", () => {
  const toppers = [
    { name: "Arts Star", stream: "Arts" },
    { name: "Science Star", stream: "Science" },
    { name: "Legacy Star", stream: null },
  ];

  it("shows every stream, including legacy toppers, under All", () => {
    expect(filterToppersByStream(toppers)).toHaveLength(3);
    expect(filterToppersByStream(toppers, "All")).toHaveLength(3);
  });

  it("narrows the home page to one stream without leaking other streams", () => {
    expect(filterToppersByStream(toppers, "Science").map((topper) => topper.name)).toEqual([
      "Science Star",
    ]);
  });
});
