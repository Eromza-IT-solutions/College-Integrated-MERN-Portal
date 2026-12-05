import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Target,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import PublicBackButton from "../components/PublicBackButton";

/* ------------------------------------------------------------------ */
/* DATA                                                                */
/* ------------------------------------------------------------------ */
const COLLEGE = {
  collegeName:
    "Abeda Inamdar Senior College of Arts, Science and Commerce (Autonomous)",
  accreditation: "Grade A Accredited by NAAC",
  affiliation: "Affiliated to Savitribai Phule Pune University",
};

const OVERVIEW = {
  welcomeNote:
    "Welcome to the Alumni Association, Abeda Inamdar Senior College, Pune!",
  missionSummary:
    "The college aims to extend student engagement and guidance beyond the duration of their academic programmes.",
};

const TRUST = {
  name: "Alumni Association Trust",
  registrationNumber: "Charity Commission E/5161/Pune",
  registrationDate: "7th May 2008",
};

const NETWORK = {
  memberCountEstimate: "10,000+",
  description:
    "Over 10,000 members consisting of graduate and postgraduate students across academics, sports, and industry.",
};

const INITIATIVES = [
  "Organizes workshops for students and non-teaching staff on topics such as Food safety, Gas stove repairing, Mixer repairing, preservation of fruits/vegetables and their nutrition, and Mobile Repairing.",
  "Organizes the annual Meena Bazaar, providing a platform for women entrepreneurs to promote and sell their products.",
  "Alumni support the institution via donations of books and facilities for ICT-enabled teaching, and actively participate as guest speakers and competition jury members.",
];

const OBJECTIVES = [
  "To provide mentorship to the current batch of students.",
  "To keep the alumni informed of the activities of the college.",
  "To celebrate the achievements of the alumni.",
  "To establish a platform for healthy networking between the past and current students.",
  "To provide alumni with a channel to offer support that would help the growth of the institution.",
];

const COMMITTEE = {
  coordinator: {
    name: "Ms. Shaikh Nusrat",
    role: "Committee Coordinator",
    designation: "Associate Professor, Dept. of Microbiology",
  },
  members: [
    "Dr. Farzana Shaikh",
    "Ms. Rabiya Sayyed",
    "Dr. Azmat Dalal",
    "Ms. Ameena Sabooni",
    "Ms. Sana Shaikh",
  ],
};

const GALLERY = [
  { title: "Advanced Excel Workshop", url: "https://abedainamdarcollege.org.in/assets/images/alumni/1.JPG" },
  { title: "Alumni Meet", url: "https://abedainamdarcollege.org.in/assets/images/alumni/2.JPG" },
  { title: "Annual Social Gathering", url: "https://abedainamdarcollege.org.in/assets/images/alumni/3.JPG" },
  { title: "Ingredient Jugglery Competition", url: "https://abedainamdarcollege.org.in/assets/images/alumni/4.JPG" },
  { title: "Jewellery Making Workshop", url: "https://abedainamdarcollege.org.in/assets/images/alumni/5.JPG" },
  { title: "Meena Bazaar", url: "https://abedainamdarcollege.org.in/assets/images/alumni/6.JPG" },
  { title: "Mobile Repairing Workshop", url: "https://abedainamdarcollege.org.in/assets/images/alumni/7.JPG" },
  { title: "Table Etiquette Workshop", url: "https://abedainamdarcollege.org.in/assets/images/alumni/8.JPG" },
  { title: "Visit to Tayyaba Orphanage", url: "https://abedainamdarcollege.org.in/assets/images/alumni/9.JPG" },
];

