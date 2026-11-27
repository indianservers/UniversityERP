using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ExamSeatingArrangement
{
    private Dictionary<string, object>? displayedSeatingPlan;
    private bool displayingPublishedSeating;
    private string displayedSessionName = "";
    private string displayedSessionStart = "";
    private string displayedSessionEnd = "";
    private string[] displayedSessionLocks = [];

    private void ClearExamPlanActions()
    {
        displayedSeatingPlan = null;
        displayingPublishedSeating = false;
    }

    private void TrackExamPlan(ExamSeatingPlan plan, string caption = "Draft")
    {
        displayedSeatingPlan = plan.ToPayload();
        displayedSeatingPlan["assignments"] = plan.Assignments.ToDictionary(pair => pair.Key, pair => (object)pair.Value);
        displayedSeatingPlan["seats"] = plan.Seats.ToDictionary(pair => pair.Key, pair => (object)pair.Value.ToPayload());
        displayedSeatingPlan["students"] = plan.Students.ToDictionary(pair => pair.Key, pair => (object)pair.Value.ToPayload());
        displayingPublishedSeating = string.Equals(caption, "Published", StringComparison.OrdinalIgnoreCase);
        if (displayingPublishedSeating)
            displayedSeatingPlan["used_rooms"] = plan.Assignments.Values.Select(seatId => plan.Seats[seatId].Room).Distinct().ToArray();
        displayedSessionName = activeExamSession.Name;
        displayedSessionStart = FormatPrintTime(activeExamSession.Start);
        displayedSessionEnd = FormatPrintTime(activeExamSession.End);
        displayedSessionLocks = activeExamSession.Locks.ToArray();
    }

    private void TrackPublishedExamPlan(Dictionary<string, object> record)
    {
        var snapshot = ExamSessionObject(record, "session");
        displayedSessionName = ExamSessionText(snapshot, "name");
        displayedSessionStart = ExamSessionText(snapshot, "start").Replace('T', ' ');
        displayedSessionEnd = ExamSessionText(snapshot, "end").Replace('T', ' ');
        displayedSessionLocks = ReadPrintItems(snapshot, "locks").Select(item => Convert.ToString(item, CultureInfo.InvariantCulture) ?? "").ToArray();
        displayedSeatingPlan = record;
        displayingPublishedSeating = true;
    }

    private void ViewDraftExamSessionClick(object? sender, EventArgs e) => CheckExamSessionClick(sender, e);

    private async void MoveExamStudentClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (workspace == null) return;
        if (displayingPublishedSeating)
            throw new InvalidOperationException("Switch to the draft before applying a manual assignment.");

        var draft = ReadExamSession();
        var plan = ExamSeatingData.CheckSession(workspace, draft);
        using var dialog = new ExamSeatingMoveDialog(draft, plan);
        if (dialog.ShowDialog(this) != DialogResult.OK)
        {
            ShowStatus("Manual assignment canceled.");
            return;
        }

        var previousAssignments = draft.Assignments;
        var previousLocks = draft.Locks;
        draft.Assignments = new Dictionary<string, string>(previousAssignments, StringComparer.Ordinal);
        if (dialog.SeatId.Length == 0) draft.Assignments.Remove(dialog.StudentId);
        else draft.Assignments[dialog.StudentId] = dialog.SeatId;
        var remainingLocks = previousLocks.Where(id => id != dialog.StudentId);
        draft.Locks = dialog.SeatId.Length > 0 && dialog.LockAssignment
            ? remainingLocks.Concat(new[] { dialog.StudentId }).ToArray() : remainingLocks.ToArray();

        try
        {
            await SaveExamSessionAsync("move");
            if (!IsDisposed) ShowStatus(dialog.SeatId.Length == 0 ? "Student unassigned." : "Manual assignment saved.");
        }
        catch
        {
            // A rejected move must not modify the unsaved form or the published snapshot.
            draft.Assignments = previousAssignments;
            draft.Locks = previousLocks;
            throw;
        }
    });

    private void PrintExamPlanClick(object? sender, EventArgs e)
    {
        if (displayedSeatingPlan == null)
        {
            ShowStatus("Check, generate, or open a plan before printing.", true);
            return;
        }
        try
        {
            string name = displayedSessionName.Length == 0 ? "Exam session" : displayedSessionName;
            string content = BuildExamPrintText(displayedSeatingPlan, name, displayedSessionStart,
                displayedSessionEnd, displayingPublishedSeating, displayedSessionLocks);
            ShowExamPrintPreview(name, content);
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            ShowStatus(error.Message, true);
        }
    }

    private static string FormatPrintTime(DateTime value) => value.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);

    private static IEnumerable<object> ReadPrintItems(Dictionary<string, object> data, string key) =>
        data.TryGetValue(key, out var list) && list is System.Collections.IList items ? items.Cast<object>() : [];

    private static string BuildExamPrintText(Dictionary<string, object> plan, string name, string start, string end, bool published,
        IEnumerable<string> locks)
    {
        var assignments = ExamSessionObject(plan, "assignments");
        var occupied = assignments.ToLookup(pair => Convert.ToString(pair.Value, CultureInfo.InvariantCulture) ?? "", pair => pair.Key);
        var students = ExamSessionObject(plan, "students");
        var seats = ExamSessionObject(plan, "seats");
        var unseated = ReadPrintItems(plan, "unseated").OfType<Dictionary<string, object>>().ToArray();
        var usedRooms = new HashSet<string>(ReadPrintItems(plan, "used_rooms")
            .Select(item => Convert.ToString(item, CultureInfo.InvariantCulture) ?? ""), StringComparer.Ordinal);
        var locked = new HashSet<string>(locks, StringComparer.Ordinal);
        var text = new StringBuilder();
        text.AppendLine(published ? "Published seating" : "Draft seating")
            .AppendLine(name).AppendLine($"{start} – {end}")
            .AppendLine($"{assignments.Count} assigned · {unseated.Length} unseated · {ExamSessionText(plan, "capacity")} regular seats before spacing rules")
            .AppendLine();

        foreach (string key in new[] { "issues", "warnings" })
            foreach (var notice in ReadPrintItems(plan, key)) text.AppendLine(Convert.ToString(notice));
        if (unseated.Length > 0)
        {
            text.AppendLine().AppendLine("Unseated students");
            foreach (var student in unseated)
                text.AppendLine($"{ExamSessionText(student, "name")} ({ExamSessionText(student, "id")}) · {ExamSessionText(student, "reason")}");
        }

        var byRoom = seats.Select(pair => (pair.Key, Seat: ExamSessionObject(seats, pair.Key)))
            .Where(pair => !published || usedRooms.Contains(ExamSessionText(pair.Seat, "room")))
            .GroupBy(pair => ExamSessionText(pair.Seat, "room"), StringComparer.Ordinal);
        foreach (var room in byRoom)
        {
            text.AppendLine().AppendLine(ExamSessionText(room.First().Seat, "classroom"));
            string lastRow = "", lastBench = "";
            foreach (var pair in room)
            {
                string row = ExamSessionText(pair.Seat, "row"), bench = ExamSessionText(pair.Seat, "position");
                if (row != lastRow)
                {
                    text.AppendLine($"  Row {row}");
                    lastRow = row;
                    lastBench = "";
                }
                if (bench != lastBench)
                {
                    text.AppendLine($"    Bench {bench}");
                    lastBench = bench;
                }
                string? id = occupied[pair.Key].FirstOrDefault();
                var student = id == null ? null : ExamSessionObject(students, id);
                string details = student is not null
                    ? $"{ExamSessionText(student, "name")} ({id}) · {ExamSessionText(student, "paper")}" + (locked.Contains(id!) ? " · Locked" : "")
                    : (Equals(pair.Seat.TryGetValue("reserved", out var reserved) ? reserved : null, true) ? "Reserved" : "Empty");
                if (Equals(pair.Seat.TryGetValue("accessible", out var accessible) ? accessible : null, true)) details += " · Accessible";
                text.AppendLine($"      Seat {ExamSessionText(pair.Seat, "number")} · {details}");
            }
        }
        return text.ToString();
    }

    private void ShowExamPrintPreview(string name, string content)
    {
        using var document = new PrintDocument { DocumentName = name };
        using var font = new Font("Segoe UI", 10F);
        using var headerFont = new Font("Segoe UI", 11F, FontStyle.Bold);
        int offset = 0;
        document.BeginPrint += (_, _) => offset = 0;
        document.PrintPage += (sender, args) =>
        {
            var area = args.MarginBounds;
            args.Graphics.DrawString("Exam Seating Arrangement", headerFont, Brushes.Black, area);
            area.Y += 34;
            area.Height -= 34;
            string remaining = content.Substring(offset);
            args.Graphics.MeasureString(remaining, font, area.Size, StringFormat.GenericTypographic, out int fit, out _);
            if (fit <= 0) throw new InvalidOperationException("The printer margins leave no room for the seating plan.");
            args.Graphics.DrawString(remaining.Substring(0, fit), font, Brushes.Black, area, StringFormat.GenericTypographic);
            offset += fit;
            args.HasMorePages = offset < content.Length;
        };
        using var preview = new PrintPreviewDialog
        {
            Document = document, Text = "Exam seating print preview", Width = 980, Height = 730, UseAntiAlias = true
        };
        preview.ShowDialog(this);
    }
}

