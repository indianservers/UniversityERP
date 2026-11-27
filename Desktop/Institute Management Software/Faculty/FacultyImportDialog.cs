using Telerik.WinControls.UI;
using static Institute_Management_Software.FacultyImportData;

namespace Institute_Management_Software;

internal sealed partial class FacultyImportDialog : RadForm
{
    private Entry[] ready = Array.Empty<Entry>();
    private bool busy;
    internal int SavedCount { get; private set; }

    public FacultyImportDialog() => InitializeComponent();

    private void TemplateClick(object? sender, EventArgs e)
    {
        using var dialog = new SaveFileDialog { FileName = "faculty-import-template.csv", Filter = "CSV files (*.csv)|*.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try { File.WriteAllText(dialog.FileName, FacultyImportFile.Template); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            feedback.Text = error.Message;
        }
    }

    private async void ChooseClick(object? sender, EventArgs e)
    {
        using var dialog = new OpenFileDialog { Filter = "Faculty import (*.csv;*.xlsx;*.xls)|*.csv;*.xlsx;*.xls" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string path = dialog.FileName;
        ready = Array.Empty<Entry>();
        preview.Rows.Clear();
        SetBusy(true);
        feedback.Text = "Checking faculty records...";
        try
        {
            var entries = await Task.Run(() => FacultyImportFile.Read(path));
            if (entries.Length == 0)
            {
                feedback.Text = "Import file has no data rows.";
                return;
            }

            var rows = await PreviewAsync(entries);
            ready = rows.Where(row => row.Errors.Length == 0).Select(row => row.Entry).ToArray();
            foreach (var row in rows)
                preview.Rows.Add(row.Entry.Number, row.Entry.Id, row.Entry.Name, row.Entry.Value("department"),
                    row.Errors.Length == 0 ? "Ready" : "Fix",
                    row.Errors.Length == 0 ? "Ready to import" : string.Join(Environment.NewLine, row.Errors));
            feedback.Text = $"{ready.Length} ready, {rows.Length - ready.Length} need fixes.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException
            or ExcelDataReader.Exceptions.ExcelReaderException or Microsoft.VisualBasic.FileIO.MalformedLineException
            || LocalQuery.IsConnectionError(error))
        {
            feedback.Text = $"Could not preview the import. {error.Message}";
        }
        finally { SetBusy(false); }
    }

    private async void SaveClick(object? sender, EventArgs e)
    {
        if (ready.Length == 0 || busy) return;
        SetBusy(true);
        feedback.Text = "Saving faculty records...";
        try
        {
            SavedCount = await SaveAsync(ready);
        }
        catch (Exception error) when (error is InvalidOperationException || LocalQuery.IsConnectionError(error))
        {
            feedback.Text = $"Import failed. {error.Message}";
            return;
        }
        finally { SetBusy(false); }
        DialogResult = DialogResult.OK;
    }

    private void SetBusy(bool value)
    {
        busy = value;
        choose.Enabled = template.Enabled = cancel.Enabled = !value;
        save.Enabled = !value && ready.Length > 0;
    }

    private void ImportClosing(object? sender, FormClosingEventArgs e) => e.Cancel = busy;
}
