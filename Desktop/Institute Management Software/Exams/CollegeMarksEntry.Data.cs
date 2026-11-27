using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

public sealed partial class CollegeMarksEntry
{
    private sealed record Sitting(string Name, string Department, string Regulation, string Batch, string Term,
        string AttemptType, string Authority, long Curriculum, string Year);
    private sealed record Component(string Code, string Label, decimal Maximum, decimal Minimum, decimal Weight);
    private sealed record Grade(decimal Minimum, string Name, decimal Points);
    private sealed record Rules(Component[] Components, decimal Overall, Grade[] Grades, Dictionary<string, object> Raw);
    private sealed record Paper(long Id, string Code, string Title, decimal Credits, string RulesText, Rules? Rules);
    private sealed record Attempt(long Id, long PaperId, string Student, string Name, string Section, long Version,
        int Revision, string Stage, string Source, string Reference, string Reason, string ResultText, string PublishedText, bool CoeOwned);
    private sealed record Workspace(Paper[] Papers, Attempt[] Attempts);
    private sealed record Draft(Attempt Original, Paper Paper, Dictionary<string, decimal> Marks, string Source, string Reference, string Reason);

    private static Task<Sitting[]> ReadSittings(string year) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT DISTINCT o.name,c.department,c.regulation,c.batch,s.semester,o.attempt_type,
                COALESCE(o.exam_authority,'affiliated') AS authority,s.curriculum_id
            FROM college_exam_offerings o
            JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_curricula c ON c.id=s.curriculum_id
            WHERE o.academic_year=@year ORDER BY c.department,c.regulation,c.batch,s.semester,o.name,o.attempt_type
            """, ("year", year)).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Sitting(Value(row, "name"), Value(row, "department"), Value(row, "regulation"),
            Value(row, "batch"), Value(row, "semester"), Value(row, "attempt_type"), Value(row, "authority"),
            Id(row, "curriculum_id"), year)).ToArray();
    });

    private static Task<Workspace> ReadWorkspace(Sitting sitting) => LocalQuery.RunAsync(async db =>
    {
        var args = ScopeArguments(sitting);
        bool coe = await LocalQuery.HasColumnAsync(db, "coe_marks_batches", "offering_id").ConfigureAwait(false);
        string owned = coe ? "EXISTS(SELECT 1 FROM coe_marks_batches b WHERE b.offering_id=o.id)" : "0";
        var papers = await LocalQuery.ReadAsync(db, $"""
            SELECT o.id,o.assessment_rules,s.code,s.title,s.credits FROM college_exam_offerings o
            JOIN college_subjects s ON s.id=o.subject_id WHERE {SittingFilter} ORDER BY s.code,o.id
            """, args).ConfigureAwait(false);
        var attempts = await LocalQuery.ReadAsync(db, $"""
            SELECT a.id,o.id AS paper,e.student_id,st.Stud_Name AS student_name,st.Section,
                v.id AS version_id,v.revision,v.status,v.source,v.source_reference,v.revision_reason,v.result_data,
                p.result_data AS published_data, {owned} AS coe_owned
            FROM college_exam_attempts a JOIN college_exam_offerings o ON o.id=a.offering_id
            JOIN college_subjects s ON s.id=o.subject_id JOIN college_enrolments e ON e.id=a.enrolment_id
            LEFT JOIN studfulldetails st ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
            LEFT JOIN college_exam_result_versions v ON v.id=(SELECT x.id FROM college_exam_result_versions x
                WHERE x.attempt_id=a.id ORDER BY x.revision DESC LIMIT 1)
            LEFT JOIN college_exam_result_versions p ON p.id=(SELECT x.id FROM college_exam_result_versions x
                WHERE x.attempt_id=a.id AND x.status='published' ORDER BY x.revision DESC LIMIT 1)
            WHERE {SittingFilter} ORDER BY st.Section,e.student_id,e.academic_year DESC,a.id DESC
            """, args).ConfigureAwait(false);
        return new Workspace(papers.Rows.Cast<DataRow>().Select(row =>
        {
            string raw = Value(row, "assessment_rules");
            return new Paper(Id(row, "id"), Value(row, "code"), Value(row, "title"), LocalQuery.Amount(row, "credits"), raw, ParseRules(raw));
        }).ToArray(), attempts.Rows.Cast<DataRow>().Select(ReadAttempt).ToArray());
    });

    private const string SittingFilter = """
        s.curriculum_id=@curriculum AND s.semester=@term AND o.academic_year=@year AND o.name=@name
        AND o.attempt_type=@type AND COALESCE(o.exam_authority,'affiliated')=@authority
        """;

    private static (string Name, object Value)[] ScopeArguments(Sitting sitting) =>
        [("curriculum", sitting.Curriculum), ("term", sitting.Term), ("year", sitting.Year), ("name", sitting.Name),
            ("type", sitting.AttemptType), ("authority", sitting.Authority)];

    private static Attempt ReadAttempt(DataRow row) => new(Id(row, "id"), Id(row, "paper"), Value(row, "student_id"),
        Value(row, "student_name"), Value(row, "Section"), Id(row, "version_id"), (int)Id(row, "revision"), Value(row, "status"),
        Value(row, "source"), Value(row, "source_reference"), Value(row, "revision_reason"), Value(row, "result_data"),
        Value(row, "published_data"), Id(row, "coe_owned") != 0);

    private static long Id(DataRow row, string name) => Convert.ToInt64(LocalQuery.Amount(row, name));
    private static string Value(DataRow row, string key) => LocalQuery.Text(row, key).Trim();

    private static Dictionary<string, object> Json(string text)
    {
        if (text.Length == 0) return new Dictionary<string, object>();
        try { return new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string, object> ?? new Dictionary<string, object>(); }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException) { return new Dictionary<string, object>(); }
    }

    private static string Part(Dictionary<string, object> values, string key) =>
        values.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static IEnumerable<Dictionary<string, object>> Items(Dictionary<string, object> values, string key) =>
        values.TryGetValue(key, out var value) && value is object[] items ? items.OfType<Dictionary<string, object>>() : [];

    private static decimal Num(Dictionary<string, object> values, string key, decimal fallback = -1) =>
        decimal.TryParse(Part(values, key), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal number) ? number : fallback;

    private static Rules? ParseRules(string raw)
    {
        var json = Json(raw);
        var components = Items(json, "components").Select(item => new Component(Part(item, "code"), Part(item, "label"),
            Num(item, "maximum"), Num(item, "minimum"), Num(item, "weight"))).ToArray();
        var grades = Items(json, "grades").Select(item => new Grade(Num(item, "minimum_percent"), Part(item, "grade"), Num(item, "points")))
            .OrderByDescending(item => item.Minimum).ToArray();
        decimal overall = Num(json, "overall_minimum");
        if (components.Length is < 1 or > 20 || grades.Length is < 1 or > 20 || overall is < 0 or > 100 ||
            components.Any(item => item.Code.Length == 0 || item.Maximum <= 0 || item.Minimum < 0 || item.Minimum > item.Maximum || item.Weight <= 0) ||
            components.Select(item => item.Code).Distinct(StringComparer.OrdinalIgnoreCase).Count() != components.Length ||
            components.Sum(item => item.Weight) != 100 || grades.Any(item => item.Minimum is < 0 or > 100 || item.Name.Length == 0 || item.Points is < 0 or > 100)
            || grades.Select(item => item.Minimum).Distinct().Count() != grades.Length || grades[grades.Length - 1].Minimum > overall)
            return null;
        return new Rules(components, overall, grades, json);
    }

    private static bool Reserved(string reference) =>
        reference.StartsWith("COE:", StringComparison.OrdinalIgnoreCase) || reference.StartsWith("COE ", StringComparison.OrdinalIgnoreCase);

    private static string BlockReason(Sitting sitting, Paper paper, Attempt attempt)
    {
        if (sitting.Authority == "autonomous" || attempt.CoeOwned || Reserved(attempt.Reference)) return "Manage in the COE workspace";
        if (paper.Rules == null) return "Set up assessment rules";
        if (attempt.Stage is not ("" or "draft" or "published")) return "Return to draft in the web workspace before editing";
        if (Part(Json(attempt.ResultText), "result_status") == "absent") return "Absent result";
        return "";
    }

    private static string SerializeDraft(Draft draft)
    {
        var rules = draft.Paper.Rules ?? throw new InvalidOperationException("Assessment rules are missing.");
        if (draft.Marks.Count != rules.Components.Length) throw new InvalidOperationException("Enter all configured component marks.");
        foreach (var component in rules.Components)
            if (!draft.Marks.TryGetValue(component.Code, out decimal mark) || mark < 0 || mark > component.Maximum ||
                Math.Round(mark, 2) != mark)
                throw new InvalidOperationException($"{draft.Original.Student} · {draft.Paper.Code}: {component.Label} must be between 0 and {component.Maximum:0.##} with up to two decimals.");
        if (draft.Source is not ("college" or "university") || draft.Reference.Length > 120 || draft.Reason.Length > 255 ||
            draft.Source == "university" && draft.Reference.Length == 0 || Reserved(draft.Reference))
            throw new InvalidOperationException("Enter a valid non-COE university result reference.");
        if ((draft.Original.Stage == "published" || draft.Original.Revision > 1) && draft.Reason.Length == 0)
            throw new InvalidOperationException($"{draft.Original.Student} · {draft.Paper.Code}: Enter a revision reason.");

        decimal percent = rules.Components.Sum(item => draft.Marks[item.Code] * item.Weight / item.Maximum);
        bool passed = percent >= rules.Overall && rules.Components.All(item => draft.Marks[item.Code] >= item.Minimum);
        var grade = passed ? rules.Grades.FirstOrDefault(item => percent >= item.Minimum) : null;
        string Dec(decimal number) => number.ToString(CultureInfo.InvariantCulture);
        var result = new Dictionary<string, object>
        {
            ["marks"] = draft.Marks.ToDictionary(item => item.Key, item => Dec(item.Value)),
            ["percent"] = Dec(Math.Round(percent, 2, MidpointRounding.AwayFromZero)), ["passed"] = passed,
            ["grade"] = grade?.Name ?? "F", ["points"] = Dec(grade?.Points ?? 0),
            ["subject_credits"] = Dec(draft.Paper.Credits), ["earned_credits"] = Dec(passed ? draft.Paper.Credits : 0),
            ["rules"] = rules.Raw
        };
        var previous = Json(draft.Original.ResultText);
        if (draft.Source == "university" && previous.ContainsKey("calculated_assessment"))
        {
            string[] official = ["percent", "passed", "grade", "points"];
            if (!official.All(previous.ContainsKey))
                throw new InvalidOperationException("Review the existing official grade in the web workspace.");
            result["calculated_assessment"] = official.ToDictionary(key => key, key => result[key]);
            foreach (string key in official) result[key] = previous[key];
            result["earned_credits"] = Dec(bool.TryParse(Part(previous, "passed"), out bool officialPass) && officialPass ? draft.Paper.Credits : 0);
        }
        return new JavaScriptSerializer().Serialize(result);
    }

    private static Task<int> SaveDrafts(Sitting sitting, Draft[] drafts) => LocalQuery.RunAsync(async db =>
    {
        if (drafts.Length is < 1 or > 250 || drafts.Select(item => item.Original.Id).Distinct().Count() != drafts.Length)
            throw new InvalidOperationException("Save one to 250 distinct draft attempts at a time.");
        bool coe = await LocalQuery.HasColumnAsync(db, "coe_marks_batches", "offering_id").ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        foreach (var draft in drafts.OrderBy(item => item.Original.Id))
        {
            var original = draft.Original;
            string result = SerializeDraft(draft);
            using (var guard = LocalQuery.Command(db, $"""
                SELECT o.id,o.assessment_rules,s.credits FROM college_exam_attempts a
                JOIN college_exam_offerings o ON o.id=a.offering_id JOIN college_subjects s ON s.id=o.subject_id
                WHERE a.id=@id AND {SittingFilter} FOR UPDATE
                """, [.. ScopeArguments(sitting), ("id", original.Id)]))
            {
                guard.Transaction = tx;
                using var reader = await guard.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false) || Convert.ToInt64(reader["id"]) != draft.Paper.Id ||
                    Convert.ToString(reader["assessment_rules"])?.Trim() != draft.Paper.RulesText ||
                    Convert.ToDecimal(reader["credits"]) != draft.Paper.Credits)
                    throw new InvalidOperationException("The exam setup changed. Reload before saving.");
            }
            if (coe)
            {
                using var guard = LocalQuery.Command(db, "SELECT 1 FROM coe_marks_batches WHERE offering_id=@paper LIMIT 1 FOR UPDATE", ("paper", draft.Paper.Id));
                guard.Transaction = tx;
                if (await guard.ExecuteScalarAsync().ConfigureAwait(false) != null)
                    throw new InvalidOperationException("Manage this paper's results in the COE workspace.");
            }
            using (var latest = LocalQuery.Command(db, """
                SELECT id,revision,status,source,source_reference,revision_reason,result_data FROM college_exam_result_versions
                WHERE attempt_id=@id ORDER BY revision DESC LIMIT 1 FOR UPDATE
                """, ("id", original.Id)))
            {
                latest.Transaction = tx;
                using var reader = await latest.ExecuteReaderAsync().ConfigureAwait(false);
                bool found = await reader.ReadAsync().ConfigureAwait(false);
                if ((found ? Convert.ToInt64(reader["id"]) : 0) != original.Version ||
                    found && (Convert.ToInt32(reader["revision"]) != original.Revision || !Same("status", original.Stage) ||
                    !Same("source", original.Source) || !Same("source_reference", original.Reference) ||
                    !Same("revision_reason", original.Reason) || !Same("result_data", original.ResultText)))
                    throw new InvalidOperationException($"{original.Student} · {draft.Paper.Code}: Results changed. Reload before saving.");

                bool Same(string key, string value) => (Convert.ToString(reader[key]) ?? "").Trim() == value;
            }
            string actor = Environment.UserName.Length > 50 ? Environment.UserName.Substring(0, 50) : Environment.UserName;
            string sql = original.Stage == "draft" ? """
                UPDATE college_exam_result_versions SET source=@source,source_reference=@reference,result_data=@result,
                    entered_by=@actor,revision_reason=@reason WHERE id=@version AND status='draft'
                """ : """
                INSERT INTO college_exam_result_versions(attempt_id,revision,status,source,source_reference,result_data,entered_by,revision_reason)
                VALUES (@attempt,@revision,'draft',@source,@reference,@result,@actor,@reason)
                """;
            using var write = LocalQuery.Command(db, sql, ("source", draft.Source), ("reference", draft.Reference), ("result", result),
                ("actor", actor), ("reason", draft.Reason), ("version", original.Version), ("attempt", original.Id), ("revision", original.Revision + 1));
            write.Transaction = tx;
            await write.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        tx.Commit();
        return drafts.Length;
    });
}
