using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CollegeAssessmentData
{
    internal sealed record Component(string code, string label, string kind, decimal maximum, decimal minimum, decimal weight);
    internal sealed record Grade(decimal minimum_percent, string grade, decimal points);
    internal sealed record Rules(Component[] components, decimal overall_minimum, Grade[] grades);
    internal sealed record EditorState(Rules Rules, string? LockReason);

    internal static readonly string[] Kinds = ["internal", "external", "theory", "practical", "viva", "project", "assignment"];

    private static Rules Starter() => new(
        [new("INT", "Internal marks", "internal", 30, 12, 30), new("EXT", "External marks", "external", 70, 28, 70)],
        40, [new(80, "A", 10), new(60, "B", 8), new(40, "C", 6)]);

    internal static Task<EditorState> LoadAsync(long id) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "SELECT COALESCE(assessment_rules,'') FROM college_exam_offerings WHERE id=@id", ("id", id));
        string json = Convert.ToString(await command.ExecuteScalarAsync().ConfigureAwait(false))
            ?? throw new InvalidOperationException("Exam offering not found.");
        bool hasBatches = await LocalQuery.HasColumnAsync(db, "coe_marks_batches", "offering_id").ConfigureAwait(false);
        return new EditorState(json.Length == 0 ? Starter() : Parse(json), await LockReasonAsync(db, null, id, hasBatches).ConfigureAwait(false));
    });

    internal static Task<bool> SaveAsync(long id, Rules rules)
    {
        Validate(rules);
        return LocalQuery.RunAsync(db => SaveValidatedAsync(db, id, rules));
    }

    private static async Task<bool> SaveValidatedAsync(MySqlConnection db, long id, Rules rules)
    {
        bool hasBatches = await LocalQuery.HasColumnAsync(db, "coe_marks_batches", "offering_id").ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        using (var offering = Command(db, tx, id, "SELECT id FROM college_exam_offerings WHERE id=@id FOR UPDATE"))
        {
            if (await offering.ExecuteScalarAsync().ConfigureAwait(false) == null)
                throw new InvalidOperationException("Exam offering not found.");
        }
        string? locked = await LockReasonAsync(db, tx, id, hasBatches).ConfigureAwait(false);
        if (locked != null) throw new InvalidOperationException(locked);

        var serializer = new JavaScriptSerializer();
        string json = serializer.Serialize(new
        {
            components = rules.components.Select(c => new { c.code, c.label, c.kind, maximum = Format(c.maximum), minimum = Format(c.minimum), weight = Format(c.weight) }),
            overall_minimum = Format(rules.overall_minimum),
            grades = rules.grades.Select(g => new { minimum_percent = Format(g.minimum_percent), g.grade, points = Format(g.points) })
        });
        using var update = Command(db, tx, id, "UPDATE college_exam_offerings SET assessment_rules=@rules WHERE id=@id", ("rules", json));
        await update.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var audit = Command(db, tx, id, """
            INSERT INTO college_teaching_audit(event,target_id,actor,reason,details)
            VALUES ('assessment_rules',@id,'Desktop operator','Configured assessment',@rules)
            """, ("rules", json));
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return true;
    }

    private static async Task<string?> LockReasonAsync(MySqlConnection db, MySqlTransaction? tx, long id, bool hasBatches)
    {
        if (hasBatches)
        {
            using var batch = Command(db, tx, id, "SELECT 1 FROM coe_marks_batches WHERE offering_id=@id LIMIT 1");
            if (await batch.ExecuteScalarAsync().ConfigureAwait(false) != null)
                return "Manage assessment rules for this batch in the COE workspace.";
        }
        using var marks = Command(db, tx, id, """
            SELECT EXISTS(SELECT 1 FROM college_exam_attempts a JOIN college_exam_result_versions v ON v.attempt_id=a.id WHERE a.offering_id=@id)
                OR EXISTS(SELECT 1 FROM college_exam_attempts a JOIN college_exam_internal_marks m ON m.attempt_id=a.id WHERE a.offering_id=@id)
            """);
        return Convert.ToBoolean(await marks.ExecuteScalarAsync().ConfigureAwait(false))
            ? "Assessment rules are locked once marks have been entered." : null;
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction? tx, long id, string sql, params (string, object)[] args)
    {
        var command = LocalQuery.Command(db, sql, [("id", id), .. args]);
        command.Transaction = tx;
        return command;
    }

    internal static string Format(decimal value) => value.ToString(CultureInfo.InvariantCulture);

    internal static decimal Number(object? value, string field)
    {
        string text = value is string typed ? typed.Trim() : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        if (!Regex.IsMatch(text, @"^(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$") ||
            !decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out decimal number))
            throw new InvalidOperationException($"Enter a valid {field} with up to two decimal places.");
        return number;
    }

    internal static void Validate(Rules rules)
    {
        if (rules.components.Length is < 1 or > 20 || rules.grades.Length is < 1 or > 20)
            throw new InvalidOperationException("Enter between 1 and 20 components and grade bands.");
        foreach (var c in rules.components)
        {
            if (!Regex.IsMatch(c.code, @"^[A-Za-z0-9_-]{1,24}$") || c.label.Length is < 1 or > 80 || !Kinds.Contains(c.kind))
                throw new InvalidOperationException("Enter a component code, name and valid assessment type.");
            if (c.maximum is <= 0 or > 10000 || c.minimum < 0 || c.minimum > c.maximum || c.weight is <= 0 or > 100)
                throw new InvalidOperationException("Enter valid maximum, pass marks and weight for each component.");
        }
        if (rules.components.Select(c => c.code).Distinct(StringComparer.OrdinalIgnoreCase).Count() != rules.components.Length)
            throw new InvalidOperationException("Assessment component codes must be unique.");
        if (rules.components.Sum(c => c.weight) != 100)
            throw new InvalidOperationException("Assessment weights must add up to 100.");
        if (rules.overall_minimum is < 0 or > 100 || rules.grades.Any(g => g.grade.Length is < 1 or > 12 || g.minimum_percent is < 0 or > 100 || g.points is < 0 or > 100))
            throw new InvalidOperationException("Enter valid overall pass marks and grade bands.");
        if (rules.grades.Select(g => g.minimum_percent).Distinct().Count() != rules.grades.Length ||
            rules.grades.Min(g => g.minimum_percent) > rules.overall_minimum)
            throw new InvalidOperationException("Grade thresholds must be unique and cover the overall passing minimum.");
    }

    private static Rules Parse(string json)
    {
        var serializer = new JavaScriptSerializer();
        if (serializer.DeserializeObject(json) is not Dictionary<string, object> raw)
            throw new InvalidOperationException("The saved assessment is not a rules document.");
        static IEnumerable<Dictionary<string, object>> Rows(Dictionary<string, object> data, string key) =>
            (data[key] as object[] ?? []).Cast<Dictionary<string, object>>();
        static string Str(Dictionary<string, object> data, string key) => Convert.ToString(data[key], CultureInfo.InvariantCulture) ?? "";
        try
        {
            return new(Rows(raw, "components").Select(r => new Component(Str(r, "code"), Str(r, "label"), Str(r, "kind"),
                    Number(r["maximum"], "maximum"), Number(r["minimum"], "pass mark"), Number(r["weight"], "weight"))).ToArray(),
                Number(raw["overall_minimum"], "overall pass mark"),
                Rows(raw, "grades").Select(r => new Grade(Number(r["minimum_percent"], "grade minimum"), Str(r, "grade"), Number(r["points"], "grade points"))).ToArray());
        }
        catch (Exception error) when (error is KeyNotFoundException or InvalidCastException)
        {
            throw new InvalidOperationException("The saved assessment rules are incomplete.", error);
        }
    }
}
