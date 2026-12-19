import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft, ChevronLeft, ChevronRight, Mail, Phone,
  MapPin, User, ExternalLink, Info, Clock, Award, CalendarDays,
} from "lucide-react";
import { withDepartmentImages } from "./departmentImages";

/* ------------------------------------------------------------------ */
/* DATA                                                                */
/* ------------------------------------------------------------------ */

// Images come from the college site. To host them yourself, copy the
// /assets/images folder into /public and change this to "/assets/images".
export const IMG = "https://abedainamdarcollege.org.in/assets/images";
export const DETAIL_URL = (id) => `https://abedainamdarcollege.org.in/Departments_detail/d/${id}`;

const fmtDate = (d) => {
  if (!d || d === "0000-00-00") return "";
  const t = new Date(d);
  return isNaN(t) ? "" : t.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const hideBroken = (e) => (e.currentTarget.style.visibility = "hidden");

const titleCase = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

const yearOf = (value) => {
  const years = String(value ?? "").match(/\b(?:19|20)\d{2}\b/g);
  return years?.length ? years[years.length - 1] : "";
};

const rankSuffix = (number) => {
  const n = Number(number);
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10] ?? "th";
};

const WORD_ORDINALS = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
};

const awardLabel = (word) => word[0].toUpperCase() + word.slice(1).toLowerCase();

const awardsOf = (value) => {
  const text = String(value ?? "");
  const found = [];
  const add = (label) => {
    if (label && !found.includes(label)) found.push(label);
  };

  if (/gold\s*medal/i.test(text)) add("Gold Medal");

  for (const match of text.matchAll(/(\d+)\s*(?:st|nd|rd|th)?\s*(rank|position|prize|place)/gi)) {
    add(`${match[1]}${rankSuffix(match[1])} ${awardLabel(match[2])}`);
  }

  for (const match of text.matchAll(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+(rank|position|prize|place)/gi)) {
    const n = WORD_ORDINALS[match[1].toLowerCase()];
    add(`${n}${rankSuffix(n)} ${awardLabel(match[2])}`);
  }

  return found;
};

const initialsOf = (value) =>
  String(value ?? "")
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

const eventTime = (value) => {
  if (!value || /^0{4}-0{2}-0{2}$/.test(String(value))) return -Infinity;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? -Infinity : time;
};

/* ------------------------------------------------------------------ */
/* Toppers carousel                                                    */
/* ------------------------------------------------------------------ */

