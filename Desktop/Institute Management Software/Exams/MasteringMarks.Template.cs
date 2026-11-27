namespace Institute_Management_Software;

public sealed partial class MasteringMarks
{
    private static string ImportHeader(MasteringMarksData.Paper paper, MasteringMarksData.Paper[] papers) =>
        papers.GroupBy(item => item.Name.Trim(), StringComparer.OrdinalIgnoreCase).Any(group => group.Count() > 1)
            ? $"Paper {paper.Index}: {paper.Name}" : paper.Name;

    private void ExportMarksTemplate()
    {
        if (busy || sheet is not { } current)
        {
            feedback.Text = "Load a marksheet first.";
            return;
        }

        string name = $"Marks_Template_{current.Key.Course}_{current.Key.Exam}.xlsx";
        foreach (char character in Path.GetInvalidFileNameChars()) name = name.Replace(character, '_');
        using var dialog = new SaveFileDialog { Filter = "Excel Workbook (*.xlsx)|*.xlsx", FileName = name };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        WriteMarksTemplate(dialog.FileName, current);
    }

    private void WriteMarksTemplate(string fileName, MasteringMarksData.Sheet current)
    {
        (string Key, string Header)[] columns = [("id", "Student ID"), ("name", "Student Name"),
            .. current.Papers.Select(paper => ($"mark{paper.Index}", ImportHeader(paper, current.Papers)))];
        var roster = current.Rows.Select(student =>
        {
            var row = columns.ToDictionary(column => column.Key, _ => (object)"");
            row["id"] = student.StudentId;
            row["name"] = student.Name;
            return row;
        }).ToArray();
        (string Key, string Header)[] guidance = [("subject", "Subject"), ("maximum", "Maximum"),
            ("pass", "Pass"), ("instructions", "Instructions")];
        var instructions = current.Papers.Select(paper => new Dictionary<string, object>
        {
            ["subject"] = ImportHeader(paper, current.Papers),
            ["maximum"] = paper.Maximum,
            ["pass"] = paper.Pass,
            ["instructions"] = "Enter numeric marks, AB (absent), or EX (exempt). Blank cells clear existing marks on import."
        }).ToArray();
        try
        {
            FeeReportExport.Excel(fileName, new FeeReportExport.Worksheet("Marks", columns, roster),
                new FeeReportExport.Worksheet("Instructions", guidance, instructions));
            feedback.Text = "Excel template saved.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            feedback.Text = error.Message;
        }
    }

    private void ExportMarksErrors(Form owner, IReadOnlyList<string> issues)
    {
        using var dialog = new SaveFileDialog
        {
            Filter = "Excel Workbook (*.xlsx)|*.xlsx",
            FileName = "Marks_Import_Errors.xlsx"
        };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return;
        var rows = issues.Select((issue, index) => new Dictionary<string, object>
        {
            ["index"] = index + 1,
            ["issue"] = issue
        }).ToArray();
        try
        {
            FeeReportExport.Excel(dialog.FileName,
                new FeeReportExport.Worksheet("Marks", [("index", "Error"), ("issue", "Correction needed")], rows));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(owner, error.Message, "Marks import errors", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
