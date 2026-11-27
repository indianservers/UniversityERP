using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class CertificateTemplates
{
    private async void EditDesignClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design selected) return;
        if (selected.Document == null)
        {
            status.Text = "This template has no editable design.";
            return;
        }
        loading = true;
        filters.Enabled = false;
        string savedName = "";
        try
        {
            string revision = "";
            if (selected.BuiltinKey.Length == 0)
            {
                using var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db,
                    "SELECT * FROM certificate_templates WHERE id=@id AND NULLIF(builtin_key,'') IS NULL", ("id", selected.Id)));
                if (IsDisposed) return;
                if (rows.Rows.Count != 1 || ReadDesigns(rows).FirstOrDefault(item => item.Id == selected.Id && item.BuiltinKey.Length == 0) is not { Document: not null } current)
                    throw new InvalidOperationException("The saved design is unavailable. Refresh the certificate library.");
                selected = current;
                using var sha = SHA256.Create();
                revision = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(LocalQuery.Text(rows.Rows[0], "body_html"))))
                    .Replace("-", "").ToLowerInvariant();
            }

            using var editor = new CertificateDesignEditor();
            string name = selected.BuiltinKey.Length > 0 ? selected.Name.Substring(0, Math.Min(165, selected.Name.Length)) + " - Custom copy" : selected.Name;
            editor.LoadEditor(name, selected.Kind, selected.Document!, schoolProfile, async (newName, updated) =>
            {
                await SaveEditedDesignAsync(selected, newName, DesignBody(updated), revision);
                savedName = newName;
            });
            if (editor.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
            search.Text = savedName;
            collection.SelectedIndex = 1;
            category.SelectedIndex = style.SelectedIndex = orientation.SelectedIndex = 0;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) filters.Enabled = true;
        }
        if (!IsDisposed && savedName.Length > 0) ReloadClicked(sender, e);
    }

    private void NewDesignClicked(object? sender, EventArgs e)
    {
        if (loading) return;
        var choices = new[] { ("Study certificate", "study_certificate"), ("Conduct certificate", "conduct_certificate"),
            ("Bonafide certificate", "bonafide_certificate"), ("Transfer certificate", "transfer_certificate"),
            ("Hall ticket", "hall_ticket") };
        using var setup = new RadForm { Text = "New certificate design", ClientSize = new Size(430, 181),
            StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog, MinimizeBox = false, MaximizeBox = false };
        var typeChoice = new ComboBox { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList, AccessibleName = "Certificate type" };
        var direction = new ComboBox { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList, AccessibleName = "Page orientation" };
        typeChoice.Items.AddRange(choices.Select(choice => choice.Item1).ToArray());
        direction.Items.AddRange(["Landscape", "Portrait"]);
        typeChoice.SelectedIndex = direction.SelectedIndex = 0;
        var next = new RadButton { Text = "Open canvas", DialogResult = DialogResult.OK, Width = 114 };
        var close = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel };
        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), ColumnCount = 2, RowCount = 3 };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 135));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        fields.Controls.Add(new Label { Text = "Certificate type", Dock = DockStyle.Fill }, 0, 0);
        fields.Controls.Add(typeChoice, 1, 0);
        fields.Controls.Add(new Label { Text = "A4 orientation", Dock = DockStyle.Fill }, 0, 1);
        fields.Controls.Add(direction, 1, 1);
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft };
        buttons.Controls.AddRange([next, close]);
        fields.Controls.Add(buttons, 0, 2);
        fields.SetColumnSpan(buttons, 2);
        setup.Controls.Add(fields);
        setup.AcceptButton = next;
        setup.CancelButton = close;
        if (setup.ShowDialog(this) != DialogResult.OK) return;

        var (caption, kind) = choices[typeChoice.SelectedIndex];
        string pageOrientation = direction.SelectedIndex == 0 ? "landscape" : "portrait";
        bool portrait = pageOrientation == "portrait";
        var document = new Dictionary<string, object>
        {
            ["schema"] = "certificate-studio", ["version"] = 1, ["width"] = portrait ? 794 : 1123, ["height"] = portrait ? 1123 : 794,
            ["style"] = "Custom", ["linkedBranding"] = true,
            ["pages"] = new[] { new Dictionary<string, object> { ["background"] = "#FFFFFF", ["objects"] = Array.Empty<object>() } }
        };
        var draft = new Design(caption, "", "Custom", pageOrientation, "A4", "Active", "School template", false, document, 0, kind);
        string savedName = "";
        using var editor = new CertificateDesignEditor();
        editor.LoadEditor(caption, kind, document, schoolProfile, async (name, updated) =>
        {
            if (!((System.Collections.IEnumerable)updated["pages"]).Cast<Dictionary<string, object>>()
                .Any(page => ((System.Collections.IEnumerable)page["objects"]).Cast<object>().Any()))
                throw new InvalidOperationException("Add a layer before saving the template.");
            await SaveEditedDesignAsync(draft, name, DesignBody(updated), "");
            savedName = name;
        });
        if (editor.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        search.Text = savedName;
        collection.SelectedIndex = 1;
        category.SelectedIndex = style.SelectedIndex = orientation.SelectedIndex = 0;
        ReloadClicked(sender, e);
    }

    private string DesignBody(Dictionary<string, object> design)
    {
        var serializer = new JavaScriptSerializer { MaxJsonLength = MaxDesignBytes, RecursionLimit = 64 };
        string json = serializer.Serialize(design);
        if (Encoding.UTF8.GetByteCount(json) > MaxDesignBytes) throw new InvalidOperationException("Design must be smaller than 10 MB.");
        string fallback = CertificateTemplatePreview.BuildEditorSvg(design, schoolProfile);
        string body = $"<!--CERTIFICATE_STUDIO_V1:{Convert.ToBase64String(Encoding.UTF8.GetBytes(json))}-->{fallback}";
        if (Encoding.UTF8.GetByteCount(body) > 15 * 1024 * 1024)
            throw new InvalidOperationException("Certificate template exceeds 15 MB.");
        return body;
    }

    private static Task<bool> SaveEditedDesignAsync(Design selected, string name, string body, string revision) => LocalQuery.RunAsync(async db =>
    {
        bool legacy = await PrepareTemplateTableAsync(db).ConfigureAwait(false);
        bool create = selected.Id == 0 || selected.BuiltinKey.Length > 0;
        string sql = create ? $"""
            INSERT INTO certificate_templates
            ({(legacy ? "CertificateName," : "")}template_name,certificate_type,page_size,orientation,body_html,is_active)
            VALUES ({(legacy ? "@legacy," : "")}@name,@kind,@paper,@orientation,@body,1)
            """ : """
            UPDATE certificate_templates SET template_name=@name,body_html=@body
            WHERE id=@id AND NULLIF(builtin_key,'') IS NULL AND SHA2(COALESCE(body_html,''),256)=@revision
            """;
        using var command = LocalQuery.Command(db, sql, ("id", selected.Id), ("name", name), ("kind", selected.Kind),
            ("paper", selected.Paper), ("orientation", selected.Orientation), ("body", body), ("revision", revision),
            ("legacy", "studio-" + Guid.NewGuid().ToString("N")));
        if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
            throw new InvalidOperationException("This template changed in another session. Reopen it before saving.");
        return true;
    });
}
