using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public partial class CollegeMasteringExams : RadForm
{
    private DataTable? offerings;
    private bool loading, openingAssessment;
    private bool gradesMode;

    public CollegeMasteringExams() => InitializeComponent();

    protected CollegeMasteringExams(bool gradesMode) : this()
    {
        this.gradesMode = gradesMode;
        if (!gradesMode) return;
        Text = title.Text = "College Mastering Grades";
        papersTitle.Text = "Grade bands";
        assessmentRules.Text = "Edit grade bands";
        addExam.Visible = false;
    }

    private async void FormShown(object? sender, EventArgs e)
    {
        await LoadAsync("", initialize: true);
    }

    private async void YearChanged(object? sender, EventArgs e)
    {
        if (!loading) await LoadAsync(Selected(year));
    }

    private async Task LoadAsync(string selectedYear, bool initialize = false)
    {
        loading = true;
        year.Enabled = list.Enabled = false;
        assessmentRules.Enabled = openMarks.Enabled = false;
        try
        {
            if (initialize)
            {
                var calendar = await MasteringMarksData.LoadContextAsync();
                using var years = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db,
                    "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC"));
                if (IsDisposed) return;
                SetOptions(year, years.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "AcademicYears")),
                    "Select year", calendar.Year);
                selectedYear = Selected(year);
            }

            var next = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT o.id, o.name, s.code, s.title, c.regulation, s.credits, o.attempt_type,
                       COALESCE(o.exam_authority,'affiliated') AS exam_authority, o.assessment_rules,
                       o.academic_year, s.semester, s.curriculum_id
                FROM college_exam_offerings o
                JOIN college_subjects s ON s.id=o.subject_id
                JOIN college_curricula c ON c.id=s.curriculum_id
                WHERE o.academic_year=@year ORDER BY o.name,s.code,o.id
                """, ("year", selectedYear)));
            if (IsDisposed) { next.Dispose(); return; }
            offerings?.Dispose();
            offerings = next;
            SetOptions(regulation, next.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "regulation")),
                "All regulations");
            RenderList();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed)
            {
                offerings?.Dispose();
                offerings = null;
                RenderList();
                status.Text = error.Message;
            }
        }
        finally
        {
            loading = false;
            if (!IsDisposed) year.Enabled = list.Enabled = true;
        }
    }

    private void FilterChanged(object? sender, EventArgs e)
    {
        if (!loading) RenderList();
    }

    private void RenderList()
    {
        string term = search.Text.Trim();
        string rule = Selected(regulation);
        list.Rows.Clear();
        if (offerings != null)
        {
            foreach (DataRow row in offerings.Rows)
            {
                string name = LocalQuery.Text(row, "name");
                string code = LocalQuery.Text(row, "code");
                string rowRule = LocalQuery.Text(row, "regulation");
                if (rule.Length > 0 && rule != rowRule) continue;
                if (name.IndexOf(term, StringComparison.CurrentCultureIgnoreCase) < 0 &&
                    code.IndexOf(term, StringComparison.CurrentCultureIgnoreCase) < 0) continue;
                int index = list.Rows.Add(name, code, rowRule);
                list.Rows[index].Tag = row;
            }
        }
        list.ClearSelection();
        list.CurrentRow = null;
        status.Text = $"{list.Rows.Count:N0} exam offerings";
        SelectionChanged(this, EventArgs.Empty);
    }

    private void SelectionChanged(object? sender, EventArgs e)
    {
        openMarks.Enabled = !loading && list.CurrentRow?.Tag is DataRow;
        assessmentRules.Enabled = openMarks.Enabled && !openingAssessment;
        if (list.CurrentRow?.Tag is not DataRow row)
        {
            details.Text = "Select an exam from the list to review its papers and grades.";
            return;
        }
        details.Text = $"{LocalQuery.Text(row, "name")} · {LocalQuery.Text(row, "code")} · {LocalQuery.Text(row, "title")}\n" +
            $"Regulation {LocalQuery.Text(row, "regulation")} · {LocalQuery.Text(row, "credits")} credits\n" +
            $"{LocalQuery.Text(row, "attempt_type")} · {LocalQuery.Text(row, "exam_authority")}\n" +
            (LocalQuery.Text(row, "assessment_rules").Length == 0 ? "Assessment rules are unconfigured." : "Assessment rules are configured.");
    }

    private void OpenMarksClicked(object? sender, EventArgs e)
    {
        if (loading || MdiParent is not MainWindow owner || list.CurrentRow?.Tag is not DataRow row) return;
        owner.OpenCollegeMarksEntry(Convert.ToInt64(row["id"]), new CollegeMarksScope(
            LocalQuery.Text(row, "academic_year"), LocalQuery.Text(row, "name"), Convert.ToInt64(row["curriculum_id"]),
            LocalQuery.Text(row, "semester"), LocalQuery.Text(row, "attempt_type"), LocalQuery.Text(row, "exam_authority")));
    }

    private void ClearClicked(object? sender, EventArgs e) => search.Clear();
    private void FormClosedHandler(object? sender, FormClosedEventArgs e) => offerings?.Dispose();
}

internal sealed record CollegeMarksScope(string Year, string Name, long Curriculum, string Term, string AttemptType, string Authority);