const ACTIVITIES = [
  {
    number: 1,
    title: "Fine Dining",
    date: "20th July 2019",
    guests: ["Mr. Imran Sayyed"],
    organizers: ["Dr. Shaila Bootwala", "Dr. Farzana Shaikh", "Ms. Zeba Memon"],
    description:
      "A workshop covering basic dining and business etiquette for day-to-day experiences and business meals with prospective employers, highlighting how dining conduct impacts hiring decisions.",
  },
  {
    number: 2,
    title: "Talent Hunt",
    date: "31st August 2019",
    guests: ["Ms. Anjum Sarkhos", "Ms. Hema Jain"],
    organizers: ["Dr. Farzana Shaikh", "Ms. Anisa Khan", "Ms. Yasmeen Farooqi", "Ms. Zeba Memon"],
    description:
      "A platform giving students the opportunity to showcase their talents in any field and motivating peers to bring forward their hidden potential.",
  },
  {
    number: 3,
    title: "Meena Bazaar",
    date: "14th December 2019",
    guests: ["Ms. Simin Memon"],
    organizers: ["Dr. Farzana Shaikh", "Ms. Yasmeen Farooqi", "Ms. Zeba Memon"],
    description:
      "Inspired by President Dr. Bootwala and organized with the Memon Ladies Club to promote entrepreneurship. Hosted exclusively for girls and ladies of all ages, attracting a footfall of nearly 2,000 attendees including staff, past and present students, families, and guests.",
  },
  {
    number: 4,
    title: "Solar Cooked, One Day Food Stall",
    date: "14th December 2019",
    guests: ["Mrs. Vishakha Chandhere (Founder, OrjaBox)"],
    organizers: ["Dr. Farzana Shaikh", "Ms. Eram Kazi", "Ms. Jannat Kazmi", "TYBSc students (Dept. of Environmental Science)"],
    description:
      "Set up at Meena Bazaar, Azam Campus, where TYBSc Environmental Science students and staff prepared and sold solar-cooked food items (vegetable and cheese sandwiches, soup, and corn) while campaigning on solar energy usage and demonstrating how solar cookers work.",
  },
  {
    number: 5,
    title: "Excel Workshop",
    date: "20th January 2020",
    guests: ["Mr. Prashant"],
    organizers: ["Dr. Farzana Shaikh", "Ms. Anisa Khan", "Ms. Naziya Maldar", "Ms. Mahek Shejwalkar"],
    description:
      "A Faculty Development Programme (FDP) providing hands-on training in Microsoft Excel for faculty members.",
  },
  {
    number: 6,
    title: "Jewellery Making Workshop",
    date: "23rd January 2020",
    guests: ["Mr. Shahbaz Maniyar"],
    organizers: ["Dr. Farzana Shaikh", "Ms. Yasmeen Farooqi"],
    description:
      "A one-day workshop covering basic jewellery-making techniques where participants created a full set—including a delicate illusion necklace, wire cuff bracelet, anklet, and earrings—with all tools and materials provided.",
  },
  {
    number: 7,
    title: "Cooking Competition",
    date: "7th March 2020",
    guests: [],
    judges: [
      "Dr. Atul Deshpande (M.A. Rangoonwala College of Hotel Management)",
      "Mr. Arun Devkate (M.A. Rangoonwala College of Hotel Management)",
    ],
    organizers: ["Dr. Farzana Shaikh", "Ms. Yasmeen Farooqi"],
    description:
      "Aimed at tapping students' cooking skills and introducing them to food festivals, food business, marketing, presentation skills, and food budgeting. Around 40 participants competed across three rounds, including chopping and ingredient identification.",
  },
];

/* ------------------------------------------------------------------ */
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */
const initials = (name) =>
  name
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

