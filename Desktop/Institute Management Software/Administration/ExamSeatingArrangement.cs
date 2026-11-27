using System.ComponentModel;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ExamSeatingArrangement : RadForm
{
    private ExamSeatingData.Workspace? workspace;
    private bool loading;
    private readonly BindingList<RoomDraft> rooms = [];
    private readonly BindingList<RuleDraft> separationRules = [];

    private sealed record Choice(string Value, string Caption);

    private static readonly Choice[] Policies =
        [new("off", "Off"), new("preferred", "Preferred"), new("required", "Required")];
    private static readonly Choice[] RoomUses =
        [new("order", "Classroom order"), new("compact", "Use fewer rooms"), new("balance", "Balance occupancy")];

    private sealed class RoomDraft(ExamSeatingRoom value)
    {
        public string Id { get; } = value.Id;
        public string Name { get; set; } = value.Name;
        public string Location { get; set; } = value.Location;
        public int Capacity { get; set; } = value.Capacity;
        public bool Unavailable { get; set; } = value.Unavailable;
        public BindingList<BenchDraft> Benches { get; } = new(value.Benches.Select(bench => new BenchDraft(bench)).ToList());
        public int BenchCount => Benches.Count;

        public ExamSeatingRoom ToRoom() => new()
        {
            Id = Id, Name = Name?.Trim() ?? "", Location = Location?.Trim() ?? "", Capacity = Capacity,
            Unavailable = Unavailable, Benches = Benches.Select(bench => bench.ToBench()).ToArray()
        };
    }

    private sealed class BenchDraft(ExamSeatingBench value)
    {
        public string Id { get; } = value.Id;
        public int Row { get; set; } = value.Row;
        public int Position { get; set; } = value.Position;
        public int Count { get; set; } = value.Count;
        public string Blocked { get; set; } = string.Join(",", value.Blocked);
        public string Accessible { get; set; } = string.Join(",", value.Accessible);
        public string Reserved { get; set; } = string.Join(",", value.Reserved);

        public ExamSeatingBench ToBench() => new()
        {
            Id = Id, Row = Row, Position = Position, Count = Count,
            Blocked = ParseSeats(Blocked, "blocked"),
            Accessible = ParseSeats(Accessible, "accessible"),
            Reserved = ParseSeats(Reserved, "reserved")
        };

        private static int[] ParseSeats(string? values, string type)
        {
            var seats = new List<int>();
            foreach (string token in (values ?? "").Split(',').Select(token => token.Trim()).Where(token => token.Length > 0))
            {
                if (!int.TryParse(token, NumberStyles.Integer, CultureInfo.InvariantCulture, out int seat))
                    throw new InvalidOperationException($"Enter comma-separated whole numbers for {type} seats.");
                seats.Add(seat);
            }
            return seats.ToArray();
        }
    }

    private sealed class RuleDraft(string label, ExamSeatingSeparation value)
    {
        public string Label { get; } = label;
        public string Mode { get; set; } = value.Mode;
        public bool Bench { get; set; } = value.Zones.Contains("bench");
        public bool Side { get; set; } = value.Zones.Contains("side");
        public bool Front { get; set; } = value.Zones.Contains("front");
        public bool Diagonal { get; set; } = value.Zones.Contains("diagonal");

        public ExamSeatingSeparation ToRule() => new()
        {
            Mode = Mode,
            Zones = new[] { ("bench", Bench), ("side", Side), ("front", Front), ("diagonal", Diagonal) }
                .Where(zone => zone.Item2).Select(zone => zone.Item1).ToArray()
        };
    }

    public ExamSeatingArrangement()
    {
        InitializeComponent();
        InitializeExamSeatingSessionPage();

        Load += ExamSeatingLoaded;
        openAdministration.Click += OpenAdministrationClick;
        reloadWorkspace.Click += ReloadWorkspaceClick;
        roomGrid.CurrentRowChanged += CurrentRoomChanged;
        addRoom.Click += AddRoomClick;
        removeRoom.Click += RemoveRoomClick;
        addBench.Click += AddBenchClick;
        bulkAddBenches.Click += BulkAddBenchesClick;
        removeBench.Click += RemoveBenchClick;
        saveRooms.Click += SaveRoomsClick;
        saveConstraints.Click += SaveRulesClick;

        savedExamSession.SelectedIndexChanged += SavedExamSessionChanged;
        newExamSessionButton.Click += NewExamSessionClick;
        addExamGroupButton.Click += AddExamGroupClick;
        removeExamGroupButton.Click += RemoveExamGroupClick;
        checkExamSessionButton.Click += CheckExamSessionClick;
        saveExamSessionButton.Click += SaveExamSessionClick;
        generateExamSessionButton.Click += GenerateExamSessionClick;
        publishExamSessionButton.Click += PublishExamSessionClick;
        viewPublishedExamSessionButton.Click += ViewPublishedExamSessionClick;
        examRosterButton.Click += ViewExamRosterClick;
        examAccommodationsButton.Click += EditExamAccommodationsClick;
        examViewDraftButton.Click += ViewDraftExamSessionClick;
        examMoveStudentButton.Click += MoveExamStudentClick;
        examPrintPlanButton.Click += PrintExamPlanClick;
    }

    partial void InitializeExamSeatingSessionPage();
    partial void ExamSeatingWorkspaceChanged();

    private async void ExamSeatingLoaded(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        roomGrid.DataSource = rooms;
        separationGrid.DataSource = separationRules;
        var modeColumn = (GridViewComboBoxColumn)separationGrid.Columns["Mode"];
        modeColumn.ValueMember = nameof(Choice.Value);
        modeColumn.DisplayMember = nameof(Choice.Caption);
        modeColumn.DataSource = Policies;
        BindChoices(spareMode, Policies);
        BindChoices(roomUse, RoomUses);
        await ReloadWorkspaceAsync();
    }

    private static void BindChoices(RadDropDownList list, Choice[] options)
    {
        list.DisplayMember = nameof(Choice.Caption);
        list.ValueMember = nameof(Choice.Value);
        list.DataSource = options;
    }

    private void OpenAdministrationClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow window) window.OpenPage(typeof(Administration));
    }

    private async void ReloadWorkspaceClick(object? sender, EventArgs e)
    {
        if (workspace != null && MessageBox.Show(this,
                "Reload saved settings and discard any unsaved classroom and constraint edits?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        await ReloadWorkspaceAsync();
    }

    private Task ReloadWorkspaceAsync() => RunAsync(async () =>
    {
        var saved = await ExamSeatingData.LoadAsync();
        if (IsDisposed) return;
        workspace = saved;
        rooms.Clear();
        foreach (var room in saved.Rooms) rooms.Add(new RoomDraft(room));
        LoadRules(saved.Rules);
        RefreshBenches();
        ExamSeatingWorkspaceChanged();
        ShowStatus("Exam seating workspace loaded.");
    });

    private void LoadRules(ExamSeatingRules rules)
    {
        benchLimit.Value = rules.BenchLimit;
        seatGap.Value = rules.SeatGap;
        emptyBenches.Value = rules.EmptyBenches;
        spareSeats.Value = rules.Spare;
        spareMode.SelectedValue = rules.SpareMode;
        roomUse.SelectedValue = rules.RoomUse;
        keepClass.IsChecked = rules.KeepClass;
        spreadPapers.IsChecked = rules.SpreadPapers;
        preferNearby.IsChecked = rules.Nearby;
        preserveAssignments.IsChecked = rules.Preserve;
        separationRules.Clear();
        separationRules.Add(new RuleDraft("Same paper", rules.Paper));
        separationRules.Add(new RuleDraft("Same subject", rules.Subject));
        separationRules.Add(new RuleDraft("Same class", rules.Course));
        separationRules.Add(new RuleDraft("Same section", rules.Section));
    }

    private ExamSeatingRules ReadRules() => new()
    {
        BenchLimit = (int)benchLimit.Value, SeatGap = (int)seatGap.Value, EmptyBenches = (int)emptyBenches.Value,
        Spare = (int)spareSeats.Value, SpareMode = (string?)spareMode.SelectedValue ?? "",
        RoomUse = (string?)roomUse.SelectedValue ?? "", KeepClass = keepClass.IsChecked,
        SpreadPapers = spreadPapers.IsChecked, Nearby = preferNearby.IsChecked, Preserve = preserveAssignments.IsChecked,
        Paper = separationRules[0].ToRule(), Subject = separationRules[1].ToRule(),
        Course = separationRules[2].ToRule(), Section = separationRules[3].ToRule()
    };

    private void CurrentRoomChanged(object? sender, CurrentRowChangedEventArgs e) => RefreshBenches();

    private RoomDraft? CurrentRoom => roomGrid.CurrentRow?.DataBoundItem as RoomDraft;

    private void RefreshBenches()
    {
        var room = CurrentRoom;
        benchGrid.DataSource = room?.Benches;
        benchesHeading.Text = room == null ? "Benches" : $"Benches ({room.BenchCount})";
        removeRoom.Enabled = room != null;
        addBench.Enabled = removeBench.Enabled = bulkAddBenches.Enabled = room != null;
    }

    private void AddRoomClick(object? sender, EventArgs e)
    {
        roomGrid.EndEdit();
        if (rooms.Count >= 100)
        {
            ShowStatus("A workspace can contain up to 100 classrooms.", true);
            return;
        }

        rooms.Add(new RoomDraft(new ExamSeatingRoom()));
        roomGrid.CurrentRow = roomGrid.Rows[rooms.Count - 1];
        roomGrid.CurrentColumn = roomGrid.Columns["Name"];
        roomGrid.Focus();
        roomGrid.BeginEdit();
    }

    private void RemoveRoomClick(object? sender, EventArgs e)
    {
        if (CurrentRoom is not { } room) return;
        benchGrid.EndEdit();
        roomGrid.EndEdit();
        rooms.Remove(room);
        RefreshBenches();
    }

    private void AddBenchClick(object? sender, EventArgs e)
    {
        benchGrid.EndEdit();
        if (CurrentRoom is not { } room) return;
        int nextPosition = room.Benches.Count == 0 ? 1 : room.Benches.Max(bench => bench.Position) + 1;
        if (room.BenchCount >= 200 || nextPosition > 200)
        {
            ShowStatus("Enter a valid bench layout with up to 200 benches and 10 seats per bench.", true);
            return;
        }
        room.Benches.Add(new BenchDraft(new ExamSeatingBench { Position = nextPosition }));
        RefreshBenchCount(room);
    }

    private void BulkAddBenchesClick(object? sender, EventArgs e)
    {
        benchGrid.EndEdit();
        if (CurrentRoom is not { } room) return;
        int firstRow = room.Benches.Count == 0 ? 1 : room.Benches.Max(bench => bench.Row) + 1;
        int rowCount = (int)bulkRows.Value;
        int benchesPerRow = (int)bulkColumns.Value;
        int seatsPerBench = (int)bulkSeats.Value;
        if (firstRow + rowCount - 1 > 200 || rowCount * benchesPerRow + room.BenchCount > 200)
        {
            ShowStatus("Enter a valid bench layout with up to 200 benches and 10 seats per bench.", true);
            return;
        }

        for (int row = firstRow; row < firstRow + rowCount; row++)
            for (int position = 1; position <= benchesPerRow; position++)
                room.Benches.Add(new BenchDraft(new ExamSeatingBench { Row = row, Position = position, Count = seatsPerBench }));
        RefreshBenchCount(room);
    }

    private void RemoveBenchClick(object? sender, EventArgs e)
    {
        if (CurrentRoom is not { } room || benchGrid.CurrentRow?.DataBoundItem is not BenchDraft bench) return;
        benchGrid.EndEdit();
        room.Benches.Remove(bench);
        RefreshBenchCount(room);
    }

    private void RefreshBenchCount(RoomDraft room)
    {
        benchesHeading.Text = $"Benches ({room.BenchCount})";
        rooms.ResetItem(rooms.IndexOf(room));
    }

    private async void SaveRoomsClick(object? sender, EventArgs e) => await SaveSetupAsync(true);

    private async void SaveRulesClick(object? sender, EventArgs e) => await SaveSetupAsync(false);

    private Task SaveSetupAsync(bool saveRooms) => RunAsync(async () =>
    {
        if (workspace is not { } saved) return;
        roomGrid.EndEdit();
        benchGrid.EndEdit();
        separationGrid.EndEdit();
        var roomValues = saveRooms ? rooms.Select(room => room.ToRoom()).ToArray() : saved.Rooms;
        var rules = saveRooms ? saved.Rules : ReadRules();
        var updated = await ExamSeatingData.SaveSetupAsync(saved.Revision, roomValues, rules);
        if (IsDisposed) return;
        workspace = updated;
        ExamSeatingWorkspaceChanged();
        ShowStatus("Setup saved.");
    });

    private async Task RunAsync(Func<Task> action)
    {
        if (loading) return;
        loading = true;
        seatingTabs.Enabled = false;
        reloadWorkspace.Enabled = false;
        try
        {
            ShowStatus("Working…");
            await action();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) ShowStatus(error.Message, true);
        }
        finally
        {
            loading = false;
            if (!IsDisposed)
            {
                seatingTabs.Enabled = workspace != null;
                reloadWorkspace.Enabled = true;
            }
        }
    }

    private void ShowStatus(string text, bool isError = false)
    {
        seatingStatus.ForeColor = isError ? Color.Firebrick : SystemColors.ControlText;
        seatingStatus.Text = text;
    }
}
