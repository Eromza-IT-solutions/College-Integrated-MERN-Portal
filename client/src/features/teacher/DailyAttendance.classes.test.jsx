import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import DailyAttendance from "./DailyAttendance";

const slot = (over) => ({
  slotId: "s1", programId: "p1", programName: "B.C.A.", yearOfStudy: 1, className: "F.Y. B.C.A.", semester: 1, division: "A",
  subjectId: "sub1", subjectCode: "BCA101", subjectName: "Programming in C", dayOfWeek: 1, period: 1, ...over,
});

vi.mock("../../services/academicsService", async (orig) => ({
  ...(await orig()),
  getAttendanceOptions: vi.fn(async () => ({
    editDays: 7,
    slots: [
      slot({}),
      slot({ slotId: "s2", semester: 2, subjectId: "sub2", subjectCode: "BCA201", subjectName: "Data Structures", dayOfWeek: 2 }),
      slot({ slotId: "s3", yearOfStudy: 2, className: "S.Y. B.C.A.", semester: 3, subjectId: "sub3", subjectCode: "BCA301", subjectName: "Java", division: "B" }),
    ],
  })),
}));

afterEach(cleanup);

describe("daily attendance: class = year of study of the teacher's own courses", () => {
  it("lists F.Y./S.Y. classes and only that class's subjects", async () => {
    render(<MemoryRouter><DailyAttendance /></MemoryRouter>);
    const classSelect = await screen.findByLabelText(/Select class/);
    await waitFor(() => expect(classSelect.querySelectorAll("option").length).toBe(3));
    expect([...classSelect.querySelectorAll("option")].slice(1).map((o) => o.textContent)).toEqual(["F.Y. B.C.A.", "S.Y. B.C.A."]);

    fireEvent.change(classSelect, { target: { value: "p1|1" } });
    const subject = screen.getByLabelText(/Select subject/);
    await waitFor(() => expect([...subject.querySelectorAll("option")].slice(1).map((o) => o.textContent))
      .toEqual(["BCA101 - Programming in C · Sem 1", "BCA201 - Data Structures · Sem 2"]));
  });
});
