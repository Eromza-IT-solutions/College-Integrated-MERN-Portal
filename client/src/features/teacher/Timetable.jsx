import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Printer, Clock } from "lucide-react";
import { Card, Pill, Stat, Empty, PageShell, useTeacher, DAYS, ROUTES, mins, t12 } from "./TeacherShared";
import { useApiData } from "../../hooks/useApiData";
import { useAutoRefresh } from "../../hooks/useAutoRefresh";
import { listTimetableYears } from "../../services/academicsService";
import { loadTeacherTimetable } from "../../services/teacherApi";
import { TEACHING_DAYS, timeRows } from "../../utils/periodTimes";

// What changed between two loads of the same timetable (used to bring the shared workspace up to date).
const signature = (list) => list.map((t) => `${t.slotId}|${t.day}|${t.start}|${t.end}|${t.classId}|${t.room}`).sort().join(";");

export default function TeacherTimetable() {
  const { classes: workspaceClasses, timetable: workspaceTimetable, now, refresh: refreshWorkspace } = useTeacher();
  const go = useNavigate();
  const [view, setView] = useState("week");

  // Academic years this teacher can open; the current year is the default.
  const yearsData = useApiData(listTimetableYears);
  const years = yearsData.data?.years || [];
  const currentYearId = yearsData.data?.currentYearId || "";
  const [chosenYearId, setYearId] = useState("");
  const yearId = chosenYearId || currentYearId;
  const isCurrentYear = !yearId || yearId === currentYearId;

  // The selected year's lectures, fetched fresh (never mixed with another year), once the year list is known.
  const yearsReady = !yearsData.loading;
  const yearData = useApiData(
    () => (yearsReady ? loadTeacherTimetable(yearId || undefined, workspaceClasses) : new Promise(() => {})),
    yearsReady ? yearId || "current" : "pending",
  );
  // Every minute while the tab is open, and when the teacher comes back to it: picks up the HOD's changes.
  useAutoRefresh(yearData.refresh);

  // Until the first load finishes, the current year can be shown from the workspace that is already loaded.
  const fresh = yearData.data;
  const CLASSES = fresh ? fresh.classes : isCurrentYear ? workspaceClasses : [];
  const TIMETABLE = useMemo(
    () => (fresh ? fresh.timetable : isCurrentYear ? workspaceTimetable : []).filter((t) => TEACHING_DAYS.includes(t.day)),
    [fresh, isCurrentYear, workspaceTimetable],
  );

  // The rest of the portal (attendance, dashboard) reads the workspace: refresh it quietly when this year's timetable changed.
  useEffect(() => {
    if (fresh && isCurrentYear && refreshWorkspace && signature(fresh.timetable) !== signature(workspaceTimetable)) refreshWorkspace();
  }, [fresh, isCurrentYear, workspaceTimetable, refreshWorkspace]);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay(); // 0 = Sunday
  const cls = (id) => CLASSES.find((c) => c.id === id) || { subject: "Lecture", name: "", sem: "", room: "" };
  const isNow = (t) => isCurrentYear && t.day === today && mins(t.start) <= nowMin && nowMin < mins(t.end);
  const todayList = TIMETABLE.filter((t) => t.day === today).sort((a, b) => mins(a.start) - mins(b.start));
  const rows = timeRows(TIMETABLE);
  const busiest = TIMETABLE.length
    ? [...TEACHING_DAYS].sort((a, b) => TIMETABLE.filter((t) => t.day === b).length - TIMETABLE.filter((t) => t.day === a).length)[0]
    : null;
  const yearLabel = years.find((y) => y._id === yearId)?.label;

  const yearSelect = years.length > 1 ? (
    <select className="sel" value={yearId} onChange={(e) => setYearId(e.target.value)} aria-label="Academic year">
      {years.map((y) => <option key={y._id} value={y._id}>{y.label}{y._id === currentYearId ? " (current)" : ""}</option>)}
    </select>
  ) : null;

  return (
    <PageShell title="Timetable" section="Timetable" chip={`${TIMETABLE.length} lectures per week${yearLabel ? ` · ${yearLabel}` : ""}`}>
      <div className="stats" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
        <Stat icon={Clock} label="Weekly lectures" value={TIMETABLE.length} sub="Across all classes" />
        <Stat label="Today" value={todayList.length} sub={today === 0 ? "Sunday · holiday" : todayList.length ? `${DAYS[today]}` : `${DAYS[today]} · no lectures`} />
        <Stat label="Busiest day" value={busiest ? DAYS[busiest] : "—"} sub="Most lectures" />
      </div>

      <Card title="My weekly timetable" action={
        <div className="btns no-print">
          {yearSelect}
          <div className="seg" role="tablist" aria-label="View">
            {[["week", "Week"], ["today", "Today"]].map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "P on" : ""} onClick={() => setView(v)}>{l}</button>
            ))}
          </div>
          <button type="button" className="mini" onClick={() => window.print()}><Printer size={14} /> Print</button>
        </div>
      }>
        {yearData.error && !fresh ? (
          <Empty icon={Clock}>
            Could not load the timetable: {yearData.error.message}{" "}
            <button type="button" className="mini" onClick={yearData.reload}>Retry</button>
          </Empty>
        ) : yearData.loading && !fresh && !isCurrentYear ? (
          <Empty icon={Clock}>Loading timetable…</Empty>
        ) : view === "week" ? (
          rows.length ? (
            <div className="table-wrap">
              <div className="tt-grid" role="table" aria-label="Weekly timetable">
                <div />
                {TEACHING_DAYS.map((d) => <div key={d} className={"tt-h" + (d === today ? " today" : "")}>{DAYS[d]}</div>)}
                {rows.map((r) => (
                  <div key={r.key} style={{ display: "contents" }}>
                    <div className="tt-time">{t12(r.start)}<br /><small>{t12(r.end)}</small></div>
                    {TEACHING_DAYS.map((d) => {
                      const here = TIMETABLE.filter((x) => x.day === d && x.start === r.start && x.end === r.end);
                      if (!here.length) return <div key={d} className="tt-cell" />;
                      return (
                        <div key={d} className={"tt-cell has" + (here.some(isNow) ? " now" : "")}>
                          {here.map((t) => {
                            const c = cls(t.classId);
                            return (
                              <div key={t.slotId}>
                                <b>{c.subject}</b><small>{c.name}{c.div ? ` · Div ${c.div}` : ""}</small><small>{t.room || c.room}</small>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ) : <Empty icon={Clock}>{yearLabel ? `No lectures are assigned to you for ${yearLabel}.` : "No lectures are assigned to you yet."}</Empty>
        ) : todayList.length ? (
          <ul className="list">
            {todayList.map((t) => {
              const c = cls(t.classId);
              const status = !isCurrentYear ? "next" : mins(t.end) <= nowMin ? "done" : isNow(t) ? "now" : "next";
              return (
                <li key={t.slotId} className={status}>
                  <span className="time">{t12(t.start)}<br />{t12(t.end)}</span>
                  <span><b>{c.subject}</b><small>{c.name} · Sem {c.sem}{c.div ? ` · Div ${c.div}` : ""} · {t.room || c.room}</small></span>
                  <span className="btns" style={{ gap: 8 }}>
                    {isCurrentYear && <Pill tone={status === "now" ? "red" : status === "next" ? "blue" : "gray"}>{status === "now" ? "Ongoing" : status === "next" ? "Upcoming" : "Completed"}</Pill>}
                    {isCurrentYear && status !== "next" && <button type="button" className="mini no-print" onClick={() => go(ROUTES.attMark)}>Attendance</button>}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={Clock}>{today === 0 ? "Sunday is a holiday. No lectures today." : `No lectures on ${DAYS[today]}.`}</Empty>}
      </Card>

      <Card title="Weekly load by class">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Subject</th><th>Room</th><th className="c">Lectures / week</th></tr></thead>
            <tbody>
              {CLASSES.map((c) => <tr key={c.id}><td>{c.name} · Sem {c.sem}{c.div ? ` · Div ${c.div}` : ""}</td><td><b>{c.subject}</b><small>{c.code}</small></td><td>{c.room}</td><td className="c"><Pill tone="blue">{TIMETABLE.filter((t) => t.classId === c.id).length}</Pill></td></tr>)}
            </tbody>
          </table>
        </div>
      </Card>
    </PageShell>
  );
}
