using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceImportPreview : RadForm
{
    internal sealed record PreviewRow(int Row, string Scope, string Period, string Existing, string Imported);
    public ClassAttendanceImportPreview() => InitializeComponent();

    internal ClassAttendanceImportPreview(ClassAttendanceImport.Result result, PreviewRow[] rows) : this()
    {
        summary.Text = $"{result.RowCount} file rows · {result.Entries.Length} scope entries · {result.Errors.Length} errors" +
            (result.Entries.Length > rows.Length ? " · Showing first 200 entries" : "");
        errors.Text = string.Join(Environment.NewLine, result.Errors);
        errors.Visible = result.Errors.Length > 0;
        entries.DataSource = rows;
        apply.Enabled = result.Errors.Length == 0 && rows.Length != 0;
    }

    internal bool PreserveHolidays => preserve.IsChecked;

    internal void ConfigureConflictReview(PreviewRow[] rows)
    {
        Text = "Compare With Latest Calendar";
        summary.Text = "Compare each draft entry with the latest MySQL value. Merging updates the draft only.";
        errors.Visible = false;
        preserve.Visible = false;
        entries.Columns["Row"].IsVisible = false;
        entries.Columns["Existing"].HeaderText = "Latest stored";
        entries.Columns["Imported"].HeaderText = "Your draft";
        entries.Columns["Existing"].WrapText = true;
        entries.Columns["Imported"].WrapText = true;
        entries.AutoSizeRows = true;
        entries.DataSource = rows;
        apply.Text = "Merge Draft With Latest";
        apply.AutoSize = true;
        apply.Enabled = rows.Length > 0;
    }
}
