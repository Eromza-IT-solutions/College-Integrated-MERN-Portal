// The exam form order is: submit -> the Examination Admin approves -> the student pays the fee.
// The student's pages say where the form is, and the fee can be paid only after approval.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const downloadReceiptPdf = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../services/paymentsService", () => ({ downloadReceiptPdf }));
import { ExamProvider } from "./ExamShared";
import ExamForm from "./ExamForm";
import ExamFeePayment from "./ExamFeePayment";
import ExamDashboard from "./ExamDashboard";

afterEach(cleanup);

const FORM = { ref: "EXF-000001", codes: ["BCA101"] };
const PAID = { receipt: "PAY-ABC123", paidOn: "19 Dec 2026", method: "Online" };
const show = (Page, status, actions = {}) => render(
  <ExamProvider
    student={{ name: "Asha Patel", course: "B.Com", semester: 1, roll: "R1" }}
    exam={{ _id: "exam-1" }}
    exams={[{ id: "s1", code: "BCA101", name: "Financial Accounting", credits: 4, category: "major", date: "" }]}
    deadlines={{ form: "2026-12-27", fee: "2026-12-27", photo: "2026-12-27" }}
    feeItems={[{ label: "Examination fee", amount: 800 }]}
    initialStatus={{ form: null, fee: null, approved: false, ...status }}
    actions={actions}
    onNavigate={vi.fn()}
  >
    <Page />
  </ExamProvider>
);

it("a submitted form waits for the exam office: the form page says so and offers no payment", () => {
  show(ExamForm, { form: FORM });
  expect(screen.getByText(/with the examination office for approval/)).toBeTruthy();
  expect(screen.getByText(/pay the examination fee once it is approved/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Pay fee/ })).toBeNull();
});

it("the fee page is locked until the form is approved", () => {
  const payFee = vi.fn();
  show(ExamFeePayment, { form: FORM }, { payFee });
  expect(screen.getByText(/waiting for approval by the examination office/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Pay/ })).toBeNull();
});

it("once approved, the form page asks for the fee and the fee page can be paid", () => {
  show(ExamForm, { form: FORM, approved: true });
  expect(screen.getByText(/Approved by the examination office/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Pay fee/ })).toBeTruthy();
  cleanup();
  show(ExamFeePayment, { form: FORM, approved: true });
  expect(screen.queryByText(/waiting for approval/)).toBeNull();
  expect(screen.getByText("Total payable")).toBeTruthy();
});

it("approved and paid: the form is complete and the hall ticket comes next", () => {
  show(ExamForm, { form: FORM, approved: true, fee: PAID });
  expect(screen.getByText(/Approved and fee paid/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Pay fee/ })).toBeNull();
});

it("on the dashboard the fee step unlocks only after approval, and says so", () => {
  show(ExamDashboard, { form: FORM });
  expect(screen.getByText("Unlocks after the examination office approves your form")).toBeTruthy();
  cleanup();
  show(ExamDashboard, { form: FORM, approved: true });
  expect(screen.queryByText("Unlocks after the examination office approves your form")).toBeNull();
  expect(screen.getByText("Pay the examination fee online")).toBeTruthy();
});

it("downloads the college receipt of the paid examination fee", () => {
  show(ExamFeePayment, { form: FORM, approved: true, fee: { ...PAID, paymentId: "pay-9" } });
  fireEvent.click(screen.getByRole("button", { name: /download receipt/i }));
  expect(downloadReceiptPdf).toHaveBeenCalledWith("pay-9", "PAY-ABC123");
});
