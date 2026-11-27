import test from "node:test";
import assert from "node:assert/strict";
import {
  buildModel,
  matchesPattern,
  risk,
  safeCsv,
  PERIODS,
} from "./attendance-intelligence-domain.mjs";
const month = { key: "2026-11", month: 11, label: "Nov" };
function fixture(absences = [["III", "V"], ["V"]]) {
  return {
    attendance_mode: "period_wise",
    months: [month],
    daily_rows: [
      ...absences.map((_, i) => ({
        Course: "X",
        Section: "A",
        On_Date: `2026-11-0${i + 1}`,
        Hours: 6,
      })),
      {
        Course: "X",
        Section: "A",
        On_Date: "2026-11-09",
        Hours: 6,
        default_present: true,
      },
    ],
    student_rows: [
      {
        Stud_Id: "1",
        Stud_Name: "Student",
        Course: "X",
        Section: "A",
        absence_details: absences.map((absent_periods, i) => ({
          date: `2026-11-0${i + 1}`,
          absent_periods,
        })),
        months: {},
      },
    ],
  };
}
test("partial periods preserve presence and exclude unsaved class dates", () => {
  const m = buildModel(fixture());
  assert.equal(m.working, 12);
  assert.equal(m.absent, 3);
  assert.equal(m.present, 9);
  assert.equal(m.percent, 75);
  assert.equal(m.excluded, 1);
  assert.equal(m.periods[0].percent, 100);
  assert.equal(m.periods[2].percent, 50);
  assert.equal(m.periods[4].percent, 0);
});
test("P1 present P3 absent, repeated P5 and date filters", () => {
  const s = buildModel(fixture()).students[0];
  assert(matchesPattern(s, { pattern: "p1p3" }));
  assert(matchesPattern(s, { pattern: "repeat", period: "V" }));
  assert(matchesPattern(s, { pattern: "repeat" }));
  assert(!matchesPattern(s, { pattern: "repeat", period: "III" }));
  assert(!matchesPattern(s, { date: "2026-11-08" }));
});
test("all absent and half periods absent", () => {
  assert.equal(buildModel(fixture([PERIODS.slice(0, 6)])).percent, 0);
  assert.equal(buildModel(fixture([["I", "II", "III"]])).percent, 50);
});
test("risk boundaries and empty denominators", () => {
  assert.equal(risk(95), "Regular");
  assert.equal(risk(90), "Watchlist");
  assert.equal(risk(75), "At risk");
  assert.equal(risk(74.99), "Critical");
  assert.equal(risk(null), "Unrecorded");
  assert.equal(buildModel(fixture([])).percent, null);
});
test("monthly missing cells excluded and genuine zero present retained", () => {
  const m = buildModel({
    attendance_mode: "month_wise",
    months: [month],
    student_rows: [
      {
        Stud_Id: "x",
        months: {
          "2026-11": { recorded: false, working: 20, present: 0, absent: 20 },
        },
      },
      {
        Stud_Id: "y",
        months: {
          "2026-11": { recorded: true, working: 20, present: 0, absent: 20 },
        },
      },
    ],
  });
  assert.equal(m.working, 20);
  assert.equal(m.absent, 20);
  assert.equal(m.eligible.length, 1);
  assert.equal(m.months[0].percent, 0);
});
test("date range isolates saved observations and period matrix", () => {
  const m = buildModel(fixture(), { from: "2026-11-02", to: "2026-11-02" });
  assert.equal(m.working, 6);
  assert.equal(m.absent, 1);
  assert.equal(m.students[0].last, "2026-11-02");
});
test("CSV neutralizes formulas and quotes content", () => {
  const csv = safeCsv([{ name: '=HYPERLINK("bad")', id: "+123" }]);
  assert(csv.includes("'=HYPERLINK"));
  assert(csv.includes('""bad""'));
  assert(csv.includes("'+123"));
});
test("explicit enrollment and cancelled masks reconcile every view", () => {
  const snapshot = fixture([["III", "V"], ["V"]]);
  snapshot.student_rows[0].eligible_dates = [
    { date: "2026-11-02", periods: ["I", "III"] },
  ];
  const m = buildModel(snapshot);
  assert.equal(m.working, 2);
  assert.equal(m.absent, 0);
  assert.equal(m.months[0].working, 2);
  assert.equal(m.periods.length, 2);
  assert(!matchesPattern(m.students[0], { pattern: "p1p3" }));
});
test("unscheduled P1 cannot imply presence in transition", () => {
  const snapshot = fixture([["III"]]);
  snapshot.student_rows[0].eligible_dates = [
    { date: "2026-11-01", periods: ["III"] },
  ];
  assert(
    !matchesPattern(buildModel(snapshot).students[0], { pattern: "p1p3" }),
  );
});
test("invalid/outside period marks and duplicate marks never increase absences", () => {
  const m = buildModel(fixture([["III", "III", "bad", "XII"]]));
  assert.equal(m.absent, 1);
  assert.equal(m.months[0].present, 5);
  assert.equal(m.periods[2].absent, 1);
});
test("unrecorded and perfect student populations remain separate", () => {
  const snapshot = fixture([[]]);
  snapshot.student_rows.push({
    Stud_Id: "unrecorded",
    Course: "XI",
    Section: "A",
    months: {},
    absence_details: [],
  });
  const m = buildModel(snapshot);
  assert.equal(m.perfect.length, 1);
  assert.equal(m.eligible.length, 1);
  assert.equal(m.students.length, 2);
});
test("deterioration uses equal counts of recorded dates and persisted followup status", () => {
  const snapshot = fixture([[], ["I", "II", "III"]]);
  snapshot.student_rows[0].intervention = { status: "completed" };
  const m = buildModel(snapshot);
  assert.equal(m.deteriorating.length, 1);
  assert.equal(m.students[0].deterioration, -50);
  assert.equal(m.students[0].interventionStatus, "completed");
  assert(matchesPattern(m.students[0], { pattern: "deteriorating" }));
});
test("CSV protects whitespace-prefixed formulas and embedded line breaks", () => {
  const csv = safeCsv([{ text: "  =1+1", note: 'a\nb"c' }]);
  assert(csv.includes("'  =1+1"));
  assert(csv.includes('a\nb""c'));
});
