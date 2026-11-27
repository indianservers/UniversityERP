using System.Data;
using System.Text.RegularExpressions;
using Telerik.WinControls.UI;


namespace Institute_Management_Software;

public sealed partial class AdmissionsBoard : RadForm
{
    private static readonly (string Key, string Label, int Score)[] Stages =
    [
        ("new", "New", 8), ("contacted", "Contacted", 18), ("visit_scheduled", "Visit Scheduled", 36),
        ("visit_done", "Visit Done", 52), ("application_started", "Application Started", 70), ("closing", "Closing", 84)
    ];
    private readonly RadListControl[] columns;
    private readonly RadLabel[] headings;
    private readonly List<DataRow> records = [];
    private readonly List<DataRow> cards = [];
    private DataRow? selected;
    private const string LeadDragFormat = "AdmissionsLeadId";
    private Point dragStart;
    private bool moving;
    private bool rendering;
    private readonly string stageFilter = "";

    public AdmissionsBoard()
    {
        InitializeComponent();
        columns = [newLeads, contacted, scheduled, visited, applications, closing];
        headings = [newLeadsHeading, contactedHeading, scheduledHeading, visitedHeading, applicationsHeading, closingHeading];
    }

    internal AdmissionsBoard(IEnumerable<DataRow> leads, string filter) : this()
    {
        stageFilter = filter;
        records.AddRange(leads.Where(lead => Read(lead, "archived") is not ("1" or "True")));
        cards.AddRange(records.Where(lead => Read(lead, "status") is not ("won" or "lost" or "closed")));
        foreach (var stage in Stages) destination.Items.Add(new RadListDataItem(stage.Label, stage.Key));
        Render();
    }

    internal bool Changed { get; private set; }

    private static string Read(DataRow row, string key) =>
        row.Table.Columns.Contains(key) && !row.IsNull(key) ? LocalQuery.Text(row, key) : "";

    private static string Date(DataRow row) => row.Table.Columns.Contains("follow_up_date") &&
        row["follow_up_date"] is DateTime date ? date.ToString("yyyy-MM-dd") : Read(row, "follow_up_date");

    private static string Stage(DataRow row) => Read(row, "stage") is { Length: > 0 } stage ? stage : "new";

    internal static string StageLabel(string key) =>
        Stages.FirstOrDefault(stage => stage.Key == key).Label ?? key.Replace('_', ' ');

    internal static int Score(DataRow row)
    {
        if (Read(row, "status") == "won") return 100;
        if (Read(row, "status") == "lost") return 5;
        if (Read(row, "archived") is "1" or "True" || Read(row, "status") == "archived") return 0;
        int score = Stages.FirstOrDefault(stage => stage.Key == Stage(row)).Score;
        if (score == 0) score = 12;
        score += Read(row, "priority") switch { "hot" => 16, "warm" => 8, "cold" => -4, _ => 0 };
        if (Read(row, "primary_phone").Length != 0) score += 6;
        if (Read(row, "email").Length != 0) score += 4;
        string followup = Date(row);
        if (followup.Length != 0) score += 8;
        if (Read(row, "next_action").Length != 0) score += 6;
        string source = Read(row, "source") + " " + Read(row, "source_partner");
        if (Read(row, "source_category") == "Partner" || Regex.IsMatch(source, "consult|agent", RegexOptions.IgnoreCase)) score += 7;
        if (Regex.IsMatch(source, "faculty|staff|parent|alumni", RegexOptions.IgnoreCase)) score += 6;
        score += Read(row, "lead_quality") switch { "High Intent" => 12, "Qualified" => 7, "Low Fit" => -8, _ => 0 };
        if (Read(row, "transport_required") == "Required" || Read(row, "hostel_required") == "Required") score += 3;
        if (int.TryParse(Read(row, "followup_count"), out int count)) score += Math.Min(12, count * 4);
        if (DateTime.TryParse(followup, out var date) && date < DateTime.Today && Read(row, "status") is "" or "open") score -= 10;
        return Math.Min(100, Math.Max(0, score));
    }

    private void RenderMetrics()
    {
        var scored = records.Select(row => (Row: row, Score: Score(row))).ToArray();
        int count = scored.Length;
        int won = records.Count(row => Read(row, "status") == "won");
        int conversion = count == 0 ? 0 : (int)Math.Round(won * 100.0 / count, MidpointRounding.AwayFromZero);
        int average = count == 0 ? 0 : (int)Math.Round(scored.Average(item => item.Score), MidpointRounding.AwayFromZero);
        int counsellors = records.Select(row => Read(row, "assigned_to")).Where(value => value.Length != 0).Distinct().Count();
        int hot = scored.Count(item => Read(item.Row, "priority") == "hot" || item.Score >= 70);
        int partner = records.Count(row => Read(row, "source_category") is "Partner" or "Referral");
        int faculty = records.Count(row => Regex.IsMatch(Read(row, "source") + " " + Read(row, "source_partner"),
            "faculty", RegexOptions.IgnoreCase));
        hotMetric.Text = $"Hot Leads  {hot}";
        conversionMetric.Text = $"Conversion  {conversion}%";
        scoreMetric.Text = $"Avg Score  {average}";
        counsellorMetric.Text = $"Active Counsellors  {counsellors}";
        partnerMetric.Text = $"Partner Leads  {partner}";
        facultyMetric.Text = $"Faculty Leads  {faculty}";
    }

