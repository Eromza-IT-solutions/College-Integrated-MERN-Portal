import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { logo } from "./brandAssets";

/*
  Persistent public-site chrome: utility bar, college heading and the main
  navigation. Every public page renders inside <Outlet /> so the header stays
  on screen while only the content below it changes.
*/

const SITE = "https://abedainamdarcollege.org.in";

// pos: where the panel opens ("left" = under the tab, "right" = ends at the tab, "container" = from the page edge)
const NAV_MENU = [
  { label: "Home", href: "/" },
  {
    label: "About Us",
    href: `${SITE}/about_us`,
    items: [
      { label: "About AISC", href: "/about#aisc" },
      { label: "About MCE Society", href: "/about#mce" },
      { label: "President Message", href: "/about#president-message" },
      { label: "Vice President Message", href: "/about#vp-message" },
      { label: "Principal Message", href: "/about#principal-message" },
      { label: "Our Objective & Mission", href: "/about#objectives" },
      { label: "Our Goals & Values", href: "/about#goal" },
      { label: "Graduate Attributes", href: "/about#graduate-attributes" },
      { label: "Statutory Body", href: "/about#statutory-body" },
      { label: "Alumni Association", href: "/about#alumni-association" },
    ],
  },
  {
    label: "Departments",
    items: [
      {
        label: "Faculty of Arts",
        href: "/departments/arts",
        hint: "English, Political Science, Sociology, Psychology, Economics, Marathi, Hindi, Urdu, Arabic, History",
      },
      {
        label: "Faculty of Commerce",
        href: "/departments/commerce",
        hint: "B.Com., BBA, BBA (CA), M.Com.",
      },
      {
        label: "Faculty of Science",
        href: "/departments/science",
        hint: "Computer Science, Chemistry, Microbiology, Statistics, Electronics, Physics, Zoology, Biotechnology, Mathematics, Botany, Environmental Science",
      },
    ],
  },
  {
    label: "Admissions",
    items: [
      { label: "Online Admission 2026–27", href: "/student-instructions", hint: "Read student instructions before applying" },
      { label: "Undergraduate Programmes", href: "/?programme=ug#admissions" },
      { label: "Postgraduate Programmes", href: "/?programme=pg#admissions" },
      { label: "Prospectus", href: "/prospectus" },
    ],
  },
  {
    label: "Examinations",
    pos: "right",
    items: [
      { label: "Examination", href: "/examination" },
      { label: "Notices / Circulars", href: "/notices" },
      { label: "Exam Fee Waiver Notice 2026–27", href: `${SITE}/assets/pdf/Exam_Fee_Waiver_Notice_2026-27.pdf`, hint: "Drought-affected talukas (PDF)" },
    ],
  },
  { label: "Syllabus", href: "/syllabus" },
  {
    label: "IQAC",
    pos: "right",
    groups: [
      {
        title: "IQAC",
        items: [
          { label: "NAAC", href: "/iqac/naac" },
          { label: "NIRF", href: "/iqac/nirf" },
        ],
      },
    ],
  },
  { label: "Gallery", href: "/gallery" },
  { label: "Contact", href: "/contact", pos: "right", contact: true },
];

const hasDropdown = (n) => Boolean(n.items || n.groups || n.contact);

// Quick links shown in the top utility bar, matching the About page.
const TOP_LINKS = [
  ["Alumni", "/alumni"],
  ["Feedback", "/feedback"],
];

// Login drop-down
const LOGIN_MENU = [
  { label: "Login", icon: LogIn, href: "/login" },
  { label: "Student Register", icon: UserPlus, href: "/student-register" },
  { label: "Teacher Login (LMS)", icon: BookOpen, href: "/teacher-login" },
  { label: "Teacher Registration (LMS)", icon: UserPlus, href: "/teacher-register", sep: true },
  { label: "Staff Login (College Login)", icon: Briefcase, href: "/login", sep: true },
  { label: "Management Login", icon: ShieldCheck, href: "/login" },
  { label: "Forget ID (Student)", icon: KeyRound, href: "/forgot-password", sep: true },
  { label: "Forgot Password (Student)", icon: Lock, href: "/forgot-password" },
];