function Toppers({ toppers = [] }) {
  const [i, setI] = useState(0);
  const n = toppers.length;
  if (!n) return null;
  const t = toppers[Math.min(i, n - 1)];
  const rows = [
    ["NAME", [t.name, t.subName].filter(Boolean).join(", ")], ["COURSE & SUBJECT", t.course], ["RANK", t.rank],
    ["MARKS OBTAIN", t.marks], ["YEAR OF PASSING", t.year], ["AWARD OF IF ANY", t.award],
  ];

  return (
    <section className="card" aria-roledescription="carousel" aria-label="Our University Toppers">
      <div className="card-head">
        <h2>Our University Toppers</h2>
        <div className="arrows">
          <button type="button" onClick={() => setI((i - 1 + n) % n)} aria-label="Previous topper"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => setI((i + 1) % n)} aria-label="Next topper"><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="topper" key={i} aria-live="polite">
        <img src={t.imageUrl || t.img} alt={t.name} onError={hideBroken} />
        <dl>
          {rows.map(([k, v]) => (
            <div key={k}><dt>{k} :</dt> <dd>{v}</dd></div>
          ))}
        </dl>
      </div>

      <div className="dots" role="tablist" aria-label="Choose topper">
        {toppers.map((_, k) => (
          <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`Topper ${k + 1}`}
            className={k === i ? "on" : ""} onClick={() => setI(k)} />
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Department detail                                                   */
/* ------------------------------------------------------------------ */

function Reveal({ children, className = "", min = 120 }) {
  const ref = useRef(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShow(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShow(true);
          io.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={`reveal ${show ? "show" : ""} ${className}`.trim()} style={{ minHeight: show ? undefined : min }}>
      {show ? children : <div className="reveal-ph" aria-hidden="true" />}
    </div>
  );
}

function EventModal({ event, onClose }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!event) return null;

  return (
    <div
      className="event-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="event-dialog" role="dialog" aria-modal="true" aria-label={event.name}>
        <button type="button" className="event-close" onClick={onClose} aria-label="Close event">×</button>
        {event.img && <img src={event.img} alt={event.name} onError={hideBroken} />}
        <div className="event-dialog-body">
          {fmtDate(event.date) && <span className="eyebrow">{fmtDate(event.date)}</span>}
          <h3>{event.name}</h3>
          {(event.venue || event.incharge) && (
            <p className="event-meta">
              {event.venue && <span><MapPin size={14} /> {event.venue}</span>}
              {event.incharge && <span><User size={14} /> {event.incharge}</span>}
            </p>
          )}
          {event.details && <p>{event.details}</p>}
        </div>
      </div>
    </div>
  );
}

function DepartmentDetail({ dept, details, onBack, facultyTitle = "Faculty", basePath = "/departments/arts" }) {
  const data = withDepartmentImages(details[dept.id], dept.id);
  const [more, setMore] = useState(false);
  const [activeEvent, setActiveEvent] = useState(null);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const sectionRefs = useRef({});

  useEffect(() => {
    setMore(false);
    setActiveEvent(null);
    setShowAllEvents(false);
    setActiveTab("overview");
  }, [dept.id]);

  const profile = data?.profile ?? "";
  const teachers = data?.teachers ?? [];
  const programs = data?.programs ?? [];
  const toppers = data?.toppers ?? [];
  const hod = data?.hod;

  const eventSeen = new Set();
  const events = (data?.events ?? [])
    .filter((event) => {
      const key = `${String(event.name ?? "").trim().toLowerCase()}|${String(event.date ?? "").trim()}`;
      if (eventSeen.has(key)) return false;
      eventSeen.add(key);
      return true;
    })
    .sort((a, b) => eventTime(b.date) - eventTime(a.date));

  const rawAchievements = data?.achievements ?? [];

  const facultyList = [];
  const facultySeen = new Set();
  if (hod?.name) {
    facultyList.push({ ...hod, isHod: true });
    facultySeen.add(hod.name.trim().toLowerCase());
  }
  teachers.forEach((t) => {
    const key = String(t.name ?? "").trim().toLowerCase();
    if (!key || facultySeen.has(key)) return;
    facultySeen.add(key);
    facultyList.push({ ...t, isHod: false });
  });

  const achievementMap = new Map();
  rawAchievements.forEach((a) => {
    const key = String(a.name ?? "").trim().toLowerCase();
    if (!key) return;
    if (!achievementMap.has(key)) {
      achievementMap.set(key, { name: a.name, img: a.img, classes: [], awards: [], years: [], notes: [] });
    }
    const item = achievementMap.get(key);
    if (!item.img && a.img) item.img = a.img;
    if (a.cls && !item.classes.includes(a.cls)) item.classes.push(a.cls);
    awardsOf(a.text).forEach((award) => {
      if (!item.awards.includes(award)) item.awards.push(award);
    });
    const year = yearOf(a.text);
    if (year && !item.years.includes(year)) item.years.push(year);
    if (a.text && !item.notes.includes(a.text)) item.notes.push(a.text);
  });
  const achievements = [...achievementMap.values()];

  const long = profile.length > 620;
  const hasHod = Boolean(hod);
  const hasFaculty = facultyList.length > 0;
  const hasEvents = events.length > 0;
  const hasAchievements = achievements.length > 0;
  const hasPrograms = programs.length > 0;
  const hasToppers = toppers.length > 0;
  const visibleEvents = showAllEvents ? events : events.slice(0, 6);
  const stats = data?.stats?.length
    ? data.stats
    : [
        { label: hasPrograms ? "UG & PG" : "Department" },
        { label: `${facultyList.length} Faculty` },
        ...(hasAchievements ? [{ label: `${achievements.length} Achievers` }] : []),
      ];
  const contact = {
    email: data?.contact?.email || hod?.email,
    phone: data?.contact?.phone || hod?.phone,
    location: data?.contact?.location || data?.location,
  };
  const tabs = [
    { key: "overview", label: "Overview", enabled: Boolean(data) },
    { key: "programs", label: "Programs", enabled: hasPrograms },
    { key: "toppers", label: "Toppers", enabled: hasToppers },
    { key: "faculty", label: "Faculty", enabled: hasFaculty },
    { key: "events", label: "Events", enabled: hasEvents },
    { key: "achievements", label: "Achievements", enabled: hasAchievements },
  ].filter((tab) => tab.enabled);

  const goToSection = (key) => {
    setActiveTab(key);
    sectionRefs.current[key]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!data) {
    return (
      <section className="card">
        <button type="button" className="back-list" onClick={onBack}><ArrowLeft size={14} /> All departments</button>
        <h2 className="dept-title">DEPARTMENT OF {dept.name}</h2>
        <p className="empty">
          <Info size={18} /> The profile, faculty, events and achievements of this department will be displayed here soon.
        </p>
        <a className="ext" href={DETAIL_URL(dept.id)} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} /> View on the college website
        </a>
      </section>
    );
  }

  const cover = data.coverImg || data.profileImg;
  const displayName = data.displayName || titleCase(dept.name);
  const heroStyle = cover
    ? { backgroundImage: `linear-gradient(120deg, rgba(12,20,43,.9), rgba(12,20,43,.48)), url("${cover}")` }
    : undefined;

  return (
    <article className="dept-view">
      <header className="dept-hero" style={heroStyle}>
        <div className="dept-hero-inner">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <Link to={basePath}>{facultyTitle}</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span>{displayName}</span>
          </nav>
          <p className="eyebrow">{facultyTitle}</p>
          <h1>{displayName}</h1>
          <p className="hero-tagline">{data.tagline || "Explore the department profile, programmes, faculty and student achievements."}</p>
          <div className="hero-stats">
            {stats.map((stat) => <span key={stat.label} className="stat-chip">{stat.label}</span>)}
          </div>
        </div>
      </header>

      <div className="dept-body">
        <nav className="dept-tabs" aria-label={`${displayName} sections`}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={activeTab === tab.key ? "on" : ""}
              onClick={() => goToSection(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <section
          className="dept-section"
          ref={(node) => { sectionRefs.current.overview = node; }}
        >
          <Reveal className={"overview-grid" + (hasHod ? "" : " single")} min={320}>
            <div className="panel about-panel">
              <span className="eyebrow">Overview</span>
              <h2>About the department</h2>
              <p className={`about-text${more ? " open" : ""}`}>{profile}</p>
              {long && (
                <button type="button" className="link-btn" onClick={() => setMore(!more)}>
                  {more ? "Show less" : "Read more"}
                </button>
              )}
            </div>

            {hasHod && (
              <aside className="panel hod-spotlight">
                <span className="eyebrow">Head of Department</span>
                {hod.photo
                  ? <img src={hod.photo} alt={hod.name} onError={hideBroken} />
                  : <div className="photo-fallback hod-fallback" aria-hidden="true">{initialsOf(hod.name)}</div>}
                <h2>{hod.name}</h2>
                {hod.education && <p className="hod-qual">{hod.education}</p>}
                {hod.experience && <p className="hod-exp"><Clock size={15} /> {hod.experience} of experience</p>}
                <div className="hod-actions">
                  {contact.email && <a className="btn primary" href={`mailto:${contact.email}`}><Mail size={15} /> Email</a>}
                  {contact.phone && <a className="btn ghost" href={`tel:${contact.phone}`}><Phone size={15} /> Call</a>}
                </div>
              </aside>
            )}
          </Reveal>
        </section>

        {hasPrograms && (
          <section
            className="dept-section"
            ref={(node) => { sectionRefs.current.programs = node; }}
          >
            <Reveal className="panel" min={220}>
              <div className="section-head">
                <div>
                  <span className="eyebrow">Programs</span>
                  <h2>Programs offered</h2>
                </div>
              </div>
              <div className="program-grid">
                {programs.map((program) => (
                  <article className="program-card" key={program.name}>
                    {program.level && <span className="program-level">{program.level}</span>}
                    <h3>{program.name}</h3>
                    {program.note && <p>{program.note}</p>}
                    {program.duration && <span className="program-duration"><Clock size={14} /> {program.duration}</span>}
                    <Link className="program-link" to="/student-register">Apply / Details <ChevronRight size={14} /></Link>
                  </article>
                ))}
              </div>
            </Reveal>
          </section>
        )}

        {hasToppers && (
          <section
            className="dept-section"
            ref={(node) => { sectionRefs.current.toppers = node; }}
          >
            <Reveal className="panel" min={260}>
              <div className="section-head">
                <div>
                  <span className="eyebrow">Academic toppers</span>
                  <h2>Department toppers</h2>
                </div>
                <span className="count-pill">{toppers.length} toppers</span>
              </div>
              <div className="dept-topper-grid">
                {toppers.map((topper) => {
                  const period = [topper.academicYear, topper.semester].filter(Boolean).join(" · ");
                  return (
                    <article className="dept-topper-card" key={topper.id ?? `${topper.name}-${period || topper.year}`}>
                      <div className="dept-topper-photo">
                        {topper.imageUrl
                          ? <img src={topper.imageUrl} alt={topper.name} loading="lazy" onError={hideBroken} />
                          : <div className="photo-fallback" aria-hidden="true">{initialsOf(topper.name)}</div>}
                      </div>
                      <div className="dept-topper-body">
                        {period && <span className="eyebrow">{period}</span>}
                        <h3>{[topper.name, topper.subName].filter(Boolean).join(", ")}</h3>
                        {topper.course && <p className="dept-topper-course">{topper.course}</p>}
                        <div className="fame-badges">
                          {topper.rank && <span className="award-badge"><Award size={13} /> {topper.rank}</span>}
                          {topper.marks && <span className="fame-year">{topper.marks}</span>}
                          {!topper.rank && !topper.marks && topper.year && <span className="fame-year">{topper.year}</span>}
                        </div>
                        {topper.award && <p className="dept-topper-award">{topper.award}</p>}
                      </div>
                    </article>
                  );
                })}
              </div>
            </Reveal>
          </section>
        )}

        {hasFaculty && (
          <section
            className="dept-section"
            ref={(node) => { sectionRefs.current.faculty = node; }}
          >
            <Reveal className="panel" min={240}>
              <div className="section-head">
                <div>
                  <span className="eyebrow">Faculty</span>
                  <h2>Meet the department</h2>
                </div>
                <span className="count-pill">{facultyList.length} profiles</span>
              </div>
              <div className="faculty-grid">
                {facultyList.map((person) => (
                  <article className="faculty-card" key={person.name}>
                    <div className="faculty-photo">
                      {person.photo
                        ? <img src={person.photo} alt={person.name} loading="lazy" onError={hideBroken} />
                        : <div className="photo-fallback" aria-hidden="true">{initialsOf(person.name)}</div>}
                      {person.isHod && <span className="role-badge">HOD</span>}
                    </div>
                    <h3>{person.name}</h3>
                    <p className="faculty-role">{person.isHod ? "Head of Department" : "Faculty Member"}</p>
                    {person.education && <p className="faculty-qual">{person.education}</p>}
                    {person.experience && <p className="faculty-exp"><Clock size={14} /> {person.experience}</p>}
                  </article>
                ))}
              </div>
            </Reveal>
          </section>
        )}

        {hasEvents && (
          <section
            className="dept-section"
            ref={(node) => { sectionRefs.current.events = node; }}
          >
            <Reveal className="panel" min={280}>
              <div className="section-head">
                <div>
                  <span className="eyebrow">Events</span>
                  <h2>Department activities</h2>
                </div>
                {events.length > 6 && (
                  <button type="button" className="link-btn" onClick={() => setShowAllEvents(!showAllEvents)}>
                    {showAllEvents ? "Show latest 6" : "View all events"}
                  </button>
                )}
              </div>
              <div className="event-grid">
                {visibleEvents.map((event) => {
                  const dateLabel = fmtDate(event.date);
                  const [day, month, year] = dateLabel.split(" ");
                  return (
                    <button type="button" className="event-card" key={`${event.name}-${event.date}`} onClick={() => setActiveEvent(event)}>
                      <span className={`event-thumb${event.img ? "" : " no-img"}`}>
                        {event.img
                          ? <img src={event.img} alt={event.name} loading="lazy" onError={hideBroken} />
                          : (
                            <span className="event-thumb-fallback">
                              <CalendarDays size={28} aria-hidden="true" />
                              <small>Department event</small>
                            </span>
                          )}
                        {dateLabel && (
                          <span className="event-date">
                            <b>{day}</b>
                            <span>{month} {year}</span>
                          </span>
                        )}
                      </span>
                      <span className="event-card-body">
                        <span className="event-title">{event.name}</span>
                        {(event.venue || event.incharge) && (
                          <span className="event-sub">{event.venue || event.incharge}</span>
                        )}
                        {event.details && <span className="event-excerpt">{event.details}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Reveal>
          </section>
        )}

        {hasAchievements && (
          <section
            className="dept-section"
            ref={(node) => { sectionRefs.current.achievements = node; }}
          >
            <Reveal className="panel" min={260}>
              <div className="section-head">
                <div>
                  <span className="eyebrow">Hall of Fame</span>
                  <h2>Student achievements</h2>
                </div>
                <span className="count-pill">{achievements.length} achievers</span>
              </div>
              <div className="fame-strip">
                {achievements.map((student) => (
                  <article className="fame-card" key={student.name}>
                    <div className="fame-photo">
                      {student.img
                        ? <img src={student.img} alt={student.name} loading="lazy" onError={hideBroken} />
                        : <div className="photo-fallback" aria-hidden="true">{initialsOf(student.name)}</div>}
                    </div>
                    <div className="fame-body">
                      <h3>{student.name}</h3>
                      {student.classes.length > 0 && <p className="fame-program">{student.classes.join(" · ")}</p>}
                      {student.notes.length > 0 && <p className="fame-note">{student.notes.join(" · ")}</p>}
                      {(student.awards.length > 0 || student.years.length > 0) && (
                        <div className="fame-badges">
                          {student.awards.map((award) => <span className="award-badge" key={award}><Award size={13} /> {award}</span>)}
                          {student.years.length > 0 && <span className="fame-year">{student.years.join(" · ")}</span>}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </Reveal>
          </section>
        )}

        <Reveal className="contact-strip" min={140}>
          <div>
            <span className="eyebrow">Contact</span>
            <h2>Get in touch</h2>
          </div>
          <div className="contact-list">
            {contact.email && <a href={`mailto:${contact.email}`}><Mail size={16} /><span><small>Email</small>{contact.email}</span></a>}
            {contact.phone && <a href={`tel:${contact.phone}`}><Phone size={16} /><span><small>Phone</small>{contact.phone}</span></a>}
            {contact.location && <span className="contact-location"><MapPin size={16} /><span><small>Location</small>{contact.location}</span></span>}
          </div>
          <Link to={basePath} className="contact-all">All departments <ChevronRight size={15} /></Link>
        </Reveal>
      </div>

      {activeEvent && <EventModal event={activeEvent} onClose={() => setActiveEvent(null)} />}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/**
 * faculty = { title, departments: [{ id, name }], details: { [id]: {...} } }
 */
export default function DepartmentsPage({ faculty, toppers = [], initialDept = null }) {
  const fac = faculty;
  const navigate = useNavigate();
  const location = useLocation();
  const wantedId = initialDept == null ? null : String(initialDept);
  const [activeId, setActiveId] = useState(wantedId);
  const active = fac.departments.find((d) => String(d.id) === activeId);
  const hasDetail = Boolean(active && (fac.details || {})[activeId]);
  const basePath = location.pathname.startsWith("/departments/science")
    ? "/departments/science"
    : location.pathname.startsWith("/departments/commerce")
      ? "/departments/commerce"
      : "/departments/arts";

  useEffect(() => setActiveId(wantedId), [fac.title, wantedId]);

  const openDept = (id) => {
    navigate(`${basePath}/${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const backToList = () => {
    // Go back to the previous page when there is one; fall back to the
    // department list for direct links or refreshed pages.
    if (location.key && location.key !== "default") {
      navigate(-1);
    } else {
      navigate(basePath);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="dep">
      <style>{css}</style>

      {(!active || !hasDetail) && (
        <header className="banner">
          <h1>Departments List</h1>
          <p>{fac.title}</p>
        </header>
      )}

      <div className={"layout" + (active ? " single" : "")}>
        {!active && (
          <nav className="side" aria-label={`${fac.title} departments`}>
            <ul>
              {fac.departments.map((d) => (
                <li key={d.id}>
                  <button type="button" className={"tab" + (String(d.id) === activeId ? " active" : "")}
                    aria-current={String(d.id) === activeId ? "true" : undefined}
                    onClick={() => openDept(d.id)}>
                    {d.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <main className="content">
          {active ? (
            <DepartmentDetail
              dept={active}
              details={fac.details || {}}
              onBack={backToList}
              facultyTitle={fac.title}
              basePath={basePath}
            />
          ) : <Toppers toppers={toppers} />}
        </main>
      </div>
    </div>
  );
}


const css = `
@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap');
.dep{--navy:#1d3567;--red:#e11d48;--ink:#2a2f40;--mut:#5f6578;--line:#e3e6ef;
  font-family:'Open Sans',system-ui,sans-serif;color:var(--ink);background:#fff;min-height:100vh}
.dep *{box-sizing:border-box}

.banner{position:relative;height:150px;display:flex;flex-direction:column;justify-content:center;align-items:center;
  background:linear-gradient(rgba(20,25,50,.78),rgba(20,25,50,.78)),linear-gradient(115deg,#5b3a1e,#2b2f3a 45%,#6a4a2a)}
.banner h1{margin:0;color:#fff;font:700 42.5px 'Open Sans',sans-serif}
.banner p{margin:4px 0 0;color:#e3b82b;font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:15.5px}
.back{position:absolute;top:16px;left:16px;display:inline-flex;align-items:center;gap:7px;padding:8px 16px;border-radius:999px;
  color:#fff;text-decoration:none;font:600 14px 'Open Sans',sans-serif;background:rgba(255,255,255,.12);
  border:1px solid rgba(255,255,255,.45);backdrop-filter:blur(4px);transition:background .15s}
.back:hover{background:rgba(255,255,255,.24)}
.dep button:focus-visible,.back:focus-visible,.dep a:focus-visible{outline:3px solid #e3b82b;outline-offset:2px}

.layout{width:min(1160px,100%);margin:0 auto;padding:56px 20px 72px;display:grid;grid-template-columns:360px 1fr;gap:30px;align-items:start}
.layout.single{grid-template-columns:1fr;width:100%;max-width:none;padding:0 0 64px}
.layout.single .content>.card{width:min(1160px,calc(100% - 32px));margin:40px auto 0}

.side ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.tab{display:flex;align-items:center;width:100%;min-height:43px;padding:10px 20px;text-align:left;cursor:pointer;
  background:var(--navy);color:#fff;border:0;border-right:6px solid var(--red);font:400 16.5px/1.4 'Open Sans',sans-serif;
  text-transform:uppercase;transition:background .15s,transform .15s}
.tab:hover{background:#27447f}
.tab.active{background:#14264f;font-weight:700;transform:translateX(4px)}

.content{min-width:0}
.back-list{display:inline-flex;align-items:center;gap:7px;margin:0 0 14px;padding:0;border:0;background:none;color:var(--navy);font:600 15.5px 'Open Sans',sans-serif;cursor:pointer}
.back-list:hover{text-decoration:underline}
.card{border:10px solid #f1f1f1;background:#fff;padding:28px 30px 30px;animation:fade .25s ease}
@keyframes fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:18px}
.card h2{margin:0;font-size:22.5px;font-weight:700;color:#1b2d63}
.arrows{display:flex;gap:6px}
.arrows button{width:30px;height:26px;display:grid;place-items:center;border:0;background:#ececec;color:#666;cursor:pointer;border-radius:2px}
.arrows button:hover{background:var(--navy);color:#fff}

.topper{display:flex;gap:10px;align-items:flex-start;min-height:222px;animation:fade .25s ease}
.topper img{width:165px;height:208px;object-fit:cover;flex-shrink:0;background:#eee}
.topper dl{margin:0;display:grid;gap:11px;padding-top:4px}
.topper dl div{font-size:16px;line-height:1.5}
.topper dt{display:inline;font-weight:700;color:#4b5064}
.topper dd{display:inline;margin:0;color:#6b7080}
.dots{display:flex;gap:8px;justify-content:center;margin-top:16px}
.dots button{width:9px;height:9px;padding:0;border:0;border-radius:50%;background:#cfd3e2;cursor:pointer}
.dots button.on{background:var(--red);width:22px;border-radius:6px}

.dept-title{margin-bottom:16px!important;padding-bottom:10px;border-bottom:3px solid var(--red);display:inline-block;font-size:24.5px!important}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 20px}
.pills button{padding:8px 16px;border:1px solid var(--navy);background:#fff;color:var(--navy);font:600 15.5px 'Open Sans',sans-serif;cursor:pointer;border-radius:999px}
.pills button:hover{background:#eef1fa}
.pills button.on{background:var(--navy);color:#fff}
.sec{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:22px;align-items:start}
.span-12{grid-column:span 12}.span-7{grid-column:span 7}.span-5{grid-column:span 5}
.sec p{margin:0 0 10px;font-size:16.5px;line-height:1.75;color:var(--mut);text-align:justify}
.reveal{opacity:0;transform:translateY(18px);transition:opacity .55s ease,transform .55s ease}
.reveal.show{opacity:1;transform:none}
.reveal-ph{height:100%;min-height:inherit;border-radius:6px;background:linear-gradient(90deg,#f2f4f9,#eef1f8,#f2f4f9);background-size:200% 100%;animation:shimmer 1.4s linear infinite}
@keyframes shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
.block{padding:22px 20px;border:1px solid var(--line);min-width:0}
.block-head{margin-bottom:14px}
.block-kicker{display:inline-block;margin-bottom:4px;font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.block-head h3{margin:0;font-size:21.5px;color:var(--navy)}
.block-profile{background:#fbfcff;border-left:5px solid var(--navy)}
.block-profile .block-kicker{color:var(--navy)}
.block-hod{background:#fffaf8;border-left:5px solid var(--red)}
.block-hod .block-kicker{color:var(--red)}
.block-teachers{background:#f6f8ff;border-top:4px solid #6b84b8}
.block-teachers .block-kicker{color:#3f5d96}
.block-teachers .grid{grid-template-columns:1fr}
.block-events{background:#fffdf3;border-top:4px solid #e3b82b}
.block-events .block-kicker{color:#8a6a00}
.block-events .event{background:#fff;border:1px solid #efe6bf}
.block-ach{background:#f4fbf7;border-top:4px solid #2f8f6b}
.block-ach .block-kicker{color:#1f6a50}
.block-ach .ach-card{background:#fff}
.block-ach .grid{grid-template-columns:1fr}

/* Department detail */
.dept-view{animation:fade .3s ease}
.dept-hero{position:relative;min-height:430px;display:flex;align-items:flex-end;padding:76px 20px 46px;color:#fff;
  background:linear-gradient(120deg,#14264f,#1d3567 55%,#6a4a2a);background-size:cover;background-position:center}
.dept-hero::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,16,35,.22),rgba(10,16,35,.82))}
.hero-back{position:absolute;top:22px;left:22px;z-index:2;display:inline-flex;align-items:center;gap:7px;
  padding:9px 18px;border:1px solid rgba(255,255,255,.42);border-radius:999px;background:rgba(15,23,42,.38);
  color:#fff;font:600 14px 'Open Sans',sans-serif;letter-spacing:.02em;cursor:pointer;backdrop-filter:blur(6px);
  transition:background .15s,transform .15s}
.hero-back:hover{background:rgba(15,23,42,.62);transform:translateX(-2px)}
.dept-hero-inner{position:relative;width:min(1200px,100%);margin:0 auto}
.crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:14px;color:rgba(255,255,255,.72)}
.crumbs a{color:inherit;text-decoration:none}
.crumbs a:hover{color:#fff;text-decoration:underline}
.crumbs span{color:#fff}
.dept-hero .eyebrow{margin-top:30px;color:#f2c200}
.eyebrow{display:inline-block;font-size:13px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8a6a00}
.dept-hero h1{margin:6px 0 8px;font:700 clamp(34px,6vw,58px)/1.04 'Open Sans',sans-serif;letter-spacing:-.02em}
.hero-tagline{margin:0;max-width:720px;color:rgba(255,255,255,.82);font-size:19px;line-height:1.6}
.hero-stats{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.stat-chip{padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.14);color:#fff;font-size:14px;font-weight:600;backdrop-filter:blur(6px)}
.dept-body{width:min(1200px,100%);margin:0 auto;padding:0 20px 8px}
.dept-tabs{position:sticky;top:0;z-index:20;display:flex;gap:8px;overflow-x:auto;padding:14px 0;background:rgba(255,255,255,.96);backdrop-filter:blur(10px);scrollbar-width:none}
.dept-tabs::-webkit-scrollbar{display:none}
.dept-tabs button{flex:0 0 auto;padding:9px 16px;border:0;border-radius:999px;background:#eef1f7;color:#3c4256;
  font:600 15.5px 'Open Sans',sans-serif;cursor:pointer;transition:background .18s,color .18s,transform .18s}
.dept-tabs button:hover{background:#e2e8f4;color:var(--navy)}
.dept-tabs button.on{background:var(--navy);color:#fff;box-shadow:0 6px 18px rgba(29,53,103,.22)}
.dept-section{scroll-margin-top:78px;margin-top:22px}
.panel{background:#fff;border-radius:18px;padding:28px;box-shadow:0 10px 30px rgba(20,35,75,.08)}
.section-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:20px}
.section-head h2{margin:3px 0 0;font-size:clamp(24px,3vw,30px);line-height:1.15;color:var(--navy)}
.count-pill{align-self:flex-start;padding:6px 11px;border-radius:999px;background:#eef1f8;color:var(--navy);font-size:13.5px;font-weight:700;white-space:nowrap}
.overview-grid{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(280px,.9fr);gap:22px;align-items:start}
.overview-grid.single{grid-template-columns:1fr}
.about-panel h2,.hod-spotlight h2,.contact-strip h2{margin:4px 0 0;font-size:clamp(24px,3vw,30px);line-height:1.15;color:var(--navy)}
.about-text{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden;margin:14px 0 0;
  font-size:19px;line-height:1.8;color:#4b5268;text-align:left}
.about-text.open{display:block;-webkit-line-clamp:unset;overflow:visible}
.link-btn{align-self:flex-start;padding:0;border:0;background:none;color:var(--navy);font:700 15.5px 'Open Sans',sans-serif;cursor:pointer}
.link-btn:hover{text-decoration:underline}
.hod-spotlight{background:linear-gradient(160deg,#fff8f1,#fff);align-self:start}
.hod-spotlight img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:14px;margin:12px 0 16px;background:#e8ecf3;box-shadow:0 12px 26px rgba(29,53,103,.14)}
.photo-fallback{display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-height:120px;border-radius:14px;
  background:linear-gradient(145deg,#e8eefb,#dbe4f6);color:#3b4a72;font:700 30.5px/1 'Open Sans',sans-serif;letter-spacing:.04em}
.hod-fallback{aspect-ratio:1/1;min-height:0;margin:12px 0 16px;border-radius:14px;font-size:40px;
  background:linear-gradient(160deg,#14264f,#31538f);color:#f2c200;box-shadow:0 12px 26px rgba(29,53,103,.18)}
.hod-spotlight h2{font-size:28.5px}
.hod-qual{margin:6px 0 0;color:#5a6175;font-size:16px;line-height:1.55}
.hod-exp{display:flex;align-items:center;gap:7px;margin:12px 0 0;color:#4b5268;font-size:15.5px;font-weight:600}
.hod-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:18px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 15px;border-radius:999px;text-decoration:none;font:700 15px 'Open Sans',sans-serif;transition:transform .18s,box-shadow .18s,background .18s}
.btn:hover{transform:translateY(-1px)}
.btn.primary{background:var(--navy);color:#fff;box-shadow:0 8px 18px rgba(29,53,103,.22)}
.btn.ghost{background:#fff;color:var(--navy);box-shadow:0 6px 16px rgba(20,35,75,.1)}
.hod-actions .btn{flex:1}
.program-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}
.program-card{padding:22px;border-radius:14px;background:#f7f9fd;box-shadow:0 8px 20px rgba(20,35,75,.06);transition:transform .22s,box-shadow .22s}
.program-card:hover{transform:translateY(-4px);box-shadow:0 16px 30px rgba(20,35,75,.12)}
.program-level{display:inline-block;padding:4px 9px;border-radius:999px;background:#fff5d6;color:#7a5a00;font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.program-card h3{margin:12px 0 5px;font-size:21.5px;color:var(--navy);line-height:1.25}
.program-card p{margin:0;color:#626a80;font-size:15.5px;line-height:1.55}
.program-duration{display:inline-flex;align-items:center;gap:6px;margin-top:14px;color:#4b5268;font-size:15px;font-weight:600}
.program-link{display:inline-flex;align-items:center;gap:4px;margin-top:16px;color:var(--navy);text-decoration:none;font:700 15px 'Open Sans',sans-serif}
.program-link:hover{text-decoration:underline}
.dept-topper-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}
.dept-topper-card{display:flex;align-items:flex-start;gap:14px;padding:14px;border-radius:16px;background:#fbfcff;box-shadow:0 8px 20px rgba(20,35,75,.06)}
.dept-topper-photo{flex:0 0 auto;width:86px;height:108px;border-radius:12px;overflow:hidden;background:#e9edf5}
.dept-topper-photo img{width:100%;height:100%;object-fit:cover}
.dept-topper-photo .photo-fallback{min-height:0;border-radius:0;font-size:23.5px;color:#33436b}
.dept-topper-body{min-width:0}
.dept-topper-body h3{margin:2px 0 0;font-size:17.5px;line-height:1.3;color:var(--navy)}
.dept-topper-course{margin:5px 0 0;color:#596077;font-size:14px;line-height:1.5}
.dept-topper-award{margin:7px 0 0;color:#596077;font-size:13.5px;line-height:1.5}
.faculty-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}
.faculty-card{padding:14px;border-radius:16px;background:#fbfcff;box-shadow:0 8px 20px rgba(20,35,75,.06);transition:transform .22s,box-shadow .22s}
.faculty-card:hover{transform:translateY(-4px);box-shadow:0 16px 30px rgba(20,35,75,.12)}
.faculty-photo{position:relative;aspect-ratio:1/1;border-radius:12px;overflow:hidden;background:#e9edf5}
.faculty-photo img{width:100%;height:100%;object-fit:cover;transition:transform .35s}
.faculty-photo .photo-fallback,.fame-photo .photo-fallback{min-height:0;border-radius:0;font-size:23.5px;color:#33436b}
.faculty-card:hover .faculty-photo img{transform:scale(1.04)}
.role-badge{position:absolute;left:10px;top:10px;padding:5px 9px;border-radius:999px;background:#f2c200;color:#1a2340;font-size:12px;font-weight:800;letter-spacing:.08em}
.faculty-card h3{margin:13px 0 2px;font-size:19px;color:var(--navy);line-height:1.3}
.faculty-role{margin:0;color:#8a6a00;font-size:13.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.faculty-qual{margin:8px 0 0;color:#5a6175;font-size:15px;line-height:1.5}
.faculty-exp{display:flex;align-items:center;gap:6px;margin:8px 0 0;color:#4b5268;font-size:14px;font-weight:600}
.event-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.event-card{display:flex;flex-direction:column;padding:0;border:0;border-radius:16px;overflow:hidden;background:#fff;text-align:left;
  font:inherit;color:inherit;cursor:pointer;box-shadow:0 8px 20px rgba(20,35,75,.06);transition:transform .22s,box-shadow .22s}
.event-card:hover{transform:translateY(-4px);box-shadow:0 16px 30px rgba(20,35,75,.12)}
.event-thumb{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;background:#e9edf5}
.event-thumb img{width:100%;height:100%;object-fit:cover;transition:transform .35s}
.event-thumb.no-img{background:linear-gradient(135deg,#eef2fa,#dfe7f5)}
.event-thumb-fallback{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#6b7a9e}
.event-thumb-fallback small{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.event-card:hover .event-thumb img{transform:scale(1.05)}
.event-date{position:absolute;left:12px;top:12px;display:flex;flex-direction:column;align-items:center;min-width:52px;padding:7px 10px;border-radius:10px;background:rgba(20,35,75,.9);color:#fff;backdrop-filter:blur(4px)}
.event-date b{font-size:21.5px;line-height:1}
.event-date span{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.event-card-body{display:block;padding:16px 18px 18px}
.event-title{display:block;font-size:19px;font-weight:700;line-height:1.35;color:var(--navy)}
.event-sub{display:block;margin-top:5px;color:#7a8095;font-size:14px}
.event-excerpt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:8px;color:#596077;font-size:16px;line-height:1.55}
.event-modal{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:20px;background:rgba(7,12,28,.72);backdrop-filter:blur(4px)}
.event-dialog{position:relative;width:min(720px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.4);animation:pop .25s ease}
.event-dialog>img{width:100%;aspect-ratio:16/9;object-fit:cover;background:#e9edf5}
.event-dialog-body{padding:24px 26px 28px}
.event-dialog-body h3{margin:6px 0 8px;font-size:28.5px;line-height:1.25;color:var(--navy)}
.event-dialog-body p{margin:0 0 12px;color:#4b5268;font-size:17px;line-height:1.75}
.event-dialog-body p:last-child{margin-bottom:0}
.event-close{position:absolute;right:14px;top:14px;z-index:1;width:34px;height:34px;border:0;border-radius:50%;background:rgba(20,35,75,.9);color:#fff;font-size:25.5px;line-height:1;cursor:pointer}
.event-meta{display:flex;flex-wrap:wrap;gap:8px 16px;color:#7a8095!important;font-size:15px!important}
.event-meta span{display:inline-flex;align-items:center;gap:5px}
.fame-strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(280px,320px);gap:16px;overflow-x:auto;padding:4px 2px 14px;scroll-snap-type:x mandatory}
.fame-card{display:flex;align-items:flex-start;gap:14px;padding:14px;border-radius:16px;background:#fbfcff;box-shadow:0 8px 20px rgba(20,35,75,.06);scroll-snap-align:start}
.fame-photo{flex:0 0 auto;width:86px;height:108px;border-radius:12px;overflow:hidden;background:#e9edf5}
.fame-photo img{width:100%;height:100%;object-fit:cover}
.fame-body{min-width:0}
.fame-body h3{margin:0;font-size:17.5px;line-height:1.3;color:var(--navy)}
.fame-program{display:inline-block;margin:6px 0 0;padding:3px 8px;border-radius:999px;background:#eef1f8;color:var(--navy);font-size:12.5px;font-weight:700}
.fame-note{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:7px 0 0;color:#596077;font-size:13.5px;line-height:1.5}
.fame-badges{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px}
.award-badge{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:999px;background:#fff5d6;color:#7a5a00;font-size:12.5px;font-weight:700}
.fame-year{padding:4px 8px;border-radius:999px;background:#eef1f8;color:var(--navy);font-size:12.5px;font-weight:700}
.contact-strip{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:22px;margin-top:26px;padding:26px 30px;border-radius:18px;
  background:linear-gradient(120deg,#14264f,#1d3567);color:#fff;box-shadow:0 16px 36px rgba(20,35,75,.18)}
.contact-strip .eyebrow{color:#f2c200}
.contact-strip h2{color:#fff}
.contact-list{display:flex;flex-wrap:wrap;gap:16px 26px}
.contact-list a,.contact-location{display:flex;align-items:center;gap:9px;color:#fff;text-decoration:none;font-size:16px}
.contact-list a:hover{color:#f2c200}
.contact-list span span{display:flex;flex-direction:column}
.contact-list small{display:block;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.contact-all{display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:999px;background:#f2c200;color:#14264b;font:700 15px 'Open Sans',sans-serif;text-decoration:none}
.contact-all:hover{background:#ffd84d}
@keyframes pop{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}

.profile{display:grid;grid-template-columns:240px 1fr;gap:22px;align-items:start}
.profile img{width:100%;height:auto;max-height:300px;object-fit:cover;background:#eee}
.more{border:0;background:none;color:var(--red);font:700 15.5px 'Open Sans',sans-serif;cursor:pointer;padding:0}
.more:hover{text-decoration:underline}

.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.person{display:flex;gap:16px;align-items:flex-start;padding:14px;background:#f6f7fb;border-left:4px solid var(--navy)}
.person.hod{margin-bottom:8px}
.person img{width:110px;height:130px;object-fit:cover;flex-shrink:0;background:#e5e7ef}
.person ul{list-style:none;margin:0;padding:0;display:grid;gap:7px;font-size:16px;min-width:0}
.person li{display:grid;grid-template-columns:18px 88px 1fr;gap:6px;align-items:start;color:var(--mut)}
.person li svg{color:var(--navy);margin-top:3px}
.person li b{color:#3c4256}
.person li span{overflow-wrap:anywhere}
.person a{color:var(--navy)}

.events{display:grid;gap:18px}
.event{display:grid;grid-template-columns:200px 1fr;gap:18px;padding:14px;background:#f6f7fb}
.event img{width:100%;height:150px;object-fit:cover;background:#e5e7ef}
.event h3{margin:0 0 6px!important}
.meta{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:15px!important;color:#7a8095!important}
.meta span{display:inline-flex;align-items:center;gap:5px}

.ach{grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}
.ach-card{padding:14px;background:#f6f7fb;border-top:4px solid var(--red)}
.ach-card img{width:100%;height:170px;object-fit:cover;background:#e5e7ef;margin-bottom:10px}
.ach-card h3{margin:0!important;font-size:17.5px!important}
.cls{display:inline-block;margin:4px 0 8px;padding:2px 10px;font-size:13.5px;font-weight:700;color:var(--navy);background:#e2e8fa;border-radius:999px}
.ach-card p{text-align:left!important;font-size:15.5px!important}

.empty{display:flex;align-items:center;gap:10px;margin:0 0 14px;padding:16px;background:#f4f6fc;border:1px dashed #c4cbe3;font-size:16.5px;color:var(--mut)}
.ext{display:inline-flex;align-items:center;gap:6px;font-size:15.5px;font-weight:600;color:var(--navy)}

@media(max-width:900px){
  .layout{grid-template-columns:1fr;padding:32px 16px 56px}
  .layout.single{padding:0 0 48px}
  .banner{height:140px}.banner h1{font-size:33.5px;margin-top:22px}
  .tab.active{transform:none}
  .card{padding:20px 16px;border-width:6px}
  .topper{flex-direction:column;align-items:center;text-align:left}
  .profile,.event{grid-template-columns:1fr}
  .sec{grid-template-columns:1fr}
  .span-12,.span-7,.span-5{grid-column:auto}
  .dept-hero{min-height:360px;padding:56px 16px 36px}
  .dept-hero h1{font-size:clamp(32px,9vw,44px)}
  .dept-hero .eyebrow{margin-top:22px}
  .hero-back{top:14px;left:14px;padding:8px 14px}
  .dept-body{padding:0 16px 8px}
  .dept-tabs{padding:12px 0}
  .dept-section{scroll-margin-top:66px;margin-top:16px}
  .panel{padding:20px 18px;border-radius:14px}
  .overview-grid{grid-template-columns:1fr}
  .hod-spotlight img{max-width:260px}
  .section-head{align-items:flex-start;flex-direction:column;gap:10px}
  .contact-strip{padding:22px;border-radius:14px}
}
@media(max-width:900px){
  .event-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:560px){
  .program-grid,.faculty-grid,.event-grid{grid-template-columns:1fr}
  .contact-list{flex-direction:column;align-items:flex-start;gap:12px}
  .contact-all{width:100%;justify-content:center}
}
@media(prefers-reduced-motion:reduce){
  .card,.topper,.sec,.dept-view,.event-dialog{animation:none}
  .tab,.back,.reveal,.program-card,.faculty-card,.event-card,.btn{transition:none}
  .reveal{opacity:1;transform:none}
}
`;