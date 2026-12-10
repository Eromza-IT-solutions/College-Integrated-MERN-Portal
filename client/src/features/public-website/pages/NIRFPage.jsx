import { IQACLayout, DocSection, PdfViewer, useOpenDoc, PDF_BASE } from "./IQACShared";
import { mergeSectionDocuments, useSectionDocuments } from "../sectionDocuments";

const NIRF_DOCS = [
  { label: "Submitted Institute Data for NIRF '2022'", file: `${PDF_BASE}/NIRF22.pdf` },
  { label: "Submitted Institute Data for NIRF '2023'", file: `${PDF_BASE}/NIRF23.pdf` },
  { label: "Submitted Institute Data for NIRF '2024'", file: `${PDF_BASE}/NIRF24.pdf` },
  { label: "Submitted Institute Data for NIRF '2025'", file: `${PDF_BASE}/NIRF25.pdf` },
  { label: "Submitted Institute Data for NIRF '2026'", file: `${PDF_BASE}/NIRF26.pdf` },
];

export default function NIRFPage() {
  const [doc, openDoc, closeDoc] = useOpenDoc();
  const documents = useSectionDocuments("nirf");

  // Published NIRF uploads replace a hard-coded row with the same label, or add a new one.
  const docs = mergeSectionDocuments(
    "nirf",
    undefined,
    documents,
    NIRF_DOCS.map((entry) => ({ label: entry.label, url: entry.file })),
  ).map((entry) => ({ id: entry.id, label: entry.label, file: entry.url }));

  return (
    <IQACLayout title="IQAC/NIRF">
      {doc ? (
        <PdfViewer doc={doc} onClose={closeDoc} />
      ) : (
        <DocSection
          title="National Institutional Ranking Framework (NIRF) Data Submitted"
          docs={docs}
          onOpen={openDoc}
        />
      )}
    </IQACLayout>
  );
}