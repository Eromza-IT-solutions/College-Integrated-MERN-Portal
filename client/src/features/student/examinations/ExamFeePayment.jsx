import { useEffect, useRef, useState } from "react";
import { Download, ShieldCheck, Loader2, ArrowRight } from "lucide-react";
import { Card, Pill, Notice, PageShell, useExam, inr, fmt } from "./ExamShared";
import { downloadReceiptPdf } from "../../../services/paymentsService";

function FeeSection() {
  const { status, deadlines, go, feeItems: FEE_ITEMS, actions } = useExam();
  const [err, setErr] = useState("");
  const [method, setMethod] = useState("upi");
  const [busy, setBusy] = useState(false);
  const timer = useRef();
  const total = FEE_ITEMS.reduce((a, b) => a + b.amount, 0);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!status.form) {
    return (
      <Card title="Form fee payment">
        <Notice tone="warn">Submit the examination form first — the fee is calculated from your selected subjects.</Notice>
        <button type="button" className="btn" onClick={() => go("form")}>Go to examination form <ArrowRight size={15} /></button>
      </Card>
    );
  }

  if (status.fee) {
    return (
      <Card title="Form fee payment">
        <Notice tone="ok"><b>Payment successful</b> — {inr(total)} paid.</Notice>
        <dl className="receipt">
          <div><dt>Receipt no.</dt><dd>{status.fee.receipt}</dd></div>
          <div><dt>Paid on</dt><dd>{status.fee.paidOn}</dd></div>
          <div><dt>Method</dt><dd>{status.fee.method}</dd></div>
          <div><dt>Amount</dt><dd>{inr(total)}</dd></div>
        </dl>
        <button
          type="button"
          className="btn ghost"
          disabled={!status.fee.paymentId}
          onClick={() => {
            setErr("");
            downloadReceiptPdf(status.fee.paymentId, status.fee.receipt).catch((error) => setErr(error?.message || "The receipt could not be downloaded."));
          }}
        ><Download size={15} /> Download receipt</button>
        {err && <p className="err">{err}</p>}
      </Card>
    );
  }

  // The fee is paid only after the examination office approves the form.
  if (!status.approved) {
    return (
      <Card title="Form fee payment">
        <Notice tone="warn">Your examination form is waiting for approval by the examination office. You can pay the fee once it is approved.</Notice>
      </Card>
    );
  }

  const pay = () => {
    setBusy(true);
    setErr("");
    // Real payment: order -> gateway checkout (test mode unless live keys are configured) -> server verification.
    Promise.resolve(actions.payFee?.())
      .catch((error) => setErr(error?.message || "Payment failed."))
      .finally(() => { if (timer.current !== null) setBusy(false); });
  };

  return (
    <Card title="Form fee payment" action={<Pill tone="gold">Pay before {fmt(deadlines.fee)}</Pill>}>
      <div className="fee-grid">
        <div>
          <ul className="fees">
            {FEE_ITEMS.map((f) => <li key={f.label}><span>{f.label}</span><b>{inr(f.amount)}</b></li>)}
            <li className="total"><span>Total payable</span><b>{inr(total)}</b></li>
          </ul>
        </div>
        <div>
          <h4 className="sub">Payment method</h4>
          <div className="methods" role="radiogroup" aria-label="Payment method">
            {[["upi", "UPI"], ["card", "Credit / Debit card"], ["net", "Net banking"]].map(([v, l]) => (
              <label key={v} className={method === v ? "on" : ""}>
                <input type="radio" name="method" value={v} checked={method === v} onChange={() => setMethod(v)} /> {l}
              </label>
            ))}
          </div>
          <button type="button" className="btn wide" onClick={pay} disabled={busy}>
            {busy ? <><Loader2 size={16} className="spin" /> Processing…</> : <>Pay {inr(total)}</>}
          </button>
          {err && <p className="err">{err}</p>}
          <p className="hint"><ShieldCheck size={14} /> Secure payment. You will receive an e-challan on your dashboard.</p>
        </div>
      </div>
    </Card>
  );
}

export default function ExamFeePayment() {
  return (
    <PageShell title="Form Fee Payment">
      <FeeSection />
    </PageShell>
  );
}