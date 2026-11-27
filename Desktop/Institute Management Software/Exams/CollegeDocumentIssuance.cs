using System.Collections;
using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CollegeDocumentIssuance
{
    private static readonly string[] Profiles = ["affiliated_degree", "affiliated_engineering", "autonomous_degree", "autonomous_engineering"];
    internal sealed record CompletionPolicy(int FinalTerm, decimal MinimumCredits);

    internal static Task<CompletionPolicy?> LoadCompletionPolicyAsync(long curriculumId) => LocalQuery.RunAsync<CompletionPolicy?>(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "college_completion_policies", "curriculum_id").ConfigureAwait(false))
            return null;
        var table = await LocalQuery.ReadAsync(db, """
            SELECT final_term,minimum_credits FROM college_completion_policies WHERE curriculum_id=@curriculum
            """, ("curriculum", curriculumId)).ConfigureAwait(false);
        return table.Rows.Count == 0 ? null : Policy(table.Rows[0]);
    });

    internal static Task SaveCompletionPolicyAsync(long curriculumId, CompletionPolicy policy) => LocalQuery.RunAsync(async db =>
    {
        if (policy.FinalTerm < 1 || policy.FinalTerm > 20)
            throw new InvalidOperationException("Enter a final semester or year from 1 to 20.");
        if (policy.MinimumCredits <= 0 || policy.MinimumCredits > 9999 || decimal.Round(policy.MinimumCredits, 2) != policy.MinimumCredits)
            throw new InvalidOperationException("Enter minimum earned credits from 0.01 to 9999 with up to two decimal places.");
        await RequireCollegeAsync(db).ConfigureAwait(false);
        await EnsureCompletionTablesAsync(db).ConfigureAwait(false);
        using var transaction = db.BeginTransaction();
        var curriculum = await Read(db, transaction, "SELECT id FROM college_curricula WHERE id=@curriculum FOR UPDATE",
            ("curriculum", curriculumId)).ConfigureAwait(false);
        if (curriculum.Rows.Count == 0) throw new InvalidOperationException("Curriculum not found.");
        using var save = LocalQuery.Command(db, """
            INSERT INTO college_completion_policies(curriculum_id,final_term,minimum_credits)
            VALUES(@curriculum,@term,@credits)
            ON DUPLICATE KEY UPDATE final_term=@term,minimum_credits=@credits
            """, ("curriculum", curriculumId), ("term", policy.FinalTerm), ("credits", policy.MinimumCredits));
        save.Transaction = transaction;
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        var details = new JavaScriptSerializer().Serialize(new
        {
            final_term = policy.FinalTerm, minimum_credits = policy.MinimumCredits.ToString(CultureInfo.InvariantCulture)
        });
        using var audit = LocalQuery.Command(db, """
            INSERT INTO college_teaching_audit(event,target_id,actor,reason,details)
            VALUES('completion_policy',@curriculum,@actor,'Saved programme completion policy',@details)
            """, ("curriculum", curriculumId), ("actor", Actor(50)), ("details", details));
        audit.Transaction = transaction;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return true;
    });

    internal static Task<DataRow> IssueAsync(string studentId, long enrolmentId, bool showMarks, long? attemptId = null,
        bool consolidated = false) => IssueAsync(studentId, enrolmentId, showMarks,
            consolidated ? "consolidated" : attemptId.HasValue ? "attempt" : "regular", attemptId, null);

    internal static Task<DataRow> IssueProvisionalAsync(string studentId, long enrolmentId, string approval) =>
        IssueAsync(studentId, enrolmentId, false, "provisional", null, approval);

    private static Task<DataRow> IssueAsync(string studentId, long enrolmentId, bool showMarks, string kind,
        long? attemptId, string? approval) => LocalQuery.RunAsync(async db =>
    {
        await RequireCollegeAsync(db).ConfigureAwait(false);
        bool provisional = kind == "provisional";
        bool curriculumWide = provisional || kind == "consolidated";
        bool hasCompletionPolicies = provisional &&
            await LocalQuery.HasColumnAsync(db, "college_completion_policies", "curriculum_id").ConfigureAwait(false);
        if (!await LocalQuery.HasColumnAsync(db, "college_document_issues", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS college_document_issues (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT, student_id VARCHAR(45) NOT NULL,
                    kind VARCHAR(20) NOT NULL, fingerprint CHAR(64) NOT NULL UNIQUE, snapshot JSON NOT NULL,
                    issued_by VARCHAR(120) NOT NULL, issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX (student_id,id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        using var transaction = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var profileTable = await Read(db, transaction, "SELECT institution_profile,school_name FROM school_profile WHERE id=1").ConfigureAwait(false);
        if (profileTable.Rows.Count == 0) throw new InvalidOperationException("Select a college profile in Institute Setup.");
        var profileRow = profileTable.Rows[0];
        RequireCollege(LocalQuery.Text(profileRow, "institution_profile"));
        string schoolName = LocalQuery.Text(profileRow, "school_name");
        var identity = await Read(db, transaction, """
            SELECT Stud_ID,Stud_Name FROM studfulldetails WHERE BINARY Stud_ID=BINARY @student
            """, ("student", studentId)).ConfigureAwait(false);
        if (identity.Rows.Count == 0) throw new InvalidOperationException("Student not found.");
        var term = await Read(db, transaction, """
            SELECT e.id,e.curriculum_id,e.academic_year,e.semester,c.term_type,c.programme,c.batch,c.regulation,e.university_number
            FROM college_enrolments e JOIN college_curricula c ON c.id=e.curriculum_id
            WHERE e.id=@enrolment AND BINARY e.student_id=BINARY @student
            """, ("enrolment", enrolmentId), ("student", studentId)).ConfigureAwait(false);
        if (term.Rows.Count == 0) throw new InvalidOperationException("Select the student's term for this document.");

        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        Dictionary<string, object?> statement;
        Dictionary<string, object?>? completion = null;
        if (curriculumWide)
        {
            var curriculumTerms = await Read(db, transaction, """
                SELECT e.id,e.curriculum_id,e.entry_type,e.university_number,e.academic_year,e.semester,
                    c.term_type,c.department,c.programme,c.batch,c.regulation,
                    CAST(p.minimum_credits AS CHAR) AS minimum_credits,p.max_backlogs
                FROM college_enrolments e JOIN college_curricula c ON c.id=e.curriculum_id
                LEFT JOIN college_progression_policies p ON p.curriculum_id=e.curriculum_id
                WHERE BINARY e.student_id=BINARY @student AND e.curriculum_id=@curriculum
                ORDER BY e.academic_year,e.semester
                """, ("student", studentId), ("curriculum", term.Rows[0]["curriculum_id"])).ConfigureAwait(false);
            var terms = new List<Dictionary<string, object?>>();
            var allResults = new List<RankedResult>();
            bool hasRegisteredResults = false;
            foreach (DataRow enrolment in curriculumTerms.Rows)
            {
                long id = Convert.ToInt64(enrolment["id"]);
                var attempts = (await Published(id).ConfigureAwait(false)).Select(row => RankedResult.From(Result(row))).ToArray();
                var best = Best(attempts);
                var enrolledSubjects = await Courses(id).ConfigureAwait(false);
                var subjects = new List<Dictionary<string, object?>>();
                int pending = 0;
                int backlogs = 0;
                foreach (DataRow course in enrolledSubjects.Rows)
                {
                    var subject = Values(course);
                    long subjectId = Convert.ToInt64(course["id"]);
                    best.TryGetValue(subjectId, out var result);
                    if (result == null) pending++;
                    else if (!result.Passed) backlogs++;
                    subject["standing"] = result == null ? "pending" : result.Passed ? "passed" : result.Absent ? "absent" : "backlog";
                    subject["result"] = result?.Snapshot;
                    subject["attempts"] = attempts.Where(attempt => attempt.SubjectId == subjectId)
                        .Select(attempt => attempt.Snapshot).ToArray();
                    subjects.Add(subject);
                }
                hasRegisteredResults |= pending < subjects.Count;
                allResults.AddRange(best.Values);
                var totals = CreditTotals(best.Values);
                var entry = Values(enrolment);
                entry["subjects"] = subjects;
                entry["backlogs"] = backlogs;
                entry["progression"] = subjects.Count == 0 || pending != 0 || enrolment.IsNull("minimum_credits") ? "pending" :
                    totals.Earned >= Convert.ToDecimal(enrolment["minimum_credits"], CultureInfo.InvariantCulture) &&
                    backlogs <= Convert.ToInt32(enrolment["max_backlogs"]) ? "eligible" : "not_eligible";
                foreach (var total in totals.Snapshot()) entry.Add(total.Key, total.Value);
                terms.Add(entry);
            }
            if (!hasRegisteredResults)
                throw new InvalidOperationException("Publish results before issuing a document.");
            if (provisional)
            {
                approval = approval?.Trim();
                if (string.IsNullOrEmpty(approval))
                    throw new InvalidOperationException("Record the completion approval or reference before issuing.");
                if (approval.Length > 255)
                    throw new InvalidOperationException("Use 255 characters or fewer for the completion approval or reference.");
                if (!hasCompletionPolicies)
                    throw new InvalidOperationException("Configure the programme completion requirements first.");
                completion = await ApprovedCompletionAsync(db, transaction, term.Rows[0]["curriculum_id"], terms).ConfigureAwait(false);
            }
            statement = new Dictionary<string, object?>
            {
                ["student"] = Values(identity.Rows[0]), ["terms"] = terms,
                ["cumulative"] = CreditTotals(Best(allResults).Values).Snapshot()
            };
        }
        else
        {
            var publishedAttempts = await Published(enrolmentId).ConfigureAwait(false);
            var courses = await Courses(enrolmentId).ConfigureAwait(false);
            var subjects = new List<Dictionary<string, object?>>();
            bool anyResult = false;
            string? publishedThrough = null;
            if (attemptId.HasValue)
            {
                var registered = courses.Rows.Cast<DataRow>().Select(row => Convert.ToInt64(row["id"])).ToHashSet();
                var clicked = publishedAttempts.FirstOrDefault(row => Convert.ToInt64(row["attempt_id"]) == attemptId.Value &&
                    registered.Contains(Convert.ToInt64(row["subject_id"])));
                if (clicked == null)
                    throw new InvalidOperationException("Publish the selected examination attempt before issuing its memorandum.");
                publishedThrough = DateText(clicked["published_at"], "yyyy-MM-dd HH:mm:ss");
                if (publishedThrough == null)
                    throw new InvalidOperationException("The published examination attempt is missing its publication date.");
            }
            foreach (DataRow course in courses.Rows)
            {
                var row = Values(course);
                var related = publishedAttempts.Where(item => Convert.ToInt64(item["subject_id"]) == Convert.ToInt64(course["id"]));
                if (attemptId.HasValue)
                {
                    row["attempts"] = related.Where(item => !item.IsNull("published_at") &&
                        string.CompareOrdinal(DateText(item["published_at"], "yyyy-MM-dd HH:mm:ss"), publishedThrough) <= 0)
                        .Select(Result).ToArray();
                    anyResult = true;
                }
                else
                {
                    var regular = related.FirstOrDefault(item => LocalQuery.Text(item, "attempt_type") == "regular");
                    var result = regular == null ? null : Result(regular);
                    row["result"] = result;
                    row["attempts"] = result == null ? Array.Empty<object>() : new object[] { result };
                    anyResult |= result != null;
                }
                subjects.Add(row);
            }
            if (!anyResult)
            {
                var published = await Read(db, transaction, """
                    SELECT 1 FROM college_enrolments e
                    JOIN college_registrations r ON r.enrolment_id=e.id
                    JOIN college_exam_attempts a ON a.enrolment_id=e.id
                    JOIN college_exam_offerings o ON o.id=a.offering_id AND o.subject_id=r.subject_id
                    JOIN college_exam_result_versions v ON v.attempt_id=a.id AND v.status='published'
                    WHERE e.curriculum_id=@curriculum AND BINARY e.student_id=BINARY @student LIMIT 1
                    """, ("curriculum", term.Rows[0]["curriculum_id"]), ("student", studentId)).ConfigureAwait(false);
                if (published.Rows.Count == 0)
                    throw new InvalidOperationException("Publish results before issuing a document.");
                throw new InvalidOperationException("Publish regular results for this term before issuing its memorandum.");
            }

            var selected = Values(term.Rows[0]);
            selected.Remove("curriculum_id");
            selected["subjects"] = subjects;
            statement = new Dictionary<string, object?> { ["student"] = Values(identity.Rows[0]), ["terms"] = new[] { selected } };
        }
        var snapshot = new Dictionary<string, object?>
        {
            ["statement"] = statement, ["kind"] = kind, ["institution"] = schoolName.Length > 0 ? schoolName : "Institution",
            ["enrolment_id"] = curriculumWide ? (long?)null : enrolmentId, ["attemptId"] = attemptId,
            ["showMarks"] = showMarks, ["completion"] = completion
        };
        // Use the web JSON conventions so the same snapshot reuses its ID across both clients.
        var canonical = new StringBuilder();
        WriteJson(canonical, snapshot);
        string json = canonical.ToString();
        using var sha = SHA256.Create();
        string fingerprint = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(json))).Replace("-", "").ToLowerInvariant();
        // The first approval is retained on the issue. An alternate reference alone does not create a new certificate.
        if (provisional)
        {
            snapshot["approval_reason"] = approval;
            canonical.Clear();
            WriteJson(canonical, snapshot);
            json = canonical.ToString();
        }
        using var insert = LocalQuery.Command(db, """
            INSERT INTO college_document_issues(student_id,kind,fingerprint,snapshot,issued_by)
            VALUES(@student,@kind,@fingerprint,@snapshot,@actor) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)
            """, ("student", identity.Rows[0]["Stud_ID"]), ("kind", kind), ("fingerprint", fingerprint), ("snapshot", json), ("actor", Actor(120)));
        insert.Transaction = transaction;
        await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        var stored = await Read(db, transaction, """
            SELECT id,kind,issued_at,issued_by,snapshot FROM college_document_issues WHERE fingerprint=@fingerprint FOR UPDATE
            """, ("fingerprint", fingerprint)).ConfigureAwait(false);
        if (stored.Rows.Count == 0) throw new InvalidOperationException("Issued document could not be reopened.");
        transaction.Commit();
        return stored.Rows[0];

        async Task<DataRow[]> Published(long termId)
        {
            var attempts = await Read(db, transaction, """
            SELECT v.attempt_id,v.revision,v.result_data,o.subject_id,o.attempt_type,v.source,v.source_reference,
                v.published_at,o.exam_date,o.name AS exam_name
            FROM college_exam_result_versions v JOIN college_exam_attempts a ON a.id=v.attempt_id
            JOIN college_exam_offerings o ON o.id=a.offering_id
            WHERE a.enrolment_id=@enrolment AND v.status='published'
            ORDER BY v.revision DESC,a.id DESC
            """, ("enrolment", termId)).ConfigureAwait(false);
            return attempts.Rows.Cast<DataRow>().GroupBy(row => Convert.ToInt64(row["attempt_id"]))
                .Select(group => group.First()).ToArray();
        }

        Task<DataTable> Courses(long termId) => Read(db, transaction, """
            SELECT s.id,s.code,s.title,CAST(s.credits AS CHAR) AS credits FROM college_registrations r
            JOIN college_subjects s ON s.id=r.subject_id WHERE r.enrolment_id=@enrolment ORDER BY s.code
            """, ("enrolment", termId));

        Dictionary<string, object?> Result(DataRow attempt)
        {
            var result = Values(attempt);
            result["result_data"] = serializer.DeserializeObject(LocalQuery.Text(attempt, "result_data"));
            result["published_at"] = DateText(attempt["published_at"], "yyyy-MM-dd HH:mm:ss");
            result["exam_date"] = DateText(attempt["exam_date"], "yyyy-MM-dd");
            return result;
        }
    });

    private static async Task<Dictionary<string, object?>> ApprovedCompletionAsync(MySqlConnection db,
        MySqlTransaction transaction, object curriculumId, List<Dictionary<string, object?>> terms)
    {
        var policyTable = await Read(db, transaction, """
            SELECT final_term,minimum_credits FROM college_completion_policies WHERE curriculum_id=@curriculum
            """, ("curriculum", curriculumId)).ConfigureAwait(false);
        if (policyTable.Rows.Count == 0)
            throw new InvalidOperationException("Configure the programme completion requirements first.");
        var policy = Policy(policyTable.Rows[0]);
        int TermNumber(Dictionary<string, object?> term) => Convert.ToInt32(term["semester"]);
        var first = terms.OrderBy(TermNumber).First();
        int start = Equals(first["entry_type"], "lateral") ? TermNumber(first) : 1;
        var termByNumber = terms.GroupBy(TermNumber).ToDictionary(group => group.Key, group => group.Last());
        if (start > policy.FinalTerm)
            throw new InvalidOperationException("The student's required terms are incomplete.");
        var requiredNumbers = Enumerable.Range(start, policy.FinalTerm - start + 1).ToArray();
        if (requiredNumbers.Any(number => !termByNumber.ContainsKey(number)))
            throw new InvalidOperationException("The student's required terms are incomplete.");
        var required = requiredNumbers.Select(number => termByNumber[number]).ToArray();
        var coursesByTerm = required.Select(term => (List<Dictionary<string, object?>>)term["subjects"]!).ToArray();
        if (coursesByTerm.Any(courses => courses.Count == 0 || courses.Any(course => !Equals(course["standing"], "passed"))))
            throw new InvalidOperationException("Publish passing results for every registered course in the required terms.");
        var coursesPassed = coursesByTerm.SelectMany(courses => courses).ToArray();
        var passedIds = coursesPassed.Select(course => Convert.ToInt64(course["id"])).ToHashSet();
        var coreCourses = await Read(db, transaction, """
            SELECT id FROM college_subjects
            WHERE curriculum_id=@curriculum AND subject_category='core' AND elective_group=''
                AND semester BETWEEN @start AND @final
            """, ("curriculum", curriculumId), ("start", start), ("final", policy.FinalTerm)).ConfigureAwait(false);
        if (coreCourses.Rows.Cast<DataRow>().Any(course => !passedIds.Contains(Convert.ToInt64(course["id"]))))
            throw new InvalidOperationException("The student is missing a required core course in this curriculum.");
        var results = coursesPassed.Select(course => (Dictionary<string, object?>)course["result"]!).ToArray();
        var totals = CreditTotals(Best(results.Select(RankedResult.From)).Values);
        if (totals.Earned < policy.MinimumCredits)
            throw new InvalidOperationException("The student has not earned the required programme credits.");
        var completion = totals.Snapshot();
        completion["final_term"] = policy.FinalTerm;
        completion["completed_on"] = results.Select(result => (string?)result["published_at"] ?? "None")
            .Select(date => date.Substring(0, Math.Min(10, date.Length))).OrderBy(date => date, StringComparer.Ordinal).Last();
        completion["programme"] = required.Last()["programme"];
        completion["term_type"] = required.Last()["term_type"];
        return completion;
    }

    private static CompletionPolicy Policy(DataRow row) => new(Convert.ToInt32(row["final_term"]),
        Convert.ToDecimal(row["minimum_credits"], CultureInfo.InvariantCulture));

    private static string Actor(int limit) => Environment.UserName.Length <= limit
        ? Environment.UserName : Environment.UserName.Substring(0, limit);

    private static async Task EnsureCompletionTablesAsync(MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "college_completion_policies", "curriculum_id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS college_completion_policies (
                    curriculum_id BIGINT PRIMARY KEY, final_term SMALLINT NOT NULL, minimum_credits DECIMAL(7,2) NOT NULL,
                    FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        if (!await LocalQuery.HasColumnAsync(db, "college_teaching_audit", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS college_teaching_audit (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT, event VARCHAR(24) NOT NULL, target_id BIGINT NOT NULL,
                    actor VARCHAR(50) NOT NULL, reason VARCHAR(255) NOT NULL, details JSON NOT NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    private static async Task RequireCollegeAsync(MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "school_profile", "institution_profile").ConfigureAwait(false))
            throw new InvalidOperationException("Select a college profile in Institute Setup.");
        using var profile = LocalQuery.Command(db, "SELECT institution_profile FROM school_profile WHERE id=1");
        RequireCollege(Convert.ToString(await profile.ExecuteScalarAsync().ConfigureAwait(false)) ?? "");
    }

    private sealed record RankedResult(Dictionary<string, object?> Snapshot, long SubjectId, bool Passed, bool Absent,
        decimal Points, decimal Percent, decimal Credits, decimal Earned)
    {
        internal static RankedResult From(Dictionary<string, object?> snapshot)
        {
            var result = (Dictionary<string, object>)snapshot["result_data"]!;
            decimal Number(string key) => Convert.ToDecimal(result[key], CultureInfo.InvariantCulture);
            return new RankedResult(snapshot, Convert.ToInt64(snapshot["subject_id"]), Convert.ToBoolean(result["passed"]),
                result.TryGetValue("result_status", out var status) && Equals(status, "absent"),
                Number("points"), Number("percent"), Number("subject_credits"), Number("earned_credits"));
        }
    }

    private sealed record Totals(decimal Earned, decimal Credits, decimal Points)
    {
        internal Dictionary<string, object?> Snapshot() => new()
        {
            ["earned_credits"] = Earned.ToString(CultureInfo.InvariantCulture),
            ["graded_credits"] = Credits.ToString(CultureInfo.InvariantCulture),
            ["gpa"] = Credits == 0 ? null : Math.Round(Points / Credits, 2, MidpointRounding.AwayFromZero)
                .ToString("0.00", CultureInfo.InvariantCulture)
        };
    }

    private static Dictionary<long, RankedResult> Best(IEnumerable<RankedResult> results) =>
        results.GroupBy(result => result.SubjectId).ToDictionary(group => group.Key, group => group
            .OrderByDescending(result => result.Passed).ThenByDescending(result => !result.Absent)
            .ThenByDescending(result => result.Points).ThenByDescending(result => result.Percent).First());

    private static Totals CreditTotals(IEnumerable<RankedResult> results) =>
        results.Aggregate(new Totals(0, 0, 0), (totals, result) =>
            new Totals(totals.Earned + result.Earned, totals.Credits + result.Credits,
                totals.Points + result.Credits * result.Points));

    private static void RequireCollege(string profile)
    {
        if (!Profiles.Contains(profile, StringComparer.Ordinal))
            throw new InvalidOperationException("Select a college profile in Institute Setup.");
    }

    private static async Task<DataTable> Read(MySqlConnection db, MySqlTransaction transaction, string sql,
        params (string Name, object Value)[] args)
    {
        using var query = LocalQuery.Command(db, sql, args);
        query.Transaction = transaction;
        using var reader = await query.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        return table;
    }

    private static Dictionary<string, object?> Values(DataRow row) => row.Table.Columns.Cast<DataColumn>()
        .ToDictionary(column => column.ColumnName, column => row.IsNull(column) ? null : row[column]);

    private static string? DateText(object value, string format) => value switch
    {
        DBNull => null,
        DateTime date => date.ToString(format + (format.Length > 10 && date.Ticks % TimeSpan.TicksPerSecond != 0 ? ".ffffff" : ""), CultureInfo.InvariantCulture),
        _ => Convert.ToString(value, CultureInfo.InvariantCulture)
    };

    private static void WriteJson(StringBuilder buffer, object? value)
    {
        switch (value)
        {
            case null: buffer.Append("null"); break;
            case string text: Quote(buffer, text); break;
            case bool flag: buffer.Append(flag ? "true" : "false"); break;
            case IDictionary dictionary:
                buffer.Append('{');
                bool first = true;
                foreach (string key in dictionary.Keys.Cast<string>().OrderBy(key => key, StringComparer.Ordinal))
                {
                    if (!first) buffer.Append(", ");
                    Quote(buffer, key);
                    buffer.Append(": ");
                    WriteJson(buffer, dictionary[key]);
                    first = false;
                }
                buffer.Append('}');
                break;
            case IEnumerable sequence:
                buffer.Append('[');
                bool leading = true;
                foreach (object? item in sequence)
                {
                    if (!leading) buffer.Append(", ");
                    WriteJson(buffer, item);
                    leading = false;
                }
                buffer.Append(']');
                break;
            case decimal number: buffer.Append(FloatText((double)number)); break;
            case double number: buffer.Append(FloatText(number)); break;
            default: buffer.Append(Convert.ToString(value, CultureInfo.InvariantCulture)); break;
        }
    }

    private static string FloatText(double value)
    {
        string text = value.ToString("R", CultureInfo.InvariantCulture).ToLowerInvariant();
        if (text.Contains("e") || text.Contains(".")) return text;
        if (value == 0 && BitConverter.DoubleToInt64Bits(value) < 0) return "-0.0";
        return text + ".0";
    }

    private static void Quote(StringBuilder buffer, string value)
    {
        buffer.Append('"');
        foreach (char character in value)
            buffer.Append(character switch
            {
                '"' => "\\\"", '\\' => "\\\\", '\b' => "\\b", '\f' => "\\f",
                '\n' => "\\n", '\r' => "\\r", '\t' => "\\t",
                _ when character < ' ' => "\\u" + ((int)character).ToString("x4", CultureInfo.InvariantCulture),
                _ => character.ToString()
            });
        buffer.Append('"');
    }
}
