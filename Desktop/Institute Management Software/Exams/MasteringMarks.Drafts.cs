using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringMarksData;

namespace Institute_Management_Software;

public sealed partial class MasteringMarks
{
    private sealed class DraftCell
    {
        public string Student { get; set; } = "";
        public string Subject { get; set; } = "";
        public int? PaperIndex { get; set; }
        public string? Baseline { get; set; }
        public string? Local { get; set; }
    }

    private static string? DraftPath(SheetKey key)
    {
        var workspace = WorkspacePreferences.CurrentScope();
        if (workspace == null) return null;
        using var hash = SHA256.Create();
        string file = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(
            new JavaScriptSerializer().Serialize(key)))).Replace("-", "");
        return Path.Combine(Path.GetDirectoryName(workspace)!, "MarksDrafts",
            Path.GetFileNameWithoutExtension(workspace) + "-" + file + ".bin");
    }

    private void PersistDraft()
    {
        if (sheet == null) return;
        var path = DraftPath(sheet.Key);
        if (path == null) return;
        try
        {
            var cells = DraftCells().ToArray();
            if (cells.Length == 0) { File.Delete(path); return; }
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var payload = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(cells));
            string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllBytes(temporary, ProtectedData.Protect(payload, null, DataProtectionScope.CurrentUser));
                if (File.Exists(path)) File.Replace(temporary, path, null);
                else File.Move(temporary, path);
            }
            finally { File.Delete(temporary); }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or CryptographicException)
        {
            feedback.Text = "Could not save the device draft. " + error.Message;
        }
    }

    private IEnumerable<DraftCell> DraftCells()
    {
        if (sheet == null) yield break;
        foreach (var row in marks.Rows)
        {
            if (row.Tag is not Row student) continue;
            foreach (var paper in sheet.Papers)
            {
                string? baseline = student.Values[paper.Index - 1];
                bool malformed = invalid.ContainsKey((student.Id, paper.Index));
                string? local = malformed ? Convert.ToString(row.Cells[$"mark{paper.Index}"].Value) : Accepted(row, paper);
                if (local != baseline) yield return new DraftCell
                {
                    Student = student.StudentId, Subject = paper.Name, PaperIndex = paper.Index, Baseline = baseline, Local = local
                };
            }
        }
    }

    private void RecoverDraft()
    {
        if (!Editable || sheet == null) return;
        string? path = DraftPath(sheet.Key);
        if (path == null || !File.Exists(path)) { feedback.Text = "No device draft for this marksheet."; return; }
        try
        {
            var secure = File.ReadAllBytes(path);
            var plain = ProtectedData.Unprotect(secure, null, DataProtectionScope.CurrentUser);
            var cells = new JavaScriptSerializer().Deserialize<DraftCell[]>(Encoding.UTF8.GetString(plain));
            var recovered = new List<MarkChange>();
            var errors = new List<string>();
            foreach (var cell in cells)
            {
                var row = marks.Rows.FirstOrDefault(item => item.Tag is Row student && student.StudentId == cell.Student);
                if (cell.PaperIndex == null && sheet.Papers.Count(item => SameHeader(item.Name, cell.Subject)) > 1)
                {
                    errors.Add($"Legacy draft for {cell.Student}, {cell.Subject} matches multiple papers. Review it before entering marks manually.");
                    continue;
                }
                var paper = cell.PaperIndex is int index
                    ? sheet.Papers.FirstOrDefault(item => item.Index == index && SameHeader(item.Name, cell.Subject))
                    : sheet.Papers.FirstOrDefault(item => SameHeader(item.Name, cell.Subject));
                if (row == null || paper == null) continue;
                string? current = Accepted(row, paper);
                if (current == cell.Local) continue;
                if (current != cell.Baseline)
                {
                    var choice = MessageBox.Show(this,
                        $"{((Row)row.Tag).Name}, {paper.Name}\nOriginal: {cell.Baseline ?? "Missing"}\nSaved: {current ?? "Missing"}\nDevice draft: {cell.Local ?? "Missing"}\n\nUse the device draft for this cell?",
                        "Review conflicting marks", MessageBoxButtons.YesNoCancel);
                    if (choice == DialogResult.Cancel) return;
                    if (choice == DialogResult.No) continue;
                }
                recovered.Add(Change(row, paper, cell.Local));
            }
            Preview("Review device draft recovery", recovered, errors);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or CryptographicException or InvalidOperationException or ArgumentException)
        {
            feedback.Text = "Could not read the device draft. " + error.Message;
        }
    }
}
