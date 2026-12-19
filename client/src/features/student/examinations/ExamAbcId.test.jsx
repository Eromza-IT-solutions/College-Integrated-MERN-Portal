import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({ value: null }));
vi.mock("./ExamShared", async (original) => ({
  ...(await original()),
  useExam: () => ctx.value,
  PageShell: ({ children }) => <div>{children}</div>,
}));

import ExamAbcId from "./ExamAbcId";

afterEach(cleanup);

const show = (abc, saveAbc = vi.fn(() => Promise.resolve())) => {
  ctx.value = { status: { abc }, setStatus: vi.fn(), actions: { saveAbc } };
  render(<ExamAbcId />);
  return ctx.value;
};

it("a saved ABC ID is read-only: it is shown, with no way to change it", () => {
  show("123456789012");
  expect(screen.getByText(/1234 5678 9012/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Change ABC ID/ })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("a student without an ABC ID enters it once", async () => {
  const { actions, setStatus } = show(null);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "1234 5678 9012" } });
  fireEvent.click(screen.getByRole("button", { name: "Save ABC ID" }));
  expect(actions.saveAbc).toHaveBeenCalledWith("123456789012");
  await waitFor(() => expect(setStatus).toHaveBeenCalled());
});

it("shows the server's reason when the ABC ID cannot be saved", async () => {
  const refuse = vi.fn(() => Promise.reject(Object.assign(new Error("Request failed with status code 409"), {
    response: { data: { error: { message: "Your ABC ID is already saved and cannot be changed." } } },
  })));
  show(null, refuse);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "123456789012" } });
  fireEvent.click(screen.getByRole("button", { name: "Save ABC ID" }));
  expect(await screen.findByText("Your ABC ID is already saved and cannot be changed.")).toBeTruthy();
});
