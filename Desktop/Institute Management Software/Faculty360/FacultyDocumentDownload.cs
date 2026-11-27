using System.Data;

namespace Institute_Management_Software;

internal static class FacultyDocumentDownload
{
    internal static async Task SaveAsync(Form owner, DataRow? document, Func<bool> isCurrent, Action<string> report)
    {
        if (document == null)
        {
            report("Select a document to download.");
            return;
        }
        await SaveFileAsync(owner, LocalQuery.Text(document, "Filename"),
            () => FacultyProfile360Data.ReadDocumentAsync(LocalQuery.Text(document, "FacultyId"), Convert.ToInt32(document["DocumentId"])),
            isCurrent, report);
    }

    internal static async Task SaveFileAsync(Form owner, string filename, Func<Task<byte[]?>> read,
        Func<bool> isCurrent, Action<string> report)
    {
        try
        {
            var data = await read();
            if (owner.IsDisposed || !isCurrent()) return;
            if (data is not { Length: > 0 })
            {
                report("The saved document has no downloadable file.");
                return;
            }

            using var save = new SaveFileDialog
            {
                Title = "Save faculty document",
                FileName = Path.GetFileName(filename)
            };
            if (save.ShowDialog(owner) != DialogResult.OK) return;
            File.WriteAllBytes(save.FileName, data);
            report("Document saved.");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!owner.IsDisposed && isCurrent()) report(error.Message);
        }
    }
}