const isExternal = (href) => /^https?:/.test(href);

const Container = ({ children, className = "" }) => (
  <div className={`mx-auto w-full max-w-[1680px] px-5 sm:px-8 lg:px-14 ${className}`}>{children}</div>
);

/* Render internal links through React Router and external links in a new tab. */
function SiteLink({ href, children, className, onClick }) {
  if (isExternal(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <Link to={href} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}

function MenuItem({ item, onPick }) {
  return (
    <SiteLink
      href={item.href}
      onClick={() => onPick(item)}
      className="group flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-[#14234b] transition hover:bg-[#14234b] hover:text-white focus-visible:bg-[#14234b] focus-visible:text-white focus-visible:outline-none"
    >
      <ChevronRight size={14} className="mt-0.5 shrink-0 text-[#8f0014] transition group-hover:translate-x-0.5 group-hover:text-[#f2c200]" />
      <span className="leading-snug">
        {item.label}
        {item.hint && <span className="mt-0.5 [display:block] text-[11px] font-normal leading-snug text-slate-500 group-hover:text-white/70">{item.hint}</span>}
      </span>
    </SiteLink>
  );
}

function ContactCard({ onPick }) {
  const row = "flex items-start gap-3 rounded-lg px-2 py-2 text-[13px]";
  const tile = "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8f0014]/10 text-[#8f0014]";
  return (
    <div className="space-y-1 p-3">
      <a href="tel:+912026457577" className={`${row} font-medium text-[#14234b] hover:bg-slate-100`}>
        <span className={tile}><Phone size={15} /></span>
        <span className="pt-1">+91-20-26457577</span>
      </a>
      <a href="mailto:prin-aisc@azamcampus.org" className={`${row} font-medium text-[#14234b] hover:bg-slate-100`}>
        <span className={tile}><Mail size={15} /></span>
        <span className="pt-1">prin-aisc@azamcampus.org</span>
      </a>
      <p className={`${row} leading-snug text-slate-600`}>
        <span className={tile}><MapPin size={15} /></span>
        <span className="pt-1">Abeda Inamdar College, 2390-B, K.B. Hidayatullah Road, Azam Campus, Camp, Pune 411001, Maharashtra, India.</span>
      </p>
      <Link
        to="/contact"
        onClick={() => onPick({})}
        className="mt-1 [display:block] rounded-lg bg-gradient-to-b from-[#a30018] to-[#6d000f] px-4 py-2.5 text-center text-xs font-semibold text-white transition hover:brightness-110"
      >
        Open Contact Page
      </Link>
    </div>
  );
}

function NavPanel({ n, onPick }) {
  const align = n.pos === "right" ? "right-0" : "left-0";
  const width = n.groups
    ? n.groups.length >= 3
      ? "w-[min(48rem,calc(100vw-2rem))]"
      : n.groups.length === 2
        ? "w-[min(34rem,calc(100vw-2rem))]"
        : "w-72"
    : n.contact
      ? "w-80"
      : "w-72";

  const cols = n.groups?.length >= 3 ? "grid-cols-3" : n.groups?.length === 2 ? "grid-cols-2" : "grid-cols-1";

  return (
    <div className={`absolute top-full z-50 pt-2 ${align}`}>
      <div className={`menu-in overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10 ${width}`}>
        <div className="h-1 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />
        {n.items && (
          <ul className="p-2">
            {n.items.map((it) => (
              <li key={it.label}><MenuItem item={it} onPick={onPick} /></li>
            ))}
          </ul>
        )}
        {n.groups && (
          <div className={`[display:grid] divide-x divide-slate-100 ${cols}`}>
            {n.groups.map((g) => (
              <div key={g.title} className="p-3">
                <p className="px-3 pb-1.5 pt-1 text-[11px] font-bold tracking-[0.18em] text-[#8f0014] uppercase">{g.title}</p>
                <ul>
                  {g.items.map((it) => (
                    <li key={it.label}><MenuItem item={it} onPick={onPick} /></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {n.contact && <ContactCard onPick={onPick} />}
      </div>
    </div>
  );
}

function MobileSub({ n, onPick }) {
  const groups = n.groups || (n.items ? [{ items: n.items }] : []);
  return (
    <div className="bg-black/20 pb-2">
      {n.contact && (
        <div className="space-y-2 px-8 py-3 text-sm text-white/85">
          <a href="tel:+912026457577" className="flex items-center gap-2"><Phone size={14} className="text-[#f2c200]" /> +91-20-26457577</a>
          <a href="mailto:prin-aisc@azamcampus.org" className="flex items-center gap-2"><Mail size={14} className="text-[#f2c200]" /> prin-aisc@azamcampus.org</a>
          <p className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0 text-[#f2c200]" /> 2390-B, K.B. Hidayatullah Road, Azam Campus, Camp, Pune 411001.</p>
        </div>
      )}
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.title && <p className="px-8 pb-1 pt-3 text-[11px] font-bold tracking-[0.18em] text-[#f2c200] uppercase">{g.title}</p>}
          {g.items.map((it) => (
            <SiteLink
              key={it.label}
              href={it.href}
              onClick={() => onPick(it)}
              className="block px-8 py-2 text-sm text-white/85 hover:text-white"
            >
              {it.label}
            </SiteLink>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function PublicLayout() {
  const { pathname, hash } = useLocation();
  const [menu, setMenu] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileLogin, setMobileLogin] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(null);
  const navRef = useRef(null);

  const closeMenus = () => {
    setOpenId(null);
    setLoginOpen(false);
    setMenu(false);
    setMobileOpen(null);
    setMobileLogin(false);
  };

  const pickItem = () => {
    closeMenus();
  };

  // Back to the top of the newly opened page, but leave hash targets to the
  // page itself (About sections, Home admissions).
  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, hash]);

  // Close the nav drop-downs when clicking elsewhere or pressing Esc.
  useEffect(() => {
    const closeAll = () => {
      setLoginOpen(false);
      setOpenId(null);
    };
    const onDown = (e) => navRef.current && !navRef.current.contains(e.target) && closeAll();
    const onKey = (e) => e.key === "Escape" && closeAll();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#f6f9fb] font-['Poppins',sans-serif] text-slate-700">
      <style>{`
        @keyframes menuIn { from { opacity: 0; transform: translateY(-6px) } to { opacity: 1; transform: none } }
        .menu-in { animation: menuIn .18s ease both; }
        @media (prefers-reduced-motion: reduce) { .menu-in { animation: none; } }
      `}</style>

      {/* Top bar */}
      <div className="bg-[#0d1733] text-[11px] text-white/90">
        <Container className="flex items-center gap-x-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-x-3">
            <span className="truncate font-semibold tracking-wide">M.C.E. SOCIETY’S | PUNE, MAHARASHTRA</span>
            <span className="hidden items-center gap-1.5 whitespace-nowrap 2xl:flex"><Phone size={12} className="text-[#f2c200]" /> +91-20-26457577</span>
            <span className="hidden items-center gap-1.5 whitespace-nowrap xl:flex"><Mail size={12} className="text-[#f2c200]" /> prin-aisc@azamcampus.org</span>
          </div>
          <span className="hidden shrink-0 items-center gap-2 rounded-full bg-[#f2c200] px-3 py-0.5 font-semibold text-[#14234b] lg:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8f0014] motion-reduce:animate-none" />
            Admissions Open for Academic Year 2026–27
          </span>
          <nav aria-label="Top links" className="hidden items-center gap-x-4 font-medium sm:flex">
            {TOP_LINKS.map(([label, href]) => (
              <Link key={label} to={href} className="whitespace-nowrap transition hover:text-[#f2c200]">
                {label}
              </Link>
            ))}
          </nav>
        </Container>
      </div>

      {/* Brand header */}
      <header className="relative bg-white">
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#8f0014]/[0.10] via-[#8f0014]/[0.04] to-transparent" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 opacity-[0.10] lg:block"
          style={{ backgroundImage: "radial-gradient(#8f0014 1px, transparent 1px)", backgroundSize: "16px 16px", WebkitMaskImage: "linear-gradient(to left, #000, transparent)", maskImage: "linear-gradient(to left, #000, transparent)" }}
          aria-hidden="true"
        />
        <GraduationCap className="pointer-events-none absolute -right-8 top-1/2 hidden h-60 w-60 -translate-y-1/2 -rotate-12 text-[#8f0014]/[0.06] lg:block" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-[#8f0014]" aria-hidden="true" />
        <Container className="relative flex items-center justify-between gap-4 py-5">
          <Link to="/" onClick={closeMenus} className="flex items-center gap-4">
            <img
              src={logo}
              alt="M.C.E. Society’s Abeda Inamdar Senior College crest"
              className="h-20 w-20 shrink-0 object-contain drop-shadow-md sm:h-[92px] sm:w-[92px]"
            />
            <div className="leading-tight">
              <p className="text-[11px] font-bold tracking-[0.18em] text-[#8f0014]">M.C.E. SOCIETY’S</p>
              <h1 className="font-['Playfair_Display',serif] text-2xl font-bold text-[#14234b] sm:text-[30px]">
                Abeda Inamdar Senior College
              </h1>
              <p className="hidden text-[13px] font-medium text-slate-600 sm:block">Of Arts, Science and Commerce (Autonomous)</p>
              <p className="mt-1 hidden items-center gap-2 text-[11px] text-slate-500 sm:flex">
                <span className="rounded bg-[#f2c200]/30 px-1.5 py-0.5 font-semibold text-[#14234b]">Grade A Accredited by NAAC</span>
                <span className="rounded bg-[#14234b]/10 px-1.5 py-0.5 font-semibold text-[#14234b]">Affiliated to SPPU</span>
              </p>
            </div>
          </Link>

          <div className="hidden items-center gap-6 lg:flex">
            <div className="hidden border-l-2 border-[#f2c200] pl-5 xl:block">
              <p className="font-['Playfair_Display',serif] text-2xl font-bold italic text-[#8f0014]">Read to Lead</p>
              <p className="mt-0.5 text-[11px] font-medium tracking-[0.22em] text-slate-500 uppercase">
                Educate • Empower • Excel
              </p>
            </div>

            <div className="flex items-center gap-3.5 rounded-2xl bg-gradient-to-br from-[#14234b] to-[#2c4180] py-3 pl-3 pr-6 shadow-xl ring-1 ring-[#f2c200]/60">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ffe27a] to-[#e0a800] text-[#14234b] shadow-inner ring-4 ring-white/20">
                <span className="font-['Playfair_Display',serif] text-3xl font-extrabold leading-none">A</span>
              </span>
              <div className="leading-tight text-white">
                <p className="text-[10px] font-semibold tracking-[0.25em] text-[#f2c200]">NAAC</p>
                <p className="font-['Playfair_Display',serif] text-xl font-bold">Grade A</p>
                <p className="text-[11px] text-white/75">Accredited Institution</p>
              </div>
            </div>
          </div>
        </Container>
        <div className="h-1 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />
      </header>

      {/* Sticky nav */}
      <nav ref={navRef} className="sticky top-0 z-50 bg-gradient-to-b from-[#1a2d5e] to-[#14234b] shadow-lg">
        <Container className="relative flex items-center justify-between">
          <ul className="hidden items-center lg:flex">
            {NAV_MENU.map((n) => {
              const drop = hasDropdown(n);
              const open = openId === n.label;
              const active = (n.href === "/" ? pathname === "/" : n.href && pathname.startsWith(n.href)) || open;
              const cls = `relative flex items-center gap-1 px-4 py-4 text-[13px] font-medium tracking-wide text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f2c200] after:absolute after:bottom-0 after:left-4 after:right-4 after:h-[3px] after:origin-left after:rounded-t after:bg-[#f2c200] after:transition-transform hover:after:scale-x-100 ${active ? "bg-white/10 after:scale-x-100" : "after:scale-x-0"}`;
              return (
                <li
                  key={n.label}
                  className={n.pos === "container" ? "static" : "relative"}
                  onMouseEnter={() => {
                    if (drop) {
                      setOpenId(n.label);
                      setLoginOpen(false);
                    }
                  }}
                  onMouseLeave={() => setOpenId(null)}
                >
                  {drop ? (
                    <button onClick={() => setOpenId(open ? null : n.label)} aria-haspopup="true" aria-expanded={open} className={cls}>
                      {n.label} <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} />
                    </button>
                  ) : (
                    <SiteLink href={n.href} onClick={closeMenus} className={cls}>{n.label}</SiteLink>
                  )}
                  {drop && open && <NavPanel n={n} onPick={pickItem} />}
                </li>
              );
            })}
            <li
              className="relative ml-3"
              onMouseEnter={() => {
                setLoginOpen(true);
                setOpenId(null);
              }}
              onMouseLeave={() => setLoginOpen(false)}
            >
              <button
                onClick={() => setLoginOpen((o) => !o)}
                aria-haspopup="true"
                aria-expanded={loginOpen}
                className="inline-flex items-center gap-1.5 rounded bg-[#8f0014] px-5 py-2 text-[13px] font-semibold text-white transition hover:bg-[#6d000f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f2c200]"
              >
                LOGIN <ChevronDown size={14} className={`transition-transform ${loginOpen ? "rotate-180" : ""}`} />
              </button>

              {loginOpen && (
                <div className="absolute right-0 top-full z-50 pt-2">
                  <div className="menu-in w-80 overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10">
                    <div className="h-1 bg-gradient-to-r from-[#8f0014] via-[#f2c200] to-[#8f0014]" />
                    {LOGIN_MENU.map((item) => (
                      <Link
                        key={item.label}
                        to={item.href}
                        onClick={() => setLoginOpen(false)}
                        className={`group flex items-center gap-3 px-5 py-3 text-sm font-medium text-[#14234b] transition hover:bg-[#14234b] hover:text-white focus-visible:bg-[#14234b] focus-visible:text-white focus-visible:outline-none ${item.sep ? "border-t border-slate-100" : ""}`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8f0014]/10 text-[#8f0014] transition group-hover:bg-white/15 group-hover:text-[#f2c200]">
                          <item.icon size={16} />
                        </span>
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </li>
          </ul>

          <span className="py-3 text-sm font-semibold text-white lg:hidden">Menu</span>
          <button
            className="p-2 text-white lg:hidden"
            onClick={() => setMenu(!menu)}
            aria-label="Toggle menu"
            aria-expanded={menu}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </Container>

        {menu && (
          <ul className="max-h-[75vh] overflow-y-auto border-t border-white/10 bg-[#14234b] pb-3 lg:hidden">
            {NAV_MENU.map((n) => {
              const drop = hasDropdown(n);
              const open = mobileOpen === n.label;
              return (
                <li key={n.label}>
                  {drop ? (
                    <>
                      <button
                        onClick={() => setMobileOpen(open ? null : n.label)}
                        aria-expanded={open}
                        className="flex w-full items-center justify-between px-6 py-2.5 text-sm text-white hover:bg-white/10"
                      >
                        {n.label} <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
                      </button>
                      {open && <MobileSub n={n} onPick={pickItem} />}
                    </>
                  ) : (
                    <SiteLink href={n.href} onClick={closeMenus} className="[display:block] px-6 py-2.5 text-sm text-white hover:bg-white/10">{n.label}</SiteLink>
                  )}
                </li>
              );
            })}
            <li className="px-6 pt-2">
              <button
                onClick={() => setMobileLogin((o) => !o)}
                aria-expanded={mobileLogin}
                className="flex w-full items-center justify-center gap-2 rounded bg-[#8f0014] py-2.5 text-sm font-semibold text-white"
              >
                LOGIN <ChevronDown size={16} className={`transition-transform ${mobileLogin ? "rotate-180" : ""}`} />
              </button>
              {mobileLogin && (
                <div className="mt-2 overflow-hidden rounded-lg bg-white">
                  {LOGIN_MENU.map((item) => (
                    <Link key={item.label} to={item.href} onClick={closeMenus} className={`flex items-center gap-3 px-4 py-3 text-sm font-medium text-[#14234b] hover:bg-slate-100 ${item.sep ? "border-t border-slate-100" : ""}`}>
                      <item.icon size={16} className="text-[#8f0014]" /> {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </li>
          </ul>
        )}
      </nav>

      {/* Page content */}
      <Outlet />
    </div>
  );
}
