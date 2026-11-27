using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeSubjectAttendanceReportData;
using ReportTable = Institute_Management_Software.CollegeSubjectAttendanceReportData.View;

namespace Institute_Management_Software;

public sealed partial class CollegeSubjectAttendanceReport : RadForm
{
    private Options options = new([], [], []);
    private Snapshot snapshot = Empty;
    private (Snapshot Snapshot, DateTime? From, DateTime? To, DateTime? Cutoff, DateTime Today)? analysisKey;
    private Analysis[] analyzed = [];
    private Analysis[] displayed = [];
    private ReportTable exportView = new([], []);
    private bool binding;
    private int sessionPage;
    private int request;

    public CollegeSubjectAttendanceReport() => InitializeComponent();

    private async void ReportShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        try
        {
            options = await LoadOptionsAsync();
            if (IsDisposed) return;
            binding = true;
            Fill(academicYear, "Select academic year", options.Years.Select(year => (year, (object)year)));
            if (options.Years.Length > 0) academicYear.SelectedIndex = 1;
            Fill(curriculum, "Select curriculum", options.Curricula.Select(item => (item.Label, (object)item.Id)));
            Fill(reportView, "", new[] { ("Student register", (object)"students"), ("Class-by-class register", "sessions"),
                ("Shortage analysis", "shortages"), ("Weekly trends", "trends"), ("Exam eligibility", "eligibility") });
            reportView.SelectedIndex = 1;
            Fill(reportState, "All decisions", new[] { ("Eligible", (object)"eligible"), ("Shortage", "shortage"),
                ("Condoned", "condoned"), ("Detained", "detained"), ("Pending", "pending") });
            Fill(trendGroup, "", [("Section", "section"), ("Lab batch", "lab")]);
            trendGroup.SelectedIndex = 1;
            Fill(reportSection, "All sections", []);
            Fill(reportLab, "All lab batches", []);
            BindTerms();
            binding = false;
            Render();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    private static string Take(RadDropDownList field) => Convert.ToString(field.SelectedItem?.Value, CultureInfo.InvariantCulture) ?? "";
    private static long Id(RadDropDownList field) => long.TryParse(Take(field), NumberStyles.Integer, CultureInfo.InvariantCulture, out long id) ? id : 0;

    private static void Fill(RadDropDownList field, string placeholder, IEnumerable<(string Label, object Value)> values)
    {
        string previous = Take(field);
        field.Items.Clear();
        field.Items.Add(new RadListDataItem(placeholder, ""));
        foreach (var (label, value) in values) field.Items.Add(new RadListDataItem(label, value));
        field.SelectedItem = field.Items.FirstOrDefault(item => Convert.ToString(item.Value, CultureInfo.InvariantCulture) == previous) ?? field.Items[0];
    }

    private void BindTerms()
    {
        long selected = Id(curriculum);
        var selectedCurriculum = options.Curricula.FirstOrDefault(item => item.Id == selected);
        string kind = selectedCurriculum?.Annual == true ? "Year" : selectedCurriculum != null ? "Semester" : "Term";
        Fill(term, "All terms", options.Subjects.Where(item => selected == 0 || item.Curriculum == selected)
            .Select(item => item.Term).Distinct().OrderBy(value => value).Select(value => ($"{kind} {value}", (object)value)));
        BindSubjects();
    }

    private void BindSubjects() => Fill(subject, "All subjects", ScopedSubjects().Select(item => (item.Label, (object)item.Id)));

    private IEnumerable<Subject> ScopedSubjects() => options.Subjects.Where(item =>
        (Id(curriculum) == 0 || item.Curriculum == Id(curriculum)) && (Id(term) == 0 || item.Term == Id(term)));

    private async void ContextChanged(object? sender, EventArgs e)
    {
        if (binding) return;
        binding = true;
        BindTerms();
        binding = false;
        int version = ++request;
        snapshot = Empty;
        sessionPage = 0;
        Render();
        string year = Take(academicYear);
        long selected = Id(curriculum);
        if (year.Length == 0 || selected == 0)
        {
            binding = true;
            Fill(reportSection, "All sections", []);
            Fill(reportLab, "All lab batches", []);
            binding = false;
            return;
        }
        status.Text = "Loading local attendance...";
        try
        {
            var data = await LoadAsync(year, selected);
            if (IsDisposed || version != request) return;
            snapshot = data;
            binding = true;
            Fill(reportSection, "All sections", data.Registrations.Select(item => item.Section).Where(value => value.Length > 0)
                .Distinct().OrderBy(value => value).Select(value => (value, (object)value)));
            binding = false;
            Render();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == request) status.Text = error.Message;
        }
    }

