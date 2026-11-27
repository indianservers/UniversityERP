using System.Data;
using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public partial class CollegeMasteringExams
{
    private async void AddExamClicked(object? sender, EventArgs e)
    {
        string selectedYear = Selected(year);
        if (loading || selectedYear.Length == 0) return;
        addExam.Enabled = year.Enabled = false;
        try
        {
            using var subjects = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT s.id, CONCAT(s.code,' · ',s.title,' · ',c.regulation) AS caption
                FROM college_subjects s JOIN college_curricula c ON c.id=s.curriculum_id ORDER BY s.code,c.regulation
                """));
            if (IsDisposed) return;
            using var dialog = new CollegeExamOfferingDialog(subjects, selectedYear);
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            long id = dialog.OfferingId;
            search.Clear();
            await LoadAsync(selectedYear);
            if (IsDisposed) return;
            var match = list.Rows.FirstOrDefault(row => row.Tag is DataRow item && LocalQuery.Amount(item, "id") == id);
            if (match != null) list.CurrentRow = match;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) addExam.Enabled = year.Enabled = true; }
    }
}

