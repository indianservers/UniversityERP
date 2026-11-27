using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ImportFromExcel : RadForm
{
    private FeeService.Registration[] pending = [];
    private bool saving;
    public ImportFromExcel() => InitializeComponent();

    private void DownloadClick(object? sender, EventArgs e)
    {
        using var dialog = new SaveFileDialog { Filter = "CSV template|*.csv", FileName = "student_import_template.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            StudentWorkbookPreview.SaveTemplate(dialog.FileName);
            status.Text = "Template saved. Fill it in Excel and save it as an .xlsx workbook.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = error.Message;
        }
    }

    private async void PreviewClick(object? sender, EventArgs e)
    {
        using var dialog = new OpenFileDialog { Filter = "Excel workbook|*.xlsx", CheckFileExists = true };
        if (dialog.ShowDialog(this) == DialogResult.OK)
            await PreviewWorkbookAsync(dialog.FileName);
    }

    private async Task PreviewWorkbookAsync(string path)
    {
        preview.Enabled = false;
        import.Enabled = false;
        pending = [];
        results.DataSource = null;
        status.Text = "Reading Excel workbook…";
        try
        {
            var inspected = await StudentWorkbookPreview.PreviewAsync(path);
            if (IsDisposed) return;
            var rows = inspected.Rows;
            results.DataSource = rows;
            int errors = rows.Rows.Cast<System.Data.DataRow>().Count(row => (string)row["Status"] == "Error");
            status.Text = rows.Rows.Count == 0
                ? "No student rows found in the uploaded Excel file."
                : $"{rows.Rows.Count:N0} rows checked · {errors:N0} with errors";
            if (errors == 0) pending = inspected.Drafts;
            import.Enabled = pending.Length != 0;
        }
        catch (Exception error) when (error is ExcelDataReader.Exceptions.HeaderException or InvalidDataException or System.Xml.XmlException)
        {
            if (!IsDisposed) status.Text = "The uploaded file is not a valid .xlsx workbook.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is NotSupportedException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) preview.Enabled = true;
        }
    }

    private async void ImportClick(object? sender, EventArgs e)
    {
        if (saving || pending.Length == 0) return;
        var drafts = pending;
        saving = true;
        import.Enabled = preview.Enabled = false;
        status.Text = "Importing students…";
        try
        {
            int fees = await FeeService.RegisterStudentsAsync(DatabaseSettings.Load(), drafts);
            pending = [];
            status.Text = $"{drafts.Length:N0} students imported · {fees:N0} fee rows assigned";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            saving = false;
            preview.Enabled = true;
            import.Enabled = pending.Length != 0;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (saving) e.Cancel = true;
    }
}
