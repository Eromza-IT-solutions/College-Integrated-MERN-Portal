import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Save, CheckCircle2, UploadCloud, Printer, Download, Eye, X, Crop } from "lucide-react";
import {
  STEPS, CLASSES, OFFERED_SUBJECTS, SUBJECT_GROUP_LABELS, ADDRESS_PROOF_TYPES, NAME_PARTS, getValue, isDocField, isCompulsory, isDisabled,
  isRequired, optionsOf, programLevelOfClass, stepFields, validateStep, validateAll, completion, sheetRows, setDocumentRules, setOfferedSubjects, withCompulsory,
} from "./AdmissionSchema";
import { Card, Notice, Pill, useAdmission } from "./AdmissionShared";
import ImageCropModal from "./ImageCropModal";
import { croppedName, sourceProblem } from "./imageCrop";
import { fetchDocumentRules, fetchOfferedSubjects } from "../../../services/admissionFormApi";

const DOC_STATE = { pending: "Uploaded · waiting for verification", verified: "Verified by the admission office", rejected: "Rejected" };

/* ------------------------------------------------------------------ */
/* One form field                                                      */
/* ------------------------------------------------------------------ */

function FileField({ fld, v, set, error, label }) {
  const val = v[fld.id];
  const input = useRef();
  const [msg, setMsg] = useState("");
  const [crop, setCrop] = useState(null); // { source, name } while the crop window is open

  // Exact pixel size where the server's rules ask for one (photo 80 x 100, signature 80 x 50; the server checks this too).
  // Those pictures are cropped and resized in the browser first (see ImageCropModal).
  const SIZE = fld.image ? [fld.image.width, fld.image.height] : null;
  // The Local Address Proof says which document it is; the type is chosen before the file.
  const isProof = fld.docType === "addressProof";
  const proofType = v.addressProofType || "";

  const openCrop = (source, name) => { setMsg(""); setCrop({ source, name }); };
  const cropped = ({ blob, dataUrl }) => {
    const name = croppedName(crop.name, fld.docType || "image");
    const file = new File([blob], name, { type: "image/jpeg" });
    set(fld.id, { name, size: Math.max(1, Math.round(blob.size / 1024)), data: dataUrl, file, source: crop.source, sourceName: crop.name });
    setCrop(null);
  };

  const pick = (file) => {
    if (!file) return;
    if (SIZE) {
      const problem = sourceProblem(file);
      if (problem) return setMsg(problem);
      const r = new FileReader();
      r.onload = () => openCrop(r.result, file.name);
      r.onerror = () => setMsg("This picture could not be read. Choose another one.");
      r.readAsDataURL(file);
      return;
    }
    if (!/^image\/jpe?g$/.test(file.type)) return setMsg("Only JPEG / JPG files are accepted");
    if (file.size > 500 * 1024) return setMsg("File must be smaller than 500 KB");
    const r = new FileReader();
    r.onload = () => {
      const keep = () => {
        setMsg("");
        set(fld.id, { name: file.name, size: Math.round(file.size / 1024), data: r.result, file });
      };
      if (!SIZE) return keep();
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth !== SIZE[0] || img.naturalHeight !== SIZE[1]) {
          setMsg(`The image must be exactly ${SIZE[0]} x ${SIZE[1]} pixels (this one is ${img.naturalWidth} x ${img.naturalHeight})`);
          return;
        }
        keep();
      };
      img.onerror = () => setMsg("This image could not be read. Choose another JPEG file.");
      img.src = r.result;
    };
    r.readAsDataURL(file);
  };

  const problem = error || msg;
  // Review state of a file already on the server (a newly chosen file replaces it and is reviewed again).
  const review = val && !val.file && val.status ? DOC_STATE[val.status] : "";
  return (
    <div className={"field wide" + (problem ? " bad" : "")}>
      {isProof && (
        <div className="field" style={{ marginBottom: 4 }}>
          <label htmlFor="f-addressProofType">Select Local Address Proof Document Type <span className="req" aria-hidden="true">*</span></label>
          <select id="f-addressProofType" value={ADDRESS_PROOF_TYPES.includes(proofType) ? proofType : ""} onChange={(e) => set("addressProofType", e.target.value)}>
            <option value="">Select</option>
            {ADDRESS_PROOF_TYPES.map((o) => <option key={o}>{o}</option>)}
          </select>
          {!proofType && <small className="h">Select the document type before choosing the file</small>}
        </div>
      )}
      <span className="lbl">{label}</span>
      <div className="drop">
        {val?.data ? <img className="thumb" src={val.data} alt="" /> : <span className="thumb"><UploadCloud size={22} /></span>}
        <div className="meta">
          <b>{val ? val.name : "No file chosen"}</b>
          <small>
            {val ? `${val.size} KB` : `JPEG / JPG · under 500 KB${SIZE ? ` · exactly ${SIZE[0]} x ${SIZE[1]} px` : ""}`}
            {review ? ` · ${review}${val.status === "rejected" && val.reviewNote ? `: ${val.reviewNote}` : ""}` : ""}
          </small>
        </div>
        <input ref={input} type="file" accept={SIZE ? "image/jpeg,image/png" : "image/jpeg"} hidden aria-label={`Choose a file for ${fld.label}`} onChange={(e) => { pick(e.target.files[0]); e.target.value = ""; }} />
        {val?.source && <button type="button" className="mini" aria-label={`Crop ${fld.label} again`} onClick={() => openCrop(val.source, val.sourceName)}><Crop size={14} /> Crop again</button>}
        <button type="button" id={`f-${fld.id}`} className="mini" disabled={isProof && !proofType} onClick={() => input.current.click()}>{val ? "Replace" : "Choose file"}</button>
        {val && <button type="button" className="mini" aria-label={`Remove ${fld.label}`} onClick={() => set(fld.id, null)}><X size={14} /></button>}
      </div>
      {problem && <small className="e">{problem}</small>}
      {crop && SIZE && (
        <ImageCropModal
          source={crop.source}
          target={{ width: SIZE[0], height: SIZE[1] }}
          title={`Crop ${fld.label.replace(/^Upload /, "")}`}
          onCancel={() => setCrop(null)}
          onDone={cropped}
        />
      )}
    </div>
  );
}

