// Home page admissions list: the programmes of the academic catalogue, a few at a glance, and "View All" opens the
// full list for UG and PG.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({ fetchPublicContent: vi.fn(), fetchPublicCatalog: vi.fn(), fetchPublicToppers: vi.fn() }));
vi.mock("../../services/websiteApi", async (original) => ({ ...(await original()), fetchPublicContent: api.fetchPublicContent }));
vi.mock("./publicCatalogApi", async (original) => ({
  ...(await original()),
  fetchPublicCatalog: api.fetchPublicCatalog,
  fetchPublicToppers: api.fetchPublicToppers,
}));

import CollegeHome from "./HomePage";

const UG = ["B.A.", "B.Com.", "B.Sc.", "B.Sc. CA", "B.Sc. CS", "B.Com. (CA)", "B.Com. BM"];
const PG = ["M.Com.", "M.Sc. Mathematics", "M.Sc. Chemistry", "M.A. English", "M.A. Urdu", "M.A. Economics"];
const catalogue = (ug, pg) => [
  { name: "Department", programs: [...ug.map((name) => ({ name, level: "Undergraduate" })), ...pg.map((name) => ({ name, level: "Postgraduate" }))] },
];

const list = () => {
  const heading = screen.getByRole("heading", { name: /(Undergraduate|Postgraduate) Programmes/ });
  return within(heading.closest("div.overflow-hidden")).getAllByRole("listitem").map((li) => li.textContent.trim());
};

beforeEach(() => {
  api.fetchPublicContent.mockResolvedValue({ items: [] });
  api.fetchPublicToppers.mockResolvedValue([]);
  api.fetchPublicCatalog.mockResolvedValue(catalogue(UG, PG));
});

const renderHome = (url = "/") => render(<MemoryRouter initialEntries={[url]}><CollegeHome /></MemoryRouter>);

describe("Admissions programmes on the home page", () => {
  it("shows 4 undergraduate programmes first and all of them after View All", async () => {
    renderHome();
    await waitFor(() => expect(list()).toEqual(UG.slice(0, 4)));
    expect(screen.getByText(`${UG.length} programmes`)).toBeInTheDocument();

    const button = screen.getByRole("button", { name: /View All 7 Programmes/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(list()).toEqual(UG);

    fireEvent.click(screen.getByRole("button", { name: /Show Less/ }));
    expect(list()).toEqual(UG.slice(0, 4));
  });

  it("postgraduate works the same way, and switching tabs starts again from the short list", async () => {
    renderHome();
    await waitFor(() => expect(list()).toEqual(UG.slice(0, 4)));
    fireEvent.click(screen.getByRole("button", { name: /View All/ }));
    expect(list()).toHaveLength(UG.length);

    fireEvent.click(screen.getByRole("tab", { name: "Postgraduate" }));
    expect(list()).toEqual(PG.slice(0, 4));
    fireEvent.click(screen.getByRole("button", { name: /View All 6 Programmes/ }));
    expect(list()).toEqual(PG);
  });

  it("a list of 4 or fewer shows everything and no View All button", async () => {
    api.fetchPublicCatalog.mockResolvedValue(catalogue(UG.slice(0, 3), []));
    renderHome();
    await waitFor(() => expect(list()).toEqual(UG.slice(0, 3)));
    expect(screen.queryByRole("button", { name: /View All/ })).toBeNull();
  });

  it("the ?programme=pg link opens the postgraduate tab with the short list", async () => {
    renderHome("/?programme=pg");
    await waitFor(() => expect(list()).toEqual(PG.slice(0, 4)));
    expect(screen.getByRole("button", { name: /View All 6 Programmes/ })).toBeInTheDocument();
  });
});
