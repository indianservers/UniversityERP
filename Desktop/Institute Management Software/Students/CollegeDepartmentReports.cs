using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class CollegeDepartmentReports : RadForm
{
    private CollegeDepartmentReportsData.Context[] contexts = [];
    private DataTable? report;
    private string loadedYear = "";
    private bool busy;

    public CollegeDepartmentReports() => InitializeComponent();

    private async void LoadContext(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        await RunAsync(async () =>
        {
            contexts = await CollegeDepartmentReportsData.LoadContextsAsync();
            if (IsDisposed) return;
            academicYear.Items.Clear();
            var years = contexts.Select(context => context.Year).Distinct(StringComparer.Ordinal).ToArray();
            foreach (string year in years) academicYear.Items.Add(new RadListDataItem(year, year));
            academicYear.SelectedIndex = years.Length == 0 ? -1 : 0;
            BindCurricula();
            status.Text = years.Length == 0 ? "No college cohorts are configured in this database." : "";
        });
    }

    private void YearChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        BindCurricula();
        ClearReport();
    }

    private void BindCurricula()
    {
        curriculum.Items.Clear();
        curriculum.Items.Add(new RadListDataItem("All curricula", 0L));
        foreach (var context in contexts.Where(context => context.Year == Year))
            curriculum.Items.Add(new RadListDataItem(context.Label, context.Id));
        curriculum.SelectedIndex = 0;
    }

    private void CurriculumChanged(object? sender, EventArgs e)
    {
        if (!busy) ClearReport();
    }

    private void ClearReport()
    {
        report = null;
        cohortGrid.DataSource = null;
        exportButton.Enabled = false;
        status.Text = "";
    }

    private string Year => Convert.ToString(academicYear.SelectedItem?.Value) ?? "";

    private async void LoadReportClick(object? sender, EventArgs e)
    {
        if (Year.Length == 0 || busy) return;
        string year = Year;
        long curriculumId = Convert.ToInt64(curriculum.SelectedItem?.Value, CultureInfo.InvariantCulture);
        ClearReport();
        await RunAsync(async () =>
        {
            var loaded = await CollegeDepartmentReportsData.LoadAsync(year, curriculumId);
            if (IsDisposed) return;
            report = loaded;
            loadedYear = year;
            cohortGrid.DataSource = report;
            status.Text = report.Rows.Count == 0 ? "No cohorts match the selected filters." : $"{report.Rows.Count:N0} cohort(s)";
        });
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        if (report == null || report.Rows.Count == 0) return;
        using var dialog = new SaveFileDialog
        {
            Filter = "CSV file (*.csv)|*.csv",
            FileName = $"College-Department-Report-{loadedYear}.csv"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var lines = new[] { string.Join(",", CollegeDepartmentReportsData.Headers.Select(Quote)) }
                .Concat(report.Rows.Cast<DataRow>().Select(row => string.Join(",", row.ItemArray.Select(Quote))));
            File.WriteAllText(dialog.FileName, string.Join("\r\n", lines), new UTF8Encoding(true));
            status.Text = "Department report exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { status.Text = error.Message; }
    }

    private static string Quote(object? value)
    {
        string raw = Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        if (raw.Length > 0 && "=+@-".Contains(raw[0])) raw = "'" + raw;
        return "\"" + raw.Replace("\"", "\"\"") + "\"";
    }

    private void OpenAcademics(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(typeof(CollegeAcademics));
    }

    private async Task RunAsync(Func<Task> action)
    {
        busy = true;
        academicYear.Enabled = curriculum.Enabled = loadReport.Enabled = exportButton.Enabled = false;
        status.Text = "Loading local college data...";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                bool available = academicYear.Items.Count > 0;
                academicYear.Enabled = curriculum.Enabled = loadReport.Enabled = available;
                exportButton.Enabled = report?.Rows.Count > 0;
            }
        }
    }
}
