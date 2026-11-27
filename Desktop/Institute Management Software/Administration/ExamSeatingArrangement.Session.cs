using System.ComponentModel;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ExamSeatingArrangement
{
    private sealed record SessionChoice(string Id, string Caption)
    {
        public override string ToString() => Caption;
    }

    private sealed class ExamGroupDraft(ExamSeatingGroup group)
    {
        public string Paper { get; set; } = group.Paper;
        public string Subject { get; set; } = group.Subject;
        public string Course { get; set; } = group.Course;
        public string Section { get; set; } = group.Section;
        public string Room { get; set; } = group.Room;
        public string ExcludedText { get; set; } = string.Join(", ", group.Excluded);

        internal ExamSeatingGroup ToGroup() => new()
        {
            Paper = Paper.Trim(), Subject = Subject.Trim(), Course = Course, Section = Section, Room = Room,
            Excluded = ExcludedText.Split([',', ' ', '\r', '\n', '\t'], StringSplitOptions.RemoveEmptyEntries)
        };
    }

    private sealed record ExamPlanRow(string Student, string Name, string Paper, string Seat, string Status);

    private readonly BindingList<ExamGroupDraft> examGroupDrafts = [];
    private ExamSeatingSession activeExamSession = new();
    private bool loadingExamSession;

    partial void InitializeExamSeatingSessionPage()
    {
        examSessionGroups.DataSource = examGroupDrafts;
        SetExamSession(new ExamSeatingSession());
    }

    partial void ExamSeatingWorkspaceChanged()
    {
        if (workspace == null || savedExamSession == null) return;
        loadingExamSession = true;
        savedExamSession.Items.Clear();
        savedExamSession.Items.Add(new RadListDataItem("Unsaved session", ""));
        foreach (string id in workspace.Sessions.Keys)
        {
            var draft = ExamSeatingData.GetDraft(workspace, id);
            if (draft != null) savedExamSession.Items.Add(new RadListDataItem(draft.Name, id));
        }
        savedExamSession.SelectedIndex = 0;
        foreach (RadListDataItem choice in savedExamSession.Items)
            if (Equals(choice.Value, activeExamSession.Id)) savedExamSession.SelectedItem = choice;

        ((GridViewComboBoxColumn)examSessionGroups.Columns["Course"]).DataSource =
            workspace.Roster.Select(student => student.Course).Where(value => value.Length > 0).Distinct().OrderBy(value => value).ToArray();
        ((GridViewComboBoxColumn)examSessionGroups.Columns["Section"]).DataSource =
            new[] { "" }.Concat(workspace.Roster.Select(student => student.Section)).Distinct().OrderBy(value => value).ToArray();
        ((GridViewComboBoxColumn)examSessionGroups.Columns["Room"]).DataSource =
            new[] { new SessionChoice("", "Any selected classroom") }.Concat(workspace.Rooms.Select(room => new SessionChoice(room.Id, room.Name))).ToArray();

        string[] roomIds = examSessionRooms.CheckedItems.OfType<SessionChoice>().Select(room => room.Id).ToArray();
        ReloadExamSessionRooms(roomIds);
        loadingExamSession = false;
    }

    private void SavedExamSessionChanged(object? sender, EventArgs e)
    {
        if (loadingExamSession || workspace == null) return;
        if (savedExamSession.SelectedItem?.Value is string id && id.Length > 0 && ExamSeatingData.GetDraft(workspace, id) is { } draft)
            SetExamSession(draft);
        else
            SetExamSession(new ExamSeatingSession());
    }

    private void SetExamSession(ExamSeatingSession session)
    {
        activeExamSession = session;
        ClearExamPlanActions();
        examSessionName.Text = session.Name;
        examSessionStart.Value = session.Start;
        examSessionEnd.Value = session.End;
        ReloadExamSessionRooms(session.RoomIds);
        examGroupDrafts.Clear();
        foreach (var group in session.Groups) examGroupDrafts.Add(new ExamGroupDraft(group));
        if (examGroupDrafts.Count == 0) examGroupDrafts.Add(new ExamGroupDraft(new ExamSeatingGroup()));
        examSessionPlan.DataSource = null;
        examSessionPlanSummary.Text = "";
    }

    private void ReloadExamSessionRooms(string[] selected)
    {
        examSessionRooms.Items.Clear();
        if (workspace == null) return;
        foreach (var room in workspace.Rooms.Where(candidate => !candidate.Unavailable))
            examSessionRooms.Items.Add(new SessionChoice(room.Id, room.Name), selected.Contains(room.Id));
    }

    private ExamSeatingSession ReadExamSession()
    {
        examSessionGroups.EndEdit();
        activeExamSession.Name = examSessionName.Text.Trim();
        activeExamSession.Start = examSessionStart.Value;
        activeExamSession.End = examSessionEnd.Value;
        activeExamSession.RoomIds = examSessionRooms.CheckedItems.OfType<SessionChoice>().Select(room => room.Id).ToArray();
        activeExamSession.Groups = examGroupDrafts.Select(group => group.ToGroup()).ToArray();
        return activeExamSession;
    }

    private void NewExamSessionClick(object? sender, EventArgs e)
    {
        loadingExamSession = true;
        savedExamSession.SelectedIndex = 0;
        loadingExamSession = false;
        SetExamSession(new ExamSeatingSession());
    }

    private void AddExamGroupClick(object? sender, EventArgs e) => examGroupDrafts.Add(new ExamGroupDraft(new ExamSeatingGroup()));

    private void RemoveExamGroupClick(object? sender, EventArgs e)
    {
        if (examSessionGroups.CurrentRow?.DataBoundItem is ExamGroupDraft group)
            examGroupDrafts.Remove(group);
    }

    private async void CheckExamSessionClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        if (workspace != null) ShowExamPlan(ExamSeatingData.CheckSession(workspace, ReadExamSession()), "Draft");
        return Task.CompletedTask;
    });

    private async void SaveExamSessionClick(object? sender, EventArgs e) => await RunAsync(() => SaveExamSessionAsync("save"));
    private async void GenerateExamSessionClick(object? sender, EventArgs e) => await RunAsync(() => SaveExamSessionAsync("generate"));
    private async void PublishExamSessionClick(object? sender, EventArgs e) => await RunAsync(() => SaveExamSessionAsync("publish"));

    private async Task SaveExamSessionAsync(string action)
    {
        if (workspace == null) return;
        var result = await ExamSeatingData.SaveSessionAsync(workspace.Revision, action, ReadExamSession());
        if (IsDisposed) return;
        workspace = result.Workspace;
        var draft = ExamSeatingData.GetDraft(workspace, activeExamSession.Id);
        if (draft != null) SetExamSession(draft);
        ExamSeatingWorkspaceChanged();
        ShowExamPlan(result.Plan, action == "publish" ? "Published" : "Draft");
        ShowStatus(action == "publish" ? "Plan published." : "Draft saved.");
    }

    private void ShowExamPlan(ExamSeatingPlan plan, string caption)
    {
        TrackExamPlan(plan, caption);
        var rows = plan.Assignments.Select(pair =>
        {
            var student = plan.Students[pair.Key];
            var seat = plan.Seats[pair.Value];
            return new ExamPlanRow(pair.Key, student.Student.Name, student.Paper,
                $"{seat.Classroom} / {seat.Row}.{seat.Position}.{seat.Number}", "Seated");
        }).Concat(plan.Unseated.Select(item => new ExamPlanRow(item.Candidate.Student.Id,
            item.Candidate.Student.Name, item.Candidate.Paper, "", item.Reason))).ToArray();
        examSessionPlan.DataSource = rows;
        string overview = $"{caption} — {plan.Assignments.Count} seated, {plan.Unseated.Count} unseated, {plan.SpareLeft} spare";
        examSessionPlanSummary.Text = string.Join(" · ", new[] { overview }.Concat(plan.Issues).Concat(plan.Warnings));
    }

    private void ViewPublishedExamSessionClick(object? sender, EventArgs e)
    {
        if (workspace == null || ExamSeatingData.GetPublished(workspace, activeExamSession.Id) is not { } record)
        {
            examSessionPlanSummary.Text = "This session has no published plan.";
            return;
        }

        TrackPublishedExamPlan(record);
        var assignments = ExamSessionObject(record, "assignments");
        var students = ExamSessionObject(record, "students");
        var seats = ExamSessionObject(record, "seats");
        var rows = assignments.Select(pair =>
        {
            var seat = ExamSessionObject(seats, Convert.ToString(pair.Value) ?? "");
            var student = ExamSessionObject(students, pair.Key);
            return new ExamPlanRow(pair.Key, ExamSessionText(student, "name"), ExamSessionText(student, "paper"),
                $"{ExamSessionText(seat, "classroom")} / {ExamSessionText(seat, "row")}.{ExamSessionText(seat, "position")}.{ExamSessionText(seat, "number")}", "Seated");
        }).ToArray();
        examSessionPlan.DataSource = rows;
        examSessionPlanSummary.Text = $"Published seating — {rows.Length} seated";
    }

    private static Dictionary<string, object> ExamSessionObject(Dictionary<string, object> source, string key) =>
        source.TryGetValue(key, out var value) && value is Dictionary<string, object> result ? result : new Dictionary<string, object>();

    private static string ExamSessionText(Dictionary<string, object> source, string key) =>
        source.TryGetValue(key, out var value) ? Convert.ToString(value) ?? "" : "";
}