internal sealed partial class ExamSeatingMoveDialog : RadForm
{
    private readonly ExamSeatingSession draft;
    private readonly ExamSeatingPlan plan;
    internal string StudentId => student.SelectedValue as string ?? "";
    internal string SeatId => seat.SelectedItem?.Value as string ?? "";
    internal bool LockAssignment => lockAssignment.IsChecked;

    internal ExamSeatingMoveDialog(ExamSeatingSession draft, ExamSeatingPlan plan)
    {
        this.draft = draft;
        this.plan = plan;
        InitializeComponent();
        var roster = new DataTable();
        foreach (string column in new[] { "ID", "Name", "Father's name", "Admission number" }) roster.Columns.Add(column, typeof(string));
        foreach (var candidate in plan.Students.Values)
        {
            var person = candidate.Student;
            roster.Rows.Add(person.Id, person.Name, person.Father, person.Number);
        }
        foreach (string id in draft.Assignments.Keys.Concat(draft.Locks).Distinct().Where(id => !plan.Students.ContainsKey(id)))
            roster.Rows.Add(id, "Outside the roster", "", "");
        student.DataSource = roster;
        var grid = student.EditorControl;
        grid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        grid.ShowGroupPanel = false;
        student.MultiColumnComboBoxElement.DropDownWidth = 515;
        student.SelectedIndex = -1;
        StudentChanged(this, EventArgs.Empty);
    }

    private void StudentChanged(object? sender, EventArgs e)
    {
        error.Text = "";
        string id = StudentId;
        seat.Items.Clear();
        seat.Items.Add(new RadListDataItem("Unassign student", ""));
        if (id.Length > 0 && plan.Students.ContainsKey(id))
            foreach (var pair in plan.Seats)
            {
                var item = pair.Value;
                seat.Items.Add(new RadListDataItem($"{item.Classroom} · Row {item.Row} · Bench {item.Position} · Seat {item.Number}", pair.Key));
            }
        string? previous = draft.Assignments.TryGetValue(id, out var stored) ? stored : null;
        seat.SelectedItem = seat.Items.FirstOrDefault(item => Equals(item.Value, previous)) ?? seat.Items[0];
        lockAssignment.IsChecked = draft.Locks.Contains(id);
        lockAssignment.Enabled = plan.Students.ContainsKey(id);
        seat.Enabled = id.Length > 0;
    }

    private void ApplyClick(object? sender, EventArgs e)
    {
        if (StudentId.Length == 0)
        {
            error.Text = "Choose a student.";
            return;
        }
        DialogResult = DialogResult.OK;
        Close();
    }
}
