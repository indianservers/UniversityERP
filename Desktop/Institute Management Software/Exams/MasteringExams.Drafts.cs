using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using static Institute_Management_Software.MasteringExamsData;

namespace Institute_Management_Software;

public sealed partial class MasteringExams
{
    private sealed class DraftRow
    {
        public int Index { get; set; }
        public string Name { get; set; } = "";
        public string Maximum { get; set; } = "";
        public string Pass { get; set; } = "";
    }

    private sealed class PaperDraft
    {
        public string Baseline { get; set; } = "";
        public DraftRow[] Rows { get; set; } = [];
    }

    private readonly Dictionary<(Selection Scope, string Exam), PaperDraft> drafts = [];
    private EditorSnapshot? editorBaseline;
    private string? draftWorkspace;
    private bool staleDraft;
    private bool recoveredDraft;
    private string draftIssue = "";

    private void RestoreDraft(Selection key, string exam, EditorSnapshot saved)
    {
        editorBaseline = saved;
        staleDraft = recoveredDraft = false;
        draftIssue = "";
        SetPaperRows(saved.Papers);
        try
        {
            if (!drafts.TryGetValue((key, exam), out var draft))
            {
                string path = DraftPath(key, exam);
                if (File.Exists(path))
                    draft = new JavaScriptSerializer().Deserialize<PaperDraft>(File.ReadAllText(path));
            }
            if (draft == null) return;
            var table = (DataTable)papersGrid.DataSource;
            if (draft.Baseline != Fingerprint(saved) || draft.Rows == null ||
                !draft.Rows.Select(row => row.Index).SequenceEqual(Enumerable.Range(1, saved.Count)))
            {
                staleDraft = true;
                return;
            }
            loading = true;
            try
            {
                foreach (var row in draft.Rows)
                {
                    var target = table.Rows[row.Index - 1];
                    target["Name"] = row.Name;
                    target["Maximum"] = row.Maximum;
                    target["Pass"] = row.Pass;
                }
            }
            finally { loading = false; }
            recoveredDraft = dirty = true;
        }
        catch (Exception error) when (IsDraftError(error)) { draftIssue = "Could not read the device draft. " + error.Message; }
        finally { UpdateControls(); }
    }

    private void KeepDraft()
    {
        papersGrid.EndEdit();
        PersistDraft();
    }

    private void PersistDraft()
    {
        if (!dirty || staleDraft || scope == null || selectedExam.Length == 0 || editorBaseline == null ||
            papersGrid.DataSource is not DataTable table || table.Rows.Count == 0) return;
        var draft = new PaperDraft
        {
            Baseline = Fingerprint(editorBaseline),
            Rows = table.Rows.Cast<DataRow>().Select(row => new DraftRow
            {
                Index = (int)row["Index"], Name = Convert.ToString(row["Name"]) ?? "",
                Maximum = Convert.ToString(row["Maximum"]) ?? "", Pass = Convert.ToString(row["Pass"]) ?? ""
            }).ToArray()
        };
        drafts[(scope, selectedExam)] = draft;
        try
        {
            WriteDraft(DraftPath(scope, selectedExam), draft);
            draftIssue = "";
        }
        catch (Exception error) when (IsDraftError(error)) { draftIssue = "Could not keep the device draft. " + error.Message; }
    }

    private void ClearDraft(Selection key, string exam)
    {
        drafts.Remove((key, exam));
        if (exam.Length == 0) return;
        try { File.Delete(DraftPath(key, exam)); }
        catch (Exception error) when (IsDraftError(error)) { feedback.Text = "Could not remove the device draft. " + error.Message; }
    }

    private void MoveDraft(Selection key, string previous, string next)
    {
        if (previous == next) return;
        try
        {
            string oldPath = DraftPath(key, previous), newPath = DraftPath(key, next);
            if (drafts.TryGetValue((key, previous), out var draft))
            {
                WriteDraft(newPath, draft);
                drafts[(key, next)] = draft;
            }
            else if (File.Exists(oldPath) && !File.Exists(newPath)) File.Move(oldPath, newPath);
            ClearDraft(key, previous);
        }
        catch (Exception error) when (IsDraftError(error)) { feedback.Text = "Could not move the device draft. " + error.Message; }
    }

    private bool CanLeaveDraft()
    {
        KeepDraft();
        if (!dirty) return true;
        string message = draftIssue.Length > 0
            ? "The draft could not be stored on this device. Leave without saving these changes?"
            : "Leave the unsaved draft on this device and continue?";
        return Confirm("Unsaved Paper Changes", message);
    }

    private void WorkspaceClosing(object? sender, FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing) e.Cancel = !CanLeaveDraft();
        else KeepDraft();
    }

    private string DraftPath(Selection key, string exam)
    {
        string workspace = draftWorkspace ?? throw new InvalidOperationException("Database settings are required for device drafts.");
        string keyJson = new JavaScriptSerializer().Serialize(new[] { Path.GetFileNameWithoutExtension(workspace), key.Year, key.Course, exam });
        return Path.Combine(Path.GetDirectoryName(workspace)!, "ExamPaperDrafts",
            Hash(keyJson) + ".json");
    }

    private static string Fingerprint(EditorSnapshot saved) => Hash(new JavaScriptSerializer().Serialize(saved));

    private static string Hash(string value)
    {
        using var digest = SHA256.Create();
        return BitConverter.ToString(digest.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-", "");
    }

    private static void WriteDraft(string path, PaperDraft draft)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, new JavaScriptSerializer().Serialize(draft));
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
        finally { File.Delete(temporary); }
    }

    private static bool IsDraftError(Exception error) => LocalQuery.IsConnectionError(error) || error is ArgumentException;
}
