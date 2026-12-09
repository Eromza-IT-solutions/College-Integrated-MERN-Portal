import { useEffect, useRef, useState } from "react";
import { Download, Printer, X } from "lucide-react";
import { buildHtml } from "../../student/admission/ApplicationSheet";
import { loadApplicationForm } from "../../../services/admissionFormApi";
import { downloadFormPdf, formPdfName } from "./applicationFormPdf";

/**
 * The applicant's complete admission form for the admission office: every section, the photo and signature, the
 * programme and academic year, the chosen subjects and each document's review state. Same form the applicant prints.
 */
export default function ApplicationFormViewer({ applicationId, onClose }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const frameRef = useRef(null);

  useEffect(() => {
    let live = true;
    let loaded = null;
    setForm(null);
    setError("");
    loadApplicationForm(applicationId)
      .then((data) => {
        loaded = data;
        if (live) setForm({ ...data, html: buildHtml(data.application, data.academicYear, data.rules) });
        else data.release();
      })
      .catch((err) => live && setError(err?.response?.data?.message || err.message || "Could not load the application form."));
    return () => {
      live = false;
      loaded?.release();
    };
  }, [applicationId]);

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      await downloadFormPdf(form.html, formPdfName(form.application.ref));
    } catch (err) {
      setError(err.message || "Could not make the PDF.");
    } finally {
      setBusy(false);
    }
  };

  const print = () => frameRef.current?.contentWindow?.print();

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Application form"
        className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-[#172951] to-[#304C7C] p-5 text-white">
          <div>
            <p className="text-xs text-blue-100">APPLICATION FORM</p>
            <h3 className="mt-1 text-xl font-bold">{form?.application.ref || "Loading…"}</h3>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-hidden bg-slate-50">
          {form ? (
            <iframe
              ref={frameRef}
              title="Application form"
              srcDoc={form.html}
              sandbox="allow-same-origin allow-modals"
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <p className="p-6 text-sm text-slate-500">{error || "Loading the application form…"}</p>
          )}
        </div>

        {form && error && <p className="border-t border-rose-100 bg-rose-50 px-5 py-2 text-sm text-rose-700">{error}</p>}

        <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-100 p-5 sm:flex-row">
          <button
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            Close
          </button>
          <button
            disabled={!form}
            onClick={print}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-[#172951] transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer size={17} />
            Print
          </button>
          <button
            disabled={!form || busy}
            onClick={download}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#172951] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#304C7C] disabled:opacity-50"
          >
            <Download size={17} />
            {busy ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}
