using System.Data;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class CertificateTemplates : RadForm
{
    private sealed record Design(string Name, string Category, string Style, string Orientation, string Paper,
        string Status, string Source, bool Default, Dictionary<string, object>? Document, int Id, string Kind,
        string BuiltinKey = "", string Svg = "", int BuiltinVersion = 0)
    {
        internal string Key => BuiltinKey.Length > 0 ? "builtin-" + BuiltinKey : Id > 0 ? "saved-" + Id : "";
    }

    private sealed class LibrarySession
    {
        internal readonly HashSet<string> Favorites = new(StringComparer.Ordinal);
        internal readonly HashSet<string> Archived = new(StringComparer.Ordinal);
        internal readonly HashSet<string> Trash = new(StringComparer.Ordinal);
        internal readonly List<string> Recent = new();
    }

    private static readonly Dictionary<string, LibrarySession> LibrarySessions = new(StringComparer.Ordinal);
    private LibrarySession library = new();

    private Design[] designs = [];
    private bool loading;
    private DataRow? schoolProfile;

    public CertificateTemplates() => InitializeComponent();

    private async void ReloadClicked(object? sender, EventArgs e)
    {
        if (loading) return;
        loading = true;
        refresh.Enabled = false;
        try
        {
            if (WorkspacePreferences.CurrentScope() is { } scope)
            {
                if (!LibrarySessions.TryGetValue(scope, out var session)) LibrarySessions.Add(scope, session = new());
                library = session;
            }
            (designs, schoolProfile) = await LocalQuery.RunAsync(async db =>
            {
                var saved = await LocalQuery.HasColumnAsync(db, "certificate_templates", "template_name").ConfigureAwait(false)
                    ? await LocalQuery.ReadAsync(db, "SELECT * FROM certificate_templates ORDER BY template_name").ConfigureAwait(false)
                    : new DataTable();
                return (ReadDesigns(saved), await TransferCertificatePrint.ReadSchoolAsync(db).ConfigureAwait(false));
            });
            if (IsDisposed) return;
            SetChoices(category, "All categories", designs.Select(row => row.Category));
            SetChoices(style, "All styles", designs.Select(row => row.Style));
            RenderCatalog();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) refresh.Enabled = true;
        }
    }

    private static Design[] ReadDesigns(DataTable saved)
    {
        const string prefix = "<!--CERTIFICATE_STUDIO_V1:";
        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        using var resource = typeof(CertificateTemplates).Assembly.GetManifestResourceStream("CertificateBuiltinDesigns.json")
            ?? throw new InvalidOperationException("Built-in certificate designs are unavailable.");
        using var reader = new StreamReader(resource);
        var builtins = serializer.Deserialize<Dictionary<string, object>[]>(reader.ReadToEnd());
        var rows = saved.Rows.Cast<DataRow>().ToArray();
        return builtins.Select(item =>
        {
            var source = rows.FirstOrDefault(row => Text(row, "builtin_key") == Value(item, "builtin_key"));
            return new Design(Value(item, "template_name"), Category(Value(item, "certificate_type")),
                Value((Dictionary<string, object>)item["doc"], "style"), Value(item, "orientation"), Value(item, "page_size"),
                "Active", "Built-in", source != null && Flag(source, "is_default"), (Dictionary<string, object>)item["doc"],
                source != null && int.TryParse(Text(source, "id"), out int id) ? id : 0, Value(item, "certificate_type"),
                Value(item, "builtin_key"), Value(item, "svg"), int.Parse(Value(item, "builtin_version")));
        }).Concat(rows.Where(row => Text(row, "builtin_key").Length == 0).Select(row =>
        {
            string body = Text(row, "body_html");
            string savedStyle = "";
            Dictionary<string, object>? document = null;
            int end = body.IndexOf("-->", StringComparison.Ordinal);
            if (body.StartsWith(prefix, StringComparison.Ordinal) && end > prefix.Length)
            {
                try
                {
                    document = serializer.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(
                        Convert.FromBase64String(body.Substring(prefix.Length, end - prefix.Length))));
                    if (document != null) savedStyle = Value(document, "style");
                }
                catch (Exception error) when (error is FormatException or ArgumentException or InvalidOperationException) { }
            }
            return new Design(Text(row, "template_name"), Category(Text(row, "certificate_type")), savedStyle,
                Text(row, "orientation"), Text(row, "page_size"), Flag(row, "is_active", fallback: true) ? "Active" : "Draft",
                "School template", Flag(row, "is_default"), document, int.TryParse(Text(row, "id"), out int id) ? id : 0,
                Text(row, "certificate_type"));
        })).ToArray();

        static string Value(Dictionary<string, object> row, string key) =>
            row.TryGetValue(key, out object? value) ? Convert.ToString(value) ?? "" : "";
        static string Text(DataRow row, string key) => row.Table.Columns.Contains(key) ? LocalQuery.Text(row, key) : "";
        static bool Flag(DataRow row, string key, bool fallback = false) =>
            row.Table.Columns.Contains(key) ? LocalQuery.Amount(row, key) != 0 : fallback;
        static string Category(string type) => type.Replace("_certificate", "").Replace('_', ' ');
    }

    private static void SetChoices(RadDropDownList list, string all, IEnumerable<string> values)
    {
        string selected = Filter(list);
        list.Items.Clear();
        list.Items.Add(all);
        foreach (var value in values.Where(value => value.Length > 0).Distinct().OrderBy(value => value))
            list.Items.Add(value);
        list.SelectedIndex = Math.Max(0, list.Items.ToList().FindIndex(item => item.Text == selected));
    }

    private void FiltersChanged(object? sender, EventArgs e)
    {
        if (!loading) RenderCatalog();
    }

    private void RenderCatalog()
    {
        string? selectedKey = (catalog.CurrentRow?.DataBoundItem as Design)?.Key;
        string query = search.Text.Trim();
        string collectionFilter = Filter(collection), categoryFilter = Filter(category), styleFilter = Filter(style),
            orientationFilter = Filter(orientation);
        var matches = designs.Where(row => row.Name.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0 &&
            InCollection(row, collectionFilter) &&
            (categoryFilter.Length == 0 || row.Category == categoryFilter) &&
            (styleFilter.Length == 0 || row.Style == styleFilter) &&
            (orientationFilter.Length == 0 || row.Orientation.Equals(orientationFilter, StringComparison.OrdinalIgnoreCase))).ToArray();
        catalog.DataSource = matches;
        if (!string.IsNullOrEmpty(selectedKey) && catalog.Rows.FirstOrDefault(row =>
            (row.DataBoundItem as Design)?.Key == selectedKey) is { } current) catalog.CurrentRow = current;
        status.Text = matches.Length == 1 ? "1 template" : $"{matches.Length:N0} templates";
        UpdateLibraryButtons(this, EventArgs.Empty);
    }

    private bool InCollection(Design item, string collectionFilter)
    {
        bool archived = library.Archived.Contains(item.Key), trashed = library.Trash.Contains(item.Key);
        return collectionFilter switch
        {
            "Trash" => trashed,
            "Archived" => archived && !trashed,
            _ when archived || trashed => false,
            "Favorites" => library.Favorites.Contains(item.Key),
            "Recently used" => library.Recent.Contains(item.Key),
            "" => true,
            _ => item.Source == collectionFilter
        };
    }

    private void UpdateLibraryButtons(object? sender, EventArgs e)
    {
        var selected = catalog.CurrentRow?.DataBoundItem as Design;
        bool canOrganize = selected != null && selected.Key.Length > 0;
        bool isArchived = canOrganize && library.Archived.Contains(selected!.Key);
        bool isTrashed = canOrganize && library.Trash.Contains(selected!.Key);
        bool custom = canOrganize && selected!.BuiltinKey.Length == 0;
        archiveTemplate.Enabled = custom && !isArchived && !isTrashed;
        trashTemplate.Enabled = custom && !isTrashed;
        restoreTemplate.Enabled = custom && (isArchived || isTrashed);
        deleteTemplate.Enabled = custom;
        favoriteTemplate.Enabled = canOrganize;
        favoriteTemplate.Text = canOrganize && library.Favorites.Contains(selected!.Key) ? "Unfavorite" : "Favorite";
    }

    private async void DeleteTemplateClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design { Id: > 0, BuiltinKey.Length: 0 } selected) return;
        if (MessageBox.Show(this, $"Permanently delete “{selected.Name}”?", "Delete certificate template",
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        loading = true;
        filters.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                await PrepareTemplateTableAsync(db).ConfigureAwait(false);
                using var command = LocalQuery.Command(db, """
                    DELETE FROM certificate_templates WHERE id=@id AND NULLIF(builtin_key,'') IS NULL AND template_name=@name
                    """, ("id", selected.Id), ("name", selected.Name));
                if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                    throw new InvalidOperationException("The template changed or is missing. Refresh and try again.");
                return true;
            });
            library.Favorites.Remove(selected.Key);
            library.Archived.Remove(selected.Key);
            library.Trash.Remove(selected.Key);
            library.Recent.Remove(selected.Key);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
            return;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) filters.Enabled = true;
        }
        if (!IsDisposed) ReloadClicked(sender, e);
    }

    private void OrganizeTemplateClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design selected || selected.Key.Length == 0) return;
        string key = selected.Key;
        if (sender == favoriteTemplate)
        {
            if (!library.Favorites.Add(key)) library.Favorites.Remove(key);
        }
        else if (selected.BuiltinKey.Length == 0)
        {
            if (sender == archiveTemplate) library.Archived.Add(key);
            else if (sender == trashTemplate) library.Trash.Add(key);
            else if (sender == restoreTemplate)
            {
                library.Archived.Remove(key);
                library.Trash.Remove(key);
            }
        }
        RenderCatalog();
    }

    private static string Filter(RadDropDownList list) => list.SelectedIndex > 0 ? list.SelectedItem.Text : "";

    private void ExportDesignClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design selected) return;
        if (selected.Document == null)
        {
            status.Text = "This template has no editable design to export.";
            return;
        }
        using var dialog = new SaveFileDialog
        {
            Filter = "Certificate design JSON|*.json", DefaultExt = "json", AddExtension = true,
            FileName = "certificate-design.json"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            File.WriteAllText(dialog.FileName, serializer.Serialize(selected.Document), new UTF8Encoding(false));
            status.Text = $"Exported {selected.Name}";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = "Could not save the design. " + error.Message;
        }
    }

    private void PreviewClicked(object? sender, EventArgs e)
    {
        if (catalog.CurrentRow?.DataBoundItem is not Design selected) return;
        if (selected.Document == null)
        {
            status.Text = "This template has no editable design to preview.";
            return;
        }
        using var dialog = new CertificateTemplatePreview();
        if (!dialog.LoadDesign(selected.Name, selected.Document, schoolProfile, selected.Kind, selected.Id, selected.Status == "Active"))
        {
            status.Text = "This template has no valid page to preview.";
            return;
        }
        if (selected.Key.Length > 0)
        {
            library.Recent.Remove(selected.Key);
            library.Recent.Insert(0, selected.Key);
            if (library.Recent.Count > 12) library.Recent.RemoveAt(12);
        }
        dialog.ShowDialog(this);
    }

    private async void SetDefaultClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design selected) return;
        loading = true;
        setDefault.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                bool legacy = await PrepareTemplateTableAsync(db).ConfigureAwait(false);
                using var tx = db.BeginTransaction();
                using var lockRows = Command("SELECT id,builtin_key,certificate_type FROM certificate_templates ORDER BY id FOR UPDATE");
                var rows = new DataTable();
                using (var reader = await lockRows.ExecuteReaderAsync().ConfigureAwait(false)) rows.Load(reader);
                var target = rows.Rows.Cast<DataRow>().FirstOrDefault(row => selected.BuiltinKey.Length > 0
                    ? LocalQuery.Text(row, "builtin_key") == selected.BuiltinKey
                    : selected.Id > 0 && LocalQuery.Amount(row, "id") == selected.Id);
                long id;
                string kind;
                if (target != null)
                {
                    id = (long)LocalQuery.Amount(target, "id");
                    kind = LocalQuery.Text(target, "certificate_type");
                }
                else
                {
                    if (selected.BuiltinKey.Length == 0) throw new InvalidOperationException("Certificate template not found.");
                    kind = selected.Kind;
                    using var insert = Command($"""
                        INSERT INTO certificate_templates
                        ({(legacy ? "CertificateName," : "")}template_name,certificate_type,page_size,orientation,body_html,is_active,builtin_key,builtin_version)
                        VALUES ({(legacy ? "@legacy," : "")}@name,@kind,@paper,@orientation,@body,1,@key,@version)
                        """, ("legacy", "studio-" + selected.BuiltinKey), ("name", selected.Name.Replace("—", "-")),
                        ("kind", kind), ("paper", selected.Paper), ("orientation", selected.Orientation),
                        ("body", EncodeBuiltin(selected)), ("key", selected.BuiltinKey),
                        ("version", selected.BuiltinVersion));
                    await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
                    id = insert.LastInsertedId;
                }
                using var clear = Command("UPDATE certificate_templates SET is_default=0 WHERE COALESCE(certificate_type,'')=@kind", ("kind", kind));
                await clear.ExecuteNonQueryAsync().ConfigureAwait(false);
                using var mark = Command("UPDATE certificate_templates SET is_default=1 WHERE id=@id", ("id", id));
                await mark.ExecuteNonQueryAsync().ConfigureAwait(false);
                tx.Commit();
                return id;

                MySql.Data.MySqlClient.MySqlCommand Command(string sql, params (string Name, object Value)[] args)
                {
                    var command = LocalQuery.Command(db, sql, args);
                    command.Transaction = tx;
                    return command;
                }
            });
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
            return;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) setDefault.Enabled = true;
        }
        if (!IsDisposed) ReloadClicked(sender, e);
    }

    private async void EditCatalogClicked(object? sender, EventArgs e)
    {
        if (loading || catalog.CurrentRow?.DataBoundItem is not Design selected) return;
        bool duplicate = sender == duplicateTemplate;
        if (!duplicate && selected.BuiltinKey.Length > 0)
        {
            status.Text = "Built-in designs are preserved. Duplicate this template to rename a school copy.";
            return;
        }
        string name = templateName.Text.Trim();
        if (name.Length == 0)
        {
            if (!duplicate) { status.Text = "Enter a name for the template."; return; }
            name = selected.Name.Substring(0, Math.Min(173, selected.Name.Length)) + " - Copy";
        }

        loading = true;
        filters.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                bool legacy = await PrepareTemplateTableAsync(db).ConfigureAwait(false);
                string legacyColumn = legacy ? "CertificateName," : "";
                string legacyValue = legacy ? "@legacy," : "";
                var args = new (string, object)[]
                {
                    ("legacy", "studio-" + Guid.NewGuid().ToString("N")), ("name", name), ("id", selected.Id),
                    ("originalName", selected.Name), ("kind", selected.Kind), ("paper", selected.Paper),
                    ("orientation", selected.Orientation), ("body", selected.BuiltinKey.Length == 0 ? "" : EncodeBuiltin(selected))
                };
                string sql = !duplicate ? """
                    UPDATE certificate_templates SET template_name=@name
                    WHERE id=@id AND NULLIF(builtin_key,'') IS NULL AND template_name=@originalName
                    """ : selected.BuiltinKey.Length == 0 ? $"""
                    INSERT INTO certificate_templates
                    ({legacyColumn}template_name,certificate_type,page_size,orientation,body_html,placeholders_text,header_note,footer_note,is_active)
                    SELECT {legacyValue}@name,certificate_type,page_size,orientation,body_html,placeholders_text,header_note,footer_note,is_active
                    FROM certificate_templates WHERE id=@id AND NULLIF(builtin_key,'') IS NULL
                    """ : $"""
                    INSERT INTO certificate_templates
                    ({legacyColumn}template_name,certificate_type,page_size,orientation,body_html,is_active)
                    VALUES ({legacyValue}@name,@kind,@paper,@orientation,@body,1)
                    """;
                using var command = LocalQuery.Command(db, sql, args);
                if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                    throw new InvalidOperationException("The template changed or is missing. Refresh and try again.");
                return true;
            });
            if (!IsDisposed) templateName.Clear();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
            return;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) filters.Enabled = true;
        }
        if (!IsDisposed) ReloadClicked(sender, e);
    }

    private static string EncodeBuiltin(Design selected)
    {
        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        string encoded = Convert.ToBase64String(Encoding.UTF8.GetBytes(serializer.Serialize(selected.Document)));
        return $"<!--CERTIFICATE_STUDIO_V1:{encoded}-->{selected.Svg}";
    }

    private static async Task<bool> PrepareTemplateTableAsync(MySql.Data.MySqlClient.MySqlConnection db)
    {
        using (var create = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS certificate_templates (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                template_name VARCHAR(180) NOT NULL, certificate_type VARCHAR(120),
                page_size VARCHAR(40) DEFAULT 'A4', orientation VARCHAR(20) DEFAULT 'portrait',
                body_html MEDIUMTEXT, placeholders_text TEXT, header_note VARCHAR(500), footer_note VARCHAR(500),
                is_active TINYINT(1) DEFAULT 1, builtin_key VARCHAR(100), builtin_version INT,
                is_default TINYINT(1) NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """))
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        foreach (var (field, definition) in new[]
        {
            ("is_default", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("builtin_key", "VARCHAR(100) NULL"), ("builtin_version", "INT NULL"),
            ("body_html", "MEDIUMTEXT"), ("placeholders_text", "TEXT"),
            ("header_note", "VARCHAR(500) NULL"), ("footer_note", "VARCHAR(500) NULL")
        })
        {
            if (await LocalQuery.HasColumnAsync(db, "certificate_templates", field).ConfigureAwait(false)) continue;
            using var alter = LocalQuery.Command(db, $"ALTER TABLE certificate_templates ADD COLUMN {field} {definition}");
            try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySql.Data.MySqlClient.MySqlException error) when (error.Number == 1060) { }
        }
        return await LocalQuery.HasColumnAsync(db, "certificate_templates", "CertificateName").ConfigureAwait(false);
    }
}