    private void TermChanged(object? sender, EventArgs e)
    {
        if (binding) return;
        binding = true;
        BindSubjects();
        binding = false;
        FilterChanged(sender, e);
    }

    private void FilterChanged(object? sender, EventArgs e)
    {
        if (binding) return;
        sessionPage = 0;
        Render();
    }

    private void Render()
    {
        DateTime? from = fromDate.NullableValue?.Date;
        DateTime? to = toDate.NullableValue?.Date;
        DateTime? cutoff = cutoffDate.NullableValue?.Date;
        DateTime today = DateTime.Today;
        bool valid = !from.HasValue || !to.HasValue || from <= to;
        string view = Take(reportView);
        var ids = new HashSet<long>(ScopedSubjects().Select(item => item.Id));
        long subjectId = Id(subject);
        string section = Take(reportSection);
        string state = Take(reportState);
        string query = reportSearch.Text.Trim();
        var key = (snapshot, from, to, cutoff, today);
        if (analysisKey != key)
        {
            analyzed = Analyze(snapshot, from, to, cutoff, today);
            analysisKey = key;
        }
        var scoped = analyzed.Where(row =>
            ids.Contains(row.Registration.SubjectId) && (subjectId == 0 || row.Registration.SubjectId == subjectId) &&
            (section.Length == 0 || row.Registration.Section == section)).ToArray();
        binding = true;
        Fill(reportLab, "All lab batches", scoped.Select(row => row.Registration).Where(row => row.LabId > 0)
            .GroupBy(row => row.LabId).Select(group => (group.First().Lab, (object)group.Key)));
        binding = false;
        long lab = Id(reportLab);
        displayed = valid ? scoped.Where(row => (lab == 0 || row.Registration.LabId == lab) &&
            (state.Length == 0 || row.Decision == state) && Matches(row.Registration, query)).ToArray() : [];
        var sessions = view == "sessions" ? Columns(displayed) : [];
        sessionPage = Math.Max(0, Math.Min(sessionPage, (sessions.Length - 1) / 20));
        prevSession.Visible = nextSession.Visible = sessionRange.Visible = view == "sessions" && sessions.Length > 20;
        prevSession.Enabled = sessionPage > 0;
        nextSession.Enabled = (sessionPage + 1) * 20 < sessions.Length;
        sessionRange.Text = $"Sessions {sessionPage * 20 + 1}–{Math.Min((sessionPage + 1) * 20, sessions.Length)} of {sessions.Length}";
        bool byLab = Take(trendGroup) == "lab";
        trendGroup.Visible = trendGroupLabel.Visible = view == "trends";
        exportView = MakeView(displayed, view, byLab, cutoff, today, sessions);
        var shown = view == "sessions" ? MakeView(displayed, view, byLab, cutoff, today, sessions.Skip(sessionPage * 20).Take(20).ToArray()) : exportView;
        BindGrid(reportGrid, shown, historyLink: view == "students");
        exportButton.Enabled = exportView.Rows.Length > 0;
        WriteSummary(today);
        string cutoffLabel = cutoff.HasValue ? Iso(cutoff.Value) : "the latest recorded class";
        status.Text = !valid ? "Choose a From date on or before the To date."
            : Id(curriculum) == 0 ? "Select a curriculum to view subject attendance."
            : shown.Rows.Length == 0 ? "No records match the selected filters."
            : $"Class activity uses the date range. Eligibility and shortages use attendance through {cutoffLabel}.";
    }

    private static bool Matches(Registration row, string query)
    {
        string haystack = $"{row.StudentId} {row.Name} {row.Code} {row.Title}";
        return query.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .All(word => haystack.IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0);
    }

    private void WriteSummary(DateTime today)
    {
        int students = displayed.Select(row => row.Registration.StudentId).Distinct(StringComparer.Ordinal).Count();
        var entries = displayed.SelectMany(row => row.Window).ToArray();
        int held = entries.Where(entry => entry.Session.Status == "held").Select(entry => entry.Session.Id).Distinct().Count();
        int pending = entries.Where(entry => entry.Session.Status == "scheduled" && entry.Mark.Length == 0 &&
            entry.Session.Date <= today).Select(entry => entry.Session.Id).Distinct().Count();
        int marks = displayed.Sum(row => row.WindowTotals.Held);
        int attended = displayed.Sum(row => row.WindowTotals.Attended);
        int below = displayed.Where(row => row.Needed > 0).Select(row => row.Registration.StudentId).Distinct().Count();
        reportSummary.Text = $"Students {students}   ·   Classes held {held}   ·   Awaiting submission {pending}   ·   " +
            $"Average attendance {Percent(marks == 0 ? null : attended * 100m / marks)}   ·   Students below minimum at cutoff {below}";
    }

