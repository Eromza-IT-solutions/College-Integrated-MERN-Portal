// University Toppers talks to the real catalogue service; only the HTTP layer is replaced.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../services/http", () => ({ default: http }));

import Toppers from "./Toppers";

const HOME = { _id: "t1", name: "Memon Rooman", course: "M.Sc", stream: "Science", departmentId: null, year: "2018", academicYear: "", rank: "6th Rank", isActive: true };
const DEPT = { _id: "t2", name: "Pathan Asiya", course: "M.Com", stream: "Commerce", departmentId: "d1", year: "2021", academicYear: "2020-21", semester: "Semester I", rank: "1st Rank", isActive: true };
let toppers;

beforeEach(() => {
  toppers = [HOME, DEPT];
  http.get.mockImplementation(async (url, { params }) => {
    if (url === "/admin/departments") return { data: { data: [{ _id: "d1", name: "Accountancy", stream: "Commerce", isActive: true }], meta: { total: 1 } } };
    const start = ((params.page ?? 1) - 1) * 100;
    return { data: { data: toppers.slice(start, start + 100), meta: { total: toppers.length } } };
  });
  http.post.mockResolvedValue({ data: { data: {} } });
  http.patch.mockResolvedValue({ data: { data: {} } });
  http.delete.mockResolvedValue({ data: { data: {} } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const dialog = () => within(screen.getByRole("dialog"));
const cardOf = (name) => within(screen.getByRole("heading", { name }).closest("article"));

describe("University Toppers", () => {
  it("shows the stored toppers, not sample rows", async () => {
    render(<Toppers />);
    expect(await screen.findByText("Memon Rooman")).toBeInTheDocument();
    expect(cardOf("Pathan Asiya").getByText("Accountancy")).toBeInTheDocument();
    expect(cardOf("Pathan Asiya").getByText("2020-21")).toBeInTheDocument();
    expect(screen.queryByText("Ahmed Tayyeba Irshad")).not.toBeInTheDocument();
    expect(http.get).toHaveBeenCalledWith("/admin/toppers", { params: expect.objectContaining({ isActive: true }) });
  });

  it("loads every page when there are more than 100", async () => {
    toppers = Array.from({ length: 101 }, (_, i) => ({ ...HOME, _id: `x${i}`, name: `Student ${i}` }));
    render(<Toppers />);
    expect(await screen.findByText("Student 100")).toBeInTheDocument();
  });

  it("adds a home page topper", async () => {
    render(<Toppers />);
    await screen.findByText("Memon Rooman");
    fireEvent.click(screen.getByRole("button", { name: "Add Topper" }));
    const type = (label, value) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });
    type("Student name", "New Star");
    type("Course", "B.A.");
    type("Year", "2026");
    type("Rank details", "1st Rank");
    fireEvent.click(dialog().getByRole("button", { name: "Add topper" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/admin/toppers", {
      name: "New Star", subName: "", course: "B.A.", rank: "1st Rank", departmentId: null, stream: "Arts", year: "2026", academicYear: "",
    }));
    expect(await screen.findByText("Topper added.")).toBeInTheDocument();
  });

  it("a department topper needs a department and an academic year", async () => {
    render(<Toppers />);
    await screen.findByText("Memon Rooman");
    fireEvent.click(cardOf("Memon Rooman").getByRole("button", { name: "Edit" }));
    fireEvent.change(dialog().getByLabelText("Shown on"), { target: { value: "Department" } });
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(dialog().getByText("Choose the department.")).toBeInTheDocument();
    expect(dialog().getByText(/Enter the academic year/)).toBeInTheDocument();
    expect(http.patch).not.toHaveBeenCalled();
  });

  it("an edit leaves the place and year alone when they did not change", async () => {
    render(<Toppers />);
    await screen.findByText("Pathan Asiya");
    fireEvent.click(cardOf("Pathan Asiya").getByRole("button", { name: "Edit" }));
    fireEvent.change(dialog().getByLabelText("Rank details"), { target: { value: "2nd Rank" } });
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith("/admin/toppers/t2", {
      name: "Pathan Asiya", subName: "", course: "M.Com", rank: "2nd Rank",
    }));
  });

  it("keeps the form open and shows the server's error", async () => {
    http.patch.mockRejectedValue(new Error("Server said no"));
    render(<Toppers />);
    await screen.findByText("Memon Rooman");
    fireEvent.click(cardOf("Memon Rooman").getByRole("button", { name: "Edit" }));
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(await dialog().findByText("Server said no")).toBeInTheDocument();
  });

  it("deletes a topper through the server", async () => {
    render(<Toppers />);
    await screen.findByText("Memon Rooman");
    fireEvent.click(cardOf("Memon Rooman").getByRole("button", { name: "Delete" }));
    toppers = [DEPT];
    fireEvent.click(dialog().getByRole("button", { name: "Delete topper" }));
    await waitFor(() => expect(http.delete).toHaveBeenCalledWith("/admin/toppers/t1"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Memon Rooman" })).not.toBeInTheDocument());
  });

  it("shows an error and no rows when the list cannot be loaded", async () => {
    http.get.mockRejectedValue(new Error("Please sign in."));
    render(<Toppers />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Please sign in.");
  });
});
