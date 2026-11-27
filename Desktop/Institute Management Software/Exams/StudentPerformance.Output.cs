using System.Globalization;
using System.Text;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private void ExportCsvClicked(object? sender, EventArgs e)
    {
        if (busy || subjects.Length == 0) return;
        using var picker = new SaveFileDialog
        {
            Title = "Export student performance CSV",
            FileName = "student-performance.csv",
            Filter = "CSV file (*.csv)|*.csv",
            AddExtension = true,
            DefaultExt = "csv"
        };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            string[] headers = ["Subject", .. subjectAssessments.Select(exam => exam.Exam), "Change (pp)"];
            var rows = subjects.Select(evidence => new[] { evidence.Name }
                .Concat(evidence.Papers.Select(paper => paper == null ? "" :
                    CsvNumber((decimal)paper.Mark! * 100 / paper.Paper.Maximum))).Append(CsvNumber(evidence.Change)));
            string payload = string.Join("\r\n", new IEnumerable<string>[] { headers }.Concat(rows)
                .Select(row => string.Join(",", row.Select(PerformanceCsvCell))));
            File.WriteAllText(picker.FileName, payload, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            MessageBox.Show(this, error.Message, "Export student performance CSV", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private static string CsvNumber(decimal? value) => value?.ToString("G29", CultureInfo.InvariantCulture) ?? "";

    private static string PerformanceCsvCell(string value)
    {
        if (value.Length != 0 && value[0] is '=' or '+' or '@' or '-') value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }
}
