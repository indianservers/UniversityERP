using System.ComponentModel;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ExamSeatingArrangement
{
    private void EditExamAccommodationsClick(object? sender, EventArgs e)
    {
        if (workspace == null) return;
        var draft = ReadExamSession();
        using var dialog = new ExamSeatingAccommodationsDialog(draft, workspace.Roster, workspace.Rooms);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;

        draft.Requirements = dialog.Requirements;
        draft.Pairs = dialog.Pairs;
        ClearExamPlanActions();
        examSessionPlan.DataSource = null;
        examSessionPlanSummary.Text = "Draft accommodations and pairs updated. Check or save the session.";
    }

    private void ViewExamRosterClick(object? sender, EventArgs e)
    {
        if (workspace == null) return;
        using var dialog = new ExamSeatingRosterDialog(workspace.Roster);
        dialog.ShowDialog(this);
    }
}

internal sealed partial class ExamSeatingAccommodationsDialog : RadForm
{
    private sealed record AccommodationRow(string Id, string Student, string RoomId, string Room,
        bool Accessible, bool Front, bool Exclusive);
    private sealed record PairRow(string LeftId, string RightId, string Left, string Right);

    private readonly BindingList<AccommodationRow> accommodations = [];
    private readonly BindingList<PairRow> pairs = [];
    private readonly Dictionary<string, string> studentNames;
    private readonly Dictionary<string, string> roomNames;

    internal ExamSeatingAccommodationsDialog(ExamSeatingSession session, ExamSeatingStudent[] roster, ExamSeatingRoom[] rooms)
    {
        InitializeComponent();
        studentNames = roster.GroupBy(student => student.Id).ToDictionary(group => group.Key, group => group.First().Name);
        roomNames = rooms.ToDictionary(room => room.Id, room => room.Name);
        accommodationStudent.DataSource = roster.ToArray();
        leftStudent.DataSource = roster.ToArray();
        rightStudent.DataSource = roster.ToArray();
        Shown += (_, _) =>
        {
            leftStudent.SelectedIndex = rightStudent.SelectedIndex = -1;
            if (accommodationGrid.CurrentRow?.DataBoundItem is AccommodationRow)
                LoadAccommodationSelection(this, EventArgs.Empty);
            else
                accommodationStudent.SelectedIndex = -1;
        };
        designatedRoom.Items.Add(new RadListDataItem("Any selected classroom", ""));
        foreach (var room in rooms.OrderBy(value => value.Name))
            designatedRoom.Items.Add(new RadListDataItem(room.Name, room.Id));
        designatedRoom.SelectedIndex = 0;

        foreach (var item in session.Requirements)
        {
            var requirement = item.Value;
            accommodations.Add(new AccommodationRow(item.Key, StudentCaption(item.Key), requirement.Room,
                RoomCaption(requirement.Room), requirement.Accessible, requirement.Front, requirement.Exclusive));
        }
        foreach (var pair in session.Pairs)
            pairs.Add(new PairRow(pair.Left, pair.Right, StudentCaption(pair.Left), StudentCaption(pair.Right)));
        accommodationGrid.DataSource = accommodations;
        pairsGrid.DataSource = pairs;
    }

    internal Dictionary<string, ExamSeatingRequirement> Requirements => accommodations.ToDictionary(row => row.Id,
        row => new ExamSeatingRequirement
        {
            Room = row.RoomId, Accessible = row.Accessible, Front = row.Front, Exclusive = row.Exclusive
        }, StringComparer.Ordinal);

    internal (string Left, string Right)[] Pairs => pairs.Select(row => (row.LeftId, row.RightId)).ToArray();

    private string StudentCaption(string id) =>
        studentNames.TryGetValue(id, out string? name) ? $"{name} ({id})" : id;

    private string RoomCaption(string id) =>
        id.Length == 0 ? "Any selected classroom" :
        roomNames.TryGetValue(id, out string? room) ? room : id;

