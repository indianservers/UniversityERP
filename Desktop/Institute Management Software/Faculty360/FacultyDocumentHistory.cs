using System.Data;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal sealed class FacultyDocumentHistory : RadForm
{
    private readonly RadGridView events = new()
    {
        Dock = DockStyle.Fill, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill,
        ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false
    };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, Height = 32, AutoSize = false };
    private readonly RadGridView versions = new()
    {
        Dock = DockStyle.Fill, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill,
        ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false
    };
    private readonly RadButton download = new() { Text = "Download version", Dock = DockStyle.Bottom, Height = 32, Enabled = false };

    internal FacultyDocumentHistory(string facultyId, int documentId, string certificate)
    {
        Text = $"Document History · {certificate}";
        ClientSize = new Size(660, 370);
        StartPosition = FormStartPosition.CenterParent;
        var tabs = new RadPageView { Dock = DockStyle.Fill };
        var historyPage = new RadPageViewPage { Text = "History" };
        var versionsPage = new RadPageViewPage { Text = "Earlier Versions" };
        historyPage.Controls.Add(events);
        versionsPage.Controls.AddRange([versions, download]);
        tabs.Pages.Add(historyPage);
        tabs.Pages.Add(versionsPage);
        Controls.AddRange([tabs, status]);
        versions.CurrentRowChanged += (_, _) => download.Enabled = versions.CurrentRow?.DataBoundItem is DataRowView;
        download.Click += async (_, _) =>
        {
            if (versions.CurrentRow?.DataBoundItem is not DataRowView version) return;
            int versionId = Convert.ToInt32(version["VersionId"]);
            await FacultyDocumentDownload.SaveFileAsync(this, LocalQuery.Text(version.Row, "Filename"),
                () => ReadVersionAsync(facultyId, documentId, versionId),
                () => ReferenceEquals(versions.CurrentRow?.DataBoundItem, version), message => status.Text = message);
        };
        Load += async (_, _) =>
        {
            status.Text = "Loading history…";
            try
            {
                var rows = await ReadAsync(facultyId, documentId);
                if (IsDisposed) return;
                events.DataSource = rows;
                status.Text = rows.Rows.Count == 0 ? "No recorded changes." : $"{rows.Rows.Count} recorded change(s).";
                var savedVersions = await ListVersionsAsync(facultyId, documentId);
                if (IsDisposed) return;
                versions.DataSource = savedVersions;
                if (versions.Columns["VersionId"] is { } id) id.IsVisible = false;
            }
            catch (Exception error) when (IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = error.Message;
            }
        };
    }

    private static Task<DataTable> ListVersionsAsync(string facultyId, int documentId) => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "faculty_document_versions", "DocumentID").ConfigureAwait(false)) return new DataTable();
        return await LocalQuery.ReadAsync(db, """
            SELECT v.id AS VersionId,v.FileName AS Filename,v.ReplacedBy AS `Replaced by`,v.ReplacedOn AS `Replaced on`
            FROM faculty_document_versions v JOIN faculty_document_vault d ON d.id=v.DocumentID
            WHERE d.FacultyID=@faculty AND d.id=@document ORDER BY v.ReplacedOn DESC,v.id DESC
            """, ("faculty", facultyId), ("document", documentId)).ConfigureAwait(false);
    });

    private static Task<byte[]?> ReadVersionAsync(string facultyId, int documentId, int versionId) =>
        RunAsync<byte[]?>(async db =>
        {
            using var command = Command(db, """
                SELECT v.ActualFile FROM faculty_document_versions v JOIN faculty_document_vault d ON d.id=v.DocumentID
                WHERE d.FacultyID=@faculty AND d.id=@document AND v.id=@version
                """, ("faculty", facultyId), ("document", documentId), ("version", versionId));
            return await command.ExecuteScalarAsync().ConfigureAwait(false) as byte[];
        });

    private static Task<DataTable> ReadAsync(string facultyId, int documentId) => RunAsync(async db =>
    {
        var table = new DataTable();
        table.Columns.Add("Date");
        table.Columns.Add("Changed by");
        table.Columns.Add("Action");
        if (!await HasColumnAsync(db, "faculty_document_vault", "HistoryJSON").ConfigureAwait(false)) return table;
        using var command = Command(db, """
            SELECT HistoryJSON FROM faculty_document_vault WHERE id=@id AND FacultyID=@faculty
            """, ("id", documentId), ("faculty", facultyId));
        var value = await command.ExecuteScalarAsync().ConfigureAwait(false);
        if (value == null) throw new InvalidOperationException("The document no longer exists.");
        if (value is not string { Length: > 0 } history) return table;
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var entries = json.Deserialize<List<Dictionary<string, object>>>(history);
        foreach (var entry in Enumerable.Reverse(entries ?? []))
        {
            string Value(string field) => entry.TryGetValue(field, out var item) ? Convert.ToString(item) ?? "" : "";
            table.Rows.Add(Value("at"), Value("by"), Value("action"));
        }
        return table;
    });
}
