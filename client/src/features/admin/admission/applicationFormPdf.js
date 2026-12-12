import { buildHtml } from "../../student/admission/ApplicationSheet";
import { loadApplicationForm } from "../../../services/admissionFormApi";

// The complete application form as a PDF: the same printable form the applicant gets (ApplicationSheet.buildHtml),
// drawn by the browser, so every script (Devanagari, Urdu, ...) prints exactly as it is shown on screen.
// The PDF libraries are loaded only when a PDF is made.

const PAGE = { width: 210, height: 297, margin: 10 }; // A4, millimetres
const FRAME_WIDTH = 860; // CSS pixels: the form's own width (820) and its side padding

const waitFor = (target, event) => new Promise((resolve) => target.addEventListener(event, resolve, { once: true }));

async function renderedFrame(html) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("tabindex", "-1");
  frame.style.cssText = `position:fixed;left:-${FRAME_WIDTH * 2}px;top:0;width:${FRAME_WIDTH}px;height:1200px;border:0`;
  const loaded = waitFor(frame, "load");
  frame.srcdoc = html;
  document.body.appendChild(frame);
  await loaded;
  const doc = frame.contentDocument;
  await Promise.all([...doc.images].map((img) => (img.complete ? null : Promise.race([waitFor(img, "load"), waitFor(img, "error")]))));
  if (doc.fonts?.ready) await doc.fonts.ready;
  return frame;
}

// Where a page may end (in CSS pixels from the top of the form): below a table row, a heading or the header,
// so no line of text is cut in half between two pages.
function breakPoints(doc) {
  const top = doc.body.getBoundingClientRect().top;
  return [...doc.body.querySelectorAll("tr, h4, .h, .s")]
    .map((el) => el.getBoundingClientRect().bottom - top)
    .sort((a, b) => a - b);
}

/** Makes the PDF of a printable form (HTML from buildHtml) and downloads it. */
export async function downloadFormPdf(html, fileName) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas")]);
  const frame = await renderedFrame(html);
  try {
    const doc = frame.contentDocument;
    const scale = 2;
    const canvas = await html2canvas(doc.body, { scale, backgroundColor: "#ffffff", logging: false, windowWidth: FRAME_WIDTH });
    const cuts = breakPoints(doc).map((y) => Math.round(y * scale));

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const contentWidth = PAGE.width - PAGE.margin * 2;
    const mmPerPx = contentWidth / canvas.width;
    const pageHeightPx = Math.floor((PAGE.height - PAGE.margin * 2) / mmPerPx);

    let start = 0;
    let first = true;
    while (start < canvas.height) {
      let end = Math.min(start + pageHeightPx, canvas.height);
      if (end < canvas.height) {
        const cut = cuts.filter((y) => y > start + pageHeightPx * 0.5 && y <= end).pop();
        if (cut) end = cut;
      }
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = end - start;
      const ctx = slice.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, start, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (!first) pdf.addPage();
      pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", PAGE.margin, PAGE.margin, contentWidth, slice.height * mmPerPx);
      first = false;
      start = end;
    }
    pdf.save(fileName);
  } finally {
    frame.remove();
  }
}

export const formPdfName = (ref) => `Admission-Form-${ref || "application"}.pdf`;

/** Loads an application's complete form and downloads it as a PDF (admission office). */
export async function downloadApplicationFormPdf(applicationId) {
  const form = await loadApplicationForm(applicationId);
  try {
    await downloadFormPdf(buildHtml(form.application, form.academicYear, form.rules), formPdfName(form.application.ref));
  } finally {
    form.release();
  }
}
