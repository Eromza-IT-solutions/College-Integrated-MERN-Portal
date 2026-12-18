import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({ value: null }));
vi.mock("./TeacherShared", async (original) => ({
  ...(await original()),
  useTeacher: () => ctx.value,
  PageShell: ({ children }) => <div>{children}</div>,
}));

import TeacherDashboard from "./TeacherDashboard";

afterEach(cleanup);

const CLASS = (id) => ({ id, group: id, subject: `Subject ${id}`, name: `Class ${id}`, sem: 1, room: "1" });
const STUDENTS = [{ id: "s1" }, { id: "s2" }];
const show = (classes, attendance) => {
  ctx.value = {
    classes, attendance, timetable: [], studentsOf: () => STUDENTS, teacher: { name: "Asha" }, marksLocked: {}, duties: [], leaves: [],
    notices: [], readNotices: new Set(), now: new Date("2026-12-17T10:00:00"),
  };
  const { container } = render(<MemoryRouter><TeacherDashboard /></MemoryRouter>);
  expect(container.textContent).not.toContain("NaN");
  return screen.getByText("Average attendance").closest(".stat").textContent;
};

it("a teacher without classes sees no average instead of NaN%", () => {
  expect(show([], {})).toContain("No attendance marked yet");
});

it("classes without any attendance marked show no average, not 0%", () => {
  const card = show([CLASS("a")], {});
  expect(card).toContain("No attendance marked yet");
  expect(card).not.toContain("0%");
});

it("the average counts only classes whose attendance was marked", () => {
  const card = show([CLASS("a"), CLASS("b")], { a: { "2026-12-16": { s1: "P", s2: "P" } } });
  expect(card).toContain("100%");
  expect(card).toContain("Minimum required 75%");
});
