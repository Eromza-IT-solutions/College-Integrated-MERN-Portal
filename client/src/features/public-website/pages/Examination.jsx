import { useMemo, useState } from "react";
import { Download, Mail, Phone, MapPin, FileText } from "lucide-react";
import { mergeSectionDocuments, useSectionDocuments } from "../sectionDocuments";
import { useApiData } from "../../../hooks/useApiData";
import { fetchAllPublic, fetchPublicSiteSettings } from "../publicContent";
import { fetchPublicCatalog } from "../publicCatalogApi";

/* ------------------------------------------------------------------ */
/* DATA — everything below is read from the database                   */
/* ------------------------------------------------------------------ */

const SECTION = "examinations";

// Documents uploaded in Website Admin -> Section PDF Library are stored as website
// content with meta.section "examinations" and one of these meta.subsection keys.
const TABS = [
  { id: "handbook", label: "Examination Handbook" },
  { id: "committee", label: "Examination Committee" },
  { id: "notices", label: "Examination Notices/Circulars" },
  { id: "timetable", label: "Examination Timetable" },
  { id: "marks", label: "Internal Marks" },
  { id: "results", label: "Results" },
  { id: "credit", label: "Credit and Grade point Calculation Sheet" },
  { id: "contact", label: "Contact Us" },
];

// The examination cell staff are faculty profiles whose department is "Examination".
// Keeping them as ordinary faculty records means the Website Admin can edit them on
// the Faculty Profiles screen; they are not shown on any department page.
const toExamStaff = (item) => ({
  id: item.id,
  name: item.title,
  designation: item.meta?.designation || "",
  qualification: item.meta?.qualification || "",
  email: item.meta?.email || "",
  phone: item.meta?.phone || "",
});

function useExamStaff() {
  const { data } = useApiData(() =>
    fetchAllPublic("faculty")
      .then((items) =>
        (items ?? [])
          .filter((item) => String(item.category ?? "").trim().toLowerCase() === "examination")
          .map(toExamStaff),
      )
      .catch(() => []),
  );
  return data ?? [];
}

