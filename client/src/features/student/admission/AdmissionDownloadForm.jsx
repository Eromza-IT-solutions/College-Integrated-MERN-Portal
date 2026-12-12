import { useState } from "react";
import { Download, FileText, Printer, ArrowRight } from "lucide-react";
import { fileName } from "./ApplicationSheet";
import { downloadApplicantApplicationPdf } from "../../../services/admissionFormApi";
import { Card, Notice, PageShell, fmt, useAdmission } from "./AdmissionShared";

export default function AdmissionDownloadForm() {
  const { application, go } = useAdmission();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      await downloadApplicantApplicationPdf(application);
    } catch (err) {
      setError(err.message || "Could not download the admission form.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageShell title="Download Form">
      {!application ? (
        <Card title="Download form">
          <Notice tone="warn">You haven’t submitted an admission form yet, so there is nothing to download.</Notice>
          <div className="btns" style={{ marginTop: 16 }}>
            <button type="button" className="btn" onClick={() => go("fill")}>Fill form <ArrowRight size={15} /></button>
          </div>
        </Card>
      ) : (
        <div className="grid-2">
          <Card title="Your admission form">
            <dl className="kv" style={{ marginBottom: 20 }}>
              <div><dt>File</dt><dd><FileText size={14} style={{ verticalAlign: -2 }} /> {fileName(application)}</dd></div>
              <div><dt>Application no.</dt><dd>{application.ref}</dd></div>
              <div><dt>Submitted on</dt><dd>{fmt(new Date(application.submittedOn))}</dd></div>
              <div><dt>Class</dt><dd>{application.values.class}</dd></div>
            </dl>
            {error && <Notice tone="bad">{error}</Notice>}
            <div className="btns">
              <button type="button" className="btn" onClick={download} disabled={busy}>
                <Download size={16} /> {busy ? "Preparing PDF…" : "Download form"}
              </button>
              <button type="button" className="btn ghost" onClick={() => go("print")}><Printer size={16} /> Print / save as PDF</button>
            </div>
          </Card>
          <Card title="How to use the file">
            <ol className="lead" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.9 }}>
              <li>Download the six-page PDF form to your device.</li>
              <li>Print it, or open it in any PDF viewer and choose <b>Print</b>.</li>
              <li>Sign the rules, declaration and undertaking pages.</li>
              <li>Submit the printed form with your original documents at the college within 3 days.</li>
            </ol>
          </Card>
        </div>
      )}
    </PageShell>
  );
}
