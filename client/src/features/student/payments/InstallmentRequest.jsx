import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Clock, Loader2, Mail, Send, X } from "lucide-react";
import { splitInstallments } from "../../../utils/installments";
import { Card, Notice, Pill, inr, fmt } from "./PaymentsShared";

const MIN_MESSAGE = 20;

/** The request, written like an email to the admission office. */
function RequestMail({ info, total, onSend, onClose }) {
  const { min, max } = info.limits;
  const [count, setCount] = useState(min);
  const [subject, setSubject] = useState("Request to pay admission fee in installments");
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (subject.trim().length < 3) return setErr("Write a subject for your email.");
    if (message.trim().length < MIN_MESSAGE) return setErr(`Write your request in the message (at least ${MIN_MESSAGE} letters).`);
    setBusy(true);
    setErr("");
    try {
      await onSend({ applicationId: info.applicationId, installments: count, subject: subject.trim(), message: message.trim() });
      onClose();
    } catch (error) {
      setErr(error?.message || "Your request could not be sent. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="inst-back" onClick={onClose}>
      <form className="inst-mail" role="dialog" aria-modal="true" aria-label="Request for installment" onClick={(e) => e.stopPropagation()} onSubmit={send} noValidate>
        <header>
          <span><Mail size={18} /></span>
          <div><h3>Request for installment</h3><small>Your message goes to the admission office for approval</small></div>
          <button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="inst-body">
          <p className="inst-to"><b>To</b> <Pill tone="blue">Admission Office</Pill></p>
          <div className="f">
            <label htmlFor="inst-subject">Subject</label>
            <input id="inst-subject" value={subject} maxLength={150} onChange={(e) => { setSubject(e.target.value); setErr(""); }} />
          </div>
          <fieldset>
            <legend>In how many installments can you pay?</legend>
            <div className="inst-counts">
              {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
                <label key={n} className={count === n ? "on" : ""}>
                  <input type="radio" name="inst-count" value={n} checked={count === n} onChange={() => setCount(n)} /> {n}
                </label>
              ))}
            </div>
            <p className="inst-split">{splitInstallments(total, count).map((a) => inr(a)).join("  +  ")}</p>
          </fieldset>
          <div className="f">
            <label htmlFor="inst-message">Message</label>
            <textarea id="inst-message" rows={6} maxLength={2000} value={message} placeholder="Explain why you need to pay the fee in installments." onChange={(e) => { setMessage(e.target.value); setErr(""); }} />
          </div>
          {err && <Notice tone="bad">{err}</Notice>}
          <p className="inst-rule">The full admission fee must be paid before the Semester {info.lastSemester} examination form can be filled.</p>
        </div>
        <footer className="btns">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : <Send size={16} />} {busy ? "Sending..." : "Send request"}</button>
        </footer>
      </form>
    </div>
  );
}

/** Below the full fee: ask for installments, or see what happened to the request. */
export function InstallmentOption({ info, total, onRequest }) {
  const [open, setOpen] = useState(false);
  const { request } = info;
  return (
    <>
      <style>{css}</style>
      {request?.status === "requested" && (
        <Notice tone="info">
          <b>Installment request sent.</b> You asked to pay in {request.installments} installments on {fmt(request.createdAt)}. The admission office will
          reply by email and in your notifications. Your payment deadline is on hold until then; you can still pay the full fee now.
        </Notice>
      )}
      {request?.status === "rejected" && (
        <Notice tone="bad"><b>Your request for {request.installments} installments was not approved.</b> Reason: {request.decisionNote}</Notice>
      )}
      {info.canRequest && (
        <div className="inst-cta">
          <span className="ic"><CalendarClock size={22} /></span>
          <div><b>Can&apos;t pay the full fee at once?</b><small>Write to the admission office to pay it in {info.limits.min} to {info.limits.max} installments.</small></div>
          <button type="button" className="btn ghost" onClick={() => setOpen(true)}><Mail size={16} /> Request for installment</button>
        </div>
      )}
      {open && <RequestMail info={info} total={total} onSend={onRequest} onClose={() => setOpen(false)} />}
    </>
  );
}

const STATUS = {
  paid: { tone: "green", label: "Paid", Icon: CheckCircle2 },
  due: { tone: "gold", label: "Pay now", Icon: Clock },
  upcoming: { tone: "gray", label: "Upcoming", Icon: Clock },
};

