import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchResults: vi.fn(), downloadResultPdf: vi.fn() }));
vi.mock("../../services/studentApi", () => api);

import Results from "./Results";

afterEach(cleanup);

const line = (subjectId, name, status, over = {}) => ({
  subjectId, code: subjectId, name, credits: 4, maxInternal: 40, maxExternal: 60,
  internalMarks: status === "pass" ? 32 : 10, externalMarks: status === "pass" ? 48 : 40, status, ...over,
});
const sheet = (semester, lines) => ({ _id: `r${semester}`, semester, isPublished: true, publishedAt: `2026-0${semester}-10T00:00:00.000Z`, lines });
const show = async (rows) => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }); // no counting animation
  api.fetchResults.mockResolvedValue(rows);
  render(<MemoryRouter><Results /></MemoryRouter>);
  await screen.findAllByText("Semester 1");
};

it("a paper the server marked failed is a backlog even when its total is above 40%", async () => {
  await show([sheet(1, [line("a", "Programming", "fail"), line("b", "Maths", "pass")])]);
  expect(screen.getByRole("alert").textContent).toContain("1 subject to clear: Programming");
});

it("a backlog paper passed later is no longer shown as to be cleared, and does not change the new semester's SGPA", async () => {
  await show([
    sheet(1, [line("a", "Programming", "fail"), line("b", "Maths", "pass")]),
    sheet(2, [line("c", "Databases", "pass"), line("a", "Programming", "pass", { isBacklog: true, internalMarks: 20, externalMarks: 30 })]),
  ]);
  fireEvent.click(screen.getByRole("tab", { name: /Semester 1/ }));
  await screen.findAllByText("Passed");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getAllByText("9.00").length).toBeGreaterThan(0); // Semester 2: Databases only
});

it("shows the grade and points the server gave, also for a pass just under 40% in total", async () => {
  await show([sheet(1, [
    line("a", "Programming", "pass", { internalMarks: 14, externalMarks: 24, grade: "P", gradePoint: 4 }),
    line("b", "Maths", "fail", { internalMarks: undefined, externalMarks: undefined, absent: true, grade: "AB", gradePoint: 0 }),
  ])]);
  const row = (name) => screen.getAllByText(name).map((el) => el.closest("tr")).find(Boolean).textContent;
  expect(row("Programming")).toMatch(/PPassed$/);
  expect(row("Maths")).toMatch(/ABFailed$/);
  expect(screen.getAllByText("2.00").length).toBeGreaterThan(0); // SGPA (4 x 4 + 4 x 0) / 8
});

it("\"Fill exam form\" in the backlog alert opens the exam form", async () => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  api.fetchResults.mockResolvedValue([sheet(1, [line("a", "Programming", "fail")])]);
  const onNavigate = vi.fn();
  render(<MemoryRouter><Results onNavigate={onNavigate} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /Fill exam form/ }));
  expect(onNavigate).toHaveBeenCalledWith("examinations/examination-form");
});
