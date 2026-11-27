using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class CollegeStudentResults : RadForm
{
    private readonly string studentId = "";
    private readonly long selectedAttempt;
    private DataTable? history;

    public CollegeStudentResults() => InitializeComponent();

    internal CollegeStudentResults(string studentId, string name, long selectedAttempt) : this()
    {
        this.studentId = studentId;
        this.selectedAttempt = selectedAttempt;
        student.Text = $"{name} · {studentId}";
    }

    private async void LoadResults(object? sender, EventArgs e)
    {
        if (studentId.Length == 0) return;
        try
        {
            history = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT a.id AS attempt_id,e.id AS enrolment_id,s.id AS subject_id,e.academic_year,e.semester,s.code,s.title,o.name AS exam,
                       o.attempt_type,v.revision,v.status,v.source,v.result_data,v.published_at
                FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
                JOIN college_exam_offerings o ON o.id=a.offering_id
                JOIN college_subjects s ON s.id=o.subject_id
                LEFT JOIN college_exam_result_versions v ON v.attempt_id=a.id
                WHERE BINARY e.student_id=BINARY @student
                ORDER BY e.academic_year DESC,e.semester DESC,o.exam_date DESC,a.id DESC,v.revision DESC
                """, ("student", studentId)));
            foreach (var row in history.Rows.Cast<DataRow>().GroupBy(row => row["attempt_id"]).Select(group => group.First()))
            {
                long id = Convert.ToInt64(row["attempt_id"], CultureInfo.InvariantCulture);
                sitting.Items.Add(new RadListDataItem(
                    $"{row["academic_year"]} · {row["code"]} · {row["exam"]} · {row["attempt_type"]}") { Value = id });
            }
            sitting.SelectedItem = sitting.Items.FirstOrDefault(item => Equals(item.Value, selectedAttempt))
                ?? sitting.Items.FirstOrDefault();
            message.Text = sitting.Items.Count == 0 ? "No exam attempts found." : "";
            await LoadStatement();
            await LoadDocumentRegister();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            message.Text = error.Message;
        }
    }

    private void SittingChanged(object? sender, EventArgs e)
    {
        if (history == null || sitting.SelectedValue is not long id) return;
        var selected = history.Rows.Cast<DataRow>().Where(row => Convert.ToInt64(row["attempt_id"]) == id);
        var table = new DataTable();
        foreach (string column in new[] { "Revision", "Stage", "Source", "Published", "Mark %", "Grade", "Outcome", "Components" })
            table.Columns.Add(column);
        foreach (var row in selected.Where(row => !row.IsNull("revision")))
        {
            var result = ParseResult(row);
            object? Field(string key) => result != null && result.TryGetValue(key, out var value) ? value : null;
            string components = Field("marks") is Dictionary<string, object> marks
                ? string.Join(", ", marks.Select(mark => $"{mark.Key}: {mark.Value}")) : "";
            table.Rows.Add(row["revision"], row["status"], row["source"], row["published_at"],
                Field("percent"), Field("grade"), Field("result_status"), components);
        }
        revisions.DataSource = table;
        message.Text = table.Rows.Count == 0 ? "No result revisions for this sitting." : "";
        UpdateAttemptMemoAvailability();
    }

    private static Dictionary<string, object>? ParseResult(DataRow row)
    {
        try { return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "result_data")); }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }
}