/** The approved plan: every installment, what is paid and what is left. */
export function InstallmentSchedule({ info, title }) {
  const { installments, count } = info.plan;
  const done = installments.filter((i) => i.status === "paid").length;
  const percent = Math.round((info.paid / info.total) * 100);
  return (
    <Card title={title} action={<Pill tone={info.balance ? "gold" : "green"}>{done} of {count} installments paid</Pill>}>
      <style>{css}</style>
      <div className="inst-sum">
        <span><small>Total fee</small><b>{inr(info.total)}</b></span>
        <span><small>Paid</small><b className="ok">{inr(info.paid)}</b></span>
        <span><small>Remaining</small><b className={info.balance ? "left" : "ok"}>{inr(info.balance)}</b></span>
      </div>
      <div className="inst-bar" role="progressbar" aria-label="Admission fee paid" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Installment</th><th>Status</th><th>Paid on</th><th>Receipt</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {installments.map((i) => {
              const { tone, label, Icon } = STATUS[i.status];
              return (
                <tr key={i.number}>
                  <td>Installment {i.number}</td>
                  <td><Pill tone={tone}><Icon size={12} style={{ display: "inline", verticalAlign: -2 }} /> {label}</Pill></td>
                  <td>{i.paidAt ? fmt(i.paidAt) : "—"}</td>
                  <td>{i.receiptNumber || "—"}</td>
                  <td className="r">{inr(i.amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {info.balance > 0 && (
        <div style={{ marginTop: 16 }}>
          <Notice tone="warn"><b>Pay the full fee before your Semester {info.lastSemester} examination.</b> The Semester {info.lastSemester} examination form stays locked until every installment is paid. You can pay an installment early.</Notice>
        </div>
      )}
    </Card>
  );
}

const css = `
.inst-cta{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:20px;padding:16px 18px;border-radius:14px;background:#f3f5fd;border:1px dashed #b4bce0}
.inst-cta .ic{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;flex-shrink:0;background:#fff3cc;color:#7a5a00}
.inst-cta div{flex:1;min-width:200px}.inst-cta b{display:block;font-size:14.5px;color:var(--navy)}.inst-cta small{font-size:12.5px;color:var(--mut)}
.inst-back{position:fixed;inset:0;z-index:70;display:grid;place-items:center;overflow-y:auto;padding:16px;background:rgba(12,23,71,.6);backdrop-filter:blur(4px)}
.inst-mail{width:100%;max-width:600px;margin:auto;overflow:hidden;border-radius:18px;background:#fff;box-shadow:0 24px 60px rgba(15,29,87,.35)}
.inst-mail header{display:flex;align-items:center;gap:14px;padding:18px 22px;color:#fff;background:linear-gradient(110deg,#0c1747,#1a2c7c);border-bottom:3px solid var(--gold)}
.inst-mail header>span{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex-shrink:0;background:rgba(255,255,255,.14);color:var(--gold)}
.inst-mail header div{flex:1}.inst-mail header h3{margin:0;color:#fff;font:700 19px 'Playfair Display',serif}.inst-mail header small{font-size:12px;color:#d6dcf8}
.inst-mail header button{border:0;padding:6px;border-radius:8px;background:none;color:#fff;cursor:pointer}.inst-mail header button:hover{background:rgba(255,255,255,.16)}
.inst-body{padding:20px 22px 4px}.inst-to{display:flex;align-items:center;gap:10px;margin:0 0 14px;font-size:13px}
.inst-body textarea{width:100%;padding:12px 14px;border:1px solid #d6dbef;border-radius:12px;background:#f0f3fc;font:400 14px/1.55 'Poppins',system-ui,sans-serif;color:var(--ink);resize:vertical}
.inst-body textarea:focus{background:#fff;border-color:var(--navy)}.inst-body textarea:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.inst-body fieldset{margin:0 0 14px;padding:0;border:0}.inst-body legend{padding:0;margin-bottom:8px;font-size:12px;font-weight:600;letter-spacing:.03em;color:#3a4170}
.inst-counts{display:flex;gap:10px;flex-wrap:wrap}
.inst-counts label{position:relative;min-width:52px;padding:10px 14px;border-radius:12px;border:1.5px solid var(--line);text-align:center;font-weight:600;cursor:pointer}
.inst-counts label.on{border-color:var(--navy);background:var(--navy);color:#fff}.inst-counts label:focus-within{outline:3px solid var(--gold);outline-offset:2px}
.inst-counts input{position:absolute;opacity:0;inset:0;cursor:pointer}
.inst-split{margin:10px 0 0;font-size:13px;color:var(--mut)}.inst-rule{margin:12px 0;font-size:12.5px;color:#7a5a00}
.inst-mail footer{justify-content:flex-end;padding:16px 22px;border-top:1px solid var(--line)}
.inst-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.inst-sum span{padding:12px 16px;border-radius:12px;background:#f3f5fd}
.inst-sum small{display:block;font-size:12px;color:var(--mut)}.inst-sum b{font:700 21px 'Playfair Display',serif;color:var(--navy)}.inst-sum b.ok{color:var(--green)}.inst-sum b.left{color:var(--crimson)}
.inst-bar{height:9px;margin:14px 0 16px;overflow:hidden;border-radius:99px;background:#e6e9f5}.inst-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--navy),var(--green));transition:width .4s}
@media(max-width:560px){.inst-sum{grid-template-columns:1fr}}
`;
