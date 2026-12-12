import { useEffect, useState } from "react";
import { Printer, ArrowRight, Download } from "lucide-react";
import { applicantApplicationPdfUrl, downloadApplicantApplicationPdf } from "../../../services/admissionFormApi";
import { Card, Notice, PageShell, useAdmission } from "./AdmissionShared";

export default function AdmissionPrintForm() {
  const { application, go } = useAdmission();
  const [pdfUrl, setPdfUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!application) return undefined;
    let live = true;
    let objectUrl = "";
    setPdfUrl("");
    setError("");
    applicantApplicationPdfUrl(application)
      .then((url) => {
        objectUrl = url;
        if (live) setPdfUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch((err) => {
        if (live) setError(err.message || "Could not load the admission form.");
      });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [application]);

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
    <PageShell title="Print Form">
      {!application ? (
        <Card title="Print form">
          <Notice tone="warn">You haven’t submitted an admission form yet, so there is nothing to print.</Notice>
          <div className="btns" style={{ marginTop: 16 }}>
            <button type="button" className="btn" onClick={() => go("fill")}>Fill form <ArrowRight size={15} /></button>
          </div>
        </Card>
      ) : (
        <>
          <Card title="Print your application">
            <p className="lead">This is the same six-page form the admission office receives. Open it, then choose “Print” and “Save as PDF” if you want a PDF copy.</p>
            {error && <Notice tone="bad">{error}</Notice>}
            <div className="btns">
              <button type="button" className="btn" onClick={() => pdfUrl && window.open(pdfUrl, "_blank", "noopener")} disabled={!pdfUrl}>
                <Printer size={16} /> Open / print PDF
              </button>
              <button type="button" className="btn ghost" onClick={download} disabled={busy}>
                <Download size={16} /> {busy ? "Preparing PDF…" : "Download instead"}
              </button>
            </div>
          </Card>
          {pdfUrl ? (
            <iframe className="pdf-preview" src={pdfUrl} title="Admission form PDF preview" />
          ) : (
            <Card title="Preview"><Notice tone="info">Preparing the form preview…</Notice></Card>
          )}
        </>
      )}
    </PageShell>
  );
}