    private static void BindGrid(RadGridView grid, ReportTable view, bool historyLink = false)
    {
        grid.BeginUpdate();
        try
        {
            grid.DataSource = null;
            grid.Columns.Clear();
            var table = new DataTable();
            for (int i = 0; i < view.Headers.Length; i++)
            {
                string id = $"Column{i}";
                table.Columns.Add(id);
                GridViewDataColumn column = historyLink && i == 1
                    ? new GridViewCommandColumn(id) { UseDefaultText = false }
                    : new GridViewTextBoxColumn(id);
                column.FieldName = id;
                column.HeaderText = view.Headers[i];
                column.Width = Math.Max(105, Math.Min(240, view.Headers[i].Length * 8 + 22));
                grid.Columns.Add(column);
            }
            foreach (var row in view.Rows)
            {
                var cells = row.Cast<object>().ToArray();
                if (historyLink && row[1].Length == 0) cells[1] = row[0];
                table.Rows.Add(cells);
            }
            grid.DataSource = table;
        }
        finally { grid.EndUpdate(); }
    }

    private void PreviousSessions(object? sender, EventArgs e) { sessionPage--; Render(); }
    private void NextSessions(object? sender, EventArgs e) { sessionPage++; Render(); }

    private void OpenHistory(object? sender, GridViewCellEventArgs e)
    {
        if (Take(reportView) != "students" || e.Column?.Name != "Column1" || e.Row?.DataBoundItem is not DataRowView record) return;
        int index = record.Row.Table.Rows.IndexOf(record.Row);
        if (index < 0 || index >= displayed.Length) return;
        var selected = displayed[index];
        using var dialog = new RadForm
        {
            Text = $"{(selected.Registration.Name.Length > 0 ? selected.Registration.Name : selected.Registration.StudentId)} · {selected.Registration.Code}",
            StartPosition = FormStartPosition.CenterParent,
            ClientSize = new Size(670, 390)
        };
        var grid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, ShowGroupPanel = false };
        grid.MasterTemplate.AutoGenerateColumns = false;
        grid.MasterTemplate.AllowAddNewRow = false;
        BindGrid(grid, new ReportTable(["Date", "Period", "Lab batch", "Attendance"], selected.Window.Select(item => new[]
        {
            Iso(item.Session.Date), item.Session.Period.ToString(CultureInfo.InvariantCulture), item.Session.Lab, SessionState(item, DateTime.Today)
        }).ToArray()));
        var close = new RadButton { Text = "Close", Dock = DockStyle.Bottom, Height = 32, DialogResult = DialogResult.Cancel };
        dialog.Controls.Add(grid);
        dialog.Controls.Add(close);
        dialog.CancelButton = close;
        dialog.ShowDialog(this);
    }

    private void Export(object? sender, EventArgs e)
    {
        if (exportView.Rows.Length == 0) return;
        string view = Take(reportView);
        using var dialog = new SaveFileDialog { Filter = "CSV file (*.csv)|*.csv", FileName = $"subject-attendance-{view}.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string[][] metadata =
        [
            ["Academic year", Take(academicYear)], ["Curriculum", curriculum.Text], ["Semester / year", term.Text],
            ["Subject", subject.Text], ["Section", reportSection.Text], ["Lab batch", reportLab.Text],
            ["From", fromDate.NullableValue is { } from ? Iso(from) : "Start"],
            ["To", toDate.NullableValue is { } to ? Iso(to) : "Latest"],
            ["Eligibility cutoff", cutoffDate.NullableValue is { } cutoff ? Iso(cutoff) : "Latest recorded"],
            ["Minimum attendance", string.Join(", ", displayed.Select(row => Percent(row.Registration.Minimum)).Distinct())],
            [], exportView.Headers
        ];
        try
        {
            var csv = metadata.Concat(exportView.Rows).Select(row => string.Join(",", row.Select(Quote)));
            File.WriteAllText(dialog.FileName, string.Join("\r\n", csv), new UTF8Encoding(false));
            status.Text = "Attendance view exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { status.Text = error.Message; }
    }

    private static string Quote(string text)
    {
        string prefix = text.Length > 0 && "=+-@\t\r".Contains(text[0]) ? "'" : "";
        return "\"" + prefix + text.Replace("\"", "\"\"") + "\"";
    }

    private void OpenMarking(object? sender, EventArgs e) => OpenPage(typeof(CollegeSubjectAttendance));
    private void OpenTeaching(object? sender, EventArgs e) => OpenPage(typeof(CollegeAcademics));
    private void OpenAlerts(object? sender, EventArgs e) => OpenPage(typeof(CollegeAttendanceAlerts));
    private void OpenPage(Type page)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(page);
    }
}
