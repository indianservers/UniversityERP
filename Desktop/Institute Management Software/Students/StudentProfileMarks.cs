using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentProfileMarks
{
    internal sealed record Paper(string Name, decimal? Mark, decimal? Maximum, decimal? PassMark, string? State)
    {
        public object? DisplayMark => State ?? (object?)Mark;
    }
    internal sealed record Exam(string Name, Paper[] Papers, decimal Total, decimal Maximum);
    internal sealed record View(string Year, Exam[] Exams, bool Available = true,
        ClasswiseExamComparison.Exam[]? Comparisons = null);

    internal static async Task<View> ReadAsync(MySqlConnection db, string id, string course, string section, string? year = null)
    {
        try
        {
            year ??= await StudentProfileAttendance.ResolveProfileYearAsync(db, id, course, section).ConfigureAwait(false);
            if (year.Length == 0) return new View(year, []);
            var scope = new (string, object)[] { ("@id", id), ("@course", course), ("@section", section), ("@year", year) };
            bool hasState = await LocalQuery.HasColumnAsync(db, "marks_entry_state", "values_json").ConfigureAwait(false);
            string stateJoin = hasState ? "LEFT JOIN marks_entry_state state ON state.marks_id=m.ID" : "";
            string stateField = hasState ? "state.values_json" : "NULL";
            var marks = await LocalQuery.ReadAsync(db, $"""
                SELECT m.*, {stateField} AS StateJson FROM exams_marks m {stateJoin}
                WHERE m.Stud_ID=@id AND m.Course=@course AND m.Section=@section AND m.AcademicYear=@year
                ORDER BY m.Exam,m.ID
                """, scope).ConfigureAwait(false);
            if (marks.Rows.Count == 0) return new View(year, []);
            var absenceRows = await LocalQuery.HasColumnAsync(db, "exams_absents", "Stud_ID").ConfigureAwait(false)
                ? await LocalQuery.ReadAsync(db, """
                    SELECT * FROM exams_absents WHERE Stud_ID=@id AND Course=@course AND Section=@section AND AcademicYear=@year
                    ORDER BY ID
                    """, scope).ConfigureAwait(false)
                : new DataTable();
            var absences = absenceRows.Rows.Cast<DataRow>().ToLookup(row => Text(row, "Exam"));
            var serializer = new JavaScriptSerializer();
            var definitions = await LocalQuery.ReadAsync(db, """
                SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID
                """, ("@course", course), ("@year", year)).ConfigureAwait(false);
            var byExam = definitions.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Exam"));
            var exams = new List<Exam>();
            foreach (DataRow row in marks.Rows)
            {
                string name = LocalQuery.Text(row, "Exam");
                DataRow? definition = byExam[name].FirstOrDefault();
                var state = ClasswiseExamComparison.ReadMarkState(row, serializer);
                var absence = absences[name].LastOrDefault();
                var papers = new List<Paper>();
                for (int index = 1; index <= 12; index++)
                {
                    string entered = ClasswiseExamComparison.Mark(row, state, absence, index);
                    decimal? mark = decimal.TryParse(entered, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal parsed)
                        ? parsed : null;
                    string? markState = entered switch { "" => "--", "AB" => "AB", "EX" => "EX", _ => null };
                    decimal? maximum = Number(definition, $"MaxMark{index}") ?? Number(definition, $"Paper{index}_Max_Tot");
                    decimal? passMark = Number(definition, $"PassMark{index}") ?? Number(definition, $"Paper{index}_Pass_Tot");
                    string paper = Text(definition, $"Paper{index}");
                    bool named = paper.Length > 0 && paper != "0";
                    if (!named && maximum.GetValueOrDefault() == 0 && mark.GetValueOrDefault() == 0 && entered is not ("AB" or "EX")) continue;
                    papers.Add(new Paper(named ? paper : $"Paper {index}", mark, maximum, passMark, markState));
                }
                exams.Add(new Exam(name, papers.ToArray(), papers.Sum(paper => paper.Mark ?? 0), papers.Sum(paper => paper.Maximum ?? 0)));
            }
            ClasswiseExamComparison.Exam[]? comparisons = null;
            try
            {
                comparisons = await ClasswiseExamComparison.ReadAsync(db, id, course, section, year).ConfigureAwait(false);
            }
            catch (MySqlException error) when (error.Number is 1054 or 1146)
            {
                // Older school databases may have paper marks without the comparison tables.
            }
            return new View(year, exams.ToArray(), Comparisons: comparisons);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            return new View("", [], false);
        }
    }

    private static string Text(DataRow? row, string column) =>
        row != null && row.Table.Columns.Contains(column) ? LocalQuery.Text(row, column).Trim() : "";

    private static decimal? Number(DataRow? row, string column) =>
        decimal.TryParse(Text(row, column), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal value) ? value : null;
}