    private static string StudentId(RadMultiColumnComboBox picker) =>
        picker.SelectedIndex < 0 ? "" : Convert.ToString(picker.SelectedValue) ?? "";

    private void SetAccommodationClick(object? sender, EventArgs e)
    {
        string id = StudentId(accommodationStudent);
        if (id.Length == 0)
        {
            dialogStatus.Text = "Choose a student for the accommodation.";
            return;
        }

        string roomId = Convert.ToString(designatedRoom.SelectedValue) ?? "";
        if (separateClassroom.Checked && roomId.Length == 0)
        {
            dialogStatus.Text = "Choose a designated classroom for a student who needs a separate classroom.";
            return;
        }

        var row = new AccommodationRow(id, StudentCaption(id), roomId, RoomCaption(roomId),
            accessibleSeat.Checked, frontRow.Checked, separateClassroom.Checked);
        int previous = accommodations.ToList().FindIndex(item => item.Id == id);
        if (previous >= 0) accommodations[previous] = row;
        else accommodations.Add(row);
        dialogStatus.Text = "Accommodation set.";
    }

    private void LoadAccommodationSelection(object? sender, EventArgs e)
    {
        if (accommodationGrid.CurrentRow?.DataBoundItem is not AccommodationRow row) return;
        accommodationStudent.SelectedValue = row.Id;
        designatedRoom.SelectedValue = row.RoomId;
        accessibleSeat.Checked = row.Accessible;
        frontRow.Checked = row.Front;
        separateClassroom.Checked = row.Exclusive;
    }

    private void RemoveAccommodationClick(object? sender, EventArgs e)
    {
        if (accommodationGrid.CurrentRow?.DataBoundItem is not AccommodationRow row) return;
        accommodations.Remove(row);
        accommodationStudent.SelectedIndex = -1;
        designatedRoom.SelectedIndex = 0;
        accessibleSeat.Checked = frontRow.Checked = separateClassroom.Checked = false;
        dialogStatus.Text = "Accommodation removed from draft.";
    }

    private void AddSeparatedPairClick(object? sender, EventArgs e)
    {
        string first = StudentId(leftStudent);
        string second = StudentId(rightStudent);
        if (first.Length == 0 || second.Length == 0 || first == second)
        {
            dialogStatus.Text = "Choose two distinct students for the pair.";
            return;
        }
        if (pairs.Any(row => (row.LeftId == first && row.RightId == second) || (row.LeftId == second && row.RightId == first)))
        {
            dialogStatus.Text = "That student pair already exists.";
            return;
        }

        pairs.Add(new PairRow(first, second, StudentCaption(first), StudentCaption(second)));
        leftStudent.SelectedIndex = rightStudent.SelectedIndex = -1;
        dialogStatus.Text = "Separated pair added.";
    }

    private void RemoveSeparatedPairClick(object? sender, EventArgs e)
    {
        if (pairsGrid.CurrentRow?.DataBoundItem is not PairRow row) return;
        pairs.Remove(row);
        dialogStatus.Text = "Separated pair removed from draft.";
    }
}

internal sealed partial class ExamSeatingRosterDialog : RadForm
{
    private readonly ExamSeatingStudent[] roster;

    internal ExamSeatingRosterDialog(ExamSeatingStudent[] roster)
    {
        this.roster = roster;
        InitializeComponent();
        SearchRosterChanged(this, EventArgs.Empty);
    }

    private void SearchRosterChanged(object? sender, EventArgs e)
    {
        string query = rosterSearch.Text.Trim();
        var matches = roster.Where(student => Matches(student.Name) || Matches(student.Id) ||
            Matches(student.Course) || Matches(student.Section)).ToArray();
        rosterGrid.DataSource = matches.Take(100).ToArray();
        rosterSummary.Text = matches.Length > 100
            ? $"{matches.Length} matching students. Showing the first 100."
            : $"{matches.Length} matching students.";

        bool Matches(string value) => value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
    }
}