// The handbook table lists every programme the college offers; a programme gets a
// download link only when a handbook document for it is published.
function useProgrammes() {
  const { data } = useApiData(() => fetchPublicCatalog().catch(() => []));
  return useMemo(() => {
    const seen = new Map();
    for (const department of data ?? []) {
      for (const programme of department.programs ?? []) {
        if (programme.name && !seen.has(programme.name.toLowerCase())) {
          seen.set(programme.name.toLowerCase(), programme.name);
        }
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [data]);
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function DownloadLink({ file }) {
  if (!file) return <span className="na">Not available</span>;
  return (
    <a className="dl" href={file} target="_blank" rel="noopener noreferrer" download>
      <Download size={14} /> Download
    </a>
  );
}

const dateText = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

function DocList({ rows, empty }) {
  if (!rows.length) {
    return (
      <p className="empty">
        <FileText size={18} /> {empty}
      </p>
    );
  }
  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr><th>Sr.No</th><th>Title</th><th>Date</th><th>File</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? `${r.label}-${i}`}>
              <td>{i + 1}</td>
              <td>{r.label}</td>
              <td>{r.dateLabel || dateText(r.date) || "—"}</td>
              <td><DownloadLink file={r.url} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Panel({ id, documents, staff, programmes, address }) {
  const merged = (subsection, fallback = []) =>
    mergeSectionDocuments(SECTION, subsection, documents, fallback);

  switch (id) {
    case "handbook": {
      const handbooks = merged(
        "handbook",
        programmes.map((name) => ({ label: name, programme: name, url: "" })),
      );
      return (
        <>
          <h2>Examination Handbook</h2>
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr><th>Sr.No</th><th>Name of Programme</th><th>Examination Handbook</th></tr>
              </thead>
              <tbody>
                {handbooks.map((h, i) => (
                  <tr key={h.id ?? `${h.programme || h.label}-${i}`}>
                    <td>{i + 1}</td>
                    <td>{h.programme || h.label}</td>
                    <td><DownloadLink file={h.url} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }

    case "committee":
      return (
        <>
          <h2>Department of Examination</h2>
          <p>
            The department of examinations is entrusted with responsibility of conducting fair and timely exams as per
            the academic and examination calendar for various UG/PG/Ph.D programmes.
          </p>
          <p>
            Under the mentorship and guidance of the members of the BOS, Faculty, Examination Committee, Head of the
            Departments, Members of AC, the Principal and the Director of Examination, SPPU, the examination cell of
            the college strives to achieve great heights of success.
          </p>
          <p className="callout">
            For all exam related queries students can contact the examination cell.
          </p>

          {staff.length === 0 ? (
            <p className="empty">
              <FileText size={18} /> Examination staff details will be added soon.
            </p>
          ) : (
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr><th>Sr. No.</th><th>Name of the staff</th><th>Designation</th><th>Qualification</th></tr>
                </thead>
                <tbody>
                  {staff.map((person, i) => (
                    <tr key={person.id ?? person.name}>
                      <td>{i + 1}.</td>
                      <td>{person.name}</td>
                      <td>{person.designation || "—"}</td>
                      <td>{person.qualification || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      );

    case "notices":
      return (
        <>
          <h2>Examination Notices / Circulars</h2>
          <DocList rows={merged("notice")} empty="No examination notices have been published yet." />
          <p className="more"><a href="/notice">View all college notices / circulars →</a></p>
        </>
      );

    case "timetable":
      return (
        <>
          <h2>Examination Timetable</h2>
          <DocList rows={merged("timetable")} empty="The examination timetable will be displayed here once it is published." />
        </>
      );

    case "marks":
      return (
        <>
          <h2>Internal Marks</h2>
          <DocList rows={merged("internal-marks")} empty="Internal marks will be displayed here once they are published." />
        </>
      );

    case "results":
      return (
        <>
          <h2>Results</h2>
          <DocList rows={merged("result")} empty="Results will be displayed here once they are declared." />
        </>
      );

    case "credit":
      return (
        <>
          <h2>Credit and Grade Point Calculation Sheet</h2>
          <DocList rows={merged("credit")} empty="The credit and grade point calculation sheet will be published here." />
        </>
      );

    case "contact": {
      const contacts = staff.filter((person) => person.email || person.phone);
      return (
        <>
          <h2>Contact Us</h2>
          <p>For all exam related queries students can contact the examination cell.</p>
          {contacts.length === 0 ? (
            <p className="empty">
              <FileText size={18} /> Examination contact details will be added soon.{" "}
              <a href="/contact">See the college contact page.</a>
            </p>
          ) : (
            <ul className="contact">
              {contacts.map((person) => (
                <li key={person.id ?? person.name}>
                  <Mail size={18} />
                  <span>
                    {person.name}
                    {person.designation ? ` — ${person.designation}` : ""}
                    <br />
                    {person.email && <a href={`mailto:${person.email}`}>{person.email}</a>}
                    {person.email && person.phone ? <br /> : null}
                    {person.phone && (
                      <a href={`tel:+91${person.phone.replace(/\s/g, "")}`}>{person.phone}</a>
                    )}
                  </span>
                </li>
              ))}
              <li>
                <MapPin size={18} />
                <span>{address || "The college address is available on the Contact page."}</span>
              </li>
            </ul>
          )}
        </>
      );
    }

    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ExaminationPage() {
  const [active, setActive] = useState("handbook");
  const documents = useSectionDocuments(SECTION);
  const staff = useExamStaff();
  const programmes = useProgrammes();
  const { data: site } = useApiData(() => fetchPublicSiteSettings().catch(() => ({})));

  return (
    <div className="exam">
      <style>{css}</style>

      <header className="banner">
        <h1>Examination</h1>
      </header>

      <div className="layout">
        <nav className="side" aria-label="Examination sections">
          <ul role="tablist">
            {TABS.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active === t.id}
                  className={"tab" + (active === t.id ? " active" : "")}
                  onClick={() => setActive(t.id)}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <main className="content" role="tabpanel" key={active}>
          <Panel id={active} documents={documents} staff={staff} programmes={programmes} address={site?.collegeAddress} />
        </main>
      </div>
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap');
.exam{--navy:#1d3567;--red:#e11d48;--ink:#2a2f40;--mut:#6b7080;--line:#e3e6ef;
  font-family:'Open Sans',system-ui,sans-serif;color:var(--ink);background:#fff;min-height:100vh}
.exam *{box-sizing:border-box}

.banner{position:relative;height:150px;display:grid;place-items:center;
  background:
    linear-gradient(rgba(20,25,50,.78),rgba(20,25,50,.78)),
    linear-gradient(115deg,#5b3a1e,#2b2f3a 45%,#6a4a2a);
  background-size:cover;background-position:center}
.banner h1{margin:0;color:#fff;font:700 45px 'Open Sans',sans-serif;letter-spacing:.01em}
.back{position:absolute;top:16px;left:16px;display:inline-flex;align-items:center;gap:7px;padding:8px 16px;border-radius:999px;
  color:#fff;text-decoration:none;font:600 14px 'Open Sans',sans-serif;background:rgba(255,255,255,.12);
  border:1px solid rgba(255,255,255,.45);backdrop-filter:blur(4px);transition:background .15s}
.back:hover{background:rgba(255,255,255,.24)}
.back:focus-visible,.tab:focus-visible{outline:3px solid #e3b82b;outline-offset:2px}

.layout{width:min(1180px,100%);margin:0 auto;padding:56px 20px 72px;display:grid;grid-template-columns:262px 1fr;gap:64px;align-items:start}

.side ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.tab{display:flex;align-items:center;width:100%;min-height:43px;padding:10px 18px;text-align:left;cursor:pointer;text-decoration:none;
  background:var(--navy);color:#fff;border:0;border-right:6px solid var(--red);font:400 16.5px/1.5 'Open Sans',sans-serif;
  transition:background .15s,transform .15s}
.tab:hover{background:#27447f}
.tab.active{background:#14264f;font-weight:700;transform:translateX(4px)}

.content{min-width:0;animation:fade .25s ease}
@keyframes fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.content h2{margin:0 0 18px;font-size:25.5px;font-weight:700;color:var(--navy);padding-bottom:10px;border-bottom:3px solid var(--red);display:inline-block}
.content p{margin:0 0 14px;font-size:17px;line-height:1.75;color:#444a5e;text-align:justify}
.content a{color:var(--navy)}
.callout{padding:14px 18px;background:#f4f6fc;border-left:4px solid var(--navy);text-align:left!important}
.callout svg{vertical-align:-2px;margin-right:6px;color:var(--navy)}

.tbl-wrap{overflow-x:auto;margin-top:6px}
table{width:100%;border-collapse:collapse;border:1px solid var(--line);font-size:16.5px}
th,td{padding:9px 8px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:700;color:#111;border-bottom:2px solid #222;white-space:nowrap}
th:first-child,td:first-child{width:78px;padding-left:8px}
td{color:#444a5e}
tbody tr:hover td{background:#f8f9fd}
tr.band td{background:#eef1fa;font-weight:700;color:var(--navy)}
.dl{display:inline-flex;align-items:center;gap:6px;color:#6b7080;text-decoration:none}
.dl:hover{color:var(--red);text-decoration:underline}
.na{color:#a3a8b8;font-size:15.5px;font-style:italic}

.empty{display:flex;align-items:center;gap:10px;padding:18px;background:#f4f6fc;border:1px dashed #c4cbe3;text-align:left!important}
.more{margin-top:18px!important}
.contact{list-style:none;margin:18px 0 0;padding:0;display:grid;gap:14px}
.contact li{display:flex;gap:14px;align-items:flex-start;padding:16px 18px;background:#f4f6fc;border-left:4px solid var(--red);line-height:1.6;font-size:17px}
.contact svg{color:var(--navy);margin-top:3px;flex-shrink:0}

@media(max-width:860px){
  .layout{grid-template-columns:1fr;gap:28px;padding:32px 16px 56px}
  .banner{height:130px}.banner h1{font-size:35.5px;margin-top:26px}
  .tab.active{transform:none}
}
@media(prefers-reduced-motion:reduce){.content{animation:none}.tab,.back{transition:none}}
`;
