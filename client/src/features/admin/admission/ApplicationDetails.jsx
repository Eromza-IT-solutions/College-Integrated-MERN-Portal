import { applicationSections } from "./applicationFields";

/**
 * Renders every submitted admission detail in labelled sections.
 * Used inside the Admission Admin "View" panel so the whole application can be reviewed
 * without downloading the PDF first.
 */
export default function ApplicationDetails({
  application,
  program,
  academicYear,
  documents,
  loading = false,
  error = "",
}) {
  const sections = applicationSections(application || {}, { program, academicYear, documents });

  return (
    <div className="space-y-4">
      {loading && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          Loading the full application…
        </p>
      )}

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {sections.map((section) => (
        <section key={section.id} className="overflow-hidden rounded-xl border border-slate-100">
          <h4 className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-bold text-[#172951]">
            {section.title}
          </h4>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-2">
            {section.rows.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  {label}
                </dt>
                <dd className="mt-1 break-words text-sm font-semibold text-[#172951]">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
