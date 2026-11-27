using System.Data;
using System.Drawing.Drawing2D;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class BrowserStudents
{
    private static readonly Color BrowserInk = Color.FromArgb(15, 33, 63);
    private static readonly Color BrowserBlue = Color.FromArgb(21, 94, 179);
    private static readonly Color BrowserCanvas = Color.FromArgb(222, 237, 253);
    private static readonly Color BrowserSurface = Color.FromArgb(248, 251, 255);
    private static readonly string[] BrowserFilters = ["All", "Active", "Missing Docs", "With Photo", "Boys", "Girls"];
    private readonly Label[] browserMetrics = new Label[3];
    private readonly RadButton[] browserChips = new RadButton[6];
    private readonly Label[] studentFacts = new Label[11];
    private readonly Dictionary<string, Image?> browserThumbnails = new(StringComparer.Ordinal);
    private Bitmap browserAvatar = null!;
    private Label scopeTotal = null!, studentName = null!, studentClass = null!, studentSection = null!, studentState = null!;
    private Label photoCompliance = null!, documentCompliance = null!, browserPage = null!;
    private RadButton messageStudent = null!, firstBrowserPage = null!, previousBrowserPage = null!, nextBrowserPage = null!, lastBrowserPage = null!;
    private int browserFilter;
    private const int BrowserPageSize = 25;

    private void BuildBrowserWorkspace()
    {
        BackColor = BrowserCanvas;
        browserAvatar = CreateBrowserAvatar();
        Disposed += (_, _) => { ClearBrowserThumbnails(); browserAvatar.Dispose(); };
        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 2, BackColor = BrowserCanvas, Padding = new Padding(6)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 21));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 29));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 80));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        var header = new BrowserBanner { Dock = DockStyle.Fill, Margin = new Padding(0, 0, 0, 7), Padding = new Padding(12, 8, 12, 8) };
        var emblem = BrowserGlyph("\uE7BE", 24);
        emblem.Dock = DockStyle.Left;
        emblem.Width = 63;
        var heading = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent, Padding = new Padding(6, 0, 0, 0) };
        var title = BrowserLabel("Browser Students", 21, true);
        title.Dock = DockStyle.Top;
        title.Height = 33;
        var subtitle = BrowserLabel("Browse, filter and view students by class and section", 10);
        subtitle.Dock = DockStyle.Fill;
        subtitle.TextAlign = ContentAlignment.TopLeft;
        heading.Controls.AddRange([subtitle, title]);
        year = new RadLabel { Text = "Academic Year", Dock = DockStyle.Right, Width = 172, AutoSize = false,
            BackColor = Color.FromArgb(224, 240, 255), ForeColor = BrowserInk, Font = new Font("Segoe UI", 10F, FontStyle.Bold) };
        year.TextAlignment = ContentAlignment.MiddleCenter;
        header.Controls.AddRange([heading, year, emblem]);
        layout.Controls.Add(header, 0, 0);
        layout.SetColumnSpan(header, 3);
        layout.Controls.Add(BuildBrowserTree(), 0, 1);
        layout.Controls.Add(BuildBrowserRoster(), 1, 1);
        layout.Controls.Add(BuildBrowserProfile(), 2, 1);
        Controls.Add(layout);
    }

    private Control BuildBrowserTree()
    {
        var pane = BrowserPane();
        var title = BrowserLabel("▱   Classes & Sections", 13, true);
        title.Dock = DockStyle.Top;
        title.Height = 39;
        classSearch = BrowserSearchBox("Search class or section");
        classSearch.Dock = DockStyle.Top;
        classSearch.Height = 33;
        var spacer = new Panel { Dock = DockStyle.Top, Height = 8 };
        refresh = BrowserButton("↻  Refresh", false);
        refresh.Dock = DockStyle.Bottom;
        refresh.Height = 36;
        classTree = new RadTreeView { Dock = DockStyle.Fill, Font = new Font("Segoe UI", 10F), SpacingBetweenNodes = 4,
            ItemHeight = 29, BackColor = BrowserSurface };
        pane.Controls.AddRange([classTree, spacer, classSearch, title, refresh]);
        return pane;
    }

    private Control BuildBrowserRoster()
    {
        var pane = BrowserPane();
        var sections = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 6, BackColor = BrowserSurface };
        foreach (int height in new[] { 38, 74, 42, 40 }) sections.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        sections.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        sections.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));

        var breadcrumb = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(232, 242, 255) };
        rosterHeading = new RadLabel { Text = "Students", Dock = DockStyle.Fill, AutoSize = false, ForeColor = BrowserInk,
            Font = new Font("Segoe UI", 11F, FontStyle.Bold), Padding = new Padding(7, 0, 0, 0) };
        rosterHeading.TextAlignment = ContentAlignment.MiddleLeft;
        scopeTotal = BrowserLabel("", 9);
        scopeTotal.Dock = DockStyle.Right;
        scopeTotal.Width = 82;
        scopeTotal.TextAlign = ContentAlignment.MiddleCenter;
        breadcrumb.Controls.AddRange([rosterHeading, scopeTotal]);
        sections.Controls.Add(breadcrumb, 0, 0);

        var cards = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 1, Padding = new Padding(1, 4, 1, 4) };
        cards.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        string[] headings = ["Total Students", "With Photo", "Missing Docs"];
        string[] glyphs = ["\uE716", "\uEB9F", "\uE8A5"];
        Color[] accents = [BrowserBlue, Color.ForestGreen, Color.Chocolate];
        for (int i = 0; i < headings.Length; i++)
        {
            cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / 3));
            var card = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(21, accents[i]), Margin = new Padding(4) };
            var glyph = BrowserGlyph(glyphs[i], 17);
            glyph.ForeColor = accents[i];
            glyph.Dock = DockStyle.Left;
            glyph.Width = 42;
            var label = BrowserLabel(headings[i], 9);
            label.Dock = DockStyle.Top;
            label.Height = 24;
            browserMetrics[i] = BrowserLabel("0", 16, true);
            browserMetrics[i].Dock = DockStyle.Fill;
            var text = new Panel { Dock = DockStyle.Fill, Padding = new Padding(2, 1, 0, 2) };
            text.Controls.AddRange([browserMetrics[i], label]);
            card.Controls.AddRange([text, glyph]);
            cards.Controls.Add(card, i, 0);
        }
        sections.Controls.Add(cards, 0, 1);

        var search = new Panel { Dock = DockStyle.Fill, Padding = new Padding(1, 3, 1, 4) };
        studentSearch = BrowserSearchBox("Search student (ID, name, mobile, father name…)");
        studentSearch.Dock = DockStyle.Fill;
        var filterMenu = new RadDropDownButton { Text = "Filter", Dock = DockStyle.Right, Width = 59 };
        for (int i = 0; i < BrowserFilters.Length; i++)
        {
            int filter = i;
            var option = new RadMenuItem(BrowserFilters[i]);
            option.Click += (_, _) => SetBrowserFilter(filter);
            filterMenu.Items.Add(option);
        }
        search.Controls.AddRange([studentSearch, filterMenu]);
        sections.Controls.Add(search, 0, 2);

        var chips = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 6, RowCount = 1 };
        chips.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        for (int i = 0; i < BrowserFilters.Length; i++)
        {
            int filter = i;
            chips.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, i is 2 or 3 ? 21 : 14.5f));
            var chip = BrowserButton(BrowserFilters[i], i == 0);
            chip.Margin = new Padding(2, 3, 2, 6);
            chip.Dock = DockStyle.Fill;
            chip.Click += (_, _) => SetBrowserFilter(filter);
            browserChips[i] = chip;
            chips.Controls.Add(chip, i, 0);
        }
        sections.Controls.Add(chips, 0, 3);

        studentGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false, ShowGroupPanel = false,
            AllowAddNewRow = false, AllowDeleteRow = false, EnableGrouping = false, ShowRowHeaderColumn = false,
            AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill, EnablePaging = true };
        studentGrid.TableElement.RowHeight = 54;
        studentGrid.TableElement.TableHeaderHeight = 32;
        studentGrid.MasterTemplate.PageSize = BrowserPageSize;
        var nativePager = studentGrid.GridViewElement.PagingPanelElement;
        nativePager.ShowButtonsStripElement = nativePager.ShowTextBoxStripElement = false;
        nativePager.MinSize = Size.Empty;
        nativePager.MaxSize = new Size(0, 1);
        nativePager.Visibility = ElementVisibility.Collapsed;
        foreach (var (key, header, width) in new[] { ("Portrait", "", 52), ("Stud_Name", "Student", 143), ("Stud_ID", "Student ID", 132),
            ("Section", "Section", 53), ("Father_Name", "Father / Guardian", 129), ("MobileNumber", "Mobile", 96), ("State", "Status", 79) })
        {
            var column = new GridViewTextBoxColumn(key) { HeaderText = header, Width = width, TextAlignment = ContentAlignment.MiddleLeft };
            if (key is "Portrait" or "State") column.AllowSort = false;
            else column.FieldName = key;
            studentGrid.Columns.Add(column);
        }
        studentGrid.CellFormatting += FormatBrowserCell;
        studentGrid.ViewCellFormatting += (_, e) =>
        {
            if (e.CellElement is not GridHeaderCellElement cell) return;
            cell.DrawFill = true;
            cell.GradientStyle = GradientStyles.Solid;
            cell.BackColor = Color.FromArgb(222, 236, 253);
            cell.ForeColor = BrowserInk;
        };
        studentGrid.PageChanged += (_, _) => UpdateBrowserPager();
        sections.Controls.Add(studentGrid, 0, 4);

        var footer = new Panel { Dock = DockStyle.Fill, Padding = new Padding(1, 4, 1, 2) };
        status = new RadLabel { Dock = DockStyle.Fill, AutoSize = false, Text = "Loading classes…", ForeColor = BrowserInk };
        status.TextAlignment = ContentAlignment.MiddleLeft;
        var pager = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 183, WrapContents = false };
        browserPage = BrowserLabel("", 9);
        browserPage.Size = new Size(68, 30);
        pager.Controls.Add(browserPage);
        RadButton PagerButton(string text, string name, Action action)
        {
            var button = BrowserButton(text, false);
            button.Size = new Size(23, 28);
            button.Margin = new Padding(1, 2, 1, 0);
            button.AccessibleName = name;
            button.Click += (_, _) => action();
            pager.Controls.Add(button);
            return button;
        }
        firstBrowserPage = PagerButton("«", "First page", () => studentGrid.MasterTemplate.MoveToPage(0));
        previousBrowserPage = PagerButton("‹", "Previous page", () => studentGrid.MasterTemplate.MoveToPage(studentGrid.MasterTemplate.PageIndex - 1));
        nextBrowserPage = PagerButton("›", "Next page", () => studentGrid.MasterTemplate.MoveToPage(studentGrid.MasterTemplate.PageIndex + 1));
        lastBrowserPage = PagerButton("»", "Last page", () => studentGrid.MasterTemplate.MoveToPage(studentGrid.MasterTemplate.TotalPages - 1));
        footer.Controls.AddRange([status, pager]);
        sections.Controls.Add(footer, 0, 5);
        pane.Controls.Add(sections);
        return pane;
    }

    private Control BuildBrowserProfile()
    {
        var pane = BrowserPane();
        var scroll = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        var stack = new TableLayoutPanel { Dock = DockStyle.Top, ColumnCount = 1, RowCount = 3, Height = 522 };
        foreach (int height in new[] { 126, 292, 104 }) stack.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        var hero = new BrowserBanner { Dock = DockStyle.Fill, Padding = new Padding(8), Margin = new Padding(1, 1, 1, 6) };
        studentPhoto = new PictureBox { Dock = DockStyle.Left, Width = 104, SizeMode = PictureBoxSizeMode.Zoom, AccessibleName = "Student photo" };
        var identity = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent, Padding = new Padding(9, 5, 0, 0) };
        studentName = BrowserLabel("Select a student", 14, true);
        studentClass = BrowserLabel("", 10);
        studentSection = BrowserLabel("", 10);
        studentState = BrowserLabel("", 9, true);
        foreach (var label in new[] { studentState, studentSection, studentClass, studentName })
        {
            label.Dock = DockStyle.Top;
            label.Height = label == studentName ? 34 : 21;
            identity.Controls.Add(label);
        }
        hero.Controls.AddRange([identity, studentPhoto]);
        stack.Controls.Add(hero, 0, 0);

        string[] labels = ["Student ID", "Admission No.", "Father’s Name", "Mother’s Name", "Mobile", "Gender",
            "Date of Birth", "Blood Group", "APAAR Number", "Aadhaar Number", "Address"];
        stack.Controls.Add(BrowserFactCard("Student Information", labels, studentFacts), 0, 1);
        var compliance = new Label[2];
        stack.Controls.Add(BrowserFactCard("Documents & Compliance", ["Student Photo", "Required Documents"], compliance), 0, 2);
        photoCompliance = compliance[0];
        documentCompliance = compliance[1];
        scroll.Controls.Add(stack);

        var actions = new TableLayoutPanel { Dock = DockStyle.Bottom, ColumnCount = 2, RowCount = 2, Height = 82 };
        actions.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        actions.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        actions.RowStyles.Add(new RowStyle(SizeType.Percent, 52));
        actions.RowStyles.Add(new RowStyle(SizeType.Percent, 48));
        openProfile = BrowserButton("Open Student Profile", true);
        callStudent = BrowserButton("Call Parent", false);
        messageStudent = BrowserButton("Message", false);
        messageStudent.Click += MessageParentClick;
        foreach (var button in new[] { openProfile, callStudent, messageStudent })
        {
            button.Dock = DockStyle.Fill;
            button.Enabled = false;
        }
        actions.Controls.Add(openProfile, 0, 0);
        actions.SetColumnSpan(openProfile, 2);
        actions.Controls.Add(callStudent, 0, 1);
        actions.Controls.Add(messageStudent, 1, 1);
        pane.Controls.AddRange([scroll, actions]);
        return pane;
    }

    private static Control BrowserFactCard(string title, string[] captions, Label[] values)
    {
        var card = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = captions.Length + 1,
            CellBorderStyle = TableLayoutPanelCellBorderStyle.Single, BackColor = Color.FromArgb(210, 226, 246),
            Margin = new Padding(1, 4, 1, 5) };
        card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 46));
        card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 54));
        card.RowStyles.Add(new RowStyle(SizeType.Absolute, 29));
        Label AddCell(string value, int column, int row, bool heading)
        {
            var label = BrowserLabel(value, heading ? 11 : 9, heading);
            label.Dock = DockStyle.Fill;
            label.Margin = Padding.Empty;
            label.Padding = new Padding(7, 0, 3, 0);
            label.BackColor = heading ? Color.FromArgb(226, 239, 254) : BrowserSurface;
            card.Controls.Add(label, column, row);
            return label;
        }
        var header = AddCell(title, 0, 0, true);
        card.SetColumnSpan(header, 2);
        for (int i = 0; i < captions.Length; i++)
        {
            card.RowStyles.Add(new RowStyle(SizeType.Percent, 100f / captions.Length));
            AddCell(captions[i], 0, i + 1, false);
            values[i] = AddCell("—", 1, i + 1, false);
        }
        return card;
    }

    private void PresentBrowserStudent(DataRow? row)
    {
        studentName.Text = row == null ? "Select a student" : BrowserStudentName(row);
        studentClass.Text = BrowserValue(row, "Course");
        studentSection.Text = row == null ? "" : $"Section {BrowserValue(row, "Section")}";
        bool active = row != null && BrowserFilterMatches(row, 1);
        studentState.Text = row == null ? "" : active ? "✓ Active" : "Inactive";
        studentState.ForeColor = active ? Color.DarkGreen : Color.SaddleBrown;
        string address = string.Join(", ", new[] { "Res_Door_no", "Res_Street", "Res_City", "Res_State" }
            .Select(field => BrowserValue(row, field)).Where(value => value.Length > 0));
        string[] keys = ["Stud_ID", "AdmnNo", "Father_Name", "Mother_Name", "MobileNumber", "Sex", "Dob", "BloodGroup", "APAAR_Number", "Student_Aadhar_Number"];
        for (int i = 0; i < studentFacts.Length; i++)
        {
            string value = i == keys.Length ? address : BrowserValue(row, keys[i]);
            studentFacts[i].Text = row == null ? "—" : value.Length > 0 ? value : "Not provided";
            studentFacts[i].AccessibleDescription = studentFacts[i].Text;
        }
        bool hasPhoto = row != null && BrowserFilterMatches(row, 3);
        bool missingDocs = row != null && BrowserFilterMatches(row, 2);
        photoCompliance.Text = row == null ? "—" : hasPhoto ? "✓ Available" : "Missing";
        documentCompliance.Text = row == null ? "—" : missingDocs ? "Missing" : "✓ Complete";
        photoCompliance.ForeColor = hasPhoto ? Color.DarkGreen : BrowserInk;
        documentCompliance.ForeColor = row != null && !missingDocs ? Color.DarkGreen : BrowserInk;
        SetPhoto(row == null ? null : CreateBrowserPortrait(row, 100) ?? new Bitmap(browserAvatar, 90, 90));
    }

    private static string BrowserStudentName(DataRow row) => string.Join(" ", new[] { "Stud_Name", "SecondName", "SurName" }
        .Select(field => BrowserValue(row, field)).Where(value => value.Length > 0));

    private static string BrowserValue(DataRow? row, string field)
    {
        if (row == null || !row.Table.Columns.Contains(field)) return "";
        return row[field] is DateTime date ? date.ToString("yyyy-MM-dd") : LocalQuery.Text(row, field).Trim();
    }

    private static bool BrowserFilterMatches(DataRow row, int filter) => filter switch
    {
        1 => BrowserValue(row, "Inactive") is not ("1" or "True"),
        2 => BrowserValue(row, "Student_Aadhar_Number").Length == 0 ||
             (BrowserValue(row, "PEN").Length == 0 && BrowserValue(row, "APAAR_Number").Length == 0),
        3 => row.Table.Columns.Contains("Photo") &&
             (row["Photo"] is byte[] { Length: > 0 } || row["Photo"] is string text && !string.IsNullOrWhiteSpace(text)),
        4 => BrowserValue(row, "Sex").ToUpperInvariant() is "M" or "MALE",
        5 => BrowserValue(row, "Sex").ToUpperInvariant() is "F" or "FEMALE",
        _ => true
    };

    private void SetBrowserFilter(int filter)
    {
        browserFilter = filter;
        ShowStudents(this, EventArgs.Empty);
    }

    private void UpdateBrowserSummary()
    {
        var rows = roster?.Rows.Cast<DataRow>().ToArray() ?? [];
        int[] count = BrowserFilters.Select((_, i) => rows.Count(row => BrowserFilterMatches(row, i))).ToArray();
        scopeTotal.Text = roster == null ? "" : $"{count[0]:N0} {(count[0] == 1 ? "Student" : "Students")}";
        browserMetrics[0].Text = count[0].ToString("N0");
        browserMetrics[1].Text = count[3].ToString("N0");
        browserMetrics[2].Text = count[2].ToString("N0");
        for (int i = 0; i < browserChips.Length; i++)
        {
            browserChips[i].Text = $"{BrowserFilters[i]} ({count[i]:N0})";
            StyleBrowserButton(browserChips[i], browserFilter == i);
        }
    }

    private void UpdateBrowserPager()
    {
        if (lastBrowserPage == null) return;
        var template = studentGrid.MasterTemplate;
        int page = Math.Max(0, template.PageIndex);
        int total = (studentGrid.DataSource as DataTable)?.Rows.Count ?? 0;
        if (total > 0)
            status.Text = $"Showing {page * BrowserPageSize + 1:N0} – {Math.Min((page + 1) * BrowserPageSize, total):N0} of {total:N0} students";
        browserPage.Text = total == 0 ? "" : $"Page {page + 1} of {template.TotalPages}";
        firstBrowserPage.Enabled = previousBrowserPage.Enabled = page > 0;
        nextBrowserPage.Enabled = lastBrowserPage.Enabled = total > 0 && page < template.TotalPages - 1;
    }

    private void FormatBrowserCell(object? sender, CellFormattingEventArgs e)
    {
        var cell = e.CellElement;
        if (cell.RowInfo.DataBoundItem is not DataRowView item) return;
        var row = item.Row;
        cell.DrawFill = true;
        cell.GradientStyle = GradientStyles.Solid;
        cell.ForeColor = BrowserInk;
        cell.ToolTipText = BrowserValue(row, cell.ColumnInfo.Name);
        cell.BackColor = cell.RowInfo.IsSelected ? Color.FromArgb(207, 227, 255)
            : cell.RowIndex % 2 == 0 ? BrowserSurface : Color.FromArgb(239, 246, 254);
        if (cell.ColumnInfo.Name == "Portrait")
        {
            string id = BrowserValue(row, "Stud_ID");
            if (!browserThumbnails.TryGetValue(id, out var thumbnail))
                browserThumbnails[id] = thumbnail = CreateBrowserPortrait(row, 38);
            cell.Image = thumbnail ?? browserAvatar;
            cell.ImageAlignment = ContentAlignment.MiddleCenter;
        }
        else if (cell.ColumnInfo.Name == "Stud_Name") cell.Text = BrowserStudentName(row);
        else if (cell.ColumnInfo.Name == "State")
        {
            bool active = BrowserFilterMatches(row, 1);
            cell.Text = active ? "✓ Active" : "Inactive";
            if (BrowserFilterMatches(row, 3)) cell.Text += "\n▣ Photo";
            cell.ForeColor = active ? Color.DarkGreen : Color.SaddleBrown;
            cell.BackColor = active ? Color.FromArgb(222, 245, 228) : Color.FromArgb(249, 237, 226);
        }
    }

    private static Bitmap? CreateBrowserPortrait(DataRow row, int size)
    {
        if (!BrowserFilterMatches(row, 3)) return null;
        using var image = StudentPhotoImage.Decode(FeeService.ReadPhotoBytes(row["Photo"]));
        if (image == null) return null;
        var result = new Bitmap(size, size);
        using var graphics = Graphics.FromImage(result);
        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
        using var clip = new GraphicsPath();
        clip.AddEllipse(0, 0, size, size);
        graphics.SetClip(clip);
        int edge = Math.Min(image.Width, image.Height);
        graphics.DrawImage(image, new Rectangle(0, 0, size, size),
            new Rectangle((image.Width - edge) / 2, (image.Height - edge) / 2, edge, edge), GraphicsUnit.Pixel);
        return result;
    }

    private static Bitmap CreateBrowserAvatar()
    {
        var bitmap = new Bitmap(38, 38);
        using var graphics = Graphics.FromImage(bitmap);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var circle = new SolidBrush(Color.FromArgb(216, 234, 252));
        using var person = new SolidBrush(Color.FromArgb(110, 155, 208));
        graphics.FillEllipse(circle, 0, 0, 38, 38);
        graphics.FillEllipse(person, 13, 8, 12, 12);
        graphics.FillEllipse(person, 8, 21, 22, 10);
        return bitmap;
    }

    private void ClearBrowserThumbnails()
    {
        foreach (var image in browserThumbnails.Values) image?.Dispose();
        browserThumbnails.Clear();
    }

    private void MessageParentClick(object? sender, EventArgs e)
    {
        if (GetPhoneUri(SelectedStudent) is not { } phone) return;
        try
        {
            using var handler = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("sms:" + phone.AbsoluteUri.Substring(4))
            {
                UseShellExecute = true
            });
        }
        catch (System.ComponentModel.Win32Exception)
        {
            status.Text = "Windows could not open a messaging app.";
        }
    }

    private static Panel BrowserPane() => new()
    {
        Dock = DockStyle.Fill, BackColor = BrowserSurface, Margin = new Padding(3, 0, 3, 3), Padding = new Padding(7)
    };

    private static RadTextBox BrowserSearchBox(string placeholder) => new()
    {
        NullText = placeholder, AccessibleName = placeholder, AutoSize = false, Font = new Font("Segoe UI", 10F)
    };

    private static Label BrowserLabel(string label, float size, bool bold = false) => new()
    {
        Text = label, ForeColor = BrowserInk, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
        TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true, UseMnemonic = false, BackColor = Color.Transparent
    };

    private static Label BrowserGlyph(string glyph, float size) => new()
    {
        Text = glyph, ForeColor = BrowserBlue, Font = new Font("Segoe MDL2 Assets", size), TextAlign = ContentAlignment.MiddleCenter,
        BackColor = Color.Transparent
    };

    private static RadButton BrowserButton(string caption, bool primary)
    {
        var button = new RadButton { Text = caption, Font = new Font("Segoe UI", 9F, FontStyle.Bold) };
        StyleBrowserButton(button, primary);
        return button;
    }

    private static void StyleBrowserButton(RadButton button, bool primary)
    {
        button.ForeColor = primary ? Color.White : BrowserInk;
        var fill = button.ButtonElement.ButtonFillElement;
        fill.BackColor = primary ? Color.FromArgb(58, 134, 214) : Color.FromArgb(240, 247, 255);
        fill.BackColor2 = primary ? BrowserBlue : Color.FromArgb(225, 238, 253);
        fill.NumberOfColors = 2;
        fill.GradientStyle = GradientStyles.Linear;
    }

    private sealed class BrowserBanner : Panel
    {
        internal BrowserBanner()
        {
            BackColor = BrowserCanvas;
            DoubleBuffered = true;
            ResizeRedraw = true;
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            if (Width == 0 || Height == 0) return;
            using var wash = new LinearGradientBrush(ClientRectangle, Color.FromArgb(215, 232, 253), Color.FromArgb(240, 248, 255), 16);
            e.Graphics.FillRectangle(wash, ClientRectangle);
            using var shape = new GraphicsPath();
            shape.AddBezier(Width / 4f, Height + 11, Width * .62f, Height * .8f, Width * .66f, -Height / 3f, Width, Height / 4f);
            shape.AddLine(Width, Height + 11, Width / 4f, Height + 11);
            using var wave = new SolidBrush(Color.FromArgb(44, 100, 161, 233));
            e.Graphics.FillPath(wave, shape);
        }
    }
}
