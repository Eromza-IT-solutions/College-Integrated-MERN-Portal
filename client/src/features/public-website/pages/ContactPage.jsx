import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, MessageCircle } from 'lucide-react';
import { useApiData } from '../../../hooks/useApiData';
import { fetchPublicCatalog } from '../publicCatalogApi';
import { fetchPublicSiteSettings } from '../publicContent';

/* ------------------------------ Page content ------------------------------ */

const TABS = [
  { key: 'ug', label: 'Undergraduate' },
  { key: 'pg', label: 'Post Graduate' },
];

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const EMPTY_FORM = { name: '', email: '', phone: '', subject: '', query: '' };

// Everything that is not a postgraduate award is grouped as undergraduate.
const isPostgraduate = (level) => /post|ph\.?\s?d|pg\s+diploma|doctoral/i.test(String(level ?? ''));

/* ------------------------------ Course table ------------------------------ */
function CourseTable({ rows, loading }) {
  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading admission contacts…</p>;
  }
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">Contact details will be available soon.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-sm text-slate-600">
        <thead>
          <tr className="bg-[#14234b] text-white">
            <th className="w-16 border border-white/20 px-3 py-2.5 font-semibold">Sr. No.</th>
            <th className="border border-white/20 px-3 py-2.5 font-semibold">Course Name</th>
            <th className="border border-white/20 px-3 py-2.5 font-semibold">In-charge</th>
            <th className="border border-white/20 px-3 py-2.5 font-semibold">Contact</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.course}-${i}`} className={i % 2 === 0 ? 'bg-slate-50' : 'bg-[#14234b]/[0.05]'}>
              <td className="border border-slate-200 px-3 py-2.5 align-top">{r.id}</td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">{r.course}</td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">
                {r.incharge.length === 0 && <span className="text-slate-400">—</span>}
                {r.incharge.map((n) => (
                  <div key={n}>{n}</div>
                ))}
              </td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">
                {r.contact.length === 0 && <span className="text-slate-400">—</span>}
                {r.contact.map((c) => (
                  <div key={c}>
                    <a href={`tel:+91${c}`} className="hover:text-[#a8212f] hover:underline">
                      {c}
                    </a>
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Enquiry form ------------------------------ */
function EnquiryForm({ subjects }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: 'idle', message: '' });

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Enter a valid email address.';
    if (!/^[6-9]\d{9}$/.test(form.phone.replace(/\s|-/g, ''))) e.phone = 'Enter a valid 10-digit mobile number.';
    if (!form.subject) e.subject = 'Select a subject.';
    if (!form.query.trim()) e.query = 'Tell us your issue or query.';
    return e;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;

    setStatus({ type: 'loading', message: '' });
    try {
      const res = await fetch(`${API_BASE}/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, phone: form.phone.replace(/\s|-/g, '') }),
      });
      if (!res.ok) throw new Error();
      setForm(EMPTY_FORM);
      setStatus({ type: 'success', message: 'Thank you! Your enquiry has been submitted. We will contact you soon.' });
    } catch {
      setStatus({ type: 'error', message: 'Could not submit your enquiry. Please try again or call us directly.' });
    }
  };

  const field = (name) =>
    `w-full rounded-md border bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/15 ${
      errors[name] ? 'border-[#a8212f]' : 'border-slate-300'
    }`;

  const Err = ({ name }) =>
    errors[name] ? (
      <p id={`${name}-error`} className="mt-1 text-xs text-[#a8212f]">
        {errors[name]}
      </p>
    ) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div>
        <input name="name" value={form.name} onChange={onChange} placeholder="Enter Your Name" aria-label="Your name" aria-describedby="name-error" className={field('name')} />
        <Err name="name" />
      </div>
      <div>
        <input name="email" type="email" value={form.email} onChange={onChange} placeholder="Enter Your Email" aria-label="Your email" aria-describedby="email-error" className={field('email')} />
        <Err name="email" />
      </div>
      <div>
        <input name="phone" type="tel" inputMode="numeric" value={form.phone} onChange={onChange} placeholder="Enter Your Phone no." aria-label="Your phone number" aria-describedby="phone-error" className={field('phone')} />
        <Err name="phone" />
      </div>
      <div>
        <select name="subject" value={form.subject} onChange={onChange} aria-label="Subject" aria-describedby="subject-error" className={field('subject')}>
          <option value="">Select Subject</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="Other">Other</option>
        </select>
        <Err name="subject" />
      </div>
      <div>
        <textarea name="query" rows={5} value={form.query} onChange={onChange} placeholder="Enter your Issues/query" aria-label="Your issue or query" aria-describedby="query-error" className={field('query')} />
        <Err name="query" />
      </div>

      {status.type === 'success' && (
        <p role="status" className="flex items-start gap-2 rounded-md bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          {status.message}
        </p>
      )}
      {status.type === 'error' && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-[#a8212f]/10 px-3 py-2.5 text-sm text-[#a8212f]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {status.message}
        </p>
      )}

      <div className="text-center">
        <button
          type="submit"
          disabled={status.type === 'loading'}
          className="inline-flex min-w-[110px] items-center justify-center gap-2 rounded-md bg-green-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600/40 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {status.type === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />}
          {status.type === 'loading' ? 'Submitting…' : 'Submit'}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------- Page ---------------------------------- */
