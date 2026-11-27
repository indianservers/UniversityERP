using System.ComponentModel;
using System.Data;
using System.Drawing.Drawing2D;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SearchStudent
{
    private static readonly Color SearchBlue = Color.FromArgb(8, 94, 241);
    private static readonly Color SearchInk = Color.FromArgb(15, 34, 65);
    private static readonly Color SearchCanvas = Color.FromArgb(230, 239, 252);
    private static readonly Color SearchSurface = Color.FromArgb(248, 251, 255);
    private readonly Label[] searchCounts = new Label[5];
    private readonly RadButton[] searchPages = new RadButton[5];
    private readonly Dictionary<string, Bitmap?> searchPhotos = new(StringComparer.Ordinal);
    private readonly SemaphoreSlim photoSlots = new(4);
    private int photoGeneration;
    private Bitmap fallbackPhoto = null!;
    private Label searchRange = null!;
    private RadButton firstSearchPage = null!, previousSearchPage = null!, nextSearchPage = null!, lastSearchPage = null!;

    private void BuildSearchWorkspace()
    {
        BackColor = SearchCanvas;
        results = new RadGridView();
        fallbackPhoto = CreateSearchAvatar();
        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, Padding = new Padding(10, 9, 10, 9), ColumnCount = 2, RowCount = 1,
            BackColor = SearchCanvas
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 320));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(BuildSearchFilters(), 0, 0);
        layout.Controls.Add(BuildSearchResults(), 1, 0);
        Controls.Add(layout);
        Disposed += (_, _) =>
        {
            ClearSearchPhotos();
            fallbackPhoto.Dispose();
        };
    }

    private Control BuildSearchFilters()
    {
        var sidebar = new Panel { Dock = DockStyle.Fill, Margin = new Padding(0, 0, 10, 0), Padding = new Padding(12, 8, 12, 8), BackColor = SearchSurface };
        RoundSearchPanel(sidebar, 12);
        var header = new Panel { Dock = DockStyle.Top, Height = 44 };
        var title = SearchLabel("Search Filters", 12, true);
        title.Dock = DockStyle.Fill;
        var clear = SearchButton("Clear All", 75, (_, _) => ResetClick(this, EventArgs.Empty));
        clear.Dock = DockStyle.Right;
        header.Controls.AddRange([title, clear]);

        var scroller = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        var fields = new TableLayoutPanel
        {
            Dock = DockStyle.Top, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2, RowCount = 0, GrowStyle = TableLayoutPanelGrowStyle.AddRows
        };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 106));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        scroller.Controls.Add(fields);

        academicYear = SearchDropDown("Academic Year");
        admission = SearchInput("Enter admission number");
        studentId = SearchInput("Enter student ID");
        name = SearchInput("Enter student name");
        course = SearchChoice("All Classes");
        section = SearchChoice("All Sections");
        gender = SearchChoice("All");
        category = SearchChoice("All Categories");
        blood = SearchChoice("All Blood Groups");
        foreach (var (caption, input) in new (string, Control)[]
        {
            ("Academic Year", academicYear), ("Admission No.", admission), ("Student ID", studentId), ("Student Name", name),
            ("Class / Course", course), ("Section", section), ("Gender", gender), ("Category", category), ("Blood Group", blood)
        }) AddSearchField(fields, caption, input);

        var extras = new TableLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Dock = DockStyle.Top, ColumnCount = 2, RowCount = 0, Visible = false };
        extras.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 106));
        extras.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        var more = new RadButton { Text = "More Filters  ▾", Font = new Font("Segoe UI", 9F, FontStyle.Bold) };
        StyleSearchButton(more, false);
        more.Click += (_, _) =>
        {
            extras.Visible = !extras.Visible;
            more.Text = extras.Visible ? "More Filters  ▴" : "More Filters  ▾";
        };
        more.Dock = DockStyle.Fill;
        fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 47));
        int expander = fields.RowCount++;
        fields.Controls.Add(more, 0, expander);
        fields.SetColumnSpan(more, 2);
        fields.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        fields.Controls.Add(extras, 0, fields.RowCount++);
        fields.SetColumnSpan(extras, 2);
        quick = SearchInput("ID, admission, PEN, Aadhaar or name");
        pen = SearchInput();
        apaar = SearchInput();
        studentAadhar = SearchInput();
        fatherAadhar = SearchInput();
        motherAadhar = SearchInput();
        surname = SearchInput();
        father = SearchInput();
        mother = SearchInput();
        phone = SearchInput();
        village = SearchInput();
        seat = SearchChoice("All");
        subcategory = SearchChoice("All");
        hostel = SearchChoice("All");
        savedSearches = SearchDropDown("Saved searches");
        savedSearches.SelectedIndexChanged += SavedSearchChanged;
        presetName = SearchInput("Name this search");
        saveSearch = SearchButton("Save Search", 96, SaveSearchClick);
        saveSearch.Enabled = false;
        foreach (var (caption, input) in new (string, Control)[]
        {
            ("Quick Search", quick), ("PEN", pen), ("APAAR", apaar), ("Student Aadhaar", studentAadhar), ("Father Aadhaar", fatherAadhar),
            ("Mother Aadhaar", motherAadhar), ("Surname", surname), ("Father’s Name", father), ("Mother’s Name", mother),
            ("Phone", phone), ("Village / City", village), ("Seat Type", seat), ("Subcategory", subcategory), ("Hostel", hostel),
            ("Saved Searches", savedSearches), ("Save Filters", presetName), ("", saveSearch)
        }) AddSearchField(extras, caption, input);

        var commands = new TableLayoutPanel { Dock = DockStyle.Bottom, ColumnCount = 2, RowCount = 1, Height = 48, Padding = new Padding(0, 5, 0, 0) };
        commands.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        commands.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        commands.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        search = SearchButton("Search", 135, SearchClick, true);
        search.Enabled = false;
        reset = SearchButton("Reset", 135, ResetClick);
        search.Dock = reset.Dock = DockStyle.Fill;
        commands.Controls.Add(search, 0, 0);
        commands.Controls.Add(reset, 1, 0);
        sidebar.Controls.AddRange([scroller, commands, header]);
        return sidebar;
    }

    private Control BuildSearchResults()
    {
        var content = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, BackColor = SearchSurface, Padding = new Padding(10, 6, 10, 5)
        };
        RoundSearchPanel(content, 12);
        content.RowStyles.Add(new RowStyle(SizeType.Absolute, 58));
        content.RowStyles.Add(new RowStyle(SizeType.Absolute, 79));
        content.RowStyles.Add(new RowStyle(SizeType.Absolute, 43));
        content.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        content.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));

        var heading = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(239, 246, 255) };
        var title = SearchLabel("Search Student", 18, true);
        title.SetBounds(59, 2, 280, 30);
        var subtitle = SearchLabel("Find students using multiple filters", 9);
        subtitle.SetBounds(61, 32, 285, 19);
        var badge = SearchLabel("\uE716", 20, false, SearchBlue);
        badge.Font = new Font("Segoe MDL2 Assets", 19F);
        badge.TextAlign = ContentAlignment.MiddleCenter;
        badge.BackColor = Color.FromArgb(222, 237, 252);
        badge.SetBounds(9, 5, 40, 42);
        var output = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 192, WrapContents = false, Padding = new Padding(0, 9, 0, 0) };
        var export = new RadDropDownButton { Text = "Export", Size = new Size(88, 32) };
        exportCsv = new RadMenuItem("CSV") { Enabled = false };
        exportCsv.Click += ExportCsvClick;
        exportExcel = new RadMenuItem("Excel") { Enabled = false };
        exportExcel.Click += ExportExcelClick;
        exportSelected = new RadMenuItem("Selected CSV") { Enabled = false };
        exportSelected.Click += ExportSelectedClick;
        export.Items.AddRange(exportExcel, exportCsv, exportSelected);
        printResults = SearchButton("Print", 81, PrintResultsClick);
        printResults.Enabled = false;
        output.Controls.AddRange([export, printResults]);
        heading.Controls.AddRange([badge, title, subtitle, output]);
        content.Controls.Add(heading, 0, 0);

        var cards = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 5, RowCount = 1 };
        cards.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        string[] names = ["Total Students", "Active", "Pending", "Boys", "Girls"];
        string[] icons = ["\uE716", "\uE73E", "\uE823", "♂", "♀"];
        Color[] colors = [SearchBlue, Color.SeaGreen, Color.DarkOrange, Color.DodgerBlue, Color.DeepPink];
        for (int i = 0; i < names.Length; i++)
        {
            cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 20));
            var card = new Panel { Dock = DockStyle.Fill, BackColor = Color.White, Margin = new Padding(2, 7, 5, 5) };
            RoundSearchPanel(card, 9);
            var icon = SearchLabel(icons[i], 20, false, colors[i]);
            if (i < 3) icon.Font = new Font("Segoe MDL2 Assets", 19F);
            icon.TextAlign = ContentAlignment.MiddleCenter;
            icon.BackColor = Color.FromArgb(35, colors[i]);
            icon.SetBounds(8, 9, 41, 46);
            searchCounts[i] = SearchLabel("0", 17, true);
            searchCounts[i].SetBounds(57, 7, 88, 27);
            var caption = SearchLabel(names[i], 9);
            caption.SetBounds(57, 34, 92, 20);
            if (i == 2)
            {
                caption.AccessibleDescription = "Students with incomplete identity documents";
            }
            card.Controls.AddRange([icon, searchCounts[i], caption]);
            cards.Controls.Add(card, i, 0);
        }
        content.Controls.Add(cards, 0, 1);

        var toolbar = new Panel { Dock = DockStyle.Fill };
        total = new RadLabel { Text = "Showing 0 students", Dock = DockStyle.Fill, AutoSize = false, Font = new Font("Segoe UI", 10F, FontStyle.Bold) };
        total.TextAlignment = ContentAlignment.MiddleLeft;
        var viewBar = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 450, WrapContents = false, Padding = new Padding(0, 4, 0, 0) };
        resultView = SearchDropDown("Results view", 111);
        resultView.Items.AddRange(new[] { "Table", "By Class", "Compact" });
        resultView.SelectedIndex = 0;
        resultView.SelectedIndexChanged += ResultViewChanged;
        chooseColumns = new RadDropDownButton { Text = "Columns", Size = new Size(80, 28) };
        chooseColumns.Click += ChooseColumnsClick;
        var sort = SearchDropDown("Sort results", 187);
        sort.Items.AddRange(new[] { "Student Name (A – Z)", "Student Name (Z – A)", "Admission Number", "Student ID", "Class / Course" });
        sort.SelectedIndex = 0;
        sort.SelectedIndexChanged += (_, _) =>
        {
            string[] keys = ["Stud_Name", "Stud_Name", "AdmnNo", "Stud_ID", "Course"];
            int index = sort.SelectedIndex;
            if (index < 0) return;
            results.SortDescriptors.Clear();
            results.SortDescriptors.Add(keys[index], index == 1 ? ListSortDirection.Descending : ListSortDirection.Ascending);
        };
        var viewLabel = SearchLabel("View", 9, true);
        viewLabel.Size = new Size(39, 28);
        viewBar.Controls.AddRange([viewLabel, resultView, chooseColumns, sort]);
        toolbar.Controls.AddRange([total, viewBar]);
        content.Controls.Add(toolbar, 0, 2);

        ConfigureSearchGrid();
        content.Controls.Add(results, 0, 3);
        content.Controls.Add(BuildSearchFooter(), 0, 4);
        UpdateSearchPager();
        return content;
    }

    private void ConfigureSearchGrid()
    {
        results.Dock = DockStyle.Fill;
        results.AutoGenerateColumns = false;
        results.ReadOnly = true;
        results.AllowAddNewRow = false;
        results.ShowGroupPanel = false;
        results.ShowRowHeaderColumn = false;
        results.EnableGrouping = true;
        results.EnableFiltering = true;
        results.ShowFilteringRow = false;
        results.MasterTemplate.ShowHeaderCellButtons = true;
        results.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        results.MultiSelect = true;
        results.SelectionMode = GridViewSelectionMode.FullRowSelect;
        results.Font = new Font("Segoe UI", 9F);
        results.TableElement.RowHeight = 47;
        results.TableElement.TableHeaderHeight = 34;
        results.EnablePaging = true;
        results.MasterTemplate.PageSize = 25;
        HideNativeSearchPager();
        results.Columns.Add(new GridViewTextBoxColumn("Photo") { HeaderText = "Photo", Width = 55, AllowFiltering = false, AllowSort = false });
        foreach (var (key, title, width, visible) in new (string, string, int, bool)[]
        {
            ("AdmnNo", "Admission No.", 110, true), ("Stud_ID", "Student ID", 128, true), ("Stud_Name", "Student Name", 150, true),
            ("Course", "Class", 72, true), ("Section", "Section", 62, true), ("Sex", "Gender", 64, true),
            ("Category", "Category", 78, true), ("RosterStatus", "Status", 68, true), ("Father_Name", "Father’s Name", 125, false),
            ("MobileNumber", "Mobile", 105, false), ("Hostel", "Hostel", 65, false), ("BloodGroup", "Blood Group", 83, false),
            ("Mother_Name", "Mother’s Name", 125, false), ("Address", "Address", 155, false)
        }) results.Columns.Add(new GridViewTextBoxColumn(key) { HeaderText = title, FieldName = key, Width = width, IsVisible = visible });
        foreach (var (key, label, width) in new[] { ("Preview", "Preview", 65), ("Edit", "Edit", 42), ("More", "⋯", 35) })
            results.Columns.Add(new GridViewCommandColumn(key) { HeaderText = key == "Preview" ? "Actions" : "",
                UseDefaultText = true, DefaultText = label, Width = width, AllowFiltering = false, AllowSort = false });
        results.SelectionChanged += ResultsSelectionChanged;
        results.CommandCellClick += PreviewStudentClick;
        results.PageChanged += (_, _) => UpdateSearchPager();
        results.FilterChanged += (_, _) => { UpdateSearchPager(); UpdateExportActions(); };
        results.CellFormatting += FormatSearchCell;
        results.ViewCellFormatting += (_, e) =>
        {
            if (e.CellElement is not GridHeaderCellElement cell) return;
            cell.DrawFill = true;
            cell.GradientStyle = GradientStyles.Solid;
            cell.BackColor = Color.FromArgb(218, 231, 252);
            cell.ForeColor = SearchInk;
        };
    }

    private Control BuildSearchFooter()
    {
        var footer = new Panel { Dock = DockStyle.Fill };
        searchRange = SearchLabel("", 9, true);
        searchRange.Dock = DockStyle.Left;
        searchRange.Width = 188;
        status = new RadLabel { Dock = DockStyle.Fill, AutoSize = false, Text = "Loading search filters…" };
        status.TextAlignment = ContentAlignment.MiddleLeft;
        var pager = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 421, WrapContents = false, Padding = new Padding(0, 5, 0, 0) };
        var rowsLabel = SearchLabel("Rows per page", 9);
        rowsLabel.Size = new Size(89, 32);
        var rows = SearchDropDown("Rows per page", 49);
        rows.Items.AddRange(new[] { "10", "25", "50", "100" });
        rows.SelectedIndex = 1;
        rows.SelectedIndexChanged += (_, _) =>
        {
            results.MasterTemplate.PageSize = int.Parse(rows.Text, System.Globalization.CultureInfo.InvariantCulture);
            results.MasterTemplate.MoveToPage(0);
            UpdateSearchPager();
        };
        pager.Controls.AddRange([rowsLabel, rows]);
        RadButton PageButton(string text, string caption, Action click)
        {
            var button = SearchButton(text, 25, (_, _) => click());
            button.Margin = new Padding(2, 2, 2, 2);
            button.AccessibleName = caption;
            pager.Controls.Add(button);
            return button;
        }
        firstSearchPage = PageButton("«", "First page", () => results.MasterTemplate.MoveToPage(0));
        previousSearchPage = PageButton("‹", "Previous page", () => results.MasterTemplate.MoveToPage(results.MasterTemplate.PageIndex - 1));
        for (int i = 0; i < searchPages.Length; i++)
        {
            int offset = i;
            searchPages[i] = PageButton("", "", () => results.MasterTemplate.MoveToPage(SearchPageGroup() + offset));
        }
        nextSearchPage = PageButton("›", "Next page", () => results.MasterTemplate.MoveToPage(results.MasterTemplate.PageIndex + 1));
        lastSearchPage = PageButton("»", "Last page", () => results.MasterTemplate.MoveToPage(results.MasterTemplate.TotalPages - 1));
        footer.Controls.AddRange([status, pager, searchRange]);
        return footer;
    }

    private int SearchPageGroup() => Math.Max(0, results.MasterTemplate.PageIndex) / searchPages.Length * searchPages.Length;

    private void UpdateSearchPager()
    {
        if (searchRange == null || lastSearchPage == null || !results.EnablePaging) return;
        var template = results.MasterTemplate;
        int page = Math.Max(0, template.PageIndex);
        int count = (results.DataSource as DataTable)?.Rows.Count ?? 0;
        int first = page * template.PageSize + 1;
        searchRange.Text = count == 0 || template.TotalPages == 0 ? "" : results.FilterDescriptors.Count == 0
            ? $"Showing {first:N0}–{Math.Min(first + template.PageSize - 1, count):N0} of {count:N0}"
            : $"Page {page + 1:N0} of {template.TotalPages:N0}";
        firstSearchPage.Enabled = previousSearchPage.Enabled = page > 0;
        nextSearchPage.Enabled = lastSearchPage.Enabled = page + 1 < template.TotalPages;
        for (int i = 0; i < searchPages.Length; i++)
        {
            int index = SearchPageGroup() + i;
            searchPages[i].Text = (index + 1).ToString();
            searchPages[i].AccessibleName = $"Page {index + 1}";
            searchPages[i].Enabled = count > 0 && index < template.TotalPages;
            StyleSearchButton(searchPages[i], index == page && count > 0);
        }
    }

    private void HideNativeSearchPager()
    {
        var pager = results.GridViewElement.PagingPanelElement;
        pager.ShowButtonsStripElement = false;
        pager.ShowTextBoxStripElement = false;
        pager.MinSize = Size.Empty;
        pager.MaxSize = new Size(0, 1);
        pager.Visibility = ElementVisibility.Collapsed;
    }

    private void WithoutPaging(Action action)
    {
        int page = results.MasterTemplate.PageIndex;
        results.EnablePaging = false;
        try { action(); }
        finally
        {
            results.EnablePaging = true;
            HideNativeSearchPager();
            results.MasterTemplate.MoveToPage(page);
            UpdateSearchPager();
        }
    }

    private void UpdateSearchSummary()
    {
        var rows = (results.DataSource as DataTable)?.Rows.Cast<DataRow>().ToArray() ?? [];
        int[] counts = [rows.Length,
            rows.Count(row => LocalQuery.Text(row, "RosterStatus") == "Active"),
            rows.Count(row => LocalQuery.Text(row, "RosterStatus") == "Pending"),
            rows.Count(row => SearchGender(row, "M", "Male")),
            rows.Count(row => SearchGender(row, "F", "Female"))];
        for (int i = 0; i < counts.Length; i++) searchCounts[i].Text = counts[i].ToString("N0");
        total.Text = $"Showing {rows.Length:N0} students";
        UpdateSearchPager();
    }

    private static bool SearchGender(DataRow row, string shortName, string fullName)
    {
        string value = LocalQuery.Text(row, "Sex").Trim();
        return value.Equals(shortName, StringComparison.OrdinalIgnoreCase) || value.Equals(fullName, StringComparison.OrdinalIgnoreCase);
    }

    private void FormatSearchCell(object? sender, CellFormattingEventArgs e)
    {
        var cell = e.CellElement;
        if (cell.RowInfo.DataBoundItem is not DataRowView record) return;
        cell.ForeColor = SearchInk;
        cell.DrawFill = true;
        cell.GradientStyle = GradientStyles.Solid;
        cell.BackColor = cell.RowInfo.IsSelected ? Color.FromArgb(215, 232, 255)
            : cell.RowIndex % 2 == 0 ? Color.White : Color.FromArgb(243, 247, 253);
        if (cell.ColumnInfo.Name == "RosterStatus")
        {
            (cell.BackColor, cell.ForeColor) = LocalQuery.Text(record.Row, "RosterStatus") switch
            {
                "Active" => (Color.FromArgb(215, 245, 224), Color.DarkGreen),
                "Pending" => (Color.FromArgb(255, 237, 205), Color.SaddleBrown),
                _ => (Color.FromArgb(240, 239, 242), Color.DimGray)
            };
        }
        if (cell is GridCommandCellElement command)
        {
            command.CommandButton.Margin = new Padding(2, 7, 2, 7);
            command.CommandButton.ForeColor = SearchBlue;
            command.CommandButton.ButtonFillElement.BackColor = Color.FromArgb(230, 240, 255);
            command.CommandButton.ButtonFillElement.GradientStyle = GradientStyles.Solid;
        }
        if (cell.ColumnInfo.Name != "Photo") return;
        string id = LocalQuery.Text(record.Row, "Stud_ID");
        cell.ImageAlignment = ContentAlignment.MiddleCenter;
        cell.Image = null;
        cell.Text = "";
        if (resultView.SelectedIndex == 2 || id.Length == 0) return;
        cell.Image = fallbackPhoto;
        if (searchPhotos.TryGetValue(id, out var image))
        {
            cell.Image = image ?? fallbackPhoto;
        }
        else if (IsHandleCreated)
        {
            searchPhotos[id] = null;
            int generation = photoGeneration;
            BeginInvoke(new Action(() => LoadSearchPhoto(id, generation)));
        }
    }

    private async void LoadSearchPhoto(string id, int generation)
    {
        await photoSlots.WaitAsync();
        try
        {
            if (IsDisposed || generation != photoGeneration) return;
            var bytes = await StudentEditData.LoadPhotoAsync(id);
            if (IsDisposed || generation != photoGeneration) return;
            using var image = StudentPhotoImage.Decode(bytes);
            if (image == null) return;
            var thumbnail = new Bitmap(36, 36);
            using var graphics = Graphics.FromImage(thumbnail);
            using var clipping = new GraphicsPath();
            clipping.AddEllipse(0, 0, 36, 36);
            graphics.SetClip(clipping);
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            int edge = Math.Min(image.Width, image.Height);
            graphics.DrawImage(image, new Rectangle(0, 0, 36, 36),
                new Rectangle((image.Width - edge) / 2, (image.Height - edge) / 2, edge, edge), GraphicsUnit.Pixel);
            searchPhotos[id] = thumbnail;
            results.Refresh();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { }
        finally { photoSlots.Release(); }
    }

    private static Bitmap CreateSearchAvatar()
    {
        var avatar = new Bitmap(34, 34);
        using var graphics = Graphics.FromImage(avatar);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var background = new SolidBrush(Color.FromArgb(228, 238, 252));
        using var foreground = new SolidBrush(Color.FromArgb(110, 151, 201));
        graphics.FillEllipse(background, 0, 0, 34, 34);
        graphics.FillEllipse(foreground, 12, 7, 10, 10);
        graphics.FillEllipse(foreground, 8, 19, 18, 9);
        return avatar;
    }

    private static void RoundSearchPanel(Control panel, int radius)
    {
        panel.SizeChanged += (_, _) =>
        {
            if (panel.Width <= radius * 2 || panel.Height <= radius * 2) return;
            using var shape = new GraphicsPath();
            int diameter = radius * 2;
            shape.AddArc(0, 0, diameter, diameter, 180, 90);
            shape.AddArc(panel.Width - diameter, 0, diameter, diameter, 270, 90);
            shape.AddArc(panel.Width - diameter, panel.Height - diameter, diameter, diameter, 0, 90);
            shape.AddArc(0, panel.Height - diameter, diameter, diameter, 90, 90);
            shape.CloseFigure();
            panel.Region = new Region(shape);
        };
    }

    private void ClearSearchPhotos()
    {
        photoGeneration++;
        foreach (var image in searchPhotos.Values) image?.Dispose();
        searchPhotos.Clear();
    }

    private void ShowStudentActions(MainWindow shell, string id)
    {
        var menu = new ContextMenuStrip();
        menu.Items.Add("Open Student Profile", null, (_, _) => shell.OpenStudentDetails(id));
        menu.Items.Add("Edit Student", null, (_, _) => shell.OpenStudentEditor(id));
        menu.Items.Add("Copy Student ID", null, (_, _) => Clipboard.SetText(id));
        menu.Closed += (_, _) => menu.Dispose();
        menu.Show(Cursor.Position);
    }

    private string ReadAcademicYear() => academicYear.SelectedIndex > 0 ? academicYear.Text : "";

    private void SelectAcademicYear(string year)
    {
        for (int i = 1; i < academicYear.Items.Count; i++)
        {
            if (academicYear.Items[i].Text != year) continue;
            academicYear.SelectedIndex = i;
            return;
        }
        if (academicYear.Items.Count > 0) academicYear.SelectedIndex = 0;
    }

    private static void AddSearchField(TableLayoutPanel table, string title, Control input)
    {
        int row = table.RowCount++;
        table.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        var label = SearchLabel(title, 9, true);
        label.Dock = DockStyle.Fill;
        input.Dock = DockStyle.Fill;
        input.Margin = new Padding(2, 3, 2, 3);
        if (title.Length > 0) input.AccessibleName = title;
        table.Controls.Add(label, 0, row);
        table.Controls.Add(input, 1, row);
    }

    private RadTextBox SearchInput(string placeholder = "")
    {
        var input = new RadTextBox { NullText = placeholder, AutoSize = false };
        input.KeyDown += QuickKeyDown;
        return input;
    }

    private static RadDropDownList SearchDropDown(string label, int width = 100) => new()
    {
        AccessibleName = label, Width = width, Height = 28, AutoSize = false, DropDownStyle = RadDropDownStyle.DropDownList
    };

    private static RadCheckedDropDownList SearchChoice(string placeholder) => new() { NullText = placeholder };

    private static Label SearchLabel(string text, float size, bool bold = false, Color? color = null) => new()
    {
        Text = text, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true,
        ForeColor = color ?? SearchInk, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular)
    };

    private static RadButton SearchButton(string text, int width, EventHandler click, bool primary = false)
    {
        var button = new RadButton { Text = text, Size = new Size(width, 32), Font = new Font("Segoe UI", 9F, FontStyle.Bold) };
        StyleSearchButton(button, primary);
        button.Click += click;
        return button;
    }

    private static void StyleSearchButton(RadButton button, bool primary)
    {
        button.ForeColor = primary ? Color.White : SearchInk;
        button.ButtonElement.ButtonFillElement.BackColor = primary ? SearchBlue : Color.FromArgb(231, 241, 255);
        button.ButtonElement.ButtonFillElement.GradientStyle = GradientStyles.Solid;
    }
}
