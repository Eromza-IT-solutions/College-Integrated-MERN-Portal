import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

vi.mock("../../../services/admissionAdminApi", async () => {
  const { createAdmissionApiMock } = await import("../../../test/admissionApiFixture");
  return createAdmissionApiMock();
});

import AdmissionAdminDashboard from "./AdmissionAdminDashboard";

describe("AdmissionAdminDashboard", () => {
  it("renders admission metrics, applications, and program demand", async () => {
    render(
      <MemoryRouter>
        <AdmissionAdminDashboard />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", {
        name: "Welcome to Admission Dashboard!",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Dashboard Overview")).toBeInTheDocument();
    expect(screen.getByText("Application Overview")).toBeInTheDocument();
    expect(screen.getByText("Quick Actions")).toBeInTheDocument();
    expect(screen.getByText("Admission Fee Management")).toBeInTheDocument();
    // Counts come from the stats API, not hardcoded numbers.
    expect(await screen.findByText("Live admission data")).toBeInTheDocument();
    expect(screen.getAllByText("Academic Year 2026–27").length).toBeGreaterThan(0);
  });
});
