using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal sealed class FacultyDocumentGaps : RadForm
{
    private readonly RadGridView gaps = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false,
        AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, AutoSize = false, Height = 32 };
    private readonly RadButton upload = new() { Text = "Upload missing document", Dock = DockStyle.Bottom, Height = 34, Enabled = false };
    internal bool Uploaded { get; private set; }

    internal FacultyDocumentGaps(string facultyId, string department, string designation)
    {
        Text = "Missing Mandatory Documents";
        ClientSize = new Size(890, 460);
        StartPosition = FormStartPosition.CenterParent;
        Controls.AddRange([gaps, status, upload]);
        gaps.CurrentRowChanged += (_, _) => upload.Enabled = gaps.CurrentRow?.DataBoundItem is DataRowView;
        Load += async (_, _) => await RefreshAsync();
        upload.Click += async (_, _) =>
        {
            if (gaps.CurrentRow?.DataBoundItem is not DataRowView selected) return;
            string id = LocalQuery.Text(selected.Row, "Faculty ID");
            string name = LocalQuery.Text(selected.Row, "Faculty Name");
            string firstType = LocalQuery.Text(selected.Row, "Missing documents").Split(',')[0].Trim();
            upload.Enabled = false;
            try
            {
                var policy = await FacultyDocumentPolicy.LoadAsync();
                if (IsDisposed) return;
                using var dialog = new FacultyDocumentUploadDialog([new RadListDataItem($"{name} ({id})", id)],
                    id, policy.ReminderDays, firstType);
                if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
                Uploaded = true;
                await RefreshAsync();
            }
            catch (Exception error) when (IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = error.Message;
            }
            finally { if (!IsDisposed) upload.Enabled = gaps.CurrentRow?.DataBoundItem is DataRowView; }
        };

        async Task RefreshAsync()
        {
            status.Text = "Checking document requirements…";
            try
            {
                var rows = await ReadAsync(facultyId, department, designation);
                if (IsDisposed) return;
                gaps.DataSource = rows;
                status.Text = rows.Rows.Count == 0 ? "No mandatory document gaps found."
                    : $"{rows.Rows.Count} faculty member(s) missing mandatory documents.";
            }
            catch (Exception error) when (IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = error.Message;
            }
        }
    }

    private static async Task<DataTable> ReadAsync(string facultyId, string department, string designation)
    {
        var faculty = await FacultyManagementData.LoadAsync().ConfigureAwait(false);
        var policy = await FacultyDocumentPolicy.LoadAsync().ConfigureAwait(false);
        var present = await RunAsync(async db =>
        {
            if (!await HasColumnAsync(db, "faculty_document_vault", "FacultyID").ConfigureAwait(false)) return new DataTable();
            return await LocalQuery.ReadAsync(db, """
                SELECT DISTINCT FacultyID,DocumentType FROM faculty_document_vault
                WHERE @faculty='' OR FacultyID=@faculty
                """, ("faculty", facultyId)).ConfigureAwait(false);
        }).ConfigureAwait(false);
        var byFaculty = present.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "FacultyID"),
            row => LocalQuery.Text(row, "DocumentType"), StringComparer.OrdinalIgnoreCase);

        var result = new DataTable();
        foreach (string column in new[] { "Faculty ID", "Faculty Name", "Department", "Designation", "Missing documents" })
            result.Columns.Add(column);
        result.Columns.Add("Missing count", typeof(int));
        foreach (DataRow row in faculty.Rows)
        {
            string id = LocalQuery.Text(row, "Facultyid");
            string dept = LocalQuery.Text(row, "department");
            string role = LocalQuery.Text(row, "Designation");
            if (id.Length == 0 || !Applies(facultyId, id) || !Applies(department, dept) || !Applies(designation, role)) continue;

            var required = policy.Mandatory.Concat(policy.Rules
                .Where(rule => Applies(rule.Department, dept) && Applies(rule.Designation, role))
                .SelectMany(rule => rule.Mandatory));
            string[] missing = required.Except(byFaculty[id], StringComparer.OrdinalIgnoreCase).ToArray();
            if (missing.Length > 0)
                result.Rows.Add(id, LocalQuery.Text(row, "FullName"), dept, role, string.Join(", ", missing), missing.Length);
        }
        return result;
    }

    private static bool Applies(string filter, string value) =>
        filter.Length == 0 || string.Equals(filter, value, StringComparison.OrdinalIgnoreCase);
}