// Headings of the subject groups on this step: the majors are the "Major Groups", the minors the "Minor Groups".
const GROUP_HEADINGS = { major: "Major Groups", minor: "Minor Groups" };

/**
 * The subjects of the chosen class, grouped by NEP category. Compulsory major subjects are always ticked and cannot be
 * unticked; the applicant ticks the minor subjects (and any elective) they take.
 */
function SubjectsField({ fld, v, set, error, label, state }) {
  const chosen = v.nep || {};
  const groups = Object.keys(SUBJECT_GROUP_LABELS).filter((group) => OFFERED_SUBJECTS[group]?.length);
  const toggle = (group, subject) => {
    if (isCompulsory(group, subject)) return; // compulsory: always part of the choice
    const id = String(subject._id || subject.id);
    const list = chosen[group] || [];
    const next = list.some((s) => s.id === id)
      ? list.filter((s) => s.id !== id)
      : [...list, { id, code: subject.code, name: subject.name }];
    set(fld.id, { ...chosen, [group]: next });
  };
  return (
    <div className={"field wide" + (error ? " bad" : "")}>
      <span className="lbl" id={`f-${fld.id}`} tabIndex={-1}>{label}</span>
      {state === "loading" && <small className="h">Loading the subjects of this class…</small>}
      {state === "error" && <small className="e">The subject list could not be loaded. Check your connection and choose the class again.</small>}
      {state === "ready" && !groups.length && (
        <small className="h">{v.class ? "No subjects are listed for this class yet. The admission office will assign them." : "Select your class first"}</small>
      )}
      {state === "ready" && groups.length > 0 && !OFFERED_SUBJECTS.major?.length && (
        <small className="h">No major subjects are listed for this class yet. The admission office will assign them.</small>
      )}
      {groups.map((group) => (
        <div key={group} role="group" aria-label={GROUP_HEADINGS[group] || SUBJECT_GROUP_LABELS[group]} style={{ marginTop: 8 }}>
          <small className="h" style={{ display: "block", fontWeight: 600 }}>
            {GROUP_HEADINGS[group] || SUBJECT_GROUP_LABELS[group]}
            {group === "major" && " — compulsory subjects are included automatically"}
            {group === "minor" && " — choose at least one"}
          </small>
          {OFFERED_SUBJECTS[group].map((subject) => {
            const id = String(subject._id || subject.id);
            const locked = isCompulsory(group, subject);
            return (
              <label key={id} className={"check" + (locked ? " disabled" : "")} title={locked ? "Compulsory subject of this class" : undefined}>
                <input
                  type="checkbox" disabled={locked}
                  checked={locked || (chosen[group] || []).some((s) => s.id === id)}
                  onChange={() => toggle(group, subject)}
                />
                {subject.code} – {subject.name}
                {locked && <b style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--green, #14753f)" }}>Compulsory</b>}
                {!locked && subject.isElective && <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--mut, #6b7392)" }}>Elective</span>}
              </label>
            );
          })}
        </div>
      ))}
      {error && <small className="e">{error}</small>}
    </div>
  );
}

function Field({ fld, v, set, error, subjectsState }) {
  const val = getValue(fld, v);
  const disabled = isDisabled(fld, v);
  const req = isRequired(fld, v);
  const id = `f-${fld.id}`;
  const cls = "field" + (fld.wide ? " wide" : "") + (error ? " bad" : "");
  const label = <>{fld.label} {req && <span className="req" aria-hidden="true">*</span>}</>;

  if (fld.type === "nep") return <SubjectsField fld={fld} v={v} set={set} error={error} label={label} state={subjectsState} />;

  if (fld.type === "checkbox") {
    return (
      <div className="field check-f">
        <label className={"check" + (disabled ? " disabled" : "")}>
          <input id={id} type="checkbox" checked={!!val} disabled={disabled} onChange={(e) => set(fld.id, e.target.checked)} />
          {fld.label}
        </label>
      </div>
    );
  }

  if (fld.type === "file") return <FileField fld={fld} v={v} set={set} error={error} label={label} />;

  if (fld.type === "radio") {
    return (
      <div className={cls}>
        <span className="lbl">{label}</span>
        <div className="radios" role="radiogroup" aria-label={fld.label}>
          {fld.options.map((o) => (
            <label key={o} className={val === o ? "on" : ""}>
              <input type="radio" name={fld.id} checked={val === o} onChange={() => set(fld.id, o)} /> {o}
            </label>
          ))}
        </div>
        {error && <small className="e">{error}</small>}
      </div>
    );
  }

  if (fld.type === "select") {
    const options = optionsOf(fld, v);
    return (
      <div className={cls}>
        <label htmlFor={id}>{label}</label>
        <select id={id} value={options.includes(val) ? val : ""} disabled={disabled} aria-invalid={!!error} onChange={(e) => set(fld.id, e.target.value)}>
          <option value="">Select</option>
          {options.map((o) => <option key={o}>{o}</option>)}
        </select>
        {error ? <small className="e">{error}</small> : !options.length && fld.hint ? <small className="h">{fld.hint}</small> : null}
      </div>
    );
  }

  return (
    <div className={cls}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id} type={fld.type} value={val} disabled={disabled} aria-invalid={!!error}
        inputMode={fld.inputMode} maxLength={fld.maxLength} autoComplete="off"
        onClick={(e) => { if (fld.type === "date" && !disabled) e.currentTarget.showPicker?.(); }}
        onChange={(e) => set(fld.id, fld.inputMode === "numeric" ? e.target.value.replace(/\D/g, "") : e.target.value)}
      />
      {error ? <small className="e">{error}</small> : fld.hintIf?.(v) || fld.hint ? <small className="h">{fld.hintIf?.(v) || fld.hint}</small> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wizard                                                              */
/* ------------------------------------------------------------------ */

export default function FormWizard({ mode = "fill" }) {
  const { draft, setDraft, progress, saveDraft: saveDraftToServer, application, submitApplication, updateApplication, go } = useAdmission();
  const update = mode === "update";

  // A saved draft opens on the step it was saved on (never past the review step).
  const resume = (n) => (!update && Number.isInteger(n) ? Math.min(Math.max(n, 0), STEPS.length) : 0);
  // A saved draft already has its class: show the matching Select Program too, so the class stays listed.
  const initialValues = () => {
    const base = update && application ? application.values : draft;
    if (base?.class && !base.programLevel) return { ...base, programLevel: programLevelOfClass(base.class) };
    return base;
  };
  const [v, setV] = useState(initialValues);
  const [step, setStep] = useState(() => resume(progress?.step));
  const [max, setMax] = useState(() => Math.max(resume(progress?.furthestStep), resume(progress?.step)));
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState("");
  const [agree, setAgree] = useState(false);
  const [agreeErr, setAgreeErr] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftOk, setDraftOk] = useState("");
  const [done, setDone] = useState(null);
  const top = useRef(null);
  const mounted = useRef(false);

  const REVIEW = STEPS.length;
  const labels = [...STEPS.map((s) => s.short), "Review"];
  const comp = completion(v);

  // keep the draft in the shared state so it survives moving to another page
  useEffect(() => { if (!update) setDraft(v); }, [v]); // eslint-disable-line
  useEffect(() => {
    if (mounted.current) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    mounted.current = true;
  }, [step]);

  // The documents to upload depend on the caste category, the fees category and a gap: ask the server's rules again
  // whenever one of them changes. Files already chosen or uploaded are kept; fields that no longer apply are hidden.
  const [rulesState, setRulesState] = useState("loading");
  const hasGap = v?.gap ? v.gap !== "No Gap" : false;
  useEffect(() => {
    let live = true;
    setRulesState("loading");
    fetchDocumentRules({ casteCategory: v?.casteCategory, feesCategory: v?.feesCategory, hasGap })
      .then((rules) => {
        if (!live) return;
        setDocumentRules(rules);
        setRulesState("ready");
      })
      .catch(() => live && setRulesState("error"));
    return () => { live = false; };
  }, [v?.casteCategory, v?.feesCategory, hasGap]);

  // The subjects offered for the chosen class (first semester), from the server's subject list.
  const [subjectsState, setSubjectsState] = useState("ready");
  const [subjectsFor, setSubjectsFor] = useState(""); // the class whose subject list OFFERED_SUBJECTS holds
  const classId = CLASSES.find((c) => c.name === v?.class)?.id || "";
  useEffect(() => {
    let live = true;
    setSubjectsFor("");
    if (!classId) {
      setOfferedSubjects({});
      setSubjectsState("ready");
      return undefined;
    }
    setSubjectsState("loading");
    fetchOfferedSubjects(classId)
      .then((groups) => {
        if (!live) return;
        setOfferedSubjects(groups);
        setSubjectsFor(classId);
        setSubjectsState("ready");
      })
      .catch(() => {
        if (!live) return;
        setOfferedSubjects({});
        setSubjectsState("error");
      });
    return () => { live = false; };
  }, [classId]);

  // The compulsory major subjects of the class (every active major that is not an elective, from the server's Subject
  // list) are always part of the choice: added as soon as the class's subjects load, and they cannot be unticked.
  // Electives, minors and the other groups stay the applicant's choice; a reopened form keeps its saved picks.
  useEffect(() => {
    if (!classId || subjectsFor !== classId || subjectsState !== "ready") return;
    setV((p) => {
      const next = withCompulsory(p.nep || {});
      return (next.major || []).length === (p.nep?.major || []).length ? p : { ...p, nep: next };
    });
  }, [classId, subjectsFor, subjectsState]);

  // A submitted form under review is locked: only its documents can still be replaced (the server enforces the same).
  // Its other answers are not checked again here; a missing answer is corrected when the office returns the form.
  const locked = update && !!application && !application.isEditable;

  /* ---- guards ---- */
  if (!done && !busy && !update && application) {
    return (
      <Card title="Application already submitted">
        <Notice tone="warn">
          You have already submitted your admission form (<b>{application.ref}</b>). Only one form should be submitted for a class —
          multiple forms for the same class are rejected. You can update your form instead.
        </Notice>
        <div className="btns" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={() => go("update")}>Update form</button>
          <button type="button" className="btn ghost" onClick={() => go("info")}>My admission info</button>
        </div>
      </Card>
    );
  }
  if (update && !application) {
    return (
      <Card title="Update form">
        <Notice tone="warn">You haven’t submitted an admission form yet, so there is nothing to update.</Notice>
        <div className="btns" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={() => go("fill")}>Fill form <ArrowRight size={15} /></button>
        </div>
      </Card>
    );
  }
  if (update && !done && !busy && application.statusIndex >= 2) {
    return (
      <Card title="Update form">
        <Notice tone="bad">Your application has already been approved, so the form can no longer be edited. Please contact the admission office for any correction.</Notice>
        <div className="btns" style={{ marginTop: 16 }}>
          <button type="button" className="btn ghost" onClick={() => go("info")}>My admission info</button>
        </div>
      </Card>
    );
  }

  if (done) {
    return (
      <Card>
        <div className="success">
          <div className="tick"><CheckCircle2 size={38} /></div>
          <h3>{done.updated ? "Form updated successfully" : "Application submitted!"}</h3>
          <p>{done.updated ? "Your changes have been saved." : "Your admission form has been submitted for review. Keep this reference number safe."}</p>
          <div className="refbox">{done.ref}</div>
          <div className="btns">
            <button type="button" className="btn" onClick={() => go("print")}><Printer size={16} /> Print form</button>
            <button type="button" className="btn ghost" onClick={() => go("download")}><Download size={16} /> Download form</button>
            <button type="button" className="btn ghost" onClick={() => go("info")}><Eye size={16} /> My admission info</button>
          </div>
        </div>
      </Card>
    );
  }

  /* ---- actions ---- */
  const set = (id, val) => {
    setV((p) => {
      const n = { ...p, [id]: val };
      if (id === "programLevel") { n.class = ""; n.mainGroup = ""; n.majorGroup = ""; n.minorGroup = ""; }
      if (id === "class") { n.mainGroup = ""; n.majorGroup = ""; n.minorGroup = ""; }
      if (id === "mainGroup") {
        if (n.majorGroup === val) n.majorGroup = "";
        if (n.minorGroup === val) n.minorGroup = "";
      }
      if (id === "majorGroup" && n.minorGroup === val) n.minorGroup = "";
      // A new class has its own Main Group and subjects.
      if (id === "class") { n.mainGroup = ""; n.majorGroup = ""; n.minorGroup = ""; n.nep = {}; }
      // The full name is built again from the name parts and format; typing in it keeps the applicant's correction
      // (emptying it goes back to the generated name).
      if (NAME_PARTS.includes(id)) n.fullNameEdited = false;
      if (id === "fullName") n.fullNameEdited = String(val ?? "").trim() !== "";
      return n;
    });
    setErrors((e) => (e[id] ? { ...e, [id]: undefined } : e));
    setSavedAt(null);
  };

  const focusFirst = (er) => {
    const first = Object.keys(er).find((k) => er[k]);
    if (first) setTimeout(() => document.getElementById(`f-${first}`)?.focus(), 50);
  };

  // The document steps cannot be checked until the server's document list has arrived.
  const rulesProblem = () => {
    if (rulesState === "ready") return "";
    return rulesState === "loading"
      ? "The list of documents to upload is still loading. Please wait a moment."
      : "The list of documents to upload could not be loaded. Check your connection and try again.";
  };

  // The steps that are checked: all of them, or only the document steps of a locked form under review.
  const checked = (s) => !locked || !!s.docs;

  const next = () => {
    if (STEPS[step].docs && rulesProblem()) return setNotice(rulesProblem());
    const er = checked(STEPS[step]) ? validateStep(STEPS[step], v) : {};
    setErrors((p) => ({ ...p, ...er }));
    const n = Object.keys(er).length;
    if (n) {
      setNotice(`Please fix the ${n} highlighted field${n > 1 ? "s" : ""} to continue.`);
      return focusFirst(er);
    }
    setNotice("");
    setStep(step + 1);
    setMax((m) => Math.max(m, step + 1));
  };

  const goTo = (i) => {
    if (i > max) return;
    setNotice("");
    setStep(i);
  };

  // Saves everything filled in so far on the server (status stays "draft"; nothing is checked or submitted).
  const saveDraft = async () => {
    if (savingDraft) return;
    setSavingDraft(true);
    setDraftOk("");
    try {
      const saved = await saveDraftToServer(v, { step, furthestStep: max });
      // Keep what the applicant typed; take the server's references for the uploaded files so they are not sent again.
      setV((p) => {
        const n = { ...p, aadhaarMasked: saved.aadhaarMasked || p.aadhaarMasked || "" };
        for (const key of Object.keys(saved)) if (isDocField(key) && saved[key]) n[key] = saved[key];
        return n;
      });
      setNotice("");
      setSavedAt(new Date());
      setDraftOk("Application draft saved successfully. You can sign out and continue later from this step.");
    } catch (err) {
      const fields = (err?.errors || err?.cause?.response?.data?.error?.errors || []).map((e) => e.field).filter(Boolean);
      setNotice(`The draft could not be saved: ${err?.message || "please try again."}${fields.length ? ` (${fields.join(", ")})` : ""}`);
    } finally {
      setSavingDraft(false);
    }
  };

  const submit = async () => {
    if (rulesProblem()) return setNotice(rulesProblem());
    const er = locked ? STEPS.filter(checked).reduce((acc, s) => ({ ...acc, ...validateStep(s, v) }), {}) : validateAll(v);
    const n = Object.keys(er).length;
    if (n) {
      setErrors(er);
      const si = STEPS.findIndex((s) => stepFields(s, v).some((x) => er[x.id]));
      setStep(si);
      setNotice(`${n} field${n > 1 ? "s need" : " needs"} attention before you can submit.`);
      return focusFirst(er);
    }
    if (!agree) return setAgreeErr(true);
    setBusy(true);
    try {
      if (update) {
        await updateApplication(v);
        setDone({ ref: application.ref, updated: true });
      } else {
        const app = await submitApplication(v);
        setDone({ ref: app.ref });
      }
    } catch (err) {
      // Show the server's answer (for example a missing field or a rejected file) in the form's notice.
      const fields = (err?.errors || err?.cause?.response?.data?.error?.errors || []).map((e) => e.field).filter(Boolean);
      setNotice(`${err?.message || "The application could not be saved."}${fields.length ? ` (${fields.join(", ")})` : ""}`);
    } finally {
      setBusy(false);
    }
  };

  /* ---- render ---- */
  const cur = STEPS[step];
  return (
    <Card>
      <div ref={top} />
      <ol className="stepper" aria-label="Form steps">
        {labels.map((l, i) => (
          <li key={l} className={i < step ? "done" : i === step ? "cur" : ""}>
            <button type="button" disabled={i > max} onClick={() => goTo(i)} aria-current={i === step ? "step" : undefined}>
              <span className="n">{i < step ? <CheckCircle2 size={18} /> : i + 1}</span>
              {l}
            </button>
          </li>
        ))}
      </ol>
      <div className="prog">
        <div className="bar"><div style={{ width: `${comp.pct}%` }} /></div>
        <span><b>{comp.pct}%</b> · {comp.filled} of {comp.total} fields filled</span>
      </div>

      {notice && <div style={{ marginTop: 14 }}><Notice tone="bad" onClose={() => setNotice("")}>{notice}</Notice></div>}
      {draftOk && !notice && <div style={{ marginTop: 14 }}><Notice tone="ok" onClose={() => setDraftOk("")}>{draftOk}</Notice></div>}

      {step < REVIEW ? (
        <>
          <h3 className="step-h" style={{ marginTop: 20 }}>Step {step + 1}: {cur.title}</h3>
          <p className="lead" style={{ margin: "4px 0 0" }}>Fields marked <span style={{ color: "#9b1230" }}>*</span> are required.</p>
          <div className="fields">
            {stepFields(cur, v).map((fld) => (
              <Field key={fld.id} fld={fld} v={v} set={set} error={errors[fld.id]} subjectsState={subjectsState} />
            ))}
          </div>
          {cur.docs && rulesState !== "ready" && <p className="lead" style={{ marginTop: 12 }}>{rulesProblem()}</p>}
        </>
      ) : (
        <>
          <h3 className="step-h" style={{ marginTop: 20 }}>Review &amp; {update ? "save" : "submit"}</h3>
          <p className="lead" style={{ margin: "4px 0 0" }}>Check your details carefully. Use <b>Edit</b> on any section to change it.</p>
          <div className="review">
            {sheetRows(v).map((sec, i) => (
              <section key={sec.id} className="review-sec">
                <header>
                  <h4>{i + 1}. {sec.title}</h4>
                  <button type="button" className="mini" onClick={() => goTo(i)}>Edit</button>
                </header>
                <dl>
                  {sec.rows.map(([l, val]) => (
                    <div key={l}>
                      <dt>{l}</dt>
                      <dd>{sec.id === "subjects" && val !== "Not provided" ? <Pill>{val}</Pill> : val}</dd>
                    </div>
                  ))}
                  {sec.files.map(([l, f]) => <div key={l}><dt>{l}</dt><dd>{f ? `✓ ${f.name}` : "Not uploaded"}</dd></div>)}
                </dl>
              </section>
            ))}
          </div>
          <label className="agree">
            <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setAgreeErr(false); }} />
            I declare that all the information provided is true and correct. I understand that wrong information may lead to cancellation of my admission.
          </label>
          {agreeErr && <small style={{ color: "#d92d20", fontSize: 12.5 }}>Please accept the declaration to continue.</small>}
        </>
      )}

      <div className="nav-row">
        <button type="button" className="btn ghost" onClick={() => goTo(step - 1)} disabled={step === 0}><ArrowLeft size={15} /> Back</button>
        <div className="btns" style={{ alignItems: "center" }}>
          {!update && (
            <>
              {savedAt && <span className="saved"><CheckCircle2 size={14} /> Draft saved {savedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
              <button type="button" className="btn ghost" onClick={saveDraft} disabled={savingDraft || busy}><Save size={15} /> {savingDraft ? "Saving…" : "Save draft"}</button>
            </>
          )}
          {step < REVIEW ? (
            <button type="button" className="btn" onClick={next}>{step === REVIEW - 1 ? "Review" : "Next"} <ArrowRight size={15} /></button>
          ) : (
            <button type="button" className="btn" onClick={submit} disabled={busy}>
              {busy ? "Please wait…" : update ? "Save changes" : "Submit application"} <CheckCircle2 size={15} />
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}