export default function AdmissionEnquiry() {
  const [tab, setTab] = useState('ug');
  const [rows, setRows] = useState({ ug: [], pg: [] });
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  // Contact details come from System Settings, so the college can change them without a code change.
  const { data: site } = useApiData(() => fetchPublicSiteSettings().catch(() => ({})));

  useEffect(() => {
    let active = true;
    fetchPublicCatalog()
      .then((departments) => {
        if (!active) return;
        const programs = (departments ?? []).flatMap((department) => department.programs ?? []);

        const names = new Map();
        for (const program of programs) {
          if (program.name) names.set(program.name.toLowerCase(), program.name);
        }
        setSubjects([...names.values()].sort((a, b) => a.localeCompare(b)));

        const toRow = (program, index) => ({
          id: index + 1,
          course: program.name,
          incharge: (program.admissionContacts ?? []).map((contact) => contact.name).filter(Boolean),
          contact: (program.admissionContacts ?? []).map((contact) => contact.phone).filter(Boolean),
        });
        const withContacts = programs.filter((program) =>
          (program.admissionContacts ?? []).some((contact) => contact.phone),
        );
        setRows({
          ug: withContacts.filter((program) => !isPostgraduate(program.level)).map(toRow),
          pg: withContacts.filter((program) => isPostgraduate(program.level)).map(toRow),
        });
      })
      .catch(() => {
        // Leave the tables empty; the page still works for a generic enquiry.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        {/* Left: contacts + course table */}
        <section aria-label="Admission contacts">
          {site?.ignouContactPhone && (
            <p className="text-lg font-bold uppercase leading-snug text-red-600 sm:text-xl">
              For IGNOU related queries contact only: {site.ignouContactName || 'the IGNOU cell'} :{' '}
              <a href={`tel:+91${site.ignouContactPhone}`} className="hover:underline">
                {site.ignouContactPhone}
              </a>
            </p>
          )}
          <p className="mt-3 text-lg font-bold uppercase leading-snug text-slate-800 sm:text-xl">
            For admission enquiry contact{site?.admissionHours ? ` (${site.admissionHours})` : ''}
          </p>

          <div className="mt-6" role="tablist" aria-label="Course level">
            <div className="flex">
              {TABS.map((t) => {
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    id={`tab-${t.key}`}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    aria-controls={`panel-${t.key}`}
                    onClick={() => setTab(t.key)}
                    className={`border border-b-0 px-5 py-3 text-xs font-medium uppercase tracking-wide transition ${
                      active
                        ? 'border-slate-200 bg-slate-50 text-[#14234b]'
                        : 'border-transparent text-slate-500 hover:text-[#14234b]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div
              id={`panel-${tab}`}
              role="tabpanel"
              aria-labelledby={`tab-${tab}`}
              className="border border-slate-200 bg-slate-50/60 p-3 sm:p-5"
            >
              <CourseTable rows={rows[tab] ?? []} loading={loading} />
            </div>
          </div>
        </section>

        {/* Right: enquiry form */}
        <section aria-labelledby="enquiry-title" className="lg:max-w-[555px]">
          <h1 id="enquiry-title" className="mb-5 text-center text-xl font-bold text-slate-800">
            Enquiry form
          </h1>
          <EnquiryForm subjects={subjects} />
        </section>
      </div>

      {/* Floating WhatsApp button */}
      {site?.whatsappNumber && (
        <a
          href={`https://wa.me/${site.whatsappNumber}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Message us on WhatsApp"
          className="fixed bottom-6 right-5 z-40 flex items-center gap-3"
        >
          <span className="hidden rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 shadow-md sm:block">
            Message us
          </span>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-green-500 text-white shadow-lg transition hover:scale-105 hover:bg-green-600">
            <MessageCircle className="h-7 w-7" />
          </span>
        </a>
      )}
    </main>
  );
}
