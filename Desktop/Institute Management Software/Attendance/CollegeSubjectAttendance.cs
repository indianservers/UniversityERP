using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeSubjectAttendanceData;

namespace Institute_Management_Software;

public sealed partial class CollegeSubjectAttendance : RadForm
{
    private CollegeSubjectAttendanceReportData.Options options = new([], [], []);
    private Session[] sessions = [];
    private Roster? roster;
    private readonly Dictionary<long, string> draft = new();
    private bool busy;
    private bool binding;

    public CollegeSubjectAttendance() => InitializeComponent();

    private async void MarkingShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        await RunAsync(async () =>
        {
            options = await CollegeSubjectAttendanceReportData.LoadOptionsAsync();
            if (IsDisposed) return;
            BindAll(() =>
            {
                Fill(year, "Select academic year", options.Years.Select(value => (value, (object)value)));
                if (options.Years.Length > 0) year.SelectedIndex = 1;
                Fill(curriculum, "Select curriculum", options.Curricula.Select(item => (item.Label, (object)item.Id)));
                BindTerms();
                attendanceColumn.DataSource = Marks.Select(mark => new MarkOption(mark.Label, mark.Value)).ToArray();
                attendanceColumn.DisplayMember = nameof(MarkOption.Label);
                attendanceColumn.ValueMember = nameof(MarkOption.Value);
            });
            await RefreshSessionsAsync();
        });
    }

    private sealed record MarkOption(string Label, string Value);

    private async void YearOrDateChanged(object? sender, EventArgs e)
    {
        if (!busy && !binding) await RunAsync(RefreshSessionsAsync);
    }

    private async void TeachingScopeChanged(object? sender, EventArgs e)
    {
        if (busy || binding) return;
        BindAll(() =>
        {
            if (sender == curriculum)
            {
                term.SelectedIndex = 0;
                subject.SelectedIndex = 0;
                BindTerms();
            }
            if (sender == term)
            {
                subject.SelectedIndex = 0;
                BindSubjects();
            }
        });
        await RunAsync(() => SelectSessionsAsync(Id(session)));
    }

    private void BindTerms()
    {
        long course = Id(curriculum);
        var item = options.Curricula.FirstOrDefault(candidate => candidate.Id == course);
        string caption = item?.Annual == true ? "Year" : item == null ? "Term" : "Semester";
        Fill(term, "All terms", options.Subjects.Where(subject => course == 0 || subject.Curriculum == course)
            .Select(subject => subject.Term).Distinct().OrderBy(value => value).Select(value => ($"{caption} {value}", (object)value)));
        BindSubjects();
    }

    private void BindSubjects() => Fill(subject, "All subjects", options.Subjects.Where(sub =>
        (Id(curriculum) == 0 || sub.Curriculum == Id(curriculum)) && (Id(term) == 0 || sub.Term == Id(term)))
        .Select(sub => (sub.Label, (object)sub.Id)));

    private async Task RefreshSessionsAsync()
    {
        long selected = Id(session);
        ClearRoster();
        sessions = [];
        if (Take(year).Length > 0)
            sessions = await LoadSessionsAsync(Take(year), date.NullableValue?.Date);
        if (!IsDisposed) await SelectSessionsAsync(selected);
    }

    private async Task SelectSessionsAsync(long selected)
    {
        var scopedSubjects = options.Subjects.Where(item => (Id(curriculum) == 0 || item.Curriculum == Id(curriculum)) &&
            (Id(term) == 0 || item.Term == Id(term)) && (Id(subject) == 0 || item.Id == Id(subject)))
            .Select(item => item.Id).ToHashSet();
        var available = sessions.Where(item => scopedSubjects.Contains(item.Subject)).ToArray();
        BindAll(() =>
        {
            Fill(session, "Select a teaching session", available.Select(item => (item.Label, (object)item.Id)));
            session.SelectedIndex = 0;
            if (available.Any(item => item.Id == selected)) session.SelectedValue = selected;
            else if (available.Length == 1) session.SelectedIndex = 1;
        });
        sessionHint.Text = available.Length == 0 ? "No teaching sessions for the selected filters."
            : $"{available.Length:N0} session(s) for the selected filters.";
        await RefreshRosterAsync();
    }

    private async void SessionChanged(object? sender, EventArgs e)
    {
        if (!busy && !binding) await RunAsync(RefreshRosterAsync);
    }

    private async Task RefreshRosterAsync()
    {
        ClearRoster();
        var selection = sessions.FirstOrDefault(item => item.Id == Id(session));
        if (selection == null) return;
        var loaded = await LoadRosterAsync(selection);
        if (IsDisposed) return;
        roster = loaded;
        foreach (var student in loaded.Students) draft.Add(student.Id, student.Mark);
        BindAll(() =>
        {
            search.Text = "";
            Fill(section, "All sections", loaded.Students.Select(item => item.Section).Where(value => value.Length > 0)
                .Distinct().OrderBy(value => value).Select(value => (value, (object)value)));
            section.SelectedIndex = 0;
            reason.Text = "";
        });
        state.Text = loaded.Session.Status;
        history.DataSource = loaded.History;
        historyLabel.Visible = history.Visible = loaded.History.Length > 0;
        rosterHint.Text = loaded.Session.Status == "cancelled" ? "This session was cancelled."
            : loaded.Students.Length == 0 ? "No registered students for this session."
            : "Choose a mark for every registered student. Bulk actions affect the students shown.";
        DrawRoster();
    }

    private void ClearRoster()
    {
        roster = null;
        draft.Clear();
        rosterGrid.DataSource = null;
        history.DataSource = null;
        historyLabel.Visible = history.Visible = false;
        state.Text = summary.Text = rosterHint.Text = "";
        UpdateButtons();
    }

    private Student[] ShownStudents()
    {
        string selected = Take(section);
        var words = search.Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return roster?.Students.Where(student => (selected.Length == 0 || student.Section == selected) &&
            words.All(word => (student.StudentId + " " + student.Name).IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0)).ToArray() ?? [];
    }

    private void DrawRoster()
    {
        var table = new DataTable();
        table.Columns.Add("Key", typeof(long));
        table.Columns.Add("Student ID");
        table.Columns.Add("Student name");
        table.Columns.Add("Section");
        table.Columns.Add("Attendance");
        foreach (var student in ShownStudents())
            table.Rows.Add(student.Id, student.StudentId, student.Name.Length == 0 ? "—" : student.Name,
                student.Section.Length == 0 ? "—" : student.Section, draft[student.Id]);
        BindAll(() => rosterGrid.DataSource = table);
        UpdateButtons();
    }

    private void RosterFilterChanged(object? sender, EventArgs e)
    {
        if (!binding && !busy) DrawRoster();
    }

    private void MarkChanged(object? sender, GridViewCellEventArgs e)
    {
        if (binding || e.Column?.Name != "Attendance" || e.Row?.DataBoundItem is not DataRowView record) return;
        long id = Convert.ToInt64(record["Key"], CultureInfo.InvariantCulture);
        if (!draft.ContainsKey(id)) return;
        draft[id] = Convert.ToString(e.Value, CultureInfo.InvariantCulture) ?? "";
        UpdateButtons();
    }

    private void MarkPresent(object? sender, EventArgs e) => MarkShown("present");
    private void MarkAbsent(object? sender, EventArgs e) => MarkShown("absent");
    private void MarkShown(string mark)
    {
        if (busy || !Editable) return;
        rosterGrid.EndEdit();
        foreach (var student in ShownStudents()) draft[student.Id] = mark;
        DrawRoster();
    }

    private bool Editable => roster?.Session.Status is "scheduled" or "held";

    private void UpdateButtons()
    {
        bool correction = roster?.Session.Status == "held";
        bool ready = !busy && Editable && draft.Count > 0;
        save.Text = correction ? "Save Correction" : "Save Attendance";
        save.Enabled = ready && draft.Values.All(mark => mark.Length > 0);
        cancel.Enabled = !busy && roster?.Session.Status == "scheduled";
        bool anyShown = ready && ShownStudents().Length > 0;
        present.Enabled = absent.Enabled = anyShown;
        attendanceColumn.ReadOnly = !ready;
        reason.Visible = reasonLabel.Visible = correction;
        if (roster != null)
            summary.Text = $"Enrolled {draft.Count}   ·   Present {draft.Values.Count(value => value == "present")}   ·   " +
                $"Absent {draft.Values.Count(value => value == "absent")}   ·   Duty leave {draft.Values.Count(value => value == "duty_leave")}   ·   " +
                $"Unmarked {draft.Values.Count(value => value.Length == 0)}";
    }

    private async void SaveClick(object? sender, EventArgs e) => await SubmitAsync(false);
    private async void CancelClick(object? sender, EventArgs e)
    {
        if (busy || roster?.Session.Status != "scheduled") return;
        if (MessageBox.Show(this, "Cancel this teaching session?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) == DialogResult.Yes)
            await SubmitAsync(true);
    }

    private async Task SubmitAsync(bool cancelled)
    {
        if (busy || roster == null) return;
        rosterGrid.EndEdit();
        var source = roster;
        var marks = cancelled ? new Dictionary<long, string>() : new Dictionary<long, string>(draft);
        await RunAsync(async () =>
        {
            var updated = await SaveAsync(source, marks, reason.Text, cancelled);
            if (IsDisposed) return;
            sessions = sessions.Select(item => item.Id == updated.Id ? updated : item).ToArray();
            await SelectSessionsAsync(updated.Id);
            if (!IsDisposed) status.Text = cancelled ? "Session cancelled." : source.Session.Status == "held"
                ? "Attendance correction saved." : "Attendance saved.";
        });
    }

    private async void ReloadClick(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(RefreshSessionsAsync);
    }

    private async Task RunAsync(Func<Task> action)
    {
        busy = true;
        filters.Enabled = sessionStrip.Enabled = rosterGrid.Enabled = rosterStrip.Enabled = false;
        UpdateButtons();
        status.Text = "Loading local attendance...";
        try
        {
            await action();
            if (!IsDisposed && status.Text == "Loading local attendance...") status.Text = "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                filters.Enabled = sessionStrip.Enabled = rosterGrid.Enabled = rosterStrip.Enabled = true;
                UpdateButtons();
            }
        }
    }

    private void BindAll(Action action)
    {
        binding = true;
        try { action(); }
        finally { binding = false; }
    }

    private static string Take(RadDropDownList field) => Convert.ToString(field.SelectedItem?.Value, CultureInfo.InvariantCulture) ?? "";
    private static long Id(RadDropDownList field) => long.TryParse(Take(field), NumberStyles.Integer, CultureInfo.InvariantCulture, out long id) ? id : 0;

    private static void Fill(RadDropDownList field, string placeholder, IEnumerable<(string Caption, object Value)> items)
    {
        string previous = Take(field);
        field.Items.Clear();
        field.Items.Add(new RadListDataItem(placeholder, ""));
        foreach (var item in items) field.Items.Add(new RadListDataItem(item.Caption, item.Value));
        field.SelectedItem = field.Items.FirstOrDefault(item => Convert.ToString(item.Value, CultureInfo.InvariantCulture) == previous) ?? field.Items[0];
    }

    private void OpenReport(object? sender, EventArgs e) => OpenPage(typeof(CollegeSubjectAttendanceReport));
    private void OpenTeaching(object? sender, EventArgs e) => OpenPage(typeof(CollegeAcademics));
    private void OpenPermissions(object? sender, EventArgs e) => OpenPage(typeof(CollegeFacultyAttendanceAccess));
    private void OpenPage(Type page)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(page);
    }
}
