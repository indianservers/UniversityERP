using System.Text;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

public sealed partial class CertificateTemplates
{
    private const int MaxDesignBytes = 10 * 1024 * 1024;

    private async void ImportDesignClicked(object? sender, EventArgs e)
    {
        if (loading) return;
        using var dialog = new OpenFileDialog { Filter = "Certificate design JSON|*.json", Title = "Import certificate design" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        loading = true;
        filters.Enabled = false;
        try
        {
            var (json, portrait) = await Task.Run(() => ReadImport(dialog.FileName));
            if (IsDisposed) return;
            string name = templateName.Text.Trim();
            if (name.Length == 0) name = Path.GetFileNameWithoutExtension(dialog.FileName).Trim();
            if (name.Length == 0) name = "Untitled certificate";
            name = name.Substring(0, Math.Min(180, name.Length));
            string body = $"<!--CERTIFICATE_STUDIO_V1:{Convert.ToBase64String(Encoding.UTF8.GetBytes(json))}-->";
            await LocalQuery.RunAsync(async db =>
            {
                bool legacy = await PrepareTemplateTableAsync(db).ConfigureAwait(false);
                using var insert = LocalQuery.Command(db, $"""
                    INSERT INTO certificate_templates
                        ({(legacy ? "CertificateName," : "")}template_name,certificate_type,page_size,orientation,body_html,is_active)
                    VALUES ({(legacy ? "@legacy," : "")}@name,'custom_certificate','A4',@orientation,@body,0)
                    """, ("legacy", "studio-" + Guid.NewGuid().ToString("N")), ("name", name),
                    ("orientation", portrait ? "portrait" : "landscape"), ("body", body));
                return await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            });
            if (!IsDisposed)
            {
                templateName.Clear();
                search.Text = name;
                collection.SelectedIndex = 1;
                category.SelectedIndex = style.SelectedIndex = orientation.SelectedIndex = 0;
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) ||
            error is IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException)
        {
            if (!IsDisposed) status.Text = "Import failed. " + error.Message;
            return;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) filters.Enabled = true;
        }
        if (!IsDisposed) ReloadClicked(sender, e);
    }

    private static (string Json, bool Portrait) ReadImport(string path)
    {
        using var stream = File.OpenRead(path);
        if (stream.Length > MaxDesignBytes) throw new InvalidOperationException("Design must be smaller than 10 MB.");
        using var reader = new StreamReader(stream, new UTF8Encoding(false, true), detectEncodingFromByteOrderMarks: true);
        string json = reader.ReadToEnd();
        if (Encoding.UTF8.GetByteCount(json) > MaxDesignBytes) throw new InvalidOperationException("Design must be smaller than 10 MB.");
        var serializer = new JavaScriptSerializer { MaxJsonLength = MaxDesignBytes, RecursionLimit = 64 };
        if (serializer.DeserializeObject(json) is not Dictionary<string, object> doc ||
            !doc.TryGetValue("schema", out object? schema) || !Equals(schema, "certificate-studio") ||
            !doc.TryGetValue("version", out object? version) || !Equals(version, 1))
            throw new InvalidOperationException("Unsupported certificate design.");
        double width = Dimension(doc, "width"), height = Dimension(doc, "height");
        if (!doc.TryGetValue("pages", out object? rawPages) || rawPages is not object[] { Length: >= 1 and <= 30 } pages)
            throw new InvalidOperationException("A design must contain 1 to 30 pages.");
        int count = 0;
        foreach (object page in pages)
        {
            if (page is not Dictionary<string, object> fields) throw new InvalidOperationException("Invalid certificate page.");
            if (fields.TryGetValue("objects", out object? objects)) Visit(objects, 0);
        }
        return (json, height > width);

        void Visit(object? objects, int depth)
        {
            if (depth > 12 || objects is not object[] layers) throw new InvalidOperationException("Invalid certificate layers.");
            foreach (object layer in layers)
            {
                if (++count > 2000 || layer is not Dictionary<string, object> item)
                    throw new InvalidOperationException("Invalid or excessive certificate layers.");
                string type = item.TryGetValue("type", out object? rawType) && rawType is string name ? name.ToLowerInvariant() : "";
                if (type is not ("textbox" or "text" or "i-text" or "rect" or "circle" or "line" or "group" or "image"))
                    throw new InvalidOperationException("Unsupported certificate object.");
                if (type == "image") ValidateImage(item.TryGetValue("src", out object? src) ? src as string : null);
                if (item.TryGetValue("objects", out object? children)) Visit(children, depth + 1);
            }
        }
    }

    private static double Dimension(Dictionary<string, object> doc, string key)
    {
        if (doc.TryGetValue(key, out object? raw) && raw is int or long or decimal or double &&
            Convert.ToDouble(raw) is >= 100 and <= 5000) return Convert.ToDouble(raw);
        throw new InvalidOperationException("Invalid certificate page dimensions.");
    }

    private static void ValidateImage(string? source)
    {
        int separator = source?.IndexOf(',') ?? -1;
        string mime = separator > 0 ? source!.Substring(0, separator) : "";
        if (mime is not ("data:image/png;base64" or "data:image/jpeg;base64" or "data:image/webp;base64"))
            throw new InvalidOperationException("Use an embedded PNG, JPEG or WebP image.");
        byte[] contents;
        try { contents = Convert.FromBase64String(source!.Substring(separator + 1)); }
        catch (FormatException) { throw new InvalidOperationException("Invalid image encoding."); }
        bool valid = mime switch
        {
            "data:image/png;base64" => contents.Take(8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            "data:image/jpeg;base64" => contents.Take(3).SequenceEqual(new byte[] { 255, 216, 255 }),
            _ => contents.Length >= 12 && Encoding.ASCII.GetString(contents, 0, 4) == "RIFF" &&
                Encoding.ASCII.GetString(contents, 8, 4) == "WEBP"
        };
        if (!valid || contents.Length > 5 * 1024 * 1024) throw new InvalidOperationException("Invalid image or image exceeds 5 MB.");
    }
}
