import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Card, Pill, Notice, PageShell, useExam, fmt } from "./ExamShared";
import { SUBJECT_GROUP_LABELS } from "../admission/AdmissionSchema";

// Section headings, as on the admission form's subject step: the majors are the "Major Groups", the minors the
// "Minor Groups", every other NEP category its own label. A subject with no category goes under "Other subjects".
const GROUP_HEADINGS = { major: "Major Groups", minor: "Minor Groups" };
const heading = (group) => GROUP_HEADINGS[group] || SUBJECT_GROUP_LABELS[group] || "Other subjects";
// The major subjects of this semester are compulsory: always ticked. A backlog paper never is.
const isCompulsory = (e) => !e.isBacklog && e.category === "major";

function FormSection() {
  const { exam, exams, status, deadlines, go, actions } = useExam();
  const [picked, setPicked] = useState(() => new Set(exams.filter((e) => e.picked !== false || isCompulsory(e)).map((e) => e.id)));
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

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
          <b>Form submitted</b> — reference <b>{status.form.ref}</b> for {status.form.codes.length} subject(s).
        </Notice>
        <div className="next-step">
          {/* Order: the examination office approves the form first; only then the fee is paid. */}
          <p>
            {status.approved && status.fee ? "Approved and fee paid. Your hall ticket will be issued by the examination office."
              : status.approved ? "Approved by the examination office. Next step: pay the examination form fee."
              : status.fee ? "Fee paid. Your form is with the examination office for approval."
              : "Your form is with the examination office for approval. You can pay the examination fee once it is approved."}
          </p>
          {status.approved && !status.fee && <button type="button" className="btn" onClick={() => go("fee")}>Pay fee <ArrowRight size={15} /></button>}
        </div>
      </Card>
    );
  }

  if (status.feeBlock) {
    return (
      <Card title="Examination form">
        <Notice tone="warn"><b>Examination form locked.</b> {status.feeBlock}</Notice>
        <div className="next-step">
          <p>The form opens as soon as your full admission fee is paid.</p>
          <button type="button" className="btn" onClick={() => go("admissionFee")}>Pay admission fee <ArrowRight size={15} /></button>
        </div>
      </Card>
    );
  }

  const toggle = (id) => {
    if (exams.some((e) => e.id === id && isCompulsory(e))) return;
    const n = new Set(picked);
    if (n.has(id)) n.delete(id); else n.add(id);
    setPicked(n);
    setErr("");
  };
  const credits = exams.filter((e) => picked.has(e.id)).reduce((a, b) => a + b.credits, 0);
  const regular = exams.filter((e) => !e.isBacklog);
  const backlog = exams.filter((e) => e.isBacklog);
  // The subjects as a checklist: one row with a checkbox per subject.
  const subjectList = (list, label) => (
    <ul className="checklist" aria-label={label}>
      {list.map((e) => {
        const locked = isCompulsory(e);
        return (
          <li key={e.id}>
            <label className={"check-row" + (picked.has(e.id) ? " on" : "") + (locked ? " locked" : "")} title={locked ? "Compulsory subject of this class" : undefined}>
              <input type="checkbox" disabled={locked} checked={locked || picked.has(e.id)} onChange={() => toggle(e.id)} />
              <span className="code">{e.code}</span>
              <b>{e.name}</b>
              <small>{e.isBacklog ? `Semester ${e.semester} · ` : ""}{e.credits} credits · {fmt(e.date, { day: "numeric", month: "short" })}</small>
              {locked && <em className="must">Compulsory</em>}
            </label>
          </li>
        );
      })}
    </ul>
  );
  // This semester's subjects, one section per category in the admission form's order (unknown categories last).
  const order = Object.keys(SUBJECT_GROUP_LABELS);
  const rank = (group) => (order.includes(group) ? order.indexOf(group) : order.length);
  const groups = [...new Set(regular.map((e) => e.category))].sort((a, b) => rank(a) - rank(b));

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!exams.length) return setErr("No subjects are available for this exam form. Contact the examination office.");
    if (!picked.size) return setErr("Select at least one subject.");
    if (!agree) return setErr("Please accept the declaration.");
    // Saved through the exam form API (start -> subjects -> continue); the page reloads with the server status.
    setBusy(true);
    setErr("");
    try {
      await actions.submitForm?.([...picked]);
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
        <p className="lead">
          {exam.isBacklog
            ? "Review the backlog papers you will write in this exam; uncheck any you are not appearing for."
            : "Review the subjects you will appear for this session. Major subjects are compulsory; uncheck any other subject you are not appearing for."}
        </p>
        {groups.map((group) => (
          <div key={group || "other"}>
            <p className="check-group">
              {heading(group)}
              {group === "major" && <span> — compulsory subjects are included automatically</span>}
            </p>
            {subjectList(regular.filter((e) => e.category === group), heading(group))}
          </div>
        ))}
        {backlog.length > 0 && (
          <>
            {!exam.isBacklog && <p className="lead" style={{ marginTop: 18 }}><b>Backlog papers</b> from earlier semesters, written with this exam on the same form.</p>}
            {subjectList(backlog, "Backlog papers for this exam")}
          </>
        )}
        <div className="summary-line"><span>{picked.size} subject(s) selected</span><b>{credits} credits</b></div>
        <label className="agree">
          <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr(""); }} />
          I declare that the details given are correct and I will abide by the examination rules of the college.
        </label>
        {err && <p className="err">{err}</p>}
        <button type="submit" className="btn" disabled={busy || exams.length === 0}>{busy ? "Submitting..." : "Submit examination form"} {!busy && <ArrowRight size={15} />}</button>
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