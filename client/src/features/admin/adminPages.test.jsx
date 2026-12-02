import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/admissionAdminApi", async () => {
  const { createAdmissionApiMock } = await import("../../test/admissionApiFixture");
  return createAdmissionApiMock();
});

vi.mock("../../services/adminApi", async () => {
  const { createAdminApiMock } = await import("../../test/adminApiFixture");
  return createAdminApiMock();
});

import ManageApplications from "./admission/ManageApplications";
import FeesPayments from "./admission/FeesPayments";
import ExamSessions from "./examination/ExamSessions";
import MarksAndResults from "./examination/MarksAndResults";
import ManageContent from "./website/ManageContent";
import NoticesAndAnnouncements from "./website/NoticesAndAnnouncements";

afterEach(cleanup);

function renderPage(page) {
  render(<MemoryRouter>{page}</MemoryRouter>);
}

describe("primary admin pages", () => {
  it("renders website content management", () => {
    renderPage(<ManageContent />);
    expect(
      screen.getByRole("heading", { name: "Manage Website Content" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Content Overview")).toBeInTheDocument();
  });

  it("renders website notices", () => {
    renderPage(<NoticesAndAnnouncements />);
    expect(
      screen.getByRole("heading", { name: "Notices & Announcements" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Total Notices")).toBeInTheDocument();
  });

  it("renders admission applications", async () => {
    renderPage(<ManageApplications />);
    expect(
      screen.getByRole("heading", { name: "Manage Applications" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Application Overview")).toBeInTheDocument();
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
  });

  it("renders admission fees and payments", async () => {
    renderPage(<FeesPayments />);
    expect(
      screen.getByRole("heading", { name: "Fees & Payments Management" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Payment Highlights")).toBeInTheDocument();
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
  });

  it("renders examination sessions", () => {
    renderPage(<ExamSessions />);
    expect(
      screen.getByText(/Create, organize and monitor examination sessions/),
    ).toBeInTheDocument();
  });

  it("renders marks and results", async () => {
    renderPage(<MarksAndResults />);
    expect(
      screen.getByText(/Enter, verify and publish student marks/),
    ).toBeInTheDocument();
    expect(await screen.findByText("Fatima Khan")).toBeInTheDocument();
  });
});