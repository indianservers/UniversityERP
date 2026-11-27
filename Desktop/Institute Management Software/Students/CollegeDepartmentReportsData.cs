using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CollegeDepartmentReportsData
{
    internal sealed record Context(string Year, long Id, string Label);
    private sealed record Outcome(long Subject, bool Passed, bool Absent, decimal Points, decimal Percent, decimal Credits);
    private sealed record Term(string Year, int Semester, string EntryType, decimal? MinimumCredits, int MaxBacklogs,
        long[] Registered, Outcome[] Results)
    {
        internal int Pending => Registered.Length - Published.Length;
        internal Outcome[] Published { get; } = Results.Where(result => Registered.Contains(result.Subject)).ToArray();
        internal int Backlogs => Published.Count(result => !result.Passed);
        internal bool Eligible => Registered.Length > 0 && Pending == 0 && MinimumCredits.HasValue &&
            Results.Sum(result => result.Credits) >= MinimumCredits.Value && Backlogs <= MaxBacklogs;
    }

    internal static readonly string[] Headers =
    [
        "Department", "Programme", "Batch", "Regulation", "Students", "Term enrolments", "Progression eligible",
        "Published outcomes", "Passed", "Pass rate (%)", "Pending outcomes", "Backlogs", "Programme completed",
        "Placement eligible", "Placed", "Placement source"
    ];

    private const string MasterJoin = """
        JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
        """;

    private const string CohortScope = """
        WITH cohort_members AS (
            SELECT DISTINCT e.curriculum_id, CAST(e.student_id AS BINARY) AS student_key
            FROM college_enrolments e
        """ + "\n" + MasterJoin + "\n" + """
            WHERE e.academic_year=@year AND (@curriculum=0 OR e.curriculum_id=@curriculum)
        ),
        cohort_terms AS (
            SELECT e.*
            FROM college_enrolments e JOIN cohort_members m
              ON m.curriculum_id=e.curriculum_id AND m.student_key=CAST(e.student_id AS BINARY)
        )

        """;

    internal static Task<Context[]> LoadContextsAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "college_enrolments", "academic_year").ConfigureAwait(false))
            return Array.Empty<Context>();
        var results = await LocalQuery.ReadAsync(db, """
            SELECT DISTINCT c.id,e.academic_year,c.department,c.programme,c.batch,c.regulation,c.term_type
            FROM college_enrolments e JOIN college_curricula c ON c.id=e.curriculum_id
            """ + "\n" + MasterJoin + "\n" + """
            ORDER BY e.academic_year DESC,c.department,c.id
            """).ConfigureAwait(false);
        return results.Rows.Cast<DataRow>().Select(row => new Context(Text(row, "academic_year"), Long(row, "id"),
            string.Join(" · ", new[] { "department", "programme", "batch", "regulation" }
                .Select(field => Text(row, field)).Where(value => value.Length > 0)))).ToArray();
    });

    internal static Task<DataTable> LoadAsync(string year, long curriculum) => LocalQuery.RunAsync(async db =>
    {
        var table = new DataTable();
        foreach (string heading in Headers) table.Columns.Add(heading);
        var args = new (string, object)[] { ("@year", year), ("@curriculum", curriculum) };
        bool progression = await LocalQuery.HasColumnAsync(db, "college_progression_policies", "minimum_credits").ConfigureAwait(false);
        bool completion = await LocalQuery.HasColumnAsync(db, "college_completion_policies", "final_term").ConfigureAwait(false);
        string policyFields = progression ? "p.minimum_credits,p.max_backlogs" : "NULL AS minimum_credits,0 AS max_backlogs";
        string policyJoin = progression ? "LEFT JOIN college_progression_policies p ON p.curriculum_id=e.curriculum_id" : "";
        string completionFields = completion ? "cp.final_term,cp.minimum_credits AS completion_credits" : "NULL AS final_term,NULL AS completion_credits";
        string completionJoin = completion ? "LEFT JOIN college_completion_policies cp ON cp.curriculum_id=e.curriculum_id" : "";
        var terms = await LocalQuery.ReadAsync(db, CohortScope + $"""
            SELECT e.id,e.curriculum_id,e.student_id,e.academic_year,e.semester,e.entry_type,
                   c.department,c.programme,c.batch,c.regulation,{policyFields},{completionFields}
            FROM cohort_terms e JOIN college_curricula c ON c.id=e.curriculum_id
            {policyJoin}
            {completionJoin}
            ORDER BY c.department,c.programme,c.batch,e.student_id,e.academic_year,e.semester
            """, args).ConfigureAwait(false);
        if (terms.Rows.Count == 0) return table;
        var registrations = (await LocalQuery.ReadAsync(db, CohortScope + """
            SELECT r.enrolment_id,r.subject_id FROM cohort_terms e JOIN college_registrations r ON r.enrolment_id=e.id
            JOIN college_subjects s ON s.id=r.subject_id
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>().ToLookup(row => Long(row, "enrolment_id"), row => Long(row, "subject_id"));
        var attempts = (await LocalQuery.ReadAsync(db, CohortScope + """
            SELECT a.enrolment_id,a.id AS attempt_id,o.subject_id,v.result_data
            FROM cohort_terms e JOIN college_exam_attempts a ON a.enrolment_id=e.id
            JOIN college_exam_offerings o ON o.id=a.offering_id
            JOIN college_exam_result_versions v ON v.attempt_id=a.id AND v.status='published'
            ORDER BY v.revision DESC,a.id DESC
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>()
            .GroupBy(row => Long(row, "attempt_id")).Select(group => group.First())
            .ToLookup(row => Long(row, "enrolment_id"));
        var core = (await LocalQuery.ReadAsync(db, CohortScope + """
            SELECT s.id,s.semester,s.curriculum_id FROM college_subjects s
            JOIN (SELECT DISTINCT curriculum_id FROM cohort_members) m ON m.curriculum_id=s.curriculum_id
            WHERE s.subject_category='core' AND s.elective_group=''
            """, args).ConfigureAwait(false)).Rows.Cast<DataRow>().ToLookup(row => Long(row, "curriculum_id"));
        var placements = new Dictionary<long, DataRow>();
        if (await LocalQuery.HasColumnAsync(db, "college_cohort_placements", "eligible").ConfigureAwait(false))
            placements = (await LocalQuery.ReadAsync(db, """
                SELECT curriculum_id,eligible,placed,evidence FROM college_cohort_placements WHERE academic_year=@year
                """, ("@year", year)).ConfigureAwait(false)).Rows.Cast<DataRow>().ToDictionary(row => Long(row, "curriculum_id"));
        var serializer = new JavaScriptSerializer();
        foreach (var group in terms.Rows.Cast<DataRow>().GroupBy(row => Long(row, "curriculum_id")))
        {
            var details = group.First();
            var students = group.GroupBy(row => Text(row, "student_id"), StringComparer.Ordinal).ToArray();
            int enrolled = 0, eligible = 0, published = 0, passed = 0, pending = 0, backlogs = 0, completed = 0;
            bool hasCompletion = !details.IsNull("final_term");
            foreach (var student in students)
            {
                var allTerms = student.Select(row =>
                {
                    long id = Long(row, "id");
                    var results = Best(attempts[id].Select(attempt => ParseOutcome(attempt, serializer)));
                    return new Term(Text(row, "academic_year"), (int)Long(row, "semester"), Text(row, "entry_type"),
                        row.IsNull("minimum_credits") ? null : LocalQuery.Amount(row, "minimum_credits"),
                        (int)Long(row, "max_backlogs"), registrations[id].ToArray(), results);
                }).ToArray();
                var current = allTerms.Where(term => term.Year == year).ToArray();
                enrolled += current.Length;
                eligible += current.Count(term => term.Eligible);
                pending += current.Sum(term => term.Pending);
                var outcomes = current.SelectMany(term => term.Published).ToArray();
                published += outcomes.Length;
                passed += outcomes.Count(outcome => outcome.Passed);
                backlogs += outcomes.Count(outcome => !outcome.Passed);
                if (hasCompletion)
                {
                    int final = (int)Long(details, "final_term");
                    if (current.Any(term => term.Semester == final) &&
                        IsCompleted(allTerms, final, LocalQuery.Amount(details, "completion_credits"), core[group.Key]))
                        completed++;
                }
            }
            placements.TryGetValue(group.Key, out var placement);
            table.Rows.Add(Text(details, "department"), Text(details, "programme"), Text(details, "batch"), Text(details, "regulation"),
                students.Length, enrolled, eligible, published, passed,
                published == 0 ? "" : Math.Round(passed * 100m / published, 2).ToString("0.##", CultureInfo.InvariantCulture),
                pending, backlogs, hasCompletion ? completed.ToString(CultureInfo.InvariantCulture) : "Policy missing",
                placement == null ? "" : Text(placement, "eligible"), placement == null ? "" : Text(placement, "placed"),
                placement == null ? "" : Text(placement, "evidence"));
        }
        return table;
    });

    private static bool IsCompleted(Term[] terms, int final, decimal credits, IEnumerable<DataRow> core)
    {
        var bySemester = terms.GroupBy(term => term.Semester).ToDictionary(group => group.Key, group => group.Last());
        var first = terms.OrderBy(term => term.Semester).First();
        int start = first.EntryType == "lateral" ? first.Semester : 1;
        if (start > final || !Enumerable.Range(start, final - start + 1).All(bySemester.ContainsKey)) return false;
        var required = Enumerable.Range(start, final - start + 1).Select(semester => bySemester[semester]).ToArray();
        if (required.Any(term => term.Registered.Length == 0 || term.Pending > 0 || term.Backlogs > 0)) return false;
        var results = required.SelectMany(term => term.Published).ToArray();
        var passed = new HashSet<long>(results.Select(outcome => outcome.Subject));
        return !core.Any(row => Long(row, "semester") >= start && Long(row, "semester") <= final && !passed.Contains(Long(row, "id"))) &&
            Best(results).Sum(outcome => outcome.Credits) >= credits;
    }

    private static Outcome[] Best(IEnumerable<Outcome> attempts) => attempts.GroupBy(result => result.Subject)
        .Select(group => group.OrderByDescending(result => result.Passed).ThenBy(result => result.Absent)
            .ThenByDescending(result => result.Points).ThenByDescending(result => result.Percent).First()).ToArray();

    private static Outcome ParseOutcome(DataRow row, JavaScriptSerializer serializer)
    {
        try
        {
            var json = serializer.Deserialize<Dictionary<string, object>>(Text(row, "result_data"));
            return new Outcome(Long(row, "subject_id"), Convert.ToBoolean(json["passed"], CultureInfo.InvariantCulture),
                Convert.ToString(json.TryGetValue("result_status", out var status) ? status : null) == "absent",
                Convert.ToDecimal(json["points"], CultureInfo.InvariantCulture), Convert.ToDecimal(json["percent"], CultureInfo.InvariantCulture),
                Convert.ToDecimal(json["earned_credits"], CultureInfo.InvariantCulture));
        }
        catch (Exception error) when (error is ArgumentException or KeyNotFoundException or InvalidCastException or FormatException)
        {
            throw new FormatException("A published college result is invalid.", error);
        }
    }

    private static string Text(DataRow row, string field) => LocalQuery.Text(row, field);
    private static long Long(DataRow row, string field) => row.IsNull(field) ? 0 : Convert.ToInt64(row[field], CultureInfo.InvariantCulture);
}
