using System.Data;
using System.ComponentModel;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public partial class CollegeExamAnalysis : RadForm
{
    private sealed record Offering(long Id, string Name, string Code, string Title, string Department, string Programme, string Regulation, string Batch, string Term, string Authority, string Attempt);
    private sealed record Published(string Grade, decimal? Percent, string Outcome, string Source);
    private sealed record Attempt(long Id, string Student, string Name, string Section, string Stage, long Version, int Revision, Published? Published);
    private Offering[] offerings = [];
    private Attempt[] attempts = [];
    private bool busy;
    private bool publicationView;
    private int page;

    public CollegeExamAnalysis() => InitializeComponent();

    [DefaultValue(false)]
    public bool PublicationView
    {
        get => publicationView;
        set
        {
            publicationView = value;
            Text = value ? "College Result Publication" : "College Exam Analysis";
            summaryPanels.Visible = !value;
            layout.RowStyles[3].Height = value ? 0 : 140;
            UpdateAuthorityTools(offering.SelectedValue as Offering);
        }
    }

    private void OpenExamSetupClicked(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(CollegeMasteringExams));

    private void OpenCoeWorkspaceClicked(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(ExaminationOfficeLogin));

    private async void OpenSignedPublicationClicked(object? sender, EventArgs e)
    {
        if (busy || !publicationView || offering.SelectedValue is not Offering active) return;
        using var workspace = new ExamPublicationDialog(new ExamPublicationSession.Offering(active.Id, Selected(year),
            active.Name, active.Code, active.Authority, active.Attempt, active.Department, active.Programme,
            active.Batch, active.Regulation, active.Term));
        workspace.ShowDialog(this);
        if (workspace.ResultsChanged) await RunAsync(() => LoadWorkspace(preserveFilters: true));
    }

    private async void ExportCoeRosterClicked(object? sender, EventArgs e)
    {
        if (busy || offering.SelectedValue is not Offering { Authority: "autonomous" } active) return;
        await RunAsync(async () =>
        {
            string payload = await CollegeResultPublication.ReadCoeRosterAsync(active.Id);
            using var picker = new SaveFileDialog
            {
                Title = "Export COE roster",
                Filter = "JSON file (*.json)|*.json",
                FileName = $"coe-roster-{active.Id}.json",
                DefaultExt = "json",
                AddExtension = true
            };
            if (picker.ShowDialog(this) != DialogResult.OK)
            {
                status.Text = "Roster export canceled.";
                return;
            }
            File.WriteAllText(picker.FileName, payload);
            status.Text = "COE roster exported.";
        });
    }

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var years = await LocalQuery.RunAsync(async db =>
            (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false))
            .Rows.Cast<DataRow>().Select(row => Value(row, "AcademicYears")).ToArray());
        SetOptions(year, new[] { context.Year }.Concat(years), "Select year", context.Year);
        await LoadYear();
    });

    private async void YearChanged(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(LoadYear);
    }

    private async Task LoadYear()
    {
        string selectedYear = Selected(year);
        offerings = selectedYear.Length == 0 ? [] : await LocalQuery.RunAsync(async db =>
        {
            var rows = await LocalQuery.ReadAsync(db, """
                SELECT o.id,o.name,o.attempt_type,o.exam_authority,s.code,s.title,s.semester,c.department,c.programme,c.regulation,c.batch
                FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
                JOIN college_curricula c ON c.id=s.curriculum_id WHERE o.academic_year=@year
                ORDER BY c.department,c.regulation,s.code,o.name,o.id
                """, ("year", selectedYear)).ConfigureAwait(false);
            return rows.Rows.Cast<DataRow>().Select(row => new Offering((long)LocalQuery.Amount(row, "id"), Value(row, "name"),
                Value(row, "code"), Value(row, "title"), Value(row, "department"), Value(row, "programme"), Value(row, "regulation"), Value(row, "batch"),
                Value(row, "semester"), Value(row, "exam_authority"), Value(row, "attempt_type"))).ToArray();
        });
        SetOptions(department, offerings.Select(item => item.Department), "All departments");
        SetOptions(regulation, offerings.Select(item => item.Regulation), "All regulations");
        await LoadOfferings();
    }

    private async void OfferingFilterChanged(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(LoadOfferings);
    }

    private async Task LoadOfferings()
    {
        string dept = Selected(department), rule = Selected(regulation);
        var visible = offerings.Where(item => (dept.Length == 0 || item.Department == dept) &&
            (rule.Length == 0 || item.Regulation == rule)).ToArray();
        offering.Items.Clear();
        offering.Items.Add(new RadListDataItem("Select an exam offering"));
        foreach (var item in visible)
            offering.Items.Add(new RadListDataItem($"{item.Code} · {item.Name} · {item.Regulation}") { Value = item });
        var preferred = visible.FirstOrDefault(item => item.Attempt == "regular") ?? visible.FirstOrDefault();
        offering.SelectedItem = offering.Items.FirstOrDefault(item => Equals(item.Value, preferred));
        await LoadWorkspace();
    }

    private async void OfferingChanged(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(() => LoadWorkspace());
    }

    private async Task LoadWorkspace(bool preserveFilters = false)
    {
        string selectedSection = preserveFilters ? Selected(section) : "";
        attempts = [];
        if (!preserveFilters)
        {
            page = 0;
            search.Clear();
        }
        SetOptions(section, [], "All sections");
        var active = offering.SelectedValue as Offering;
        UpdateAuthorityTools(active);
        contextLine.Text = active == null ? "" :
            $"{active.Code} · {active.Title} · {active.Department} · {active.Programme} · Batch {active.Batch} · {active.Regulation} · Term {active.Term} · {active.Attempt} · {active.Authority}";
        if (active != null)
        {
            attempts = await LocalQuery.RunAsync(async db =>
            {
                var rows = await LocalQuery.ReadAsync(db, """
                    SELECT a.id AS attempt_id,e.student_id,st.Stud_Name AS student_name,st.Section AS section,
                        v.status AS stage,v.id AS version_id,v.revision,p.result_data AS published,p.source AS published_source
                    FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
                    LEFT JOIN studfulldetails st ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
                    LEFT JOIN college_exam_result_versions v ON v.id=(
                        SELECT x.id FROM college_exam_result_versions x WHERE x.attempt_id=a.id ORDER BY x.revision DESC LIMIT 1)
                    LEFT JOIN college_exam_result_versions p ON p.id=(
                        SELECT x.id FROM college_exam_result_versions x WHERE x.attempt_id=a.id AND x.status='published'
                        ORDER BY x.revision DESC LIMIT 1)
                    WHERE a.offering_id=@id ORDER BY st.Section,e.student_id,a.id
                    """, ("id", active.Id)).ConfigureAwait(false);
                var json = new JavaScriptSerializer();
                return rows.Rows.Cast<DataRow>().Select(row => new Attempt((long)LocalQuery.Amount(row, "attempt_id"),
                    Value(row, "student_id"), Value(row, "student_name"),
                    Value(row, "section"), Value(row, "stage"), (long)LocalQuery.Amount(row, "version_id"),
                    (int)LocalQuery.Amount(row, "revision"),
                    ReadPublished(json, Value(row, "published"), Value(row, "published_source")))).ToArray();
            });
            SetOptions(section, attempts.Select(item => item.Section).OrderBy(value => value), "All sections", selectedSection);
        }
        Render();
        status.Text = active == null ? "No exam offerings match the selected filters." :
            attempts.Length == 0 ? "No attempts are registered for this offering." : "";
    }

    private void UpdateAuthorityTools(Offering? active)
    {
        bool autonomous = active?.Authority == "autonomous";
        publicationTools.Visible = publicationView || autonomous;
        exportCoeRoster.Visible = openCoeWorkspace.Visible = autonomous;
        openSignedPublication.Visible = publicationView && (active?.Authority is "autonomous" or "affiliated");
        publicationNote.Visible = publicationView;
        roster.Visible = search.Visible = paging.Visible = !publicationView || !autonomous;
        publicationNote.Text = active?.Authority switch
        {
            "autonomous" => "Generate signed results in the COE workspace, then import them here using an ERP administrator account.",
            "affiliated" => "Publish results, then create and download a signed public release using an ERP administrator account.",
            _ => active == null ? "Select an exam offering." : "Review, approve or publish a result from its row."
        };
    }

    private static Published? ReadPublished(JavaScriptSerializer json, string payload, string source)
    {
        if (payload.Length == 0) return null;
        try
        {
            var data = json.DeserializeObject(payload) as Dictionary<string, object>;
            if (data == null) return null;
            string Field(string name) => data.TryGetValue(name, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";
            decimal? percent = decimal.TryParse(Field("percent"), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal score) ? score : null;
            string outcome = Field("result_status") == "absent" ? "Absent" :
                bool.TryParse(Field("passed"), out bool passed) && passed ? "Passed" : "Failed";
            return new Published(Field("grade"), percent, outcome, source);
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException) { return null; }
    }

    private void FilterChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        page = 0;
        Render();
    }

    private void PreviousClick(object? sender, EventArgs e) { if (page > 0) page--; Render(); }
    private void NextClick(object? sender, EventArgs e) { page++; Render(); }

    private void Render()
    {
        string group = Selected(section);
        var scoped = attempts.Where(item => group.Length == 0 || item.Section == group).ToArray();
        var published = scoped.Select(item => item.Published).OfType<Published>().ToArray();
        int passed = published.Count(item => item.Outcome == "Passed"), absent = published.Count(item => item.Outcome == "Absent");
        decimal? mean = published.Where(item => item.Outcome != "Absent").Select(item => item.Percent).Average();
        bool autonomous = offering.SelectedValue is Offering { Authority: "autonomous" };
        summary.Text = $"Registered {scoped.Length}   ·   Entered {scoped.Count(item => item.Stage.Length > 0)}   ·   Published {published.Length}   ·   Passed {passed}   ·   Failed {published.Length - passed - absent}   ·   Absent {absent}\n" +
            $"Average {Percent(mean)}   ·   Pass rate {Percent(published.Length == 0 ? null : passed * 100M / published.Length)}";
        if (!autonomous) summary.Text += $"   ·   Published college {published.Count(item => item.Source == "college")}   ·   Published university {published.Count(item => item.Source == "university")}";
        Bind(grades, ["Grade", "Count"], published.GroupBy(item => item.Grade).OrderBy(item => item.Key).Select(bucket => new[] { bucket.Key, bucket.Count().ToString() }));
        Bind(sections, ["Section", "Registered", "Entered", "Published", "Passed", "Failed", "Absent", "Average", "Pass rate"],
            scoped.Where(item => item.Section.Length > 0).GroupBy(item => item.Section).Select(bucket =>
            {
                var results = bucket.Select(item => item.Published).OfType<Published>().ToArray();
                int pass = results.Count(item => item.Outcome == "Passed");
                return new[] { bucket.Key, bucket.Count().ToString(), bucket.Count(item => item.Stage.Length > 0).ToString(),
                    results.Length.ToString(), pass.ToString(), results.Count(item => item.Outcome == "Failed").ToString(),
                    results.Count(item => item.Outcome == "Absent").ToString(),
                    Percent(results.Where(item => item.Outcome != "Absent").Select(item => item.Percent).Average()),
                    Percent(results.Length == 0 ? null : pass * 100M / results.Length) };
            }));
        string query = search.Text.Trim();
        var matches = scoped.Where(item => $"{item.Student} {item.Name}".IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0).ToArray();
        const int pageSize = 50;
        page = Math.Max(0, Math.Min(page, (matches.Length - 1) / pageSize));
        var visible = matches.Skip(page * pageSize).Take(pageSize).ToArray();
        string[] headers = ["Student ID", "Student Name", "Section", "Stage", "Revision", "Published source", "Published %", "Grade", "Outcome", "Attempt ID"];
        if (publicationView) headers = [.. headers, "Action", "Return", "Version ID"];
        Bind(roster, headers,
            visible.Select(item =>
            {
                string[] values = [item.Student, item.Name, item.Section, item.Stage.Length == 0 ? "Not entered" : item.Stage,
                item.Revision == 0 ? "" : item.Revision.ToString(), item.Published?.Source switch
                { "college" => "College", "university" => "University", _ => "—" }, Percent(item.Published?.Percent),
                item.Published?.Grade ?? "", item.Published?.Outcome ?? "—", item.Id.ToString(CultureInfo.InvariantCulture)];
                if (!publicationView) return values;
                string action = item.Stage switch { "draft" => "Review", "reviewed" => "Approve", "approved" => "Publish", _ => "" };
                return [.. values, action, item.Stage is "reviewed" or "approved" ? "Return to draft" : "", item.Version.ToString()];
            }));
        roster.Columns["Attempt ID"].IsVisible = false;
        roster.Columns["Published source"].IsVisible = !publicationView && !autonomous;
        if (publicationView)
            roster.Columns["Version ID"].IsVisible = false;
        range.Text = matches.Length == 0 ? "No matching students" : $"{page * pageSize + 1}–{page * pageSize + visible.Length} of {matches.Length}";
        previous.Enabled = page > 0;
        next.Enabled = (page + 1) * pageSize < matches.Length;
    }

    private void RosterCellFormatting(object? sender, CellFormattingEventArgs e)
    {
        if (IsRosterAction(e.CellElement.ColumnInfo?.FieldName, e.CellElement.Value))
            e.CellElement.ForeColor = SystemColors.HotTrack;
        else
            e.CellElement.ResetValue(LightVisualElement.ForeColorProperty, ValueResetFlags.Local);
    }

    private async void RosterCellClick(object? sender, GridViewCellEventArgs e) =>
        await OpenRosterAction(e.Row as GridViewDataRowInfo, e.Column?.FieldName);

    private async void RosterKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Modifiers != Keys.None || e.KeyCode is not (Keys.Enter or Keys.Space) ||
            roster.CurrentRow is not GridViewDataRowInfo row) return;
        string? field = roster.CurrentColumn?.FieldName;
        if (field == null || !IsRosterAction(field, row.Cells[field].Value)) return;
        e.SuppressKeyPress = true;
        await OpenRosterAction(row, field);
    }

    private static bool IsRosterAction(string? field, object? value) =>
        field is "Student ID" or "Student Name" or "Action" or "Return" && value is string { Length: > 0 };

    private async Task OpenRosterAction(GridViewDataRowInfo? row, string? field)
    {
        if (busy || row == null) return;
        if (field is "Student ID" or "Student Name")
        {
            string id = Convert.ToString(row.Cells["Student ID"].Value) ?? "";
            if (!long.TryParse(Convert.ToString(row.Cells["Attempt ID"].Value), out long attempt) || id.Length == 0) return;
            using var results = new CollegeStudentResults(id, Convert.ToString(row.Cells["Student Name"].Value) ?? id, attempt);
            results.ShowDialog(this);
            return;
        }
        if (!publicationView || offering.SelectedValue is not Offering active || active.Authority == "autonomous" ||
            field is not ("Action" or "Return")) return;
        string title = Convert.ToString(row.Cells[field].Value) ?? "";
        string action = title switch
        {
            "Review" => "review", "Approve" => "approve", "Publish" => "publish",
            "Return to draft" => "return_to_draft", _ => ""
        };
        if (action.Length == 0 || !long.TryParse(Convert.ToString(row.Cells["Version ID"].Value), out long version)) return;
        string context = $"{row.Cells["Student ID"].Value} · {active.Code}";
        using var dialog = new CollegeResultTransitionDialog(version, action, title, context);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        await RunAsync(async () =>
        {
            await LoadWorkspace(preserveFilters: true);
            status.Text = $"{title} completed.";
        });
    }

    private static string Percent(decimal? value) => value.HasValue ? $"{value:0.##}%" : "—";
    private static string Value(DataRow row, string name) => LocalQuery.Text(row, name).Trim();

    private static void Bind(RadGridView grid, string[] headers, IEnumerable<string[]> rows)
    {
        var table = new DataTable();
        foreach (string header in headers) table.Columns.Add(header, typeof(string));
        foreach (var row in rows) table.Rows.Add(row.Cast<object>().ToArray());
        grid.DataSource = table;
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        controls.Enabled = false;
        status.Text = "Loading examination results…";
        try { await action(); }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            attempts = [];
            Render();
            status.Text = "College examination data is unavailable in this database.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException) { status.Text = error.Message; }
        finally { busy = false; controls.Enabled = true; }
    }
}
