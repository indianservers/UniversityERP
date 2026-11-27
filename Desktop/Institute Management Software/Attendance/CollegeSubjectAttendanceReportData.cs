using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

internal static class CollegeSubjectAttendanceReportData
{
    internal sealed record Curriculum(long Id, string Label, bool Annual);
    internal sealed record Subject(long Id, long Curriculum, int Term, string Code, string Title)
    {
        internal string Label => $"{Code} · {Title}";
    }
    internal sealed record Options(string[] Years, Curriculum[] Curricula, Subject[] Subjects);
    internal sealed record Registration(long Id, string StudentId, string Name, string Section, long LabId, string Lab,
        long SubjectId, string Code, string Title, decimal? Minimum, bool DutyCounts, bool Aggregate, string Decision, string Reason)
    {
        internal string[] Identity => [StudentId, Name, Section, Lab, $"{Code} · {Title}"];
    }
    internal sealed record Session(long Id, long SubjectId, long LabId, string Lab, DateTime Date, int Period, string Status, string Section);
    internal sealed record Entry(Session Session, string Mark)
    {
        internal bool IsHeld => Session.Status == "held" && Mark.Length > 0;
    }
    internal sealed record Snapshot(Registration[] Registrations, Session[] Sessions, Dictionary<(long Enrolment, long Session), string> Marks);
    internal sealed record Totals(int Held, int Present, int Absent, int Duty, int Attended)
    {
        internal decimal? Percent => Held == 0 ? null : Attended * 100m / Held;
    }
    internal sealed record Analysis(Registration Registration, Entry[] Window, Totals WindowTotals, Totals CutoffTotals,
        string Decision, decimal? EligibilityPercent, int Missed, int Remaining, int? Needed);
    internal sealed record View(string[] Headers, string[][] Rows);

    internal static readonly Snapshot Empty = new([], [], new());
    private static readonly string[] Identity = ["Student ID", "Student name", "Section", "Lab batch", "Subject"];

