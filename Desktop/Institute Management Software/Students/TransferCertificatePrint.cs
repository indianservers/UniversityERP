using System.Data;
using System.Drawing.Printing;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class TransferCertificatePrint
{
    internal static readonly (string Key, string Label)[] OptionalFields =
    [
        ("college_name_place", "College name and place"), ("parent_guardian_mother_name", "Parent or guardian names"),
        ("nationality_religion", "Nationality and religion"), ("caste_category", "Caste and sub-caste"),
        ("dob_words", "Birth date in words"), ("mother_tongue", "Mother tongue"), ("medium_instruction", "Medium of instruction"),
        ("languages_part1", "Languages Part I"), ("languages_part2", "Languages Part II"), ("optional_part3", "Optional Part III"),
        ("date_admission", "Admission date"), ("first_admitted_class_year", "Class and year first admitted"),
        ("qualified_study_next_class", "Qualified to study next class"), ("eligible_university_course", "Eligible for university course"),
        ("scholarship", "Scholarship"), ("scholarship_details", "Scholarship details"),
        ("concession", "Concession"), ("concession_details", "Concession details"),
        ("identification_mark_1", "Identification mark 1"), ("identification_mark_2", "Identification mark 2"),
        ("checked_by", "Checked by"), ("principal_label", "Principal signature label"),
        ("note_text", "Certificate note"), ("certificate_type", "Certificate type")
    ];

    internal sealed record Header(bool Letterhead, DataRow? School, int ClearanceMm = 35, bool ShowLogo = true);

    internal static async Task<DataRow?> ReadSchoolAsync(MySql.Data.MySqlClient.MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "school_profile", "id").ConfigureAwait(false)) return null;
        var profile = await LocalQuery.ReadAsync(db, "SELECT * FROM school_profile WHERE id=1 LIMIT 1").ConfigureAwait(false);
        return profile.Rows.Cast<DataRow>().FirstOrDefault();
    }

    internal static void ShowPreview(Form owner, DataRow certificate, Header? header = null) =>
        ShowPreview(owner, [certificate], header: header);

    internal static void ShowPreview(Form owner, IReadOnlyList<DataRow> certificates, Action<Form>? print = null, Header? header = null)
    {
        using var document = CreateDocument(certificates, header);
        SetA4(document);
        using var dialog = new Form
        {
            Text = "Transfer Certificate Print Preview", StartPosition = FormStartPosition.CenterParent,
            ClientSize = new Size(850, 690), MinimizeBox = false
        };
        using var preview = new PrintPreviewControl { Document = document, Dock = DockStyle.Fill, AutoZoom = true };
        using var close = new Button { Text = "Close", Dock = DockStyle.Bottom, Height = 32, DialogResult = DialogResult.Cancel };
        dialog.Controls.Add(preview);
        dialog.Controls.Add(close);
        if (print != null)
        {
            var printButton = new Telerik.WinControls.UI.RadButton { Text = "Print copies", Dock = DockStyle.Bottom, Height = 32 };
            printButton.Click += (_, _) => print(dialog);
            dialog.Controls.Add(printButton);
        }
        dialog.CancelButton = close;
        dialog.ShowDialog(owner);
    }

    internal static bool Print(Form owner, DataRow certificate, Header? header = null) => Print(owner, [certificate], header);

    internal static bool Print(Form owner, IReadOnlyList<DataRow> certificates, Header? header = null)
    {
        using var document = CreateDocument(certificates, header);
        using var dialog = new PrintDialog { Document = document };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return false;
        SetA4(document);
        document.Print();
        return true;
    }

    internal static Task<DataTable> RecordPrintAsync(string id) => LocalQuery.RunAsync(async db =>
    {
        await RecordPrintsAsync(db, [id], "Printed from TC module").ConfigureAwait(false);
        return await ReadHistoryAsync(db, id).ConfigureAwait(false);
    });

    internal static Task<bool> RecordBatchPrintAsync(string[] ids) => LocalQuery.RunAsync(async db =>
    {
        await RecordPrintsAsync(db, ids, "Bulk print from TC module").ConfigureAwait(false);
        return true;
    });

    private static async Task RecordPrintsAsync(MySql.Data.MySqlClient.MySqlConnection db, string[] ids, string reason)
    {
        using var tx = db.BeginTransaction();
        foreach (string id in ids.OrderBy(id => id, StringComparer.Ordinal))
        {
            using var update = LocalQuery.Command(db, """
                UPDATE transfer_certificate_records
                SET print_count=COALESCE(print_count,0)+1,last_printed_at=NOW()
                WHERE certificate_id=@id
                """, ("id", id));
            update.Transaction = tx;
            if (await update.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("Transfer certificate not found.");
            using var log = LocalQuery.Command(db, """
                INSERT INTO transfer_certificate_print_log(certificate_id,stud_id,copy_type,reason,printed_by)
                SELECT certificate_id,stud_id,IF(COALESCE(is_duplicate,0)=1,'duplicate','original'),
                    @reason,'Desktop operator'
                FROM transfer_certificate_records WHERE certificate_id=@id
                """, ("id", id), ("reason", reason));
            log.Transaction = tx;
            await log.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        tx.Commit();
    }

    internal static Task<DataTable> ReadHistoryAsync(MySql.Data.MySqlClient.MySqlConnection db, string id) =>
        LocalQuery.ReadAsync(db, """
            SELECT printed_at AS `Printed at`, copy_type AS `Copy type`, printed_by AS `Printed by`, reason AS Reason
            FROM transfer_certificate_print_log WHERE certificate_id=@id ORDER BY printed_at DESC, id DESC
            """, ("id", id));

    private static PrintDocument CreateDocument(IReadOnlyList<DataRow> certificates, Header? header)
    {
        string name = certificates.Count == 1 ? $"Transfer Certificate {Text(certificates[0], "certificate_id")}" :
            "Transfer Certificate Batch";
        var document = new PrintDocument { DocumentName = name };
        document.DefaultPageSettings.Margins = new Margins(65, 65, 65, 65);
        var render = CreateBatchRenderer(certificates, header);
        document.BeginPrint += (_, _) => render = CreateBatchRenderer(certificates, header);
        document.PrintPage += (_, args) => args.HasMorePages = render(args.Graphics, args.MarginBounds);
        return document;
    }

    private static void SetA4(PrintDocument document)
    {
        var paper = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(size => size.Kind == PaperKind.A4);
        if (paper != null) document.DefaultPageSettings.PaperSize = paper;
    }

    internal static void SavePdf(string path, DataRow certificate, Header? header = null) => SavePdf(path, [certificate], header);

    internal static void SavePdf(string path, IReadOnlyList<DataRow> certificates, Header? header = null)
    {
        var render = CreateBatchRenderer(certificates, header);
        bool more = true;
        FeeReportExport.PdfPages(path, 595, 842, (_, graphics, _) =>
        {
            if (!more) return false;
            graphics.PageUnit = GraphicsUnit.Pixel;
            graphics.ScaleTransform(1.44f, 1.44f);
            more = render(graphics, new Rectangle(65, 65, 697, 1039));
            graphics.ResetTransform();
            return true;
        });
    }

    private static Func<Graphics, Rectangle, bool> CreateBatchRenderer(IReadOnlyList<DataRow> certificates, Header? header)
    {
        int index = 0;
        return (graphics, bounds) =>
        {
            CreateRenderer(certificates[index++], header)(graphics, bounds);
            return index < certificates.Count;
        };
    }

    private static Action<Graphics, Rectangle> CreateRenderer(DataRow certificate, Header? header)
    {
        string Value(string key) => Text(certificate, key);
        var options = ReadPrintOptions(Value("print_options_json"));
        bool Show(string key) => !options.TryGetValue(key, out bool show) || show;
        string id = Value("certificate_id");
        string type = Value("status") == "cancelled" ? "CANCELLED" :
            Value("status") == "draft" ? "DRAFT" : Value("is_duplicate") == "1" ? "DUPLICATE" : "ORIGINAL";
        (string Label, string Key)[] fields =
        [
            ("Student ID", "stud_id"), ("Student name", "stud_name"), ("Admission number", "admn_no"),
            ("Father's name", "father_name"), ("Mother's name", "mother_name"), ("Date of birth", "dob"),
            ("Guardian name", "guardian_name"), ("Parent or guardian names", "parent_guardian_mother_name"),
            ("Date of birth in words", "dob_words"),
            ("Date of admission", "doj"), ("Nationality", "nationality"), ("Religion", "religion"),
            ("Nationality and religion", "nationality_religion"), ("Category", "caste_category"),
            ("Academic year", "academic_year"), ("Class joined", "class_joined"),
            ("Class left", "class_left"), ("Section", "section"), ("Date of leaving", "date_of_leaving"),
            ("Application date", "tc_application_date"), ("Reason for leaving", "reason_for_leaving"),
            ("Qualified for promotion", "qualified_for_promotion"), ("Fees paid", "fees_paid"), ("Conduct", "conduct"),
            ("Subjects", "subjects"), ("Attendance", "attendance"), ("Character or abilities", "abilities"),
            ("Original certificate ID", "original_certificate_id"),
            ("Duplicate reason", "duplicate_reason"), ("Mother tongue", "mother_tongue"),
            ("Medium of instruction", "medium_instruction"), ("Languages Part I", "languages_part1"),
            ("Languages Part II", "languages_part2"), ("Optional subjects Part III", "optional_part3"),
            ("College name and place", "college_name_place"), ("Class and year first admitted", "first_admitted_class_year"),
            ("Qualified to study next class", "qualified_study_next_class"), ("Eligible for university course", "eligible_university_course"),
            ("Scholarship", "scholarship"), ("Scholarship details", "scholarship_details"),
            ("Concession", "concession"), ("Concession details", "concession_details"),
            ("Identification mark 1", "identification_mark_1"), ("Identification mark 2", "identification_mark_2"),
            ("Collected by", "collected_by"), ("Certificate note", "note_text"), ("Remarks", "remarks")
        ];
        var rows = fields.Where(field => Show(field.Key) && (field.Key switch
        {
            "father_name" or "mother_name" or "guardian_name" => Show("parent_guardian_mother_name") && Value("parent_guardian_mother_name").Length == 0,
            "nationality" or "religion" => Show("nationality_religion") && Value("nationality_religion").Length == 0,
            "doj" => Show("date_admission"),
            _ => true
        })).Select(field => (field.Label, Value: field.Key == "collected_by" && Value("collected_by").Length > 0 &&
            Value("collected_relation").Length > 0 ? $"{Value("collected_by")} / {Value("collected_relation")}" : Value(field.Key)))
            .Where(row => row.Value.Length > 0).ToArray();
        return (graphics, bounds) =>
        {
            if (header?.Letterhead == true)
                bounds = Rectangle.FromLTRB(bounds.Left,
                    Math.Max(bounds.Top, (int)Math.Round(header.ClearanceMm * 100 / 25.4)), bounds.Right, bounds.Bottom);
            var area = Rectangle.Inflate(bounds, -18, -18);
            using var line = new Pen(Color.FromArgb(27, 52, 79));
            using var ink = new SolidBrush(line.Color);
            using var title = new Font("Georgia", 20, FontStyle.Bold);
            using var body = new Font("Segoe UI", 10);
            using var bold = new Font("Segoe UI", 10, FontStyle.Bold);
            using var centered = new StringFormat { Alignment = StringAlignment.Center };
            using var cellText = new StringFormat { Trimming = StringTrimming.EllipsisWord };
            graphics.DrawRectangle(line, bounds);
            if (header is { Letterhead: false })
            {
                int depth = DrawSchoolHeader(graphics, area, header, bold, body, ink, centered);
                area = Rectangle.FromLTRB(area.Left, area.Top + depth, area.Right, area.Bottom);
            }
            if (Show("certificate_type") || type is "DRAFT" or "CANCELLED")
                graphics.DrawString(type, bold, ink, new RectangleF(area.Left, area.Top, area.Width, 28), centered);
            graphics.DrawString("Transfer Certificate", title, ink, new RectangleF(area.Left, area.Top + 28, area.Width, 49), centered);
            graphics.DrawString($"Certificate ID  {id}     ·     Issue date  {Value("issue_date")}", body, ink,
                new RectangleF(area.Left, area.Top + 77, area.Width, 29), centered);
            float tableTop = area.Top + 111;
            float labelWidth = area.Width * .36f;
            float valueWidth = area.Width - labelWidth - 14;
            if (rows.Length > 0)
            {
                float available = Math.Max(1, area.Bottom - 57 - tableTop);
                float fontScale = 1;
                for (int attempt = 0; attempt < 12; attempt++)
                {
                    using var trialBody = new Font(body.FontFamily, body.Size * fontScale);
                    using var trialBold = new Font(bold.FontFamily, bold.Size * fontScale, FontStyle.Bold);
                    if (MeasureRows(trialBody, trialBold, 8 * fontScale).Sum() <= available) break;
                    fontScale *= .9f;
                }
                using var rowBody = new Font(body.FontFamily, body.Size * fontScale);
                using var rowBold = new Font(bold.FontFamily, bold.Size * fontScale, FontStyle.Bold);
                float padding = 4 * fontScale;
                float[] heights = MeasureRows(rowBody, rowBold, padding * 2);
                float scale = Math.Min(1, available / heights.Sum());
                var state = graphics.Save();
                graphics.TranslateTransform(area.Left + (area.Width - area.Width * scale) / 2, tableTop);
                graphics.ScaleTransform(scale, scale);
                float y = 0;
                for (int index = 0; index < rows.Length; index++)
                {
                    var row = rows[index];
                    float height = heights[index];
                    graphics.DrawRectangle(line, 0, y, area.Width, height);
                    graphics.DrawLine(line, labelWidth, y, labelWidth, y + height);
                    graphics.DrawString(row.Label, rowBold, ink, new RectangleF(6, y + padding, labelWidth - 10, height - padding), cellText);
                    graphics.DrawString(row.Value, rowBody, ink, new RectangleF(labelWidth + 6, y + padding, valueWidth, height - padding), cellText);
                    y += height;
                }
                graphics.Restore(state);
            }

            float[] MeasureRows(Font normal, Font strong, float padding) => rows.Select(row => Math.Max(
                graphics.MeasureString(row.Value, normal, (int)valueWidth).Height,
                graphics.MeasureString(row.Label, strong, (int)labelWidth - 10).Height) + padding).ToArray();
            if (Show("checked_by"))
            {
                string checkedBy = Value("checked_by");
                graphics.DrawString(checkedBy.Length == 0 ? "Prepared By" : checkedBy, body, ink, area.Left, area.Bottom - 20);
            }
            string principal = Value("principal_label");
            if (principal.Length == 0) principal = "Principal / Headmaster";
            using var right = new StringFormat { Alignment = StringAlignment.Far };
            if (Show("principal_label"))
                graphics.DrawString(principal, body, ink, new RectangleF(area.Left, area.Bottom - 20, area.Width, 22), right);
        };
    }

    internal static Dictionary<string, bool> ReadPrintOptions(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try
        {
            var fields = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            return fields?.Where(entry => entry.Value is bool).ToDictionary(entry => entry.Key, entry => (bool)entry.Value) ?? new();
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException)
        {
            return new();
        }
    }

    private static int DrawSchoolHeader(Graphics graphics, Rectangle area, Header header, Font bold, Font body,
        Brush ink, StringFormat centered)
    {
        DataRow? school = header.School;
        string School(string key) => school == null ? "" : Text(school, key);
        string name = School("school_name");
        string[] lines = new[] { "sub_line", "address_line1", "address_line2", "address_line3", "contact_info" }
            .Select(School).Where(line => !string.IsNullOrWhiteSpace(line)).ToArray();
        if (header.ShowLogo && school != null && school.Table.Columns.Contains("logo") && school["logo"] is byte[] { Length: > 0 } logo)
        {
            try
            {
                using var stream = new MemoryStream(logo);
                using var image = Image.FromStream(stream);
                float ratio = Math.Min(50f / image.Width, 50f / image.Height);
                graphics.DrawImage(image, area.Left, area.Top, image.Width * ratio, image.Height * ratio);
            }
            catch (ArgumentException) { }
        }
        var textArea = Rectangle.Inflate(area, -55, 0);
        string displayName = string.IsNullOrWhiteSpace(name) ? "Institute ERP" : name;
        float y = area.Top;
        DrawLine(displayName, bold);
        foreach (string line in lines) DrawLine(line, body);
        return Math.Max(58, (int)Math.Ceiling(y - area.Top) + 8);

        void DrawLine(string value, Font font)
        {
            float height = (float)Math.Ceiling(graphics.MeasureString(value, font, textArea.Width).Height) + 2;
            graphics.DrawString(value, font, ink, new RectangleF(textArea.Left, y, textArea.Width, height), centered);
            y += height;
        }
    }

    private static string Text(DataRow certificate, string key) =>
        certificate.Table.Columns.Contains(key) ? LocalQuery.Text(certificate, key) : "";
}
