using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class BrowserStudents : RadForm
{
    private ClassAttendanceData.Scope[] scopes = [];
    private DataTable? roster;
    private (string Course, string Section)? selectedScope;
    private bool rebuildingTree;
    private bool filteringClasses;
    private readonly HashSet<string> expandedClasses = new(StringComparer.Ordinal);
    private int request;
    private DataRow? displayedStudent;
    private Dictionary<(string Course, string Section), int> scopeCounts = new();

    public BrowserStudents() => InitializeComponent();

    private async void LoadScopes(object? sender, EventArgs e) => await ReloadScopesAsync();

    private async Task ReloadScopesAsync()
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        try
        {
            var metadata = await ClassAttendanceData.LoadMetadataAsync();
            var counts = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT Course, Section, COUNT(*) AS StudentCount FROM studfulldetails GROUP BY Course, Section
                """));
            if (IsDisposed) return;
            scopes = metadata.Scopes;
            scopeCounts = counts.Rows.Cast<DataRow>().GroupBy(row => (LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section")))
                .ToDictionary(group => group.Key, group => group.Sum(row => Convert.ToInt32(row["StudentCount"])));
            year.Text = $"Academic Year\n{metadata.CurrentYear}";
            if (selectedScope is { } selected &&
                !scopes.Any(scope => scope.Course == selected.Course &&
                    (selected.Section.Length == 0 || scope.Section == selected.Section)))
            {
                selectedScope = null;
                request++;
                roster = null;
                ShowStudents(this, EventArgs.Empty);
                rosterHeading.Text = "Students";
            }
            if (selectedScope == null && scopes.Length > 0)
            {
                var initial = scopes.Where(scope => scope.Section.Length > 0 &&
                    scopeCounts.TryGetValue((scope.Course, scope.Section), out int count) && count > 0).DefaultIfEmpty(scopes[0]).First();
                selectedScope = (initial.Course, initial.Section);
            }
            RebuildTree(this, EventArgs.Empty);
            if (selectedScope is { } current) await LoadRosterAsync(current);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) refresh.Enabled = true;
        }
    }

    private void RebuildTree(object? sender, EventArgs e)
    {
        rebuildingTree = true;
        try { BuildTree(); }
        finally { rebuildingTree = false; }
    }

    private void BuildTree()
    {
        if (!filteringClasses)
            foreach (RadTreeNode existing in classTree.Nodes)
                if (existing.Tag is ValueTuple<string, string> scope)
                {
                    if (existing.Expanded) expandedClasses.Add(scope.Item1);
                    else expandedClasses.Remove(scope.Item1);
                }
        classTree.Nodes.Clear();
        string query = classSearch.Text;
        filteringClasses = query.Length > 0;
        RadTreeNode? reselect = null;
        foreach (var group in scopes.GroupBy(scope => scope.Course))
        {
            var sections = group.Where(scope => scope.Section.Length > 0).ToArray();
            if (!Matches(group.Key, query) && !sections.Any(scope => Matches(scope.Section, query))) continue;
            int classCount = scopeCounts.Where(pair => pair.Key.Course == group.Key).Sum(pair => pair.Value);
            var node = new RadTreeNode($"▰  {group.Key}    {classCount:N0}") { Tag = (group.Key, "") };
            if (sections.Length == 0)
                node.Nodes.Add(new RadTreeNode("No sections configured.") { Enabled = false });
            foreach (var scope in sections)
            {
                scopeCounts.TryGetValue((scope.Course, scope.Section), out int count);
                var child = new RadTreeNode($"•  {scope.Section}    {count:N0}") { Tag = (scope.Course, scope.Section) };
                node.Nodes.Add(child);
                if (Equals(child.Tag, selectedScope)) reselect = child;
            }
            if (Equals(node.Tag, selectedScope)) reselect = node;
            classTree.Nodes.Add(node);
            if (filteringClasses || expandedClasses.Contains(group.Key) || selectedScope == null) node.Expand();
        }
        if (classTree.Nodes.Count == 0)
            classTree.Nodes.Add(new RadTreeNode("No classes found.") { Enabled = false });
        if (selectedScope == null)
            status.Text = "Select a class or section.";
        if (reselect != null)
        {
            reselect.Parent?.Expand();
            classTree.SelectedNode = reselect;
        }
    }

    private async void ClassSelected(object? sender, RadTreeViewEventArgs e)
    {
        if (rebuildingTree || classTree.SelectedNode?.Tag is not ValueTuple<string, string> scope) return;
        selectedScope = scope;
        expandedClasses.Add(scope.Item1);
        (classTree.SelectedNode.Parent ?? classTree.SelectedNode).Expand();
        roster = null;
        browserFilter = 0;
        studentSearch.Clear();
        await LoadRosterAsync(scope);
    }

    private async void RefreshClick(object? sender, EventArgs e) => await ReloadScopesAsync();

    private async Task LoadRosterAsync((string Course, string Section) scope)
    {
        int version = ++request;
        roster = null;
        ShowStudents(this, EventArgs.Empty);
        ClearBrowserThumbnails();
        string title = scope.Item2.Length == 0 ? $"⌂  ›  {scope.Item1}" : $"⌂  ›  {scope.Item1}  ›  Section {scope.Item2}";
        rosterHeading.Text = title;
        status.Text = $"Loading {scope.Item1} roster…";
        try
        {
            var result = await LocalQuery.RunAsync(async db =>
            {
                var columns = await LocalQuery.ReadAsync(db, "SHOW COLUMNS FROM studfulldetails").ConfigureAwait(false);
                var fields = new HashSet<string>(columns.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Field")),
                    StringComparer.OrdinalIgnoreCase);
                string Column(string field) => fields.Contains(field) ? $"s.`{field}`" : "NULL";
                string[] extras = ["SecondName", "SurName", "Dob", "BloodGroup", "APAAR_Number", "Student_Aadhar_Number", "PEN",
                    "Res_Door_no", "Res_Street", "Res_City", "Res_State"];
                string projection = string.Join(", ", extras.Select(field => $"{Column(field)} AS `{field}`"));
                string photo = await LocalQuery.HasColumnAsync(db, "studentimages", "Photo").ConfigureAwait(false)
                    ? "(SELECT p.Photo FROM studentimages p WHERE p.Stud_ID=s.Stud_ID ORDER BY p.id DESC LIMIT 1)"
                    : "NULL";
                return await LocalQuery.ReadAsync(db, $"""
                    SELECT s.Stud_ID, s.Stud_Name, s.Course, s.Section, s.Father_Name, s.Mother_Name, s.MobileNumber, s.AdmnNo, s.Sex,
                           {projection}, COALESCE({Column("Deactive")},0)<>0 AS Inactive, {photo} AS Photo
                    FROM studfulldetails s
                    WHERE s.Course=@course AND (@section='' OR s.Section=@section)
                    ORDER BY s.Stud_Name,s.Stud_ID
                    """, ("@course", scope.Course), ("@section", scope.Section)).ConfigureAwait(false);
            });
            if (IsDisposed || version != request) return;
            roster = result;
            ShowStudents(this, EventArgs.Empty);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == request) status.Text = error.Message;
        }
    }

    private void ShowStudents(object? sender, EventArgs e)
    {
        var visible = roster?.Clone();
        string query = studentSearch.Text.Trim();
        if (roster != null && visible != null)
            foreach (DataRow row in roster.Rows)
            {
                string name = string.Join(" ", new[] { "Stud_Name", "SecondName", "SurName" }
                    .Select(field => LocalQuery.Text(row, field).Trim()).Where(part => part.Length > 0));
                string mobile = LocalQuery.Text(row, "MobileNumber");
                string searchable = string.Join(" ", LocalQuery.Text(row, "Stud_ID"), name,
                    LocalQuery.Text(row, "Father_Name"), LocalQuery.Text(row, "Mother_Name"),
                    mobile, LocalQuery.Text(row, "AdmnNo"), LocalQuery.Text(row, "Section"));
                if (Matches(searchable, query) && BrowserFilterMatches(row, browserFilter))
                    visible.ImportRow(row);
            }
        studentGrid.DataSource = visible;
        studentGrid.MasterTemplate.MoveToPage(0);
        UpdateBrowserSummary();
        StudentSelected(this, EventArgs.Empty);
        status.Text = roster == null ? "" : visible?.Rows.Count == 0 ? "No students found." : "";
        UpdateBrowserPager();
    }

    private static bool Matches(string value, string query) => value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;

    private DataRow? SelectedStudent => (studentGrid.CurrentRow?.DataBoundItem as DataRowView)?.Row;

    private void StudentSelected(object? sender, EventArgs e)
    {
        var row = SelectedStudent;
        if (ReferenceEquals(row, displayedStudent)) return;
        displayedStudent = row;
        openProfile.Enabled = row != null;
        callStudent.Enabled = messageStudent.Enabled = GetPhoneUri(row) != null;
        PresentBrowserStudent(row);
    }

    private void SetPhoto(Image? image)
    {
        var previous = studentPhoto.Image;
        studentPhoto.Image = image;
        previous?.Dispose();
    }

    private void BrowserClosed(object? sender, FormClosedEventArgs e)
    {
        SetPhoto(null);
        ClearBrowserThumbnails();
    }

    private static Uri? GetPhoneUri(DataRow? row)
    {
        if (row == null) return null;
        string number = new(LocalQuery.Text(row, "MobileNumber")
            .Where(character => character is >= '0' and <= '9' or '+').ToArray());
        string digits = number.TrimStart('+');
        return digits.Length >= 6 && !digits.Contains('+') && number.Length - digits.Length <= 1
            ? new Uri("tel:" + number) : null;
    }

    private void CallStudentClick(object? sender, EventArgs e)
    {
        if (GetPhoneUri(SelectedStudent) is not { } uri) return;
        try
        {
            using var dialer = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri)
            {
                UseShellExecute = true
            });
        }
        catch (System.ComponentModel.Win32Exception)
        {
            status.Text = "Windows could not open a calling app.";
        }
    }

    private void OpenProfileClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell && SelectedStudent is { } row)
            shell.OpenStudentDetails(LocalQuery.Text(row, "Stud_ID"));
    }
}
