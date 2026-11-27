using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentPolicy
{
    internal sealed record Rule(string Department, string Designation, string[] Mandatory);
    internal sealed record Policy(string[] Mandatory, int ReminderDays, Rule[] Rules);
    private static Policy Default => new(
        ["10th Certificate", "Intermediate Certificate", "Degree Certificate", "Qualification Certificate", "ID Proof"], 30, []);

    internal static Task<Policy> LoadAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "faculty_document_policy", "RulesJSON").ConfigureAwait(false)) return Default;
        using var command = Command(db, "SELECT RulesJSON FROM faculty_document_policy WHERE id=1");
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) is not string { Length: > 0 } text) return Default;
        var json = new JavaScriptSerializer();
        var data = json.Deserialize<Dictionary<string, object>>(text);
        var mandatory = json.ConvertToType<string[]>(data["mandatory"]);
        var rules = data.TryGetValue("rules", out var saved) && saved != null
            ? json.ConvertToType<Dictionary<string, object>[]>(saved) : [];
        var scope = rules.Select(item =>
            new Rule(item.TryGetValue("department", out var department) ? Convert.ToString(department) ?? "" : "",
                item.TryGetValue("designation", out var designation) ? Convert.ToString(designation) ?? "" : "",
                json.ConvertToType<string[]>(item["mandatory"]))).ToArray();
        int days = data.TryGetValue("reminder_days", out var value) ? Convert.ToInt32(value) : 30;
        return new Policy(mandatory, days, scope);
    });

    internal static Task SaveAsync(Policy policy) => RunAsync(async db =>
    {
        if (policy.ReminderDays is < 1 or > 365) throw new InvalidOperationException("Reminder period must be 1–365 days.");
        if (policy.Rules.Length > 100 || policy.Rules.Any(rule => rule.Department.Length > 100 || rule.Designation.Length > 100))
            throw new InvalidOperationException("Use at most 100 requirement rules, with scope names up to 100 characters.");
        if (policy.Mandatory.Concat(policy.Rules.SelectMany(rule => rule.Mandatory)).Any(type => !FacultyDocumentUpload.Types.Contains(type)))
            throw new InvalidOperationException("Choose a valid document type.");
        var text = new JavaScriptSerializer().Serialize(new
        {
            mandatory = policy.Mandatory, reminder_days = policy.ReminderDays,
            rules = policy.Rules.Select(rule => new { department = rule.Department, designation = rule.Designation, mandatory = rule.Mandatory }).ToArray()
        });
        using var setup = Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_document_policy (
                id INT PRIMARY KEY, RulesJSON LONGTEXT NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await setup.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var save = Command(db, """
            INSERT INTO faculty_document_policy (id,RulesJSON) VALUES (1,@policy)
            ON DUPLICATE KEY UPDATE RulesJSON=@policy
            """, ("policy", text));
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        return true;
    });
}

internal sealed class FacultyDocumentPolicyDialog : RadForm
{
    private readonly CheckedListBox mandatory = new() { Dock = DockStyle.Fill, CheckOnClick = true };
    private readonly NumericUpDown reminder = new() { Minimum = 1, Maximum = 365, Width = 60 };
    private readonly DataGridView rules = new()
    {
        Dock = DockStyle.Fill, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
        SelectionMode = DataGridViewSelectionMode.FullRowSelect
    };
    private readonly RadLabel feedback = new() { Dock = DockStyle.Bottom, Height = 30, AutoSize = false };
    private bool saving;

    internal FacultyDocumentPolicyDialog(FacultyDocumentPolicy.Policy current)
    {
        Text = "Document Policy";
        ClientSize = new Size(805, 450);
        StartPosition = FormStartPosition.CenterParent;
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 2, Padding = new Padding(8) };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 230));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(new RadLabel { Text = "Mandatory documents" }, 0, 0);
        layout.Controls.Add(mandatory, 0, 1);
        foreach (string type in FacultyDocumentUpload.Types) mandatory.Items.Add(type, current.Mandatory.Contains(type));
        var settings = new FlowLayoutPanel { Dock = DockStyle.Fill };
        settings.Controls.Add(new RadLabel { Text = "Reminder days before expiry" });
        reminder.Value = Math.Max(1, Math.Min(365, current.ReminderDays));
        settings.Controls.Add(reminder);
        settings.Controls.Add(new RadLabel { Text = "Additional requirement rules" });
        layout.Controls.Add(settings, 1, 0);
        rules.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = "Department (optional)", MaxInputLength = 100 });
        rules.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = "Designation (optional)", MaxInputLength = 100 });
        var types = new DataGridViewComboBoxColumn { HeaderText = "Mandatory document type" };
        types.Items.AddRange(FacultyDocumentUpload.Types);
        rules.Columns.Add(types);
        foreach (var rule in current.Rules)
            foreach (string type in rule.Mandatory) rules.Rows.Add(rule.Department, rule.Designation, type);
        layout.Controls.Add(rules, 1, 1);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 40, FlowDirection = FlowDirection.RightToLeft };
        var save = new RadButton { Text = "Save Policy" };
        var cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel };
        actions.Controls.AddRange([save, cancel]);
        Controls.AddRange([layout, feedback, actions]);
        CancelButton = cancel;
        save.Click += async (_, _) =>
        {
            if (saving || (rules.IsCurrentCellInEditMode && !rules.EndEdit())) return;
            saving = true;
            layout.Enabled = actions.Enabled = false;
            try
            {
                var scoped = rules.Rows.Cast<DataGridViewRow>().Where(row => !row.IsNewRow).Select(row =>
                    new FacultyDocumentPolicy.Rule(Cell(row, 0), Cell(row, 1), [Cell(row, 2)])).ToArray();
                await FacultyDocumentPolicy.SaveAsync(new FacultyDocumentPolicy.Policy(
                    mandatory.CheckedItems.Cast<string>().ToArray(), (int)reminder.Value, scoped));
                DialogResult = DialogResult.OK;
            }
            catch (Exception error) when (IsConnectionError(error))
            {
                feedback.Text = error.Message;
            }
            finally
            {
                saving = false;
                layout.Enabled = actions.Enabled = true;
            }
        };
        FormClosing += (_, args) => { if (saving && DialogResult != DialogResult.OK) args.Cancel = true; };
    }

    private static string Cell(DataGridViewRow row, int index) => Convert.ToString(row.Cells[index].Value)?.Trim() ?? "";
}
