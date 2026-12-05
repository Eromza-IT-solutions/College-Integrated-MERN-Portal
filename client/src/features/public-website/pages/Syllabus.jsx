import { useMemo, useState } from "react";
import { SYLLABUS_SETS } from "./syllabusData";

/**
 * Syllabus page – Abeda Inamdar Senior College
 *
 * Theme (taken from the college home page)
 *   navy bar      #0d1733   |  nav navy   #172854  |  hero blue #253f83
 *   crimson       #8f0014   |  crimson hover #b60f24
 *   gold          #fbd760   |  gold deep  #e8b737
 *   headings      Playfair Display (serif) – falls back to Georgia
 *
 * Props
 *  - homePath : where the top-left button goes (default "/home")
 *
 * Using react-router? Swap the <a href={homePath}> in <BackButton /> for
 * <Link to={homePath}> to avoid a full page reload.
 */

const serif = { fontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif" };

/* ---------- small pieces ---------- */

function BackButton({ homePath }) {
  return (
    <a
      href={homePath}
      className="inline-flex items-center gap-2 rounded-md bg-[#8f0014] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#b60f24] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fbd760]"
      aria-label="Back to home page"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Home
    </a>
  );
}

function Chevron({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-5 w-5 shrink-0 text-[#fbd760] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
    </svg>
  );
}

// One year cell: null → dash, otherwise one or more download links.
function YearCell({ links, programme, year }) {
  if (!links || links.length === 0) {
    return <span className="text-slate-300" aria-label="Not available">–</span>;
  }
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
      {links.map((l) => (
        <a
          key={l.url}
          href={encodeURI(l.url)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-[#253f83] underline-offset-4 transition hover:text-[#8f0014] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e8b737]"
          aria-label={`${l.label} ${programme} ${year} syllabus (PDF)`}
        >
          <DownloadIcon />
          {l.label}
        </a>
      ))}
    </div>
  );
}

function FacultyPanel({ faculty, programmes, open, onToggle, id }) {
  return (
    <section className="overflow-hidden rounded-lg border border-[#d9deec] bg-white shadow-sm">
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          className="flex w-full items-center justify-between gap-4 border-l-4 border-[#8f0014] bg-[#172854] px-5 py-4 text-left transition hover:bg-[#1f3366] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#fbd760]"
        >
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-semibold text-white sm:text-xl" style={serif}>{faculty}</span>
            <span className="text-sm text-white/60">{programmes.length} programmes</span>
          </span>
          <Chevron open={open} />
        </button>
      </h3>

      {open && (
        <div id={`${id}-panel`} className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="bg-[#eef1f8] text-sm text-[#172854]">
                <th scope="col" className="px-5 py-3 font-semibold">Programme</th>
                <th scope="col" className="px-5 py-3 font-semibold">First Year</th>
                <th scope="col" className="px-5 py-3 font-semibold">Second Year</th>
                <th scope="col" className="px-5 py-3 font-semibold">Third Year</th>
              </tr>
            </thead>
            <tbody>
              {programmes.map((p) => (
                <tr key={p.name} className="border-t border-[#e6eaf4] align-top transition hover:bg-[#fbd760]/10">
                  <th scope="row" className="px-5 py-3 text-sm font-semibold text-[#0d1733]">{p.name}</th>
                  <td className="px-5 py-3"><YearCell links={p.fy} programme={p.name} year="First Year" /></td>
                  <td className="px-5 py-3"><YearCell links={p.sy} programme={p.name} year="Second Year" /></td>
                  <td className="px-5 py-3"><YearCell links={p.ty} programme={p.name} year="Third Year" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- page ---------- */

export default function Syllabus({ homePath = "/" }) {
  const [activeSet, setActiveSet] = useState(SYLLABUS_SETS[0].id);
  const [query, setQuery] = useState("");
  const [openMap, setOpenMap] = useState({}); // keyed "<set>:<faculty>"

  const current = SYLLABUS_SETS.find((s) => s.id === activeSet);
  const searching = query.trim().length > 0;

  // Filter programmes by search text; hide faculties with no matches.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return current.faculties
      .map((f) => ({
        ...f,
        programmes: q ? f.programmes.filter((p) => p.name.toLowerCase().includes(q)) : f.programmes,
      }))
      .filter((f) => f.programmes.length > 0);
  }, [current, query]);

  const isOpen = (faculty) => {
    if (searching) return true; // show matches straight away
    const key = `${activeSet}:${faculty}`;
    return key in openMap ? openMap[key] : false;
  };

  const toggle = (faculty) => {
    const key = `${activeSet}:${faculty}`;
    setOpenMap((m) => ({ ...m, [key]: !isOpen(faculty) }));
  };

  return (
    <div className="min-h-screen bg-[#f3f5fa] text-slate-800">
      {/* top bar – back button on the left */}
      <header className="sticky top-0 z-20 bg-[#0d1733] shadow-md">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <BackButton homePath={homePath} />
          <p className="hidden min-w-0 truncate text-sm font-medium text-white/80 sm:block">
            M.C.E. Society’s Abeda Inamdar Senior College, Pune
          </p>
          <span className="ml-auto hidden rounded-full bg-[#fbd760] px-3 py-1 text-xs font-semibold text-[#0d1733] md:inline">
            Admissions Open for Academic Year 2026–27
          </span>
        </div>
      </header>

      {/* title banner, same navy gradient as the home hero */}
      <div className="bg-gradient-to-br from-[#131e43] via-[#1e2c4d] to-[#253f83] pb-16 pt-10 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h1 className="text-4xl font-bold sm:text-5xl" style={serif}>
            <span className="text-[#fbd760]">Syllabus</span>
          </h1>
          <div className="mt-4 h-1 w-20 rounded bg-gradient-to-r from-[#b60f24] to-[#fbd760]" />
          <p className="mt-4 max-w-xl text-white/80">
            Download the syllabus PDF for your programme and year. Open a faculty to see its programmes.
          </p>
        </div>
      </div>

      <main className="mx-auto -mt-8 max-w-6xl px-4 pb-16 sm:px-6">
        {/* controls */}
        <div className="flex flex-col gap-4 rounded-lg border border-[#d9deec] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Syllabus year" className="inline-flex rounded-md bg-[#eef1f8] p-1">
            {SYLLABUS_SETS.map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={s.id === activeSet}
                onClick={() => setActiveSet(s.id)}
                className={`rounded px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e8b737] ${
                  s.id === activeSet
                    ? "bg-[#172854] text-white shadow"
                    : "text-[#172854] hover:bg-white"
                }`}
              >
                {s.title}
              </button>
            ))}
          </div>

          <label className="relative block sm:w-72">
            <span className="sr-only">Search programme</span>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search programme, e.g. Physics"
              className="w-full rounded-md border border-[#c9d0e3] bg-white py-2 pl-9 pr-3 text-sm placeholder:text-slate-400 focus:border-[#253f83] focus:outline-none focus:ring-2 focus:ring-[#e8b737]/60"
            />
          </label>
        </div>

        <p className="mt-4 px-1 text-sm text-slate-600">
          <span className="font-semibold text-[#172854]">{current.title}</span> · {current.note}
        </p>

        {/* faculties */}
        <div className="mt-3 space-y-4">
          {visible.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#c9d0e3] bg-white p-10 text-center text-slate-500">
              No programme matches “{query}”. Try a shorter name.
            </div>
          ) : (
            visible.map((f, i) => (
              <FacultyPanel
                key={`${activeSet}-${f.faculty}`}
                id={`faculty-${activeSet}-${i}`}
                faculty={f.faculty}
                programmes={f.programmes}
                open={isOpen(f.faculty)}
                onToggle={() => toggle(f.faculty)}
              />
            ))
          )}
        </div>
      </main>

      <footer className="border-t-4 border-[#e8b737] bg-[#0d1733] py-6 text-center text-sm text-white/70">
        M.C.E. Society’s Abeda Inamdar Senior College · Azam Campus, Camp, Pune 411001
      </footer>
    </div>
  );
}