    internal static Task<Options> LoadOptionsAsync() => LocalQuery.RunAsync(async db =>
    {
        var years = (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false))
            .Rows.Cast<DataRow>().Select(row => Text(row, "AcademicYears")).Where(year => year.Length > 0).ToArray();
        if (!await LocalQuery.HasColumnAsync(db, "college_curricula", "id").ConfigureAwait(false))
            return new Options(years, [], []);
        var curricula = (await LocalQuery.ReadAsync(db, """
            SELECT id,department,regulation,batch,programme,term_type FROM college_curricula ORDER BY department,programme,batch,regulation
            """).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => new Curriculum(Number(row, "id"),
                string.Join(" · ", new[] { "department", "regulation", "batch", "programme" }.Select(field => Text(row, field))
                    .Where(value => value.Length > 0)), Text(row, "term_type") == "annual")).ToArray();
        var subjects = (await LocalQuery.ReadAsync(db, """
            SELECT id,curriculum_id,semester,code,title FROM college_subjects ORDER BY curriculum_id,semester,code
            """).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => new Subject(Number(row, "id"), Number(row, "curriculum_id"),
                (int)Number(row, "semester"), Text(row, "code"), Text(row, "title"))).ToArray();
        return new Options(years, curricula, subjects);
    });

    internal static Task<Snapshot> LoadAsync(string year, long curriculum) => LocalQuery.RunAsync(async db =>
    {
        var args = new (string, object)[] { ("@year", year), ("@curriculum", curriculum) };
        var registrations = (await LocalQuery.ReadAsync(db, """
            SELECT e.id,e.student_id,student.Stud_Name,student.Section,r.lab_batch_id,b.name AS batch,s.id AS subject_id,s.code,s.title,
                   p.minimum_percent,p.duty_leave_counts,p.calculation_scope,d.decision,d.reason
            FROM college_enrolments e JOIN college_registrations r ON r.enrolment_id=e.id
            JOIN college_subjects s ON s.id=r.subject_id
            LEFT JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
            LEFT JOIN college_lab_batches b ON b.id=r.lab_batch_id
            LEFT JOIN college_attendance_policies p ON p.curriculum_id=e.curriculum_id AND p.academic_year=e.academic_year
            LEFT JOIN college_attendance_decisions d ON d.enrolment_id=e.id AND d.subject_id=r.subject_id
            WHERE e.academic_year=@year AND e.curriculum_id=@curriculum
            ORDER BY e.student_id,s.code
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => new Registration(Number(row, "id"), Text(row, "student_id"),
                Text(row, "Stud_Name"), Text(row, "Section"), Number(row, "lab_batch_id"), Text(row, "batch"), Number(row, "subject_id"),
                Text(row, "code"), Text(row, "title"), row.IsNull("minimum_percent") ? null : LocalQuery.Amount(row, "minimum_percent"),
                Number(row, "duty_leave_counts") != 0, Text(row, "calculation_scope") == "aggregate", Text(row, "decision"), Text(row, "reason"))).ToArray();
        if (registrations.Length == 0) return Empty;
        var sessions = (await LocalQuery.ReadAsync(db, """
            SELECT t.id,t.subject_id,t.lab_batch_id,b.name AS batch,t.session_date,t.period,t.status,t.target_section
            FROM college_teaching_sessions t JOIN college_subjects s ON s.id=t.subject_id
            LEFT JOIN college_lab_batches b ON b.id=t.lab_batch_id
            WHERE t.academic_year=@year AND s.curriculum_id=@curriculum
            ORDER BY t.session_date,t.period,t.id
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => new Session(Number(row, "id"), Number(row, "subject_id"),
                Number(row, "lab_batch_id"), Text(row, "batch"), Convert.ToDateTime(row["session_date"], CultureInfo.InvariantCulture).Date,
                (int)Number(row, "period"), Text(row, "status"), Text(row, "target_section"))).ToArray();
        var marks = (await LocalQuery.ReadAsync(db, """
            SELECT a.enrolment_id,a.session_id,a.status FROM college_session_attendance a
            JOIN college_enrolments e ON e.id=a.enrolment_id JOIN college_teaching_sessions t ON t.id=a.session_id
            WHERE e.academic_year=@year AND e.curriculum_id=@curriculum AND t.academic_year=@year AND t.status IN ('held','scheduled')
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>().ToDictionary(row =>
                (Number(row, "enrolment_id"), Number(row, "session_id")), row => Text(row, "status"));
        return new Snapshot(registrations, sessions, marks);
    });

    internal static Analysis[] Analyze(Snapshot data, DateTime? from, DateTime? to, DateTime? cutoff, DateTime today)
    {
        var bySubject = data.Sessions.ToLookup(session => session.SubjectId);
        var rows = data.Registrations.Select(row =>
        {
            var entries = bySubject[row.SubjectId].Select(session =>
            {
                data.Marks.TryGetValue((row.Id, session.Id), out string? mark);
                return new Entry(session, mark ?? "");
            }).Where(item => item.Mark.Length > 0 || item.Session.Status != "held" &&
                (item.Session.LabId == 0 || item.Session.LabId == row.LabId) &&
                (item.Session.Section.Length == 0 || item.Session.Section == row.Section)).ToArray();
            var window = entries.Where(entry => (!from.HasValue || entry.Session.Date >= from.Value) &&
                (!to.HasValue || entry.Session.Date <= to.Value)).ToArray();
            var current = Sum(entries.Where(entry => !cutoff.HasValue || entry.Session.Date <= cutoff.Value), row.DutyCounts);
            int missed = window.Reverse().Where(entry => entry.Session.Status == "held").TakeWhile(entry => entry.Mark == "absent").Count();
            int remaining = entries.Count(entry => entry.Session.Status == "scheduled" && entry.Session.Date >= today &&
                entry.Mark.Length == 0 && (!cutoff.HasValue || entry.Session.Date <= cutoff.Value));
            return (Row: row, Window: window, Current: current, WindowTotals: Sum(window, row.DutyCounts), Missed: missed, Remaining: remaining);
        }).ToArray();
        var aggregate = rows.Where(item => item.Row.Aggregate).GroupBy(item => item.Row.Id).ToDictionary(group => group.Key,
            group => new Totals(group.Sum(item => item.Current.Held), 0, 0, 0, group.Sum(item => item.Current.Attended)));
        return rows.Select(item =>
        {
            var counts = aggregate.TryGetValue(item.Row.Id, out var combined) ? combined : item.Current;
            string decision = item.Row.Decision.Length > 0 ? item.Row.Decision
                : counts.Percent == null || item.Row.Minimum == null ? "pending"
                : counts.Percent >= item.Row.Minimum ? "eligible" : "shortage";
            int? needed = null;
            if (item.Row.Minimum is { } minimum && item.Current.Held > 0)
            {
                var deficit = minimum * item.Current.Held - item.Current.Attended * 100;
                needed = deficit <= 0 ? 0 : minimum == 100 ? int.MaxValue : (int)Math.Ceiling(deficit / (100 - minimum));
            }
            return new Analysis(item.Row, item.Window, item.WindowTotals, item.Current, decision, counts.Percent, item.Missed, item.Remaining, needed);
        }).ToArray();
    }

    private static Totals Sum(IEnumerable<Entry> entries, bool dutyCounts)
    {
        var held = entries.Where(entry => entry.IsHeld).ToArray();
        int present = held.Count(entry => entry.Mark == "present");
        int duty = held.Count(entry => entry.Mark == "duty_leave");
        return new Totals(held.Length, present, held.Count(entry => entry.Mark == "absent"), duty, present + (dutyCounts ? duty : 0));
    }

    internal static Session[] Columns(Analysis[] rows) => rows.SelectMany(row => row.Window).Select(entry => entry.Session)
        .GroupBy(session => session.Id).Select(group => group.First()).OrderBy(session => session.Date)
        .ThenBy(session => session.Period).ThenBy(session => session.Id).ToArray();

    internal static View MakeView(Analysis[] rows, string view, bool byLab, DateTime? cutoff, DateTime today, Session[] sessions)
    {
        return view switch
        {
            "sessions" => new View([.. Identity, .. sessions.Select(session =>
                $"{rows.First(row => row.Registration.SubjectId == session.SubjectId).Registration.Code} · {SessionLabel(session)}")],
                rows.Select(row =>
                {
                    var lookup = row.Window.ToDictionary(entry => entry.Session.Id);
                    return row.Registration.Identity.Concat(sessions.Select(session =>
                        SessionState(lookup.TryGetValue(session.Id, out var entry) ? entry : null, today))).ToArray();
                }).ToArray()),
            "trends" => Trends(rows, byLab),
            "shortages" => new View([.. Identity, "Subject attendance through cutoff", "Minimum", "Consecutive absences in date range",
                "Classes needed", "Future scheduled classes", "Recovery"],
                rows.Where(row => row.Needed > 0).OrderByDescending(row => row.Needed).ThenByDescending(row => row.Missed)
                    .Select(row => (string[])[.. row.Registration.Identity, Percent(row.CutoffTotals.Percent), Percent(row.Registration.Minimum),
                        Display(row.Missed), row.Needed == int.MaxValue ? "Impossible" : Display(row.Needed), Display(row.Remaining),
                        row.Needed == int.MaxValue ? "Cannot reach minimum" : row.Remaining == 0 ? "Schedule unavailable"
                        : row.Needed > row.Remaining ? "Needs more classes than currently scheduled" : "Can recover on current schedule"]).ToArray()),
            "eligibility" => new View([.. Identity, "Subject attendance through cutoff", "Term aggregate", "Minimum", "Rule", "Cutoff", "Decision", "Decision reason"],
                rows.Select(row => (string[])[.. row.Registration.Identity, Percent(row.CutoffTotals.Percent),
                    Percent(row.Registration.Aggregate ? row.EligibilityPercent : null), Percent(row.Registration.Minimum),
                    row.Registration.Minimum == null ? "Policy missing" : row.Registration.Aggregate ? "Term aggregate" : "Per subject",
                    cutoff.HasValue ? Iso(cutoff.Value) : "Latest recorded", row.Decision, row.Registration.Reason]).ToArray()),
            _ => new View([.. Identity, "Held", "Present", "Absent", "Duty leave", "Subject attendance", "Minimum", "Eligibility"],
                rows.Select(row => (string[])[.. row.Registration.Identity, Display(row.WindowTotals.Held), Display(row.WindowTotals.Present),
                    Display(row.WindowTotals.Absent), Display(row.WindowTotals.Duty), Percent(row.WindowTotals.Percent),
                    Percent(row.Registration.Minimum), row.Decision]).ToArray())
        };
    }

    private static View Trends(Analysis[] rows, bool byLab)
    {
        var groups = rows.SelectMany(row => row.Window.Where(entry => entry.IsHeld).Select(entry =>
        {
            string group = byLab ? row.Registration.Lab : row.Registration.Section;
            if (group.Length == 0) group = byLab ? "No lab batch" : "No section";
            DateTime day = entry.Session.Date;
            return (Week: day.AddDays(-((int)day.DayOfWeek + 6) % 7), Group: $"{row.Registration.Code} · {group}",
                entry.Session.Id, Attended: entry.Mark == "present" || entry.Mark == "duty_leave" && row.Registration.DutyCounts);
        })).GroupBy(item => (item.Week, item.Group)).OrderBy(group => group.Key.Week).ThenBy(group => group.Key.Group);
        return new View(["Week starting", byLab ? "Subject / Lab batch" : "Subject / Section", "Classes held", "Student marks", "Attendance"],
            groups.Select(group => new[] { Iso(group.Key.Week), group.Key.Group, Display(group.Select(item => item.Id).Distinct().Count()),
                Display(group.Count()), Percent(group.Count(item => item.Attended) * 100m / group.Count()) }).ToArray());
    }

    internal static string SessionState(Entry? entry, DateTime today)
    {
        if (entry == null) return "—";
        string mark = entry.Mark switch { "present" => "Present", "absent" => "Absent", "duty_leave" => "Duty leave", _ => "" };
        return entry.Session.Status switch
        {
            "cancelled" => "Cancelled",
            "held" => mark,
            _ when mark.Length > 0 => $"{mark} (submitted, session open)",
            _ => entry.Session.Date <= today ? "Awaiting submission" : "Scheduled"
        };
    }

    private static string SessionLabel(Session session) =>
        $"{Iso(session.Date)} · P{session.Period}{(session.Lab.Length > 0 ? $" · {session.Lab}" : "")}";
    internal static string Iso(DateTime date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    internal static string Percent(decimal? value) => value.HasValue ? value.Value.ToString("0.00", CultureInfo.InvariantCulture) + "%" : "—";
    private static string Display(int? value) => value?.ToString(CultureInfo.InvariantCulture) ?? "";
    private static string Text(DataRow row, string field) => LocalQuery.Text(row, field);
    private static long Number(DataRow row, string field) => row.IsNull(field) ? 0 : Convert.ToInt64(row[field], CultureInfo.InvariantCulture);
}
