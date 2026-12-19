import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../../services/paymentsService", () => ({ downloadReceiptPdf: vi.fn(async () => {}) }));

import { splitInstallments } from "../../../utils/installments";
import PayAdmissionFee from "./PayAdmissionFee";
import { PaymentsProvider } from "./PaymentsShared";

afterEach(cleanup);

const info = (over = {}) => ({
  applicationId: "app-1", lastSemester: 2, total: 10000, paid: 0, balance: 10000, canRequest: true, request: null, plan: null, limits: { min: 2, max: 6 }, ...over,
});
const row = (number, amount, status, over = {}) => ({ number, amount, status, paidAt: null, receiptNumber: null, ...over });
const show = (admission, props = {}) => {
  const ui = (a, p) => (
    <PaymentsProvider student={{ name: "Demo Student", course: "BCA", roll: "1" }} initialDues={[]} initialPayments={p} initialAdmission={a} {...props}>
      <PayAdmissionFee />
    </PaymentsProvider>
  );
  const view = render(ui(admission, props.initialPayments || []));
  return (a, p) => view.rerender(ui(a, p));
};
const due = (installment, items = [["Admission fee (all heads)", 10000]]) => ({ status: "due", title: "Admission fee", lastDate: "2099-01-01", items, installment });

it("splits the fee like the server does", () => {
  expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333]);
  expect(splitInstallments(12051.5, 2)).toEqual([6026.5, 6025]);
});

it("the student writes the request and sends it with the number of installments", async () => {
  const onRequestInstallments = vi.fn(async () => {});
  show(due(info()), { onRequestInstallments });
  fireEvent.click(screen.getByRole("button", { name: /request for installment/i }));
  const mail = screen.getByRole("dialog", { name: /request for installment/i });

  fireEvent.click(within(mail).getByRole("button", { name: /send request/i }));
  expect(within(mail).getByRole("alert")).toHaveTextContent(/write your request/i);
  expect(onRequestInstallments).not.toHaveBeenCalled();

  fireEvent.click(within(mail).getByRole("radio", { name: "3" }));
  expect(within(mail).getByText(/₹3,334 {2}\+ {2}₹3,333|₹3,334 \+ ₹3,333 \+ ₹3,333/)).toBeInTheDocument();
  fireEvent.change(within(mail).getByLabelText("Message"), { target: { value: "My family cannot pay the whole fee at once." } });
  fireEvent.click(within(mail).getByRole("button", { name: /send request/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(onRequestInstallments).toHaveBeenCalledWith({
    applicationId: "app-1", installments: 3, subject: "Request to pay admission fee in installments", message: "My family cannot pay the whole fee at once.",
  });
});

it("a waiting or rejected request is shown", () => {
  show(due(info({ canRequest: false, request: { status: "requested", installments: 3, createdAt: "2026-12-19T10:00:00Z" } })));
  expect(screen.getByText("Installment request sent.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /request for installment/i })).not.toBeInTheDocument();
  cleanup();
  show(due(info({ request: { status: "rejected", installments: 3, decisionNote: "Form is incomplete.", createdAt: "2026-12-19T10:00:00Z" } })));
  expect(screen.getByText(/Form is incomplete\./)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /request for installment/i })).toBeInTheDocument();
});

it("an approved plan asks only for the next installment, and then offers the one after it", () => {
  const plan = (second) => info({
    canRequest: false, paid: second ? 6667 : 3334, balance: second ? 3333 : 6666,
    plan: { count: 3, installments: [row(1, 3334, "paid"), row(2, 3333, second ? "paid" : "due"), row(3, 3333, second ? "due" : "upcoming")] },
  });
  const admission = (second) => ({ ...due(plan(second), [[`Admission fee — installment ${second ? 3 : 2} of 3`, 3333]]), lastDate: "" });
  const update = show(admission(false));
  expect(screen.getByText("1 of 3 installments paid")).toBeInTheDocument();
  expect(screen.getByText(/stays locked until every installment is paid/i)).toBeInTheDocument();
  expect(screen.getAllByText(/installment 2 of 3/).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /next installment/i })).not.toBeInTheDocument();

  update(admission(true), [{ id: "p2" }]);
  fireEvent.click(screen.getByRole("button", { name: /pay the next installment/i }));
  expect(screen.getAllByText(/installment 3 of 3/).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /pay the next installment/i })).not.toBeInTheDocument();
});
