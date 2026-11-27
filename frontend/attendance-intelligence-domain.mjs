import { PERIODS, percentage } from "./attendance-analysis-domain.mjs";
export { PERIODS };
export const DEFAULT_THRESHOLDS = Object.freeze({
  regular: 95,
  watch: 90,
  critical: 75,
});
export function risk(value, t = DEFAULT_THRESHOLDS) {
  return value == null
    ? "Unrecorded"
    : value >= t.regular
      ? "Regular"
      : value >= t.watch
        ? "Watchlist"
        : value >= t.critical
          ? "At risk"
          : "Critical";
}
const total = (rows) => {
  const working = rows.reduce((n, r) => n + r.periods.length, 0),
    absent = rows.reduce((n, r) => n + r.absent.length, 0);
  return {
    working,
    absent,
    present: working - absent,
    percent: percentage(working - absent, working),
  };
};
export function buildModel(
  snapshot,
  filters = {},
  thresholds = DEFAULT_THRESHOLDS,
) {
  const period = snapshot.attendance_mode === "period_wise",
    from = filters.from_date || filters.from,
    to = filters.to_date || filters.to;
  const inDate = (date) =>
    (!from || date >= from) &&
    (!to || date <= to) &&
    (!filters.month || Number(date.slice(5, 7)) === Number(filters.month));
  const days = (snapshot.daily_rows || []).filter(
    (d) => !d.default_present && inDate(d.On_Date),
  );
  const scopes = new Map();
  for (const d of days) {
    const key = JSON.stringify([d.Course, d.Section]);
    if (!scopes.has(key)) scopes.set(key, []);
    scopes.get(key).push(d);
  }
  const students = (snapshot.student_rows || []).map((raw) => {
    const eligible = raw.eligible_dates
      ? new Map(raw.eligible_dates.map((d) => [d.date, d.periods]))
      : null;
    const saved = (scopes.get(JSON.stringify([raw.Course, raw.Section])) || [])
      .filter(
        (d) =>
          (!eligible || eligible.has(d.On_Date)) &&
          (!raw.enrollment?.from || d.On_Date >= raw.enrollment.from) &&
          (!raw.enrollment?.to || d.On_Date <= raw.enrollment.to),
      )
      .map((d) => ({
        ...d,
        eligible_periods:
          eligible?.get(d.On_Date) ||
          d.eligible_periods ||
          PERIODS.slice(0, Number(d.Hours || 0)),
      }));
    const detailMap = new Map(
      (raw.absence_details || []).map((d) => [d.date, d]),
    );
    const observations = saved
      .map((d) => ({
        date: d.On_Date,
        periods: d.eligible_periods,
        absent: [
          ...new Set(detailMap.get(d.On_Date)?.absent_periods || []),
        ].filter((p) => d.eligible_periods.includes(p)),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const details = period
      ? observations
          .filter((o) => o.absent.length)
          .map((o) => ({
            date: o.date,
            absent_periods: o.absent,
            absent_period_marks: o.absent.length,
          }))
      : raw.absence_details || [];
    let stats = total(observations);
    if (!period) {
      let working = 0,
        present = 0;
      for (const [key, c] of Object.entries(raw.months || {})) {
        if (c.recorded === false || !inDate(key + "-01")) continue;
        working += Number(c.working || 0);
        present += Number(c.present || 0);
      }
      stats = {
        working,
        present,
        absent: working - present,
        percent: percentage(present, working),
      };
    }
    let streak = 0,
      maxConsecutive = 0;
    const repeated = Object.fromEntries(PERIODS.map((p) => [p, 0]));
    for (const o of observations)
      for (const p of o.periods) {
        if (o.absent.includes(p)) {
          streak++;
          repeated[p]++;
        } else streak = 0;
        maxConsecutive = Math.max(maxConsecutive, streak);
      }
    const half = Math.floor(observations.length / 2),
      previous = half ? total(observations.slice(-half * 2, -half)) : null,
      recent = half ? total(observations.slice(-half)) : null;
    const deterioration =
      previous?.percent != null && recent?.percent != null
        ? recent.percent - previous.percent
        : null;
    return {
      ...raw,
      ...stats,
      id: String(raw.Stud_Id),
      name: raw.Stud_Name,
      risk: risk(stats.percent, thresholds),
      details,
      observations,
      saved,
      maxConsecutive,
      repeated,
      deterioration,
      comparisonDates: half,
      last: observations.at(-1)?.date || null,
      interventionStatus: raw.intervention?.status || "Not started",
    };
  });
  const eligible = students.filter((s) => s.working > 0),
    working = eligible.reduce((n, s) => n + s.working, 0),
    present = eligible.reduce((n, s) => n + s.present, 0);
  const groups = new Map();
  for (const s of students) {
    const key = JSON.stringify([s.Course, s.Section]);
    if (!groups.has(key))
      groups.set(key, {
        course: s.Course,
        section: s.Section,
        working: 0,
        present: 0,
        students: [],
      });
    const g = groups.get(key);
    g.working += s.working;
    g.present += s.present;
    g.students.push(s);
  }
  const classes = [...groups.values()].map((g) => ({
    ...g,
    percent: percentage(g.present, g.working),
  }));
  const months = (snapshot.months || [])
    .filter(
      (m) =>
        (!filters.month || Number(m.month) === Number(filters.month)) &&
        (!from || m.key >= from.slice(0, 7)) &&
        (!to || m.key <= to.slice(0, 7)),
    )
    .map((m) => {
      let w = 0,
        a = 0;
      for (const s of students) {
        if (period) {
          const v = total(
            s.observations.filter((o) => o.date.startsWith(m.key)),
          );
          w += v.working;
          a += v.absent;
        } else {
          const c = s.months?.[m.key];
          if (c && c.recorded !== false) {
            w += Number(c.working || 0);
            a += Number(c.absent || 0);
          }
        }
      }
      return {
        ...m,
        working: w,
        present: w - a,
        percent: percentage(w - a, w),
      };
    });
  const periods = period
    ? PERIODS.map((label) => {
        let working = 0,
          absent = 0;
        for (const s of students)
          for (const o of s.observations) {
            if (o.periods.includes(label)) {
              working++;
              if (o.absent.includes(label)) absent++;
            }
          }
        return {
          label,
          working,
          absent,
          percent: percentage(working - absent, working),
        };
      }).filter((p) => p.working)
    : [];
  const weekdays = Array.from({ length: 7 }, (_, day) => ({
    label: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day],
    ...total(
      students.flatMap((s) =>
        s.observations.filter(
          (o) => new Date(o.date + "T12:00:00Z").getUTCDay() === day,
        ),
      ),
    ),
  })).filter((d) => d.working);
  const atRisk = eligible.filter((s) => s.percent < thresholds.watch),
    completed = atRisk.filter((s) => s.interventionStatus === "completed");
  return {
    period,
    students,
    eligible,
    working,
    present,
    absent: working - present,
    percent: percentage(present, working),
    classes,
    months,
    periods,
    weekdays,
    days,
    thresholds,
    atRisk,
    completed,
    critical: eligible.filter((s) => s.percent < thresholds.critical),
    perfect: eligible.filter((s) => s.absent === 0),
    repeated: eligible.filter((s) =>
      Object.values(s.repeated).some((n) => n >= 2),
    ),
    deteriorating: eligible.filter(
      (s) => s.deterioration != null && s.deterioration <= -5,
    ),
    excluded: (snapshot.daily_rows || []).filter((d) => d.default_present)
      .length,
  };
}
export function matchesPattern(
  s,
  { period = "", pattern = "", date = "", minimum = 2 } = {},
) {
  const details = s.details.filter((d) => !date || d.date === date);
  if (pattern === "repeat")
    return period
      ? details.filter((d) => d.absent_periods?.includes(period)).length >=
          minimum
      : PERIODS.some(
          (p) =>
            details.filter((d) => d.absent_periods?.includes(p)).length >=
            minimum,
        );
  if (pattern === "deteriorating")
    return s.deterioration != null && s.deterioration <= -5;
  if (pattern === "p1p3")
    return details.some(
      (d) =>
        d.absent_periods?.includes("III") &&
        !d.absent_periods.includes("I") &&
        s.saved.some(
          (day) =>
            day.On_Date === d.date &&
            (
              day.eligible_periods || PERIODS.slice(0, Number(day.Hours))
            ).includes("I"),
        ),
    );
  return period
    ? details.some((d) => d.absent_periods?.includes(period))
    : date
      ? details.length > 0
      : true;
}
export function safeCsv(rows) {
  const cell = (v) =>
    '"' +
    String(v ?? "")
      .replace(/^(\s*)([=+@\-])/u, "'$1$2")
      .replace(/^[\t\r]/, "' $&")
      .replaceAll('"', '""') +
    '"';
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  return [keys, ...rows.map((r) => keys.map((k) => r[k]))]
    .map((r) => r.map(cell).join(","))
    .join("\r\n");
}
