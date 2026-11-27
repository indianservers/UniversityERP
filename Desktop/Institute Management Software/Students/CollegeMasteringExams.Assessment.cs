using System.Data;

namespace Institute_Management_Software;

public partial class CollegeMasteringExams
{
    private async void AssessmentRulesClicked(object? sender, EventArgs e)
    {
        if (loading || openingAssessment || list.CurrentRow?.Tag is not DataRow row) return;
        long id = Convert.ToInt64(row["id"]);
        openingAssessment = true;
        assessmentRules.Enabled = false;
        try
        {
            var loaded = await CollegeAssessmentData.LoadAsync(id);
            if (IsDisposed || loading || !ReferenceEquals(list.CurrentRow?.Tag, row)) return;
            using var dialog = new CollegeAssessmentRulesDialog();
            dialog.LoadRules(id, LocalQuery.Text(row, "name"), loaded, gradesMode);
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            await LoadAsync(FeeUi.Selected(year));
            if (IsDisposed) return;
            list.CurrentRow = list.Rows.FirstOrDefault(option => option.Tag is DataRow item && Convert.ToInt64(item["id"]) == id);
            status.Text = "Assessment configuration saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            openingAssessment = false;
            if (!IsDisposed) SelectionChanged(this, EventArgs.Empty);
        }
    }
}