    private void Render()
    {
        RenderMetrics();
        rendering = true;
        for (int index = 0; index < columns.Length; index++)
        {
            var stage = Stages[index];
            var items = cards.Where(row => Stage(row) == stage.Key).ToArray();
            headings[index].Text = $"{stage.Label} ({items.Length})";
            var column = columns[index];
            column.Items.Clear();
            if (items.Length == 0) column.Items.Add(new RadListDataItem("No leads") { Enabled = false });
            foreach (DataRow row in items)
                column.Items.Add(new RadListDataItem($"{Read(row, "student_name")}  ·  {Score(row)}") { Tag = row });
            column.SelectedIndex = -1;
        }
        rendering = false;
        var first = columns.FirstOrDefault(list => list.Items.Count > 0 && list.Items[0].Tag is DataRow);
        if (first == null)
        {
            ShowCard(null);
            return;
        }
        first.SelectedIndex = 0;
        ShowCard((DataRow)first.Items[0].Tag);
    }

    private void CardSelected(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (rendering || sender is not RadListControl list || e.Position < 0 || e.Position >= list.Items.Count || list.Items[e.Position].Tag is not DataRow row) return;
        rendering = true;
        foreach (var column in columns)
            if (column != list) column.SelectedIndex = -1;
        rendering = false;
        ShowCard(row);
    }

    private void ShowCard(DataRow? row)
    {
        selected = row;
        move.Enabled = row != null && !moving;
        destination.SelectedValue = row == null ? "" : Stage(row);
        detail.Text = row == null ? "" : string.Join(Environment.NewLine,
            $"{Read(row, "student_name")}  ·  Score {Score(row)}  ·  {Read(row, "priority")}",
            $"{Read(row, "parent_name")}  {Read(row, "primary_phone")}",
            $"Class {Read(row, "class_interest")}  ·  Follow-up {Date(row)}",
            $"{Read(row, "source_category")}  {Read(row, "source_partner")}  {Read(row, "source")}",
            Read(row, "next_action"), Read(row, "notes"));
    }

    private void BoardMouseDown(object? sender, MouseEventArgs e) => dragStart = e.Location;

    private void BoardMouseMove(object? sender, MouseEventArgs e)
    {
        if (moving || e.Button != MouseButtons.Left ||
            (Math.Abs(dragStart.X - e.X) < SystemInformation.DragSize.Width && Math.Abs(dragStart.Y - e.Y) < SystemInformation.DragSize.Height) ||
            sender is not RadListControl list || list.SelectedItem?.Tag is not DataRow row) return;
        list.DoDragDrop(new DataObject(LeadDragFormat, Read(row, "id")), DragDropEffects.Move);
    }

    private void BoardDragOver(object? sender, DragEventArgs e) =>
        e.Effect = !moving && e.Data?.GetDataPresent(LeadDragFormat) == true ? DragDropEffects.Move : DragDropEffects.None;

    private async void BoardDragDrop(object? sender, DragEventArgs e)
    {
        if (sender is not RadListControl list || e.Data?.GetData(LeadDragFormat) is not string id) return;
        int index = Array.IndexOf(columns, list);
        var row = cards.FirstOrDefault(card => Read(card, "id") == id);
        if (index >= 0 && row != null) await MoveAsync(row, Stages[index].Key);
    }

    private async void MoveClicked(object? sender, EventArgs e)
    {
        if (selected != null) await MoveAsync(selected, Convert.ToString(destination.SelectedValue) ?? "");
    }

    private async Task MoveAsync(DataRow row, string stage)
    {
        if (moving || !cards.Contains(row) || stage == Stage(row) || !Stages.Any(option => option.Key == stage)) return;
        moving = true;
        move.Enabled = close.Enabled = false;
        try
        {
            var values = AdmissionsLeadData.Columns.ToDictionary(key => key, key => key == "stage" ? stage :
                key == "follow_up_date" ? Date(row) : Read(row, key));
            values["priority"] = values["priority"] switch { "high" => "hot", "medium" or "" => "warm", "low" => "cold", _ => values["priority"] };
            await AdmissionsLeadData.SaveAsync(Convert.ToInt32(row["id"]), values);
            row["stage"] = stage;
            row["priority"] = values["priority"];
            if (stageFilter.Length != 0 && stageFilter != stage)
            {
                cards.Remove(row);
                records.Remove(row);
            }
            Changed = true;
            Render();
            feedback.Text = $"Lead moved to {Stages.Single(option => option.Key == stage).Label}.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
        finally
        {
            moving = false;
            close.Enabled = true;
            move.Enabled = selected != null;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (moving) e.Cancel = true;
    }
}
