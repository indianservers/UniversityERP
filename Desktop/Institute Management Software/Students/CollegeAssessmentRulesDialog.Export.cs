using System.Data;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal sealed partial class CollegeAssessmentRulesDialog
{
    private async void ExportInternalMarksClicked(object? sender, EventArgs e)
    {
        if (offeringId <= 0 || sender is not Control button) return;
        button.Enabled = false;
        try
        {
            using var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT a.id AS attempt_id, e.student_id, e.university_number, s.code AS subject_code, m.marks
                FROM college_exam_internal_marks m JOIN college_exam_attempts a ON a.id=m.attempt_id
                JOIN college_enrolments e ON e.id=a.enrolment_id
                JOIN college_exam_offerings o ON o.id=a.offering_id JOIN college_subjects s ON s.id=o.subject_id
                WHERE a.offering_id=@id ORDER BY e.student_id
                """, ("id", offeringId)));
            if (IsDisposed) return;
            var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            var export = rows.Rows.Cast<DataRow>().Select(row => new
            {
                attempt_id = Convert.ToInt64(row["attempt_id"]),
                student_id = LocalQuery.Text(row, "student_id"),
                university_number = LocalQuery.Text(row, "university_number"),
                subject_code = LocalQuery.Text(row, "subject_code"),
                marks = serializer.Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "marks"))
            }).ToArray();
            using var dialog = new SaveFileDialog
            {
                Filter = "JSON files (*.json)|*.json",
                DefaultExt = "json",
                FileName = $"exam-{offeringId}-internal-marks.json"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            File.WriteAllText(dialog.FileName, serializer.Serialize(export));
            feedback.Text = $"Exported {export.Length:N0} internal marks records.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) ||
            error is IOException or UnauthorizedAccessException or ArgumentException)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally { if (!IsDisposed) button.Enabled = true; }
    }
}
