using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SchoolEventPlanner : RadForm
{
    private static readonly CultureInfo Indian = CultureInfo.GetCultureInfo("en-IN");
    private int boardVersion, taskVersion;
    private bool binding;

    public SchoolEventPlanner() => InitializeComponent();

    private async void PlannerShown(object? sender, EventArgs e)
    {
        binding = true;
        status.Items.Add(new RadListDataItem("All Status", ""));
        foreach (string state in new[] { "Planning", "Approval", "Active", "Completed", "Cancelled" })
            status.Items.Add(new RadListDataItem(state, state.ToLowerInvariant()));
        status.SelectedIndex = 0;
        binding = false;
        await LoadBoardAsync();
    }

    private async void RefreshClicked(object? sender, EventArgs e)
    {
        if (!binding) await LoadBoardAsync();
    }

    private async void MonthFilterChanged(object? sender, EventArgs e)
    {
        month.Enabled = filterMonth.Checked;
        if (!binding) await LoadBoardAsync();
    }

    private async void SearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await LoadBoardAsync();
    }

    private async Task LoadBoardAsync()
    {
        int version = ++boardVersion;
        ++taskVersion;
        string query = search.Text.Trim();
        string state = Convert.ToString(status.SelectedValue) ?? "";
        string period = filterMonth.Checked ? month.Value.ToString("yyyy-MM", CultureInfo.InvariantCulture) : "";
        feedback.Text = "Loading events…";
        try
        {
            var result = await LocalQuery.RunAsync(async db =>
            {
                using var totals = await LocalQuery.ReadAsync(db, """
                    SELECT COUNT(*) AS Events,
                        COUNT(CASE WHEN status IN ('planning','approval','active') THEN 1 END) AS Pipeline,
                        COUNT(CASE WHEN start_date>=CURDATE() THEN 1 END) AS Upcoming,
                        (SELECT COUNT(*) FROM school_event_tasks WHERE status<>'done' AND due_date<CURDATE()) AS Overdue
                    FROM school_event_planner
                    """).ConfigureAwait(false);
                var rows = await LocalQuery.ReadAsync(db, """
                    SELECT e.id AS ID, e.title AS Event, e.event_type AS Type, e.audience AS Audience,
                           e.status AS Status, e.start_date AS Starts, e.end_date AS Ends, e.venue AS Venue,
                           e.coordinator AS Coordinator, e.budget AS Budget, e.description AS Description,
                           e.checklist_notes AS Checklist, COUNT(t.id) AS Tasks,
                           COUNT(CASE WHEN t.status='done' THEN 1 END) AS Completed,
                           COUNT(CASE WHEN t.status<>'done' AND t.due_date<CURDATE() THEN 1 END) AS Overdue
                    FROM school_event_planner e LEFT JOIN school_event_tasks t ON t.event_id=e.id
                    WHERE (@q='' OR e.title LIKE @pattern OR e.event_type LIKE @pattern
                           OR e.venue LIKE @pattern OR e.coordinator LIKE @pattern)
                      AND (@status='' OR e.status=@status)
                      AND (@month='' OR DATE_FORMAT(e.start_date,'%Y-%m')=@month)
                    GROUP BY e.id
                    ORDER BY e.start_date IS NULL,e.start_date,e.id DESC
                    """, ("q", query), ("pattern", $"%{query}%"), ("status", state), ("month", period)).ConfigureAwait(false);
                var totalsRow = totals.Rows[0];
                return (Rows: rows, Total: LocalQuery.Text(totalsRow, "Events"), Pipeline: LocalQuery.Text(totalsRow, "Pipeline"),
                    Upcoming: LocalQuery.Text(totalsRow, "Upcoming"), Overdue: LocalQuery.Text(totalsRow, "Overdue"));
            });
            if (IsDisposed || version != boardVersion)
            {
                result.Rows.Dispose();
                return;
            }
            metrics.Text = $"Total Events  {result.Total}     Pipeline  {result.Pipeline}     Upcoming  {result.Upcoming}     Overdue Tasks  {result.Overdue}";
            string selected = SelectedEventId();
            binding = true;
            board.DataSource = result.Rows;
            foreach (string field in new[] { "ID", "Audience", "Budget", "Description", "Checklist", "Overdue" })
                board.Columns[field].IsVisible = false;
            var previous = board.Rows.FirstOrDefault(row => Convert.ToString(row.Cells["ID"].Value) == selected);
            if (previous != null) board.CurrentRow = previous;
            binding = false;
            feedback.Text = board.Rows.Count == 0 ? "No events found for the selected filters." : $"{board.Rows.Count} event(s)";
            await LoadSelectionAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == boardVersion) feedback.Text = "Unable to load events. " + error.Message;
        }
    }

    private string SelectedEventId() => board.CurrentRow is GridViewDataRowInfo selected && board.Columns.Contains("ID")
        ? Convert.ToString(selected.Cells["ID"].Value) ?? "" : "";

    private async void SelectionChanged(object? sender, EventArgs e)
    {
        if (!binding) await LoadSelectionAsync();
    }

    private async Task LoadSelectionAsync()
    {
        int version = ++taskVersion;
        tasks.DataSource = null;
        editEvent.Enabled = false;
        if (!int.TryParse(SelectedEventId(), out int id) || board.CurrentRow is not GridViewDataRowInfo selected)
        {
            details.Text = "Select an event from the board to view details.";
            return;
        }
        editEvent.Enabled = true;
        string Value(string field) => Convert.ToString(selected.Cells[field].Value, CultureInfo.CurrentCulture) ?? "";
        long total = Convert.ToInt64(selected.Cells["Tasks"].Value);
        long complete = Convert.ToInt64(selected.Cells["Completed"].Value);
        decimal readiness = total == 0 ? 0 : Math.Round(100m * complete / total, MidpointRounding.AwayFromZero);
        string StatusLabel()
        {
            string label = TextOr("Status", "planning").Replace('_', ' ');
            return char.ToUpperInvariant(label[0]) + label.Substring(1);
        }
        string TextOr(string field, string fallback)
        {
            string value = Value(field);
            return string.IsNullOrWhiteSpace(value) ? fallback : value;
        }
        string DateLabel(string field) => selected.Cells[field].Value is DateTime date
            ? date.ToString("dd MMM yyyy", Indian) : Value(field);
        string start = DateLabel("Starts"), end = DateLabel("Ends");
        string schedule = start.Length == 0 && end.Length == 0 ? "Dates not set"
            : start.Length == 0 ? end : end.Length == 0 || start == end ? start : $"{start} to {end}";
        decimal budget = selected.Cells["Budget"].Value is decimal amount ? amount : 0;
        string money = Math.Round(budget, MidpointRounding.AwayFromZero).ToString("N0", Indian);
        details.Text = string.Join(Environment.NewLine,
            $"{Value("Event")}  ·  {StatusLabel()}",
            $"{TextOr("Type", "Institute Event")}  ·  {TextOr("Audience", "General audience")}",
            $"Schedule: {schedule}",
            $"Venue: {TextOr("Venue", "Venue pending")}    Coordinator: {TextOr("Coordinator", "Not assigned")}    Budget: Rs. {money}",
            $"Task completion: {Value("Completed")} / {Value("Tasks")}",
            $"Execution readiness: {readiness}%    Overdue tasks: {Value("Overdue")}",
            $"Description: {TextOr("Description", "No event description yet.")}",
            $"Checklist Notes: {TextOr("Checklist", "No checklist notes yet.")}",
            total == 0 ? "Task Desk: No tasks linked to this event yet." : "Task Desk");
        try
        {
            var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT task_title AS Task,
                       COALESCE(NULLIF(owner_name,''),'Owner not assigned') AS Owner,
                       due_date AS Due,
                       CASE status
                           WHEN 'in_progress' THEN 'In progress'
                           WHEN 'blocked' THEN 'Blocked'
                           WHEN 'done' THEN 'Done'
                           ELSE COALESCE(NULLIF(status,''),'Pending')
                       END AS Status,
                       notes AS Notes
                FROM school_event_tasks WHERE event_id=@event ORDER BY due_date IS NULL,due_date,id DESC
                """, ("event", id)));
            if (IsDisposed || version != taskVersion) { rows.Dispose(); return; }
            tasks.DataSource = rows;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == taskVersion) feedback.Text = "Unable to load event tasks. " + error.Message;
        }
    }

    private static void FormatTaskCell(object? sender, CellFormattingEventArgs e)
    {
        if (e.CellElement.RowInfo is GridViewDataRowInfo row && e.CellElement.ColumnInfo.Name == "Due")
            e.CellElement.Text = row.Cells["Due"].Value is DateTime date
                ? date.ToString("dd MMM yyyy", Indian)
                : "No due date";
    }

    private async void ManageClicked(object? sender, EventArgs e)
    {
        int.TryParse(SelectedEventId(), out int id);
        using var editor = new SchoolEventPlannerManage(id);
        editor.ShowDialog(this);
        if (editor.Changed && !IsDisposed) await LoadBoardAsync();
    }
}
