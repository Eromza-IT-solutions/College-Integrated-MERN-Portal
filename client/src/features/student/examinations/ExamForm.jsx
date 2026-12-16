import { useMemo, useState } from "react";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { Card, Pill, Notice, PageShell, useExam, fmt } from "./ExamShared";

function FormSection() {
  const { exams, status, deadlines, go, actions } = useExam();
  const [picked, setPicked] = useState(() => new Set(exams.filter((e) => e.picked !== false).map((e) => e.code)));
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const pickedSet = useMemo(() => {
    // Keep selection in sync when offered subjects load/change (first render may be empty).
    const valid = new Set(offered.map((e) => e.code));
    const next = new Set([...picked].filter((c) => valid.has(c)));
    if (next.size === 0 && offered.length > 0 && picked.size === 0) return new Set(offered.map((e) => e.code));
    return next;
  }, [offered, picked]);

  if (!exam) {
    return (
      <Card title="Examination form">
        <Notice tone="warn">No examination is currently available for your class and semester.</Notice>
      </Card>
    );
  }

  if (status.form) {
    return (
      <Card title="Examination form">
        <Notice tone="ok">
          <b>Form submitted</b> ? reference <b>{status.form.ref}</b> for {status.form.codes.length} subject(s).
        </Notice>
        <div className="next-step">
          <p>{status.fee ? "Fee paid. Your form is with the examination office for approval." : "Next step: pay the examination form fee."}</p>
          {!status.fee && <button type="button" className="btn" onClick={() => go("fee")}>Pay fee <ArrowRight size={15} /></button>}
        </div>
      </Card>
    );
  }

  const toggle = (c) => {
    const n = new Set(pickedSet);
    if (n.has(c)) n.delete(c); else n.add(c);
    setPicked(n);
    setErr("");
  };
  const credits = offered.filter((e) => pickedSet.has(e.code)).reduce((a, b) => a + Number(b.credits || 0), 0);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!offered.length) return setErr("No subjects are available for this exam form. Contact the examination office.");
    if (!pickedSet.size) return setErr("Select at least one subject.");
    if (!agree) return setErr("Please accept the declaration.");
    setBusy(true);
    setErr("");
    try {
      await actions.submitForm?.([...pickedSet]);
    } catch (error) {
      setErr(error?.response?.data?.error?.message || error?.message || "Could not submit the form.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Examination form" action={<Pill tone="gold">Last date {fmt(deadlines.form)}</Pill>}>
      <form onSubmit={submit} noValidate>
        {status.rejected && (
          <Notice tone="warn">
            <b>Your form was sent back by the examination office.</b>
            {status.rejected.note ? ` Reason: ${status.rejected.note}` : ""} Correct it below and submit again.
          </Notice>
        )}
        <p className="lead">Review the subjects you will appear for this session. Uncheck any subject you are not appearing for.</p>
        <div className="subjects">
          {exams.map((e) => (
            <label key={e.code} className={"subject" + (picked.has(e.code) ? " on" : "")}>
              <input type="checkbox" checked={picked.has(e.code)} onChange={() => toggle(e.code)} />
              <span className="tick"><CheckCircle2 size={18} /></span>
              <span><b>{e.name}</b><small>{e.code} · {e.credits} credits · {fmt(e.date, { day: "numeric", month: "short" })}</small></span>
            </label>
          ))}
        </div>
        <div className="summary-line"><span>{picked.size} subject(s) selected</span><b>{credits} credits</b></div>
        <label className="agree">
          <input type="checkbox" checked={agree} onChange={(ev) => { setAgree(ev.target.checked); setErr(""); }} />
          I declare that the details given are correct and I will abide by the examination rules of the college.
        </label>
        {err && <p className="err">{err}</p>}
        <button type="submit" className="btn" disabled={busy || offered.length === 0}>{busy ? "Submitting..." : "Submit examination form"} {!busy && <ArrowRight size={15} />}</button>
      </form>
    </Card>
  );
}

export default function ExamForm() {
  return (
    <PageShell title="Examination Form">
      <FormSection />
    </PageShell>
  );
}