/* ------------------------------------------------------------------ */
/* LIGHTBOX                                                            */
/* ------------------------------------------------------------------ */
function Lightbox({ items, index, onClose, onIndex }) {
  const item = items[index];
  const closeRef = useRef(null);
  const prev = () => onIndex((index - 1 + items.length) % items.length);
  const next = () => onIndex((index + 1) % items.length);

  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (event) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowLeft") prev();
      else if (event.key === "ArrowRight") next();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
    // prev/next depend on the current index, so re-run when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, items.length, onClose, onIndex]);

  return (
    <div className="lb-back" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lb-box" role="dialog" aria-modal="true" aria-label={item.title}>
        <header>
          <span>{index + 1} / {items.length}</span>
          <button type="button" ref={closeRef} onClick={onClose} aria-label="Close gallery">
            <X size={20} />
          </button>
        </header>

        <div className="lb-stage">
          <button type="button" className="lb-nav l" onClick={prev} aria-label="Previous image">
            <ChevronLeft size={26} />
          </button>
          <img src={item.url} alt={item.title} />
          <button type="button" className="lb-nav r" onClick={next} aria-label="Next image">
            <ChevronRight size={26} />
          </button>
        </div>

        <p>{item.title}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE                                                                */
/* ------------------------------------------------------------------ */
export default function AlumniPage({ onBack }) {
  const [open, setOpen] = useState(null);

  const goBack = (e) => {
    if (onBack) {
      e.preventDefault();
      onBack();
    }
  };

  return (
    <div className="alumni">
      <style>{css}</style>

      <header className="banner">
        <PublicBackButton onClick={goBack} />
        <div className="banner-in">
          <p className="kicker">Abeda Inamdar Senior College · Pune</p>
          <h1>Alumni Association</h1>
          <ul className="tags">
            <li>{COLLEGE.accreditation}</li>
            <li>Autonomous</li>
            <li>{COLLEGE.affiliation}</li>
          </ul>
        </div>
      </header>

      <main>
        {/* Welcome + network */}
        <section className="intro">
          <div className="wrap intro-grid">
            <div className="intro-copy">
              <span className="eyebrow">Welcome</span>
              <h2>Welcome to the Alumni Association</h2>
              <p className="lead">{OVERVIEW.welcomeNote}</p>
              <p>{OVERVIEW.missionSummary}</p>
              <p>
                Through mentorship, networking and giving back, our alumni stay connected to the
                college and help shape the experience of the students who follow in their footsteps.
              </p>

              <div className="initiatives">
                <h3>Key initiatives &amp; contributions</h3>
                <ul>
                  {INITIATIVES.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <aside className="side" aria-label="Alumni network and trust">
              <div className="stat-card">
                <div className="stat-top">
                  <Users size={26} aria-hidden="true" />
                  <span>Alumni network</span>
                </div>
                <strong>{NETWORK.memberCountEstimate}</strong>
                <p>{NETWORK.description}</p>
              </div>

              <div className="trust-card">
                <h3>{TRUST.name}</h3>
                <p><span>Registration</span> {TRUST.registrationNumber}</p>
                <p><span>Registered</span> {TRUST.registrationDate}</p>
              </div>
            </aside>
          </div>
        </section>

        {/* Objectives */}
        <section className="sec tint">
          <div className="wrap">
            <h2 className="title">Our Objectives</h2>
            <div className="obj-grid">
              {OBJECTIVES.map((item, i) => (
                <article className="obj" key={item}>
                  <b aria-hidden="true">{String(i + 1).padStart(2, "0")}</b>
                  <Target size={18} className="obj-icon" aria-hidden="true" />
                  <p>{item}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Committee */}
        <section className="sec">
          <div className="wrap">
            <h2 className="title">Alumni Committee</h2>
            <div className="committee">
              <article className="coordinator">
                <div className="avatar" aria-hidden="true">{initials(COMMITTEE.coordinator.name)}</div>
                <h3>{COMMITTEE.coordinator.name}</h3>
                <p className="role">{COMMITTEE.coordinator.role}</p>
                <p className="desig">{COMMITTEE.coordinator.designation}</p>
              </article>

              <div className="members">
                {COMMITTEE.members.map((name) => (
                  <article className="member" key={name}>
                    <div className="avatar sm" aria-hidden="true">{initials(name)}</div>
                    <div>
                      <b>{name}</b>
                      <span>Committee member</span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Gallery */}
        <section className="sec tint">
          <div className="wrap">
            <h2 className="title">Moments &amp; Activities</h2>
            <p className="subtitle">Workshops, meets and celebrations from the Alumni Association.</p>
            <div className="gallery-grid">
              {GALLERY.map((item, i) => (
                <figure key={item.title}>
                  <button type="button" onClick={() => setOpen(i)} aria-label={`View ${item.title}`}>
                    <img src={item.url} alt={item.title} loading="lazy" />
                    <span className="zoom" aria-hidden="true"><ZoomIn size={22} /></span>
                  </button>
                  <figcaption>{item.title}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Activities */}
        <section className="sec">
          <div className="wrap">
            <h2 className="title">Activities 2019–2020</h2>
            <div className="timeline">
              {ACTIVITIES.map((activity) => (
                <article className="act" key={activity.number}>
                  <span className="num" aria-hidden="true">{activity.number}</span>
                  <div className="act-card">
                    <div className="act-head">
                      <h3>{activity.title}</h3>
                      <span className="date"><CalendarDays size={13} aria-hidden="true" /> {activity.date}</span>
                    </div>

                    <div className="meta">
                      {activity.guests?.length > 0 && (
                        <p><b>{activity.guests.length > 1 ? "Guests" : "Guest"}:</b> {activity.guests.join(", ")}</p>
                      )}
                      {activity.judges?.length > 0 && (
                        <p><b>{activity.judges.length > 1 ? "Judges" : "Judge"}:</b> {activity.judges.join(", ")}</p>
                      )}
                      <p><b>Organised by:</b> {activity.organizers.join(", ")}</p>
                    </div>

                    <p className="desc">{activity.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="wrap cta-band">
          <div className="cta-in">
            <div>
              <h2>Stay connected with your college</h2>
              <p>Join a growing network of graduates, mentors and supporters.</p>
            </div>
            <div className="cta-actions">
              <a className="btn gold" href="/contact">Contact the college</a>
              <a className="btn ghost" href="/gallery"><GraduationCap size={16} aria-hidden="true" /> View gallery</a>
            </div>
          </div>
        </section>
      </main>

      {open !== null && (
        <Lightbox items={GALLERY} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* STYLES                                                              */
/* ------------------------------------------------------------------ */
const css = `
@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&family=Playfair+Display:wght@600;700&display=swap');
.alumni{--red:#a51c30;--navy:#1d3567;--gold:#e3b82b;--ink:#2a2f40;--mut:#5f6578;--line:#e3e6ef;
  font-family:'Open Sans',system-ui,sans-serif;color:var(--ink);background:#fff;line-height:1.7;overflow-x:clip}
.alumni *{box-sizing:border-box}
.alumni a{color:inherit;text-decoration:none}
.alumni img{max-width:100%}
.alumni .wrap{width:min(1180px,100%);margin:0 auto;padding:0 20px}
.alumni button:focus-visible,.alumni a:focus-visible{outline:3px solid var(--gold);outline-offset:2px}

.banner{position:relative;display:grid;place-items:center;text-align:center;padding:70px 20px 56px;color:#fff;overflow:hidden;
  background:
    radial-gradient(circle at 86% 8%,rgba(227,184,43,.25),transparent 42%),
    radial-gradient(circle at 10% 94%,rgba(165,28,48,.38),transparent 48%),
    linear-gradient(135deg,#0d1733 0%,#1d3567 58%,#253f83 100%)}
.banner::before{content:"";position:absolute;inset:0;opacity:.06;pointer-events:none;
  background-image:linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px);background-size:44px 44px}
.banner-in{position:relative;max-width:900px}
.kicker{margin:0;color:var(--gold);font-size:11.5px;font-weight:700;letter-spacing:.2em;text-transform:uppercase}
.banner h1{margin:10px 0 16px;font:700 clamp(32px,4.6vw,48px)/1.12 'Playfair Display',Georgia,serif;text-shadow:0 6px 24px rgba(0,0,0,.3)}
.tags{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.tags li{padding:5px 13px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.24);
  font-size:11.5px;font-weight:600;color:#e8ecff}

.intro{padding:62px 0 54px}
.intro-grid{display:grid;grid-template-columns:1.35fr .85fr;gap:48px;align-items:start}
.eyebrow{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--red)}
.intro h2{margin:8px 0 16px;font:700 clamp(27px,3vw,37px)/1.22 'Playfair Display',Georgia,serif;color:var(--navy)}
.intro p{margin:0 0 13px;font-size:15px;color:var(--mut)}
.intro .lead{font-size:16.5px;color:#3c4356;font-weight:600}
.initiatives{margin-top:24px;padding-top:20px;border-top:1px solid var(--line)}
.initiatives h3{margin:0 0 10px;font-size:15px;font-weight:700;color:#333a4c;text-transform:uppercase;letter-spacing:.06em}
.initiatives ul{margin:0;padding-left:20px}
.initiatives li{margin-bottom:8px;font-size:14px;color:var(--mut);line-height:1.65}

.side{display:grid;gap:16px}
.stat-card{padding:26px 26px 22px;border-radius:18px;color:#fff;box-shadow:0 18px 40px rgba(23,39,86,.25);
  background:linear-gradient(150deg,#16244d,#24418a)}
.stat-top{display:flex;align-items:center;gap:10px;color:#cdd6f5;font-size:11.5px;font-weight:700;letter-spacing:.13em;text-transform:uppercase}
.stat-top svg{color:var(--gold)}
.stat-card strong{display:block;margin:12px 0 6px;font:700 48px/1 'Playfair Display',Georgia,serif;color:var(--gold)}
.stat-card p{margin:0;font-size:13.5px;color:#dbe1f7}
.trust-card{padding:20px 22px;border:1px solid var(--line);border-radius:18px;background:#f8fafe}
.trust-card h3{margin:0 0 10px;font-size:15px;font-weight:700;color:var(--navy)}
.trust-card p{display:flex;justify-content:space-between;gap:12px;margin:0;padding:6px 0;border-top:1px dashed #d9dfef;font-size:13px;color:var(--mut)}
.trust-card p:first-of-type{border-top:0;padding-top:0}
.trust-card span{font-weight:700;color:#3a4356}

.sec{padding:56px 0}
.sec.tint{background:#f6f8fe}
.title{position:relative;margin:0 0 32px;padding-bottom:14px;text-align:center;font:700 clamp(25px,2.6vw,32px)/1.2 'Playfair Display',Georgia,serif;color:var(--navy)}
.title::after{content:"";position:absolute;left:50%;bottom:0;width:56px;height:3px;border-radius:3px;transform:translateX(-50%);
  background:linear-gradient(90deg,var(--gold),var(--red))}
.subtitle{margin:-16px auto 30px;max-width:640px;text-align:center;font-size:14px;color:var(--mut)}

.obj-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:16px}
.obj{position:relative;padding:22px;border:1px solid var(--line);border-radius:14px;background:#fff;
  box-shadow:0 8px 22px rgba(29,53,103,.05);transition:transform .2s,box-shadow .2s,border-color .2s}
.obj:hover{transform:translateY(-3px);border-color:#c9d4ee;box-shadow:0 14px 30px rgba(29,53,103,.1)}
.obj b{display:inline-grid;place-items:center;width:36px;height:36px;margin-bottom:12px;border-radius:10px;
  background:#fdf1d7;color:#8a6a0a;font-size:12px;font-weight:700}
.obj-icon{position:absolute;top:24px;right:22px;color:#d7def0}
.obj p{margin:0;font-size:14.5px;color:#4a5064;line-height:1.6}

.committee{display:grid;grid-template-columns:330px 1fr;gap:24px;align-items:stretch}
.coordinator{display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 26px;
  border:1px solid var(--line);border-radius:18px;background:#fff;box-shadow:0 12px 30px rgba(29,53,103,.08)}
.avatar{display:grid;place-items:center;width:78px;height:78px;margin-bottom:14px;border-radius:50%;
  background:linear-gradient(145deg,#243f7d,#7c1a2c);color:#fff;font:700 24px 'Playfair Display',Georgia,serif;letter-spacing:.04em}
.avatar.sm{width:44px;height:44px;margin:0;font-size:14px;flex-shrink:0;
  background:linear-gradient(145deg,#2c4a8e,#a51c30)}
.coordinator h3{margin:0 0 4px;font-size:18px;font-weight:700;color:var(--navy)}
.coordinator .role{margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--red)}
.coordinator .desig{margin:0;font-size:13px;color:var(--mut)}

.members{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-content:start}
.member{display:flex;align-items:center;gap:12px;padding:14px 16px;border:1px solid var(--line);border-radius:12px;
  background:#fff;box-shadow:0 6px 18px rgba(29,53,103,.05)}
.member b{display:block;font-size:13.5px;line-height:1.35;color:#333a4c}
.member span{display:block;margin-top:2px;font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#8a90a3}

.gallery-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.gallery-grid figure{margin:0;min-width:0}
.gallery-grid button{position:relative;display:block;width:100%;padding:0;border:0;border-radius:14px;overflow:hidden;
  cursor:pointer;background:#0f1a3a;box-shadow:0 10px 24px rgba(16,29,66,.16);transition:box-shadow .25s,transform .25s}
.gallery-grid img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;transition:transform .5s ease}
.gallery-grid button:hover{transform:translateY(-3px);box-shadow:0 18px 38px rgba(16,29,66,.26)}
.gallery-grid button:hover img,.gallery-grid button:focus-visible img{transform:scale(1.05)}
.zoom{position:absolute;inset:0;display:grid;place-items:center;color:#fff;opacity:0;transition:opacity .25s;
  background:linear-gradient(180deg,rgba(13,23,51,.06),rgba(13,23,51,.52))}
.zoom svg{width:44px;height:44px;padding:10px;border-radius:50%;background:rgba(255,255,255,.22);border:1.5px solid rgba(255,255,255,.7);backdrop-filter:blur(3px)}
.gallery-grid button:hover .zoom,.gallery-grid button:focus-visible .zoom{opacity:1}
.gallery-grid figcaption{padding:10px 4px 0;font-size:13px;font-weight:600;line-height:1.4;color:#333a4c}

.timeline{position:relative;display:grid;gap:18px}
.timeline::before{content:"";position:absolute;top:10px;bottom:10px;left:27px;width:2px;
  background:linear-gradient(#cfd8ef,#e7ebf7)}
.act{position:relative;display:grid;grid-template-columns:56px 1fr;gap:18px}
.num{position:relative;z-index:1;display:grid;place-items:center;width:44px;height:44px;margin-left:6px;
  border:2px solid #d7def0;border-radius:50%;background:#fff;color:var(--navy);font-size:14px;font-weight:700}
.act-card{padding:20px 22px;border:1px solid var(--line);border-radius:14px;background:#fff;box-shadow:0 8px 22px rgba(29,53,103,.05)}
.act-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 16px}
.act-card h3{margin:0;font-size:17px;font-weight:700;color:var(--navy);line-height:1.35}
.date{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;background:#fdf3dc;
  color:#8a6a0a;font-size:11.5px;font-weight:700;white-space:nowrap}
.meta{display:grid;gap:3px;margin-top:10px;font-size:12.5px;color:#555d73;line-height:1.6}
.meta p{margin:0}
.meta b{color:#333a4c}
.act-card .desc{margin:10px 0 0;font-size:14px;color:var(--mut);line-height:1.65}

.cta-band{padding-bottom:64px}
.cta-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;padding:34px 36px;border-radius:20px;
  color:#fff;box-shadow:0 20px 44px rgba(17,31,70,.28);
  background:radial-gradient(circle at 90% 0,rgba(227,184,43,.25),transparent 42%),linear-gradient(120deg,#15224a,#253f83 68%,#4b1a35)}
.cta-in h2{margin:0 0 4px;font:700 clamp(21px,2.4vw,26px)/1.25 'Playfair Display',Georgia,serif}
.cta-in p{margin:0;font-size:13.5px;color:#cdd6f5}
.cta-actions{display:flex;flex-wrap:wrap;gap:10px}
.btn{display:inline-flex;align-items:center;gap:8px;padding:11px 22px;border-radius:8px;font-size:13.5px;font-weight:700;transition:transform .15s,filter .15s}
.btn:hover{transform:translateY(-2px)}
.btn.gold{background:var(--gold);color:#2b2300;box-shadow:0 10px 24px rgba(227,184,43,.32)}
.btn.ghost{border:1.5px solid rgba(255,255,255,.7);color:#fff}
.btn.ghost:hover{background:rgba(255,255,255,.12)}

.lb-back{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:rgba(8,12,34,.92);backdrop-filter:blur(4px);animation:fade .2s ease}
@keyframes fade{from{opacity:0}to{opacity:1}}
.lb-box{width:min(900px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;color:#fff}
.lb-box header{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#c8d0f5}
.lb-box header button{display:grid;place-items:center;width:40px;height:40px;border:0;border-radius:50%;
  background:rgba(255,255,255,.12);color:#fff;cursor:pointer;transition:background .15s}
.lb-box header button:hover{background:rgba(255,255,255,.26)}
.lb-stage{position:relative;display:grid;place-items:center;height:min(64vh,560px);border-radius:14px;overflow:hidden;background:#000}
.lb-stage img{max-width:100%;max-height:100%;object-fit:contain;animation:fade .25s ease}
.lb-nav{position:absolute;top:50%;z-index:2;display:grid;place-items:center;width:46px;height:46px;transform:translateY(-50%);
  border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;cursor:pointer;backdrop-filter:blur(4px);transition:background .15s}
.lb-nav:hover{background:rgba(255,255,255,.32)}
.lb-nav.l{left:12px}.lb-nav.r{right:12px}
.lb-box>p{margin:0;text-align:center;font-size:14px;font-weight:600}

@media(max-width:920px){
  .intro-grid{grid-template-columns:1fr;gap:30px}
  .committee{grid-template-columns:1fr}
  .gallery-grid{grid-template-columns:repeat(2,1fr)}
}
@media(max-width:640px){
  .banner{padding:60px 16px 46px}
  .banner h1{margin-top:14px}
  .intro{padding:44px 0 40px}
  .sec{padding:42px 0}
  .members{grid-template-columns:1fr}
  .gallery-grid{gap:12px}
  .act{grid-template-columns:42px 1fr;gap:10px}
  .timeline::before{left:24px}
  .num{width:38px;height:38px;margin-left:5px;font-size:12.5px}
  .act-card{padding:16px}
  .cta-in{padding:26px}
  .lb-stage{height:56vh}
  .lb-nav{width:40px;height:40px}
}
@media(prefers-reduced-motion:reduce){
  .obj,.gallery-grid button,.gallery-grid img,.zoom,.btn,.lb-back,.lb-stage img{transition:none;animation:none}
}
`;
