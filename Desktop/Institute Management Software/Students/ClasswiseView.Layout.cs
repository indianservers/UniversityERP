using System.Data;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ClasswiseView
{
    private static readonly Color CanvasBlue = Color.FromArgb(230, 239, 253);
    private static readonly Color SurfaceBlue = Color.FromArgb(248, 251, 255);
    private static readonly Color RosterInk = Color.FromArgb(17, 28, 57);
    private static readonly Color ActionBlue = Color.FromArgb(0, 77, 244);
    private readonly HashSet<string> checkedStudents = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Image?> rosterPhotos = new(StringComparer.Ordinal);
    private readonly Label[] metrics = new Label[6];
    private DataTable? rosterRows;
    private RadDropDownList rosterStatus = null!;
    private RadGridView classOverview = null!;
    private RadButton listTab = null!;
    private RadButton summaryTab = null!;
    private RadButton sectionsTab = null!;
    private RadButton documentsTab = null!;
    private RadButton bulkTab = null!;
    private RadButton exportRoster = null!;
    private FlowLayoutPanel rosterPager = null!;
    private Label pageRange = null!;
    private readonly RadButton[] pageButtons = new RadButton[5];
    private RadButton firstPage = null!, previousPage = null!, nextPage = null!, lastPage = null!;
    private RadButton moreActions = null!;

    private void ConfigureRosterWorkspace(TableLayoutPanel layout, RadLabel heading, Panel workspace, Panel details)
    {
        Text = "Classwise Students - School ERP";
        ClientSize = new Size(1390, 780);
        MinimumSize = new Size(1020, 600);
        BackColor = CanvasBlue;
        layout.RowStyles.Clear();
        foreach (int height in new[] { 76, 78, 85, 68 })
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 54));
        layout.Padding = new Padding(15, 0, 15, 8);
        layout.BackColor = CanvasBlue;

        var banner = new Panel { Dock = DockStyle.Fill, BackColor = CanvasBlue };
        heading.Text = "Classwise Students";
        heading.Font = new Font("Segoe UI", 23F, FontStyle.Bold);
        heading.ForeColor = RosterInk;
        heading.Dock = DockStyle.None;
        heading.SetBounds(68, 7, 420, 42);
        var caption = RosterLabel("View and manage students by class, section and academic year", 10);
        caption.SetBounds(70, 45, 520, 23);
        var emblem = RosterLabel("\uE7BE", 26, false, Color.White);
        emblem.Font = new Font("Segoe MDL2 Assets", 23F);
        emblem.TextAlign = ContentAlignment.MiddleCenter;
        emblem.BackColor = Color.FromArgb(38, 137, 230);
        emblem.SetBounds(13, 15, 45, 46);
        var illustration = new Panel { Dock = DockStyle.Right, Width = 300 };
        illustration.Paint += PaintSchool;
        banner.Controls.AddRange([heading, caption, emblem, illustration]);
        layout.Controls.Add(banner, 0, 0);

        var filterBar = new TableLayoutPanel { Dock = DockStyle.Fill, RowCount = 1, ColumnCount = 6, Padding = new Padding(11, 7, 11, 8), BackColor = Color.FromArgb(239, 245, 255) };
        filterBar.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        foreach (float width in new[] { 15f, 17f, 16f, 15f, 37f })
            filterBar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, width));
        filterBar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 97));
        rosterStatus = new RadDropDownList { DropDownStyle = RadDropDownStyle.DropDownList, AccessibleName = "Status" };
        rosterStatus.Items.AddRange(new[] { "Active", "All Students", "Inactive", "Documents Pending" });
        rosterStatus.SelectedIndex = 0;
        rosterStatus.SelectedIndexChanged += (_, _) => ApplyRosterStatus();
        year.BackColor = Color.White;
        year.TextAlignment = ContentAlignment.MiddleLeft;
        year.Padding = new Padding(8, 0, 0, 0);
        lookupText.NullText = "Search by ID, admission no, name, mobile…";
        lookupText.TabIndex = 0;
        lookupStudent.Click += SearchRosterClick;
        lookupStudent.Text = "Search";
        PaintButton(lookupStudent, ActionBlue, Color.White);
        lookupStudent.Dock = DockStyle.Bottom;
        lookupStudent.Height = 35;
        AddFilter(filterBar, 0, "Academic Year", year);
        AddFilter(filterBar, 1, "Class / Course", course);
        AddFilter(filterBar, 2, "Section", section);
        AddFilter(filterBar, 3, "Status", rosterStatus);
        AddFilter(filterBar, 4, "", lookupText);
        filterBar.Controls.Add(lookupStudent, 5, 0);
        layout.Controls.Add(filterBar, 0, 1);

        var summary = new TableLayoutPanel { Dock = DockStyle.Fill, RowCount = 1, ColumnCount = 6, BackColor = SurfaceBlue, Margin = new Padding(0, 2, 0, 5) };
        string[] labels = ["Total Students", "Boys", "Girls", "Active", "Documents Pending", "Class Overview"];
        string[] icons = ["\uE716", "\uE77B", "\uE13D", "\uE73E", "\uE823", "\uE9D9"];
        Color[] accents = [Color.Indigo, ActionBlue, Color.DeepPink, Color.Green, Color.DarkOrange, ActionBlue];
        for (int i = 0; i < labels.Length; i++)
        {
            summary.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / labels.Length));
            var card = new Panel { Dock = DockStyle.Fill, Margin = new Padding(0, 0, 1, 0), BackColor = SurfaceBlue };
            var icon = RosterLabel(icons[i], 19, false, accents[i]);
            icon.Font = new Font("Segoe MDL2 Assets", 19F);
            icon.TextAlign = ContentAlignment.MiddleCenter;
            icon.BackColor = Color.FromArgb(27, accents[i]);
            icon.SetBounds(13, 14, 44, 43);
            var label = RosterLabel(labels[i], 9, true);
            label.SetBounds(66, 12, 144, 23);
            metrics[i] = RosterLabel(i == 5 ? "—" : "0", i == 5 ? 10 : 20, true);
            metrics[i].SetBounds(65, 34, 146, 33);
            card.Controls.AddRange([icon, label, metrics[i]]);
            if (i == 5)
            {
                foreach (var control in new Control[] { card, icon, label, metrics[i] })
                {
                    control.Cursor = Cursors.Hand;
                    control.Click += (_, _) => ShowRosterPanel(1);
                }
            }
            summary.Controls.Add(card, i, 0);
        }
        layout.Controls.Add(summary, 0, 2);

        var toolbar = new Panel { Dock = DockStyle.Fill, BackColor = SurfaceBlue, Margin = new Padding(0, 4, 0, 0), Padding = new Padding(9, 12, 9, 10) };
        var tabs = new FlowLayoutPanel { Dock = DockStyle.Fill, WrapContents = false };
        listTab = ToolbarButton(tabs, "Student List (0)", 128, () => ShowRosterPanel(0));
        summaryTab = ToolbarButton(tabs, "Class Summary", 120, () => ShowRosterPanel(1));
        sectionsTab = ToolbarButton(tabs, "Section Wise", 106, () => ShowRosterPanel(2));
        documentsTab = ToolbarButton(tabs, "Documents", 98, () => ShowRosterPanel(3));
        bulkTab = ToolbarButton(tabs, "Bulk Actions", 103, ShowBulkMenu);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 301, WrapContents = false };
        var add = ToolbarButton(actions, "+ Add Student", 117, () => (MdiParent as MainWindow)?.OpenPage(typeof(AddStudent)));
        PaintButton(add, Color.FromArgb(93, 25, 230), Color.White);
        ToolbarButton(actions, "Import", 69, () =>
        {
            if (MdiParent is MainWindow shell) shell.OpenLink(new DashboardLink { Kind = "setup-import", Caption = "Import Students" });
        });
        exportRoster = ToolbarButton(actions, "Export", 69, ExportRoster);
        moreActions = ToolbarButton(actions, "⋯", 30, ShowMoreMenu);
        moreActions.AccessibleName = "More roster actions";
        toolbar.Controls.AddRange([tabs, actions]);
        layout.Controls.Add(toolbar, 0, 3);

        details.Visible = false;
        details.BackColor = SurfaceBlue;
        workspace.Margin = Padding.Empty;
        workspace.BackColor = SurfaceBlue;
        ConfigureRosterGrid();
        classOverview = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, ShowGroupPanel = false, AllowAddNewRow = false,
            AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill, Visible = false };
        workspace.Controls.Add(classOverview);
        loadRoster.Visible = false;
        workspace.Controls.Add(loadRoster);
        layout.Controls.Add(workspace, 0, 4);

        var footer = new Panel { Dock = DockStyle.Fill, BackColor = SurfaceBlue, Margin = Padding.Empty, Padding = new Padding(10, 0, 10, 0) };
        status.TextAlignment = ContentAlignment.MiddleLeft;
        status.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
        lookupStatus.Dock = DockStyle.Right;
        lookupStatus.AutoSize = false;
        lookupStatus.Width = 305;
        lookupStatus.TextAlignment = ContentAlignment.MiddleRight;
        pageRange = RosterLabel("", 9, true);
        pageRange.Dock = DockStyle.Left;
        pageRange.Width = 252;
        rosterPager = CreateRosterPager();
        footer.Controls.AddRange([status, lookupStatus, rosterPager, pageRange]);
        lookupStatus.Width = 225;
        roster.PageChanged += (_, _) =>
        {
            UpdateRosterPager();
            UpdateNavigation();
        };
        layout.Controls.Add(footer, 0, 5);
        Controls.Add(layout);
        ShowRosterPanel(0);
        UpdateRosterSummary();
    }

    private FlowLayoutPanel CreateRosterPager()
    {
        var pager = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 465, WrapContents = false, Padding = new Padding(0, 7, 0, 0) };
        var label = RosterLabel("Rows per page", 9, true);
        label.Size = new Size(99, 34);
        var pageSize = new RadDropDownList { Width = 58, DropDownStyle = RadDropDownStyle.DropDownList, Margin = new Padding(0, 5, 7, 0) };
        pageSize.Items.AddRange(new[] { "10", "25", "50", "100" });
        pageSize.SelectedIndex = 1;
        pageSize.AccessibleName = "Rows per page";
        pageSize.SelectedIndexChanged += (_, _) =>
        {
            roster.MasterTemplate.PageSize = int.Parse(pageSize.Text, System.Globalization.CultureInfo.InvariantCulture);
            roster.MasterTemplate.MoveToPage(0);
            UpdateRosterPager();
        };
        pager.Controls.AddRange([label, pageSize]);
        firstPage = ToolbarButton(pager, "«", 26, () => roster.MasterTemplate.MoveToPage(0));
        previousPage = ToolbarButton(pager, "‹", 26, () => roster.MasterTemplate.MoveToPage(roster.MasterTemplate.PageIndex - 1));
        firstPage.AccessibleName = "First page";
        previousPage.AccessibleName = "Previous page";
        for (int i = 0; i < pageButtons.Length; i++)
        {
            int offset = i;
            pageButtons[i] = ToolbarButton(pager, "", 26, () => roster.MasterTemplate.MoveToPage(PageGroupStart() + offset));
        }
        nextPage = ToolbarButton(pager, "›", 26, () => roster.MasterTemplate.MoveToPage(roster.MasterTemplate.PageIndex + 1));
        lastPage = ToolbarButton(pager, "»", 26, () => roster.MasterTemplate.MoveToPage(roster.MasterTemplate.TotalPages - 1));
        nextPage.AccessibleName = "Next page";
        lastPage.AccessibleName = "Last page";
        return pager;
    }

    private int PageGroupStart() => Math.Max(0, roster.MasterTemplate.PageIndex) / pageButtons.Length * pageButtons.Length;

    private void UpdateRosterPager()
    {
        if (pageRange == null) return;
        var template = roster.MasterTemplate;
        int count = (roster.DataSource as DataView)?.Count ?? 0;
        if (roster.FilterDescriptors.Count > 0)
        {
            int originalPage = template.PageIndex;
            if (originalPage == template.TotalPages - 1)
                count = originalPage * template.PageSize + roster.ChildRows.Count;
            else
            {
                pageRange.Text = $"Page {originalPage + 1:N0} of {template.TotalPages:N0}";
                count = -1;
            }
        }
        int current = Math.Max(0, template.PageIndex);
        int first = current * template.PageSize + 1;
        if (count >= 0)
            pageRange.Text = count == 0 ? "" : $"Showing {first:N0}–{Math.Min(first + template.PageSize - 1, count):N0} of {count:N0} students";
        firstPage.Enabled = previousPage.Enabled = current > 0;
        nextPage.Enabled = lastPage.Enabled = current + 1 < template.TotalPages;
        for (int i = 0; i < pageButtons.Length; i++)
        {
            int page = PageGroupStart() + i;
            var button = pageButtons[i];
            button.Text = (page + 1).ToString();
            button.Enabled = page < template.TotalPages;
            PaintButton(button, page == current ? ActionBlue : Color.FromArgb(228, 237, 253), page == current ? Color.White : RosterInk);
        }
    }

    private static void AddFilter(TableLayoutPanel filters, int column, string caption, Control control)
    {
        var field = new Panel { Dock = DockStyle.Fill, Margin = new Padding(5, 0, 8, 2) };
        var label = RosterLabel(caption, 9, true);
        label.Dock = DockStyle.Top;
        label.Height = 22;
        control.Font = new Font("Segoe UI", 10F);
        control.Dock = DockStyle.Bottom;
        control.Height = 35;
        if (control is RadTextBox input) input.AutoSize = false;
        if (control is RadDropDownList dropdown) dropdown.AutoSize = false;
        field.Controls.AddRange([control, label]);
        filters.Controls.Add(field, column, 0);
    }

    private static Label RosterLabel(string text, float size, bool bold = false, Color? color = null) => new()
    {
        Text = text, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
        TextAlign = ContentAlignment.MiddleLeft, ForeColor = color ?? RosterInk, AutoEllipsis = true
    };

    private static RadButton ToolbarButton(FlowLayoutPanel panel, string text, int width, Action click)
    {
        var button = new RadButton { Text = text, Size = new Size(width, 35), Margin = new Padding(2, 2, 4, 2) };
        button.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
        PaintButton(button, Color.FromArgb(228, 237, 253), RosterInk);
        button.Click += (_, _) => click();
        panel.Controls.Add(button);
        return button;
    }

    private static void PaintButton(RadButton button, Color fill, Color ink)
    {
        button.ForeColor = ink;
        button.ButtonElement.ButtonFillElement.BackColor = fill;
        button.ButtonElement.ButtonFillElement.GradientStyle = GradientStyles.Solid;
    }

    private void ConfigureRosterGrid()
    {
        roster.Font = new Font("Segoe UI", 10F);
        roster.TableElement.RowHeight = 51;
        roster.TableElement.TableHeaderHeight = 37;
        roster.ShowRowHeaderColumn = false;
        roster.MasterTemplate.ShowHeaderCellButtons = true;
        roster.ShowFilteringRow = false;
        roster.EnablePaging = true;
        roster.MasterTemplate.PageSize = 25;
        var nativePager = roster.GridViewElement.PagingPanelElement;
        nativePager.ShowButtonsStripElement = false;
        nativePager.ShowTextBoxStripElement = false;
        nativePager.MinSize = Size.Empty;
        nativePager.MaxSize = new Size(0, 1);
        nativePager.Visibility = ElementVisibility.Collapsed;
        roster.Columns["Stud_ID"].HeaderText = "Student ID";
        roster.Columns["Stud_ID"].Width = 146;
        roster.Columns["Stud_Name"].HeaderText = "Student Name";
        roster.Columns["Stud_Name"].Width = 180;
        roster.Columns["Section"].Width = 74;
        roster.Columns["Sex"].Width = 88;
        roster.Columns["Section"].TextAlignment = ContentAlignment.MiddleCenter;
        roster.Columns["MobileNumber"].HeaderText = "Mobile";
        roster.Columns["MobileNumber"].Width = 129;
        roster.Columns["Signals"].IsVisible = false;
        roster.Columns.Insert(0, new GridViewTextBoxColumn("Checked") { HeaderText = "☐", Width = 37, AllowFiltering = false, AllowSort = false });
        roster.Columns.Insert(1, new GridViewTextBoxColumn("Portrait") { HeaderText = "Photo", Width = 64, AllowFiltering = false, AllowSort = false });
        roster.Columns.Add(new GridViewTextBoxColumn("Documents") { HeaderText = "Documents", Width = 103, AllowFiltering = false, AllowSort = false });
        roster.Columns.Add(new GridViewTextBoxColumn("RosterStatus") { HeaderText = "Status", FieldName = "RosterStatus", Width = 107 });
        roster.Columns.Add(new GridViewTextBoxColumn("ViewStudent") { HeaderText = "Actions", Width = 55, AllowFiltering = false, AllowSort = false });
        roster.Columns.Add(new GridViewTextBoxColumn("EditStudent") { HeaderText = "", Width = 36, AllowFiltering = false, AllowSort = false });
        roster.Columns.Add(new GridViewTextBoxColumn("ArchiveStudent") { HeaderText = "", Width = 36, AllowFiltering = false, AllowSort = false });
        roster.CellFormatting += FormatRosterCell;
        roster.ViewCellFormatting += (_, e) =>
        {
            if (e.CellElement is not GridHeaderCellElement cell) return;
            cell.DrawFill = true;
            cell.GradientStyle = GradientStyles.Solid;
            cell.BackColor = Color.FromArgb(218, 230, 252);
            cell.ForeColor = RosterInk;
        };
        roster.CellClick += RosterCellClick;
        roster.CellDoubleClick += (_, e) =>
        {
            if (e.Row is GridViewDataRowInfo { DataBoundItem: DataRowView row } &&
                e.Column?.Name is "Stud_ID" or "Stud_Name") OpenRosterProfile(row.Row);
        };
    }

    private void FormatRosterCell(object? sender, CellFormattingEventArgs e)
    {
        var cell = e.CellElement;
        if (cell.RowInfo is not GridViewDataRowInfo { DataBoundItem: DataRowView item }) return;
        DataRow row = item.Row;
        string id = LocalQuery.Text(row, "Stud_ID");
        cell.DrawFill = true;
        cell.GradientStyle = GradientStyles.Solid;
        cell.BackColor = cell.RowInfo.IsSelected ? Color.FromArgb(209, 227, 255) :
            cell.RowIndex % 2 == 0 ? SurfaceBlue : Color.FromArgb(240, 246, 254);
        cell.ForeColor = RosterInk;
        cell.Image = null;
        cell.ToolTipText = "";
        switch (cell.ColumnInfo.Name)
        {
            case "Checked":
                cell.Text = checkedStudents.Contains(id) ? "☑" : "☐";
                cell.ForeColor = ActionBlue;
                break;
            case "Portrait":
                cell.Text = "";
                cell.ImageAlignment = ContentAlignment.MiddleCenter;
                cell.Image = RosterPhoto(row, id);
                if (cell.Image == null) cell.Text = "◉";
                break;
            case "Section":
                cell.ForeColor = Color.Indigo;
                break;
            case "Documents":
                cell.Text = Convert.ToBoolean(row["MissingDocuments"]) ? "▤  Pending" : "▤  Recorded";
                cell.ForeColor = ActionBlue;
                break;
            case "RosterStatus":
                bool active = !Convert.ToBoolean(row["Inactive"]);
                cell.Text = active ? "●  Active" : "●  Inactive";
                cell.BackColor = active ? Color.FromArgb(211, 242, 224) : Color.FromArgb(241, 233, 230);
                cell.ForeColor = active ? Color.DarkGreen : Color.Maroon;
                break;
            case "ViewStudent":
                cell.Text = "View";
                cell.ToolTipText = "Open student profile";
                cell.ForeColor = ActionBlue;
                break;
            case "EditStudent":
                cell.Text = "✎";
                cell.ToolTipText = "Edit student";
                cell.ForeColor = ActionBlue;
                break;
            case "ArchiveStudent":
                cell.Text = "×";
                cell.ToolTipText = "Archive student";
                cell.ForeColor = Color.Firebrick;
                break;
        }
    }

    private Image? RosterPhoto(DataRow row, string id)
    {
        if (rosterPhotos.TryGetValue(id, out var cached)) return cached;
        using Image? image = StudentPhotoImage.Decode(FeeService.ReadPhotoBytes(row["Photo"]));
        Bitmap? thumbnail = null;
        if (image != null)
        {
            thumbnail = new Bitmap(38, 38);
            using var graphics = Graphics.FromImage(thumbnail);
            using var clip = new GraphicsPath();
            clip.AddEllipse(0, 0, 38, 38);
            graphics.SetClip(clip);
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            int edge = Math.Min(image.Width, image.Height);
            graphics.DrawImage(image, new Rectangle(0, 0, 38, 38),
                new Rectangle((image.Width - edge) / 2, (image.Height - edge) / 2, edge, edge), GraphicsUnit.Pixel);
        }
        return rosterPhotos[id] = thumbnail;
    }

    private void ClearRosterPhotos()
    {
        foreach (var image in rosterPhotos.Values) image?.Dispose();
        rosterPhotos.Clear();
    }

    private void SearchRosterClick(object? sender, EventArgs e)
    {
        if (course.Text.Length > 0) LoadClick(sender, e);
        else
        {
            ShowRosterPanel(0);
            ShowSelectedDetails();
            LookupClick(sender, e);
        }
    }

    private void ApplyRosterStatus()
    {
        if (rosterRows == null) return;
        string filter = rosterStatus.SelectedIndex switch
        {
            0 => "RosterStatus = 'Active'",
            2 => "RosterStatus = 'Inactive'",
            3 => "DocumentsPending = true",
            _ => ""
        };
        checkedStudents.Clear();
        roster.DataSource = new DataView(rosterRows) { RowFilter = filter };
        UpdateCompareAction();
        ShowRosterPanel(0);
        UpdateRosterSummary();
        UpdateNavigation();
    }

    private void UpdateRosterSummary()
    {
        var all = rosterRows?.Rows.Cast<DataRow>().ToArray() ?? [];
        int count = (roster.DataSource as DataView)?.Count ?? 0;
        metrics[0].Text = all.Length.ToString("N0");
        metrics[1].Text = all.Count(row => IsGender(row, "M", "Male")).ToString("N0");
        metrics[2].Text = all.Count(row => IsGender(row, "F", "Female")).ToString("N0");
        metrics[3].Text = all.Count(row => !Convert.ToBoolean(row["Inactive"])).ToString("N0");
        metrics[4].Text = all.Count(row => Convert.ToBoolean(row["MissingDocuments"])).ToString("N0");
        metrics[5].Text = course.Text.Length == 0 ? "—" : course.Text;
        listTab.Text = $"Student List ({count:N0})";
        exportRoster.Enabled = count > 0;
        status.Text = rosterRows != null && count == 0 ? "No students match this selection." : "";
        UpdateRosterPager();
    }

    private static bool IsGender(DataRow row, string shortName, string fullName)
    {
        string value = LocalQuery.Text(row, "Sex").Trim();
        return value.Equals(shortName, StringComparison.OrdinalIgnoreCase) || value.Equals(fullName, StringComparison.OrdinalIgnoreCase);
    }

    private void ShowRosterPanel(int tab)
    {
        foreach (var (button, index) in new[] { (listTab, 0), (summaryTab, 1), (sectionsTab, 2), (documentsTab, 3) })
            PaintButton(button, tab == index ? ActionBlue : Color.FromArgb(228, 237, 253), tab == index ? Color.White : RosterInk);
        roster.Visible = tab == 0;
        rosterPager.Visible = pageRange.Visible = tab == 0;
        classOverview.Visible = tab != 0;
        if (tab == 0)
        {
            classOverview.DataSource = null;
            return;
        }
        classOverview.BringToFront();
        var table = new DataTable();
        var rows = (roster.DataSource as DataView)?.Cast<DataRowView>().Select(item => item.Row).ToArray() ?? [];
        if (tab == 3)
        {
            foreach (string title in new[] { "Student ID", "Student Name", "Section", "Document Status", "Photo" }) table.Columns.Add(title);
            foreach (var row in rows)
                table.Rows.Add(row["Stud_ID"], row["Stud_Name"], row["Section"],
                    Convert.ToBoolean(row["MissingDocuments"]) ? "Pending" : "Recorded", Convert.ToBoolean(row["NoPhoto"]) ? "Missing" : "On file");
        }
        else
        {
            foreach (string title in new[] { tab == 1 ? "Class / Course" : "Section", "Students", "Boys", "Girls", "Active", "Documents Pending" })
                table.Columns.Add(title);
            foreach (var group in rows.GroupBy(row => LocalQuery.Text(row, tab == 1 ? "Course" : "Section")).OrderBy(group => group.Key))
                table.Rows.Add(group.Key, group.Count(), group.Count(row => IsGender(row, "M", "Male")),
                    group.Count(row => IsGender(row, "F", "Female")), group.Count(row => !Convert.ToBoolean(row["Inactive"])),
                    group.Count(row => Convert.ToBoolean(row["MissingDocuments"])));
        }
        classOverview.Columns.Clear();
        classOverview.DataSource = table;
    }

    private void ShowSelectedDetails()
    {
        var details = identity.Parent;
        details.Visible = true;
        details.BringToFront();
    }

    private void ShowBulkMenu() => ShowRosterMenu(bulkTab,
        ("Compare selected students", () => CompareStudentsClick(this, EventArgs.Empty), compareStudents.Enabled),
        ("Export roster", ExportRoster, exportRoster.Enabled),
        ("Clear selection", () => { checkedStudents.Clear(); roster.ClearSelection(); roster.Refresh(); UpdateCompareAction(); }, true));

    private void ShowMoreMenu() => ShowRosterMenu(moreActions,
        ("Show / hide student preview", () => { if (identity.Parent.Visible) identity.Parent.Visible = false; else ShowSelectedDetails(); }, true),
        ("Reload roster", () => LoadClick(this, EventArgs.Empty), loadRoster.Enabled));

    private static void ShowRosterMenu(Control anchor, params (string Text, Action Click, bool Enabled)[] items)
    {
        var menu = new ContextMenuStrip();
        foreach (var item in items)
        {
            var option = new ToolStripMenuItem(item.Text) { Enabled = item.Enabled };
            option.Click += (_, _) => item.Click();
            menu.Items.Add(option);
        }
        menu.Closed += (_, _) => menu.Dispose();
        menu.Show(anchor, new Point(0, anchor.Height));
    }

    private async void RosterCellClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Column?.Name == "Checked" && e.Row is GridViewTableHeaderRowInfo)
        {
            var ids = (roster.DataSource as DataView)?.Cast<DataRowView>().Select(row => LocalQuery.Text(row.Row, "Stud_ID")).ToArray() ?? [];
            bool alreadyChecked = ids.All(checkedStudents.Contains);
            checkedStudents.Clear();
            if (!alreadyChecked) checkedStudents.UnionWith(ids);
            roster.Refresh();
            UpdateCompareAction();
            return;
        }
        if (e.Row is not GridViewDataRowInfo { DataBoundItem: DataRowView item }) return;
        string id = LocalQuery.Text(item.Row, "Stud_ID");
        switch (e.Column?.Name)
        {
            case "Checked":
                if (!checkedStudents.Add(id)) checkedStudents.Remove(id);
                roster.Refresh();
                UpdateCompareAction();
                break;
            case "ViewStudent":
                OpenRosterProfile(item.Row);
                break;
            case "EditStudent":
                (MdiParent as MainWindow)?.OpenStudentEditor(id);
                break;
            case "Documents":
                ShowRosterPanel(3);
                break;
            case "ArchiveStudent":
                if (busy || MessageBox.Show(this, $"Archive student {id} and linked records? A recovery snapshot will be saved.",
                    "Archive Student", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                busy = true;
                try
                {
                    await StudentArchiveData.ArchiveAsync(id);
                    busy = false;
                    if (!IsDisposed) LoadClick(this, EventArgs.Empty);
                }
                catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException)
                {
                    busy = false;
                    if (!IsDisposed) status.Text = error.Message;
                }
                break;
        }
    }

    private void OpenRosterProfile(DataRow row) => (MdiParent as MainWindow)?.OpenStudentDetails(LocalQuery.Text(row, "Stud_ID"));

    private void ExportRoster()
    {
        if (roster.DataSource is not DataView { Count: > 0 } view) return;
        using var dialog = new SaveFileDialog { Filter = "CSV file|*.csv", FileName = "Classwise Students.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        static string Quote(string value)
        {
            if (value.Length > 0 && "=+-@\t\r\n".IndexOf(value[0]) >= 0) value = "'" + value;
            return "\"" + value.Replace("\"", "\"\"") + "\"";
        }
        try
        {
            using var output = new StreamWriter(dialog.FileName, false, new UTF8Encoding(true));
            output.WriteLine("Student ID,Student Name,Section,Gender,Mobile,Status");
            foreach (DataRowView item in view)
                output.WriteLine(string.Join(",", new[] { "Stud_ID", "Stud_Name", "Section", "Sex", "MobileNumber", "RosterStatus" }
                    .Select(column => Quote(LocalQuery.Text(item.Row, column)))));
            status.Text = $"Exported {view.Count:N0} students.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = error.Message;
        }
    }

    private static void PaintSchool(object? sender, PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        int floor = ((Control)sender!).Height - 2;
        using var grass = new SolidBrush(Color.FromArgb(133, 194, 163));
        using var wall = new SolidBrush(Color.FromArgb(251, 219, 173));
        using var tower = new SolidBrush(Color.FromArgb(255, 239, 206));
        using var roof = new SolidBrush(Color.FromArgb(232, 148, 120));
        using var glass = new SolidBrush(Color.FromArgb(148, 189, 215));
        g.FillEllipse(grass, 2, floor - 9, 294, 14);
        g.FillRectangle(wall, 66, floor - 35, 168, 31);
        g.FillRectangle(roof, 62, floor - 39, 176, 5);
        g.FillRectangle(tower, 122, floor - 55, 56, 52);
        g.FillPolygon(roof, new Point[] { new(116, floor - 53), new(150, floor - 73), new(184, floor - 53) });
        g.FillEllipse(glass, 146, floor - 59, 8, 8);
        g.FillRectangle(glass, 144, floor - 22, 12, 19);
        for (int x = 75; x < 232; x += 16)
        {
            if (x is >= 122 and < 178) continue;
            g.FillRectangle(glass, x, floor - 31, 7, 8);
            g.FillRectangle(glass, x, floor - 17, 7, 8);
        }
        foreach (int x in new[] { 27, 49, 249, 274 })
        {
            g.FillEllipse(grass, x, floor - 30, 12, 25);
            g.FillRectangle(roof, x + 5, floor - 13, 2, 9);
        }
    }
}
