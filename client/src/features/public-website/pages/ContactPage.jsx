import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, MessageCircle } from 'lucide-react';
import { useApiData } from '../../../hooks/useApiData';
import { fetchPublicCatalog } from '../publicCatalogApi';
import { fetchPublicSiteSettings } from '../publicContent';
import { API_BASE } from '../../../services/apiBase';

/* ------------------------------ Page content ------------------------------ */
import { useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, MessageCircle } from 'lucide-react';
import { useApiData } from '../../../hooks/useApiData';
import { apiErrorMessage, apiFieldErrors, apiStatus, fetchEnquiryContacts, fetchEnquiryOptions, submitEnquiry } from '../../../services/enquiryApi';

/* ------------------------------ Page content ------------------------------ */
const IGNOU_CONTACT = { name: 'Dr Ibrahim Jahagirdar', phone: '9209194303' };
const ADMISSION_HOURS = '10:00 AM to 05:00 PM';
const WHATSAPP_NUMBER = '919209194303'; // country code + number, no "+" (change if needed)

const TABS = [
  { key: 'ug', label: 'Undergraduate' },
  { key: 'pg', label: 'Post Graduate' },
];

const TAB_SECTION = { undergraduate: 'UG', postgraduate: 'PG' };
const EMPTY_FORM = { name: '', email: '', phone: '', departmentId: '', programId: '', message: '', website: '' };
const OTHER = 'other';

// Everything that is not a postgraduate award is grouped as undergraduate.
const isPostgraduate = (level) => /post|ph\.?\s?d|pg\s+diploma|doctoral/i.test(String(level ?? ''));

/* ------------------------------ Course table ------------------------------ */
// Rows come from the database (Website Admin > Enquiry Contacts); there is no built-in fallback list.
function CourseTable({ rows, loading, error }) {
  if (loading) {
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-10 text-center text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading contact details…
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" className="py-10 text-center text-sm text-[#a8212f]">
        Contact details could not be loaded right now. Please try again later or use the enquiry form.
      </p>
    );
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
            <tr key={r.id} className={i % 2 === 0 ? 'bg-slate-50' : 'bg-[#14234b]/[0.05]'}>
              <td className="border border-slate-200 px-3 py-2.5 align-top">{i + 1}</td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">{r.courseName}</td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">
                {r.inCharges.map((n, k) => (
                  <div key={`${n}-${k}`}>{n}</div>
                ))}
              </td>
              <td className="border border-slate-200 px-3 py-2.5 align-top">
                {r.contacts.map((c, k) => (
                  <div key={`${c}-${k}`}>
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
// Department first (from the academic departments in the database), then an optional course of that
// department. The server decides which HOD is told; the browser only sends the ids the visitor chose.
function EnquiryForm() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: 'idle', message: '' });
  const options = useApiData(fetchEnquiryOptions);
  const departments = options.data?.departments ?? [];
  const programs = useMemo(
    () => (options.data?.programs ?? []).filter((p) => p.departmentId === form.departmentId),
    [options.data, form.departmentId],
  );

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value, ...(name === 'departmentId' ? { programId: '' } : {}) }));
    setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const validate = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (!/^[6-9]\d{9}$/.test(form.phone.replace(/\s|-/g, ''))) e.phone = 'Enter a valid 10-digit mobile number.';
    if (!form.departmentId) e.departmentId = 'Select a department.';
    if (!form.message.trim()) e.message = 'Tell us your issue or query.';
    else if (form.message.trim().length < 10) e.message = 'Please write at least 10 characters.';
    return e;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;

    setStatus({ type: 'loading', message: '' });
    try {
      const saved = await submitEnquiry({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.replace(/\s|-/g, ''),
        departmentId: form.departmentId,
        ...(form.programId ? { programId: form.programId } : {}),
        message: form.message.trim(),
        ...(form.website ? { website: form.website } : {}),
      });
      setForm(EMPTY_FORM);
      setStatus({
        type: 'success',
        message: `Thank you! Your enquiry has been submitted. Your reference number is ${saved.referenceNumber}. We will contact you soon.`,
      });
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      const code = apiStatus(err);
      const message =
        code === 409 ? apiErrorMessage(err)
        : code === 429 ? 'Too many enquiries were sent from this connection. Please try again later or call us directly.'
        : code === 400 ? 'Please check the highlighted fields and try again.'
        : 'Could not submit your enquiry. Please try again or call us directly.';
      setStatus({ type: 'error', message });
    }
  };

  const field = (name) =>
    `w-full rounded-md border bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#14234b] focus:ring-2 focus:ring-[#14234b]/15 disabled:bg-slate-50 disabled:text-slate-400 ${
      errors[name] ? 'border-[#a8212f]' : 'border-slate-300'
    }`;

  const Err = ({ name }) =>
    errors[name] ? (
      <p id={`${name}-error`} className="mt-1 text-xs text-[#a8212f]">
        {errors[name]}
      </p>
    ) : null;

  const chosenDepartment = form.departmentId && form.departmentId !== OTHER;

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
        <select name="departmentId" value={form.departmentId} onChange={onChange} aria-label="Department" aria-describedby="departmentId-error" className={field('departmentId')}>
          <option value="">{options.loading ? 'Loading departments…' : 'Select Department'}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          <option value={OTHER}>Other / General enquiry</option>
        </select>
        <Err name="departmentId" />
        {options.error && (
          <p className="mt-1 text-xs text-slate-500">Departments could not be loaded. Choose “Other / General enquiry” or call us directly.</p>
        )}
      </div>
      <div>
        <select
          name="programId"
          value={form.programId}
          onChange={onChange}
          disabled={!chosenDepartment || programs.length === 0}
          aria-label="Course of interest (optional)"
          aria-describedby="programId-error"
          className={field('programId')}
        >
          <option value="">
            {!chosenDepartment ? 'Select Course (choose a department first)' : programs.length ? 'Course of Interest (optional)' : 'No courses listed for this department'}
          </option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Err name="programId" />
      </div>
      <div>
        <textarea name="message" rows={5} value={form.message} onChange={onChange} placeholder="Enter your Issues/query" aria-label="Your issue or query" aria-describedby="message-error" className={field('message')} />
        <Err name="message" />
      </div>
      {/* Honeypot: hidden from people, filled in only by bots. */}
      <input name="website" value={form.website} onChange={onChange} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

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
              <CourseTable rows={rows} loading={contacts.loading} error={contacts.error} />
            </div>
          </div>
        </section>

        {/* Right: enquiry form */}
        <section aria-labelledby="enquiry-title" className="lg:max-w-[555px]">
          <h1 id="enquiry-title" className="mb-5 text-center text-xl font-bold text-slate-800">
            Enquiry form
          </h1>
          <EnquiryForm />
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
