import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../services/adminApi", async () => {
  const { createAdminApiMock } = await import("../../../test/adminApiFixture");
  return createAdminApiMock();
});

import { enterMarks, fetchResults, publishResult } from "../../../services/adminApi";
import MarksAndResults from "./MarksAndResults";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage() {
  render(
    <MemoryRouter>
      <MarksAndResults />
    </MemoryRouter>,
  );
}

describe("MarksAndResults", () => {
  it("renders API-backed result sheets", async () => {
    renderPage();

    expect(await screen.findByText("Fatima Khan")).toBeInTheDocument();
    expect(screen.getByText("2024A001")).toBeInTheDocument();
    expect(screen.getByText(/87%/)).toBeInTheDocument();
    expect(screen.getAllByText(/ready to publish/i).length).toBeGreaterThan(0);
  });

  it("saves marks with canonical subject and mark fields", async () => {
    renderPage();

    fireEvent.click(await screen.findByTitle("Enter marks"));

    const dialog = screen.getByRole("dialog");

    fireEvent.change(
      within(dialog).getByRole("spinbutton", {
        name: /Internal marks/i,
      }),
      { target: { value: "38" } },
    );

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Save marks",
      }),
    );

    await waitFor(() => {
      expect(enterMarks).toHaveBeenCalledWith(
        "result-1",
        expect.arrayContaining([
          expect.objectContaining({
            subjectId: "sub-1",
            absent: false,
            internalMarks: 38,
            externalMarks: 52,
            maxInternal: 40,
            maxExternal: 60,
          }),
        ]),
      );
    });
  });

  const line = (n, over = {}) => ({ subjectId: `s${n}`, code: `CS-${n}`, name: `Subject ${n}`, maxInternal: 40, maxExternal: 60, absent: false, status: "pending", ...over });
  const blankSheet = {
    _id: "result-2", examId: "exam-1", examFormId: "form-2", enrollmentNumber: "2024A002", fullName: "Sample Student", semester: 5,
    totalObtained: 0, totalMax: 0, percentage: null, isComplete: false, isPublished: false,
    lines: [line(1), line(2), line(3, { isBacklog: true })],
  };
  const openSheet = async () => {
    fetchResults.mockResolvedValueOnce([blankSheet]);
    renderPage();
    fireEvent.click(await screen.findByTitle("Enter marks"));
    return within(screen.getByRole("dialog"));
  };
  const type = (dialog, name, value) => fireEvent.change(dialog.getByRole("spinbutton", { name }), { target: { value } });

  it("lists every subject of the exam form with its code, and fails internal marks below 14", async () => {
    const dialog = await openSheet();
    expect(dialog.getByText(/B\.Sc\. Computer Science · Third Year · Semester V · 2026-27/)).toBeInTheDocument();
    ["CS-1", "CS-2", "CS-3", "Subject 1", "Subject 2", "Subject 3"].forEach((text) => expect(dialog.getByText(text)).toBeInTheDocument());
    expect(dialog.getByText("Backlog paper")).toBeInTheDocument();

    type(dialog, "CS-1 internal marks", "13.5");
    type(dialog, "CS-1 external marks", "60");
    expect(dialog.getByText("Fail · Backlog")).toBeInTheDocument();
    type(dialog, "CS-1 internal marks", "14");
    expect(dialog.getByText("Pass")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("checkbox", { name: "CS-2 absent" }));
    expect(dialog.getByRole("spinbutton", { name: "CS-2 internal marks" })).toBeDisabled();

    fireEvent.click(dialog.getByRole("button", { name: "Save marks" }));
    await waitFor(() => expect(enterMarks).toHaveBeenCalledTimes(1));
    const [, entries] = enterMarks.mock.calls[0];
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ subjectId: "s1", absent: false, internalMarks: 14, externalMarks: 60 });
    expect(entries[1]).toMatchObject({ subjectId: "s2", absent: true, internalMarks: undefined, externalMarks: undefined });
    expect(entries[2]).toMatchObject({ subjectId: "s3", absent: false, internalMarks: undefined, externalMarks: undefined });
  });

  it("refuses marks above the maximum, and keeps the window open when saving fails", async () => {
    const dialog = await openSheet();
    type(dialog, "CS-1 internal marks", "41");
    fireEvent.click(dialog.getByRole("button", { name: "Save marks" }));
    expect((await dialog.findByRole("alert")).textContent).toContain("CS-1: internal marks must be between 0 and 40");
    expect(enterMarks).not.toHaveBeenCalled();

    type(dialog, "CS-1 internal marks", "20");
    enterMarks.mockRejectedValueOnce(new Error("Server is busy"));
    fireEvent.click(dialog.getByRole("button", { name: "Save marks" }));
    expect(await dialog.findByText("Server is busy")).toBeInTheDocument();
    expect(dialog.getByRole("spinbutton", { name: "CS-1 internal marks" })).toHaveValue(20);
  });

  it("a sheet with missing marks shows no grade and cannot be published", async () => {
    fetchResults.mockResolvedValueOnce([blankSheet]);
    renderPage();
    fireEvent.click(await screen.findByTitle("Publish result"));
    expect(within(screen.getByRole("dialog")).getByText(/Enter all marks/)).toBeInTheDocument();
    expect(screen.queryByText("Fail")).toBeNull();
    expect(publishResult).not.toHaveBeenCalled();
  });

  it("publishes a result from the confirmation dialog", async () => {
    renderPage();

    fireEvent.click(await screen.findByTitle("Publish result"));

    const dialog = screen.getByRole("dialog");

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Publish result",
      }),
    );

    await waitFor(() => {
      expect(publishResult).toHaveBeenCalledWith("result-1");
    });
  });
});