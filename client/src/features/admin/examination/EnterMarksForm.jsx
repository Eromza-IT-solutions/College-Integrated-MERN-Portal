import { useEffect, useState } from "react";
import { fetchInternalMarks } from "../../../services/adminApi";
import { MIN_EXTERNAL_PERCENT, MIN_INTERNAL_PERCENT, passMark, subjectStatus } from "../../../utils/gradingRules";

const DEFAULT_INTERNAL = 40;
const DEFAULT_EXTERNAL = 60;

const RESULT = {
  pass: ["Pass", "bg-emerald-50 text-emerald-700"],
  fail: ["Fail · Backlog", "bg-rose-50 text-rose-700"],
  pending: ["Pending", "bg-slate-100 text-slate-600"],
};

const rowOf = (line) => ({
  subjectId: line.subjectId,
  code: line.code || "—",
  name: line.name || "Subject",
  isBacklog: Boolean(line.isBacklog),
  maxInternal: line.maxInternal ?? DEFAULT_INTERNAL,
  maxExternal: line.maxExternal ?? DEFAULT_EXTERNAL,
  internal: line.internalMarks ?? "",
  external: line.externalMarks ?? "",
  absent: Boolean(line.absent),
});

/** What the exam admin sees under the internal marks, and whether they may type them. */
const sourceNote = ({ source, waitingFor }) => {
  if (source === "teacher") return "From the teacher";
  if (source === "previous") return "Passed earlier, kept";
  if (source === "waiting") return waitingFor === "hod" ? "Waiting for HOD approval" : "Not given by the teacher yet";
  return source === "default" ? "No teacher allocated" : "";
};
const isFetched = (source) => ["teacher", "previous", "waiting"].includes(source);

/** Put the teachers' internal marks on the rows. A default (30) does not replace marks saved earlier. */
const withInternal = (rows, found) =>
  rows.map((row) => {
    const item = found.find((x) => String(x.subjectId) === String(row.subjectId));
    if (!item) return row;
    const fetched = isFetched(item.source) ? item.marks ?? "" : row.internal !== "" ? row.internal : item.marks ?? "";
    return { ...row, source: item.source, waitingFor: item.waitingFor, fetched, internal: row.absent ? "" : fetched };
  });

const markError = (value, max) => {
  if (value === "") return "";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max) return `must be between 0 and ${max}`;
  return Number.isInteger(number * 2) ? "" : "can go in steps of 0.5 only";
};

const problemOf = (row) => {
  if (row.absent) return "";
  const internal = markError(row.internal, row.maxInternal);
  if (internal) return `${row.code}: internal marks ${internal}.`;
  const external = markError(row.external, row.maxExternal);
  return external ? `${row.code}: external marks ${external}.` : "";
};

const numberOrNone = (value) => (value === "" ? undefined : Number(value));

/** Marks of one student: every subject on their approved exam form. Blank marks may be filled in later. */
export default function EnterMarksForm({ record, onSave, onCancel }) {
  const [rows, setRows] = useState(() => (record.lines || []).map(rowOf));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchInternalMarks(record._id)
      .then((found) => {
        if (!active) return;
        setRows((current) => withInternal(current, found || []));
        setLoading(false);
      })
      .catch((failure) => active && setError(`Could not fetch the internal marks from the teachers. Close this window and try again. ${failure?.message || ""}`.trim()));
    return () => { active = false; };
  }, [record._id]);

  const change = (subjectId, patch) =>
    setRows((current) => current.map((row) => (row.subjectId === subjectId ? { ...row, ...patch } : row)));

  const statuses = rows.map(subjectStatus);
  const filled = rows.filter((row) => row.absent || (row.internal !== "" && row.external !== "")).length;
  const failed = statuses.filter((status) => status === "fail").length;

  const submit = async (event) => {
    event.preventDefault();
    // The browser gives an empty value for text that is not a number: do not save it as a blank mark.
    const unreadable = [...event.currentTarget.querySelectorAll('input[type="number"]')].find((input) => input.validity?.badInput);
    const problem = unreadable ? "Enter marks as numbers." : rows.map(problemOf).find(Boolean);
    setError(problem || "");
    if (problem) return;
    setSaving(true);
    const failure = await onSave(
      rows.map((row) => ({
        subjectId: row.subjectId,
        absent: row.absent,
        internalMarks: row.absent ? undefined : numberOrNone(row.internal),
        externalMarks: row.absent ? undefined : numberOrNone(row.external),
        maxInternal: row.maxInternal,
        maxExternal: row.maxExternal,
      }))
    );
    // On success the window is closed by the page.
    if (failure) {
      setError(failure);
      setSaving(false);
    }
  };

  const markInput = (row, key, max, label) => (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        min="0"
        max={max}
        step="0.5"
        value={row[key]}
        disabled={row.absent || loading || (key === "internal" && isFetched(row.source))}
        aria-label={`${row.code} ${label}`}
        onChange={(event) => change(row.subjectId, { [key]: event.target.value })}
        className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-100"
      />
      <span className="text-xs text-slate-400">/{max}</span>
    </span>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4 px-6 pb-6 pt-4">
      <div className="text-sm text-slate-600">
        <p className="font-semibold text-[#14234b]">{record.name} · {record.rollNo}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {[record.programName, record.yearLabel, `Semester ${record.semester}`, record.academicYear, record.term]
            .filter((part) => part && part !== "—")
            .join(" · ")}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">This student&apos;s exam form has no subjects.</p>
      ) : (
        <div className="max-h-[55vh] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-[#14234b]">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">Subject</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Internal</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">External</th>
                <th scope="col" className="px-3 py-2.5 text-center font-semibold">Absent</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, index) => {
                const [label, style] = RESULT[statuses[index]];
                return (
                  <tr key={row.subjectId}>
                    <th scope="row" className="px-3 py-2.5 font-normal">
                      <span className="block text-xs font-semibold text-[#14234b]">
                        {row.code}
                        {row.isBacklog && <span className="ml-2 font-medium text-[#8f0014]">Backlog paper</span>}
                      </span>
                      <span className="block text-xs text-slate-500">{row.name}</span>
                    </th>
                    <td className="px-3 py-2.5">
                      {markInput(row, "internal", row.maxInternal, "internal marks")}
                      {sourceNote(row) && (
                        <span className={`mt-1 block text-[11px] ${row.source === "waiting" ? "text-amber-700" : "text-slate-400"}`}>{sourceNote(row)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">{markInput(row, "external", row.maxExternal, "external marks")}</td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={row.absent}
                        aria-label={`${row.code} absent`}
                        onChange={(event) => change(row.subjectId, event.target.checked ? { absent: true, internal: "", external: "" } : { absent: false, internal: row.fetched ?? "" })}
                        className="h-4 w-4 accent-[#8f0014]"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs leading-relaxed text-slate-500">
        {filled} of {rows.length} subjects filled{failed ? `, ${failed} failed` : ""}. To pass, a subject needs at least{" "}
        {passMark(DEFAULT_INTERNAL, MIN_INTERNAL_PERCENT)} out of {DEFAULT_INTERNAL} internal and{" "}
        {passMark(DEFAULT_EXTERNAL, MIN_EXTERNAL_PERCENT)} out of {DEFAULT_EXTERNAL} external. Internal marks come from the teacher after the HOD approves them. You can save now and fill the rest later.
      </p>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">{error}</p>}

      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
        <button type="submit" disabled={saving || loading || rows.length === 0} className="rounded-xl bg-gradient-to-b from-[#a30018] to-[#6d000f] px-5 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? "Saving..." : loading && !error ? "Loading..." : "Save marks"}
        </button>
      </div>
    </form>
  );
}
