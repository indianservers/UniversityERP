using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline : RadForm
{
    private DataTable leads = new();
    private int detailVersion;
    private bool clearingFilters;
    private bool filtersReady;

    public AdmissionsPipeline() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e)
    {
        Populate(stage, "All stages", ("new", "New"), ("contacted", "Contacted"), ("visit_scheduled", "Visit scheduled"),
            ("visit_done", "Visit done"), ("application_started", "Application started"), ("closing", "Closing"));
        Populate(status, "All statuses", ("open", "Open"), ("won", "Won"), ("lost", "Lost"), ("closed", "Closed"), ("archived", "Archived"));
        Populate(archive, "Active", ("archived", "Archived"), ("all", "All leads"));
        Populate(bucket, "Any follow-up", ("today", "Due today"), ("overdue", "Overdue"), ("upcoming", "Upcoming"));
        Populate(sourceCategory, "All source types", Named("Direct", "Digital", "Partner", "Internal", "Referral", "Event"));
        Populate(leadType, "All lead types", Named("New Admission", "Transfer Admission", "Hostel Admission", "Transport Enquiry", "Scholarship Enquiry", "Lateral Entry"));
        Populate(priority, "All priorities", ("hot", "Hot"), ("warm", "Warm"), ("cold", "Cold"));
        Populate(counsellor, "All counsellors");
        filtersReady = true;
        await LoadLeads();
    }

    private static (string Value, string Caption)[] Named(params string[] names) => names.Select(name => (name, name)).ToArray();

    private static void Populate(RadDropDownList list, string placeholder, params (string Value, string Caption)[] choices)
    {
        string selected = Selection(list);
        list.Items.Clear();
        list.Items.Add(new RadListDataItem(placeholder, ""));
        foreach (var (value, caption) in choices) list.Items.Add(new RadListDataItem(caption, value));
        list.SelectedIndex = 0;
        if (selected.Length != 0 && choices.Any(choice => choice.Value == selected)) list.SelectedValue = selected;
    }

    private static string Selection(RadDropDownList list) => Convert.ToString(list.SelectedValue) ?? "";

    private async void ApplyClicked(object? sender, EventArgs e) => await LoadLeads();

    private void SearchChanged(object? sender, EventArgs e) => ScheduleReload(250);

    private void QueryFilterChanged(object? sender, EventArgs e) => ScheduleReload(50);

    private void QueryFilterKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        ScheduleReload(50);
    }

    private void ScheduleReload(int delay)
    {
        if (!filtersReady || clearingFilters) return;
        queryTimer.Stop();
        queryTimer.Interval = delay;
        queryTimer.Start();
    }

    private async void QueryTimerTick(object? sender, EventArgs e) => await LoadLeads();

    private void LocalFilterChanged(object? sender, EventArgs e)
    {
        if (apply.Enabled && !clearingFilters && registry.DataSource is DataTable)
            RenderLeads();
    }

    private async void ClearClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled) return;
        clearingFilters = true;
        search.Clear();
        classFilter.Clear();
        sourceFilter.Clear();
        foreach (var list in new[] { stage, status, archive, bucket, sourceCategory, leadType, priority, counsellor })
            list.SelectedIndex = 0;
        clearingFilters = false;
        await LoadLeads();
    }

    private async Task LoadLeads(string? notice = null)
    {
        if (!apply.Enabled) return;
        queryTimer.Stop();
        apply.Enabled = clear.Enabled = archiveLead.Enabled = restoreLead.Enabled = deleteLead.Enabled = closingDesk.Enabled = convertLead.Enabled = newLead.Enabled = editLead.Enabled = leadBoard.Enabled = followupDesk.Enabled = analytics.Enabled = false;
        callLead.Enabled = whatsappLead.Enabled = smsLead.Enabled = emailLead.Enabled = false;
        try
        {
            string register = Selection(archive), leadStage = Selection(stage), leadStatus = Selection(status);
            string followup = Selection(bucket), term = search.Text.Trim();
            var snapshot = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "admissions_pipeline_leads", "id").ConfigureAwait(false))
                    return (Records: new DataTable(), Counts: new DataTable());
                bool hasArchive = await LocalQuery.HasColumnAsync(db, "admissions_pipeline_leads", "archived").ConfigureAwait(false);
                bool hasExtendedSource = await LocalQuery.HasColumnAsync(db, "admissions_pipeline_leads", "source_partner").ConfigureAwait(false);
                bool hasFollowups = await LocalQuery.HasColumnAsync(db, "admissions_pipeline_followups", "lead_id").ConfigureAwait(false);
                string archived = hasArchive ? "COALESCE(l.archived,0)" : "0";
                string additionalSearch = hasExtendedSource ? " OR l.source_partner LIKE @pattern OR l.campaign_name LIKE @pattern OR l.area_location LIKE @pattern" : "";
                string followupCount = hasFollowups ? "(SELECT COUNT(*) FROM admissions_pipeline_followups f WHERE f.lead_id=l.id)" : "0";
                string lastFollowup = hasFollowups ? "(SELECT MAX(f.follow_up_date) FROM admissions_pipeline_followups f WHERE f.lead_id=l.id)" : "NULL";
                var records = await LocalQuery.ReadAsync(db, $"""
                    SELECT l.*, {followupCount} AS followup_count, {lastFollowup} AS last_followup_date
                    FROM admissions_pipeline_leads l
                    WHERE (@register='all' OR {archived}=(@register='archived'))
                      AND (@stage='' OR l.stage=@stage) AND (@status='' OR l.status=@status)
                      AND (@term='' OR l.student_name LIKE @pattern OR l.parent_name LIKE @pattern OR l.primary_phone LIKE @pattern
                           OR l.class_interest LIKE @pattern OR l.source LIKE @pattern {additionalSearch})
                      AND (@bucket='' OR (l.status='open' AND
                        ((@bucket='today' AND l.follow_up_date=CURDATE()) OR (@bucket='overdue' AND l.follow_up_date<CURDATE())
                          OR (@bucket='upcoming' AND l.follow_up_date>CURDATE()))))
                    ORDER BY CASE WHEN l.status='open' THEN 0 ELSE 1 END, l.follow_up_date IS NULL, l.follow_up_date, l.updated_at DESC
                    """, ("register", register), ("stage", leadStage), ("status", leadStatus), ("bucket", followup),
                    ("term", term), ("pattern", $"%{term}%")).ConfigureAwait(false);
                var counts = await LocalQuery.ReadAsync(db, $"""
                    SELECT COUNT(*) AS total,
                           COUNT(CASE WHEN l.status='open' THEN 1 END) AS open_count,
                           COUNT(CASE WHEN l.status='won' THEN 1 END) AS won_count,
                           COUNT(CASE WHEN l.status='lost' THEN 1 END) AS lost_count,
                           COUNT(CASE WHEN l.status='open' AND l.follow_up_date=CURDATE() THEN 1 END) AS due_today,
                           COUNT(CASE WHEN l.status='open' AND l.follow_up_date<CURDATE() THEN 1 END) AS overdue
                    FROM admissions_pipeline_leads l WHERE {archived}=0
                    """).ConfigureAwait(false);
                return (Records: records, Counts: counts);
            });
            if (IsDisposed) return;
            leads = snapshot.Records;
            UpdateOverview(snapshot.Counts);
            Populate(counsellor, "All counsellors", Named(leads.Rows.Cast<DataRow>().Select(row => Value(row, "assigned_to"))
                .Where(value => value.Length != 0).Distinct(StringComparer.Ordinal).OrderBy(value => value).ToArray()));
            RenderLeads();
            if (notice != null) feedback.Text = $"{notice}. {feedback.Text}";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                apply.Enabled = clear.Enabled = true;
                ShowDetails();
            }
        }
    }

    private void UpdateOverview(DataTable counts)
    {
        string Count(string column) => counts.Rows.Count == 0 ? "0" : LocalQuery.Text(counts.Rows[0], column);
        totalLeads.Text = $"Total Leads  {Count("total")}";
        openLeads.Text = $"Open  {Count("open_count")}";
        wonLeads.Text = $"Won  {Count("won_count")}";
        lostLeads.Text = $"Lost  {Count("lost_count")}";
        dueLeads.Text = $"Due Today  {Count("due_today")}";
        overdueLeads.Text = $"Overdue  {Count("overdue")}";
    }

    private static string Value(DataRow row, string column) =>
        !row.Table.Columns.Contains(column) || row.IsNull(column) ? "" : LocalQuery.Text(row, column);

    private static string Date(DataRow row, string column) =>
        row.Table.Columns.Contains(column) && row[column] is DateTime value ? value.ToString("yyyy-MM-dd") : Value(row, column);

    private static bool Contains(string value, string term) => value.IndexOf(term, StringComparison.OrdinalIgnoreCase) >= 0;

    private void RenderLeads()
    {
        string classTerm = classFilter.Text.Trim(), sourceTerm = sourceFilter.Text.Trim();
        string category = Selection(sourceCategory), type = Selection(leadType), heat = Selection(priority), owner = Selection(counsellor);
        var visible = new DataTable();
        foreach (string heading in new[] { "ID", "Lead", "Student", "Phone", "Email", "Class", "Source",
            "Partner / Campaign / Area", "Stage", "Priority", "Status", "Score", "Counsellor", "Follow-up", "Next Action" })
            visible.Columns.Add(heading, heading == "Score" ? typeof(int) : typeof(string));
        foreach (DataRow row in leads.Rows)
        {
            if (!Contains(Value(row, "class_interest"), classTerm) ||
                !new[] { "source", "source_partner", "campaign_name", "area_location" }.Any(key => Contains(Value(row, key), sourceTerm)) ||
                (category.Length != 0 && Value(row, "source_category") != category) ||
                (type.Length != 0 && Value(row, "lead_type") != type) ||
                (heat.Length != 0 && Value(row, "priority") != heat) ||
                (owner.Length != 0 && Value(row, "assigned_to") != owner)) continue;

            string id = Value(row, "id");
            string code = Value(row, "lead_code");
            string source = string.Join(" / ", new[] { Value(row, "source_category"), Value(row, "source") }
                .Where(value => value.Length != 0));
            string context = new[] { "source_partner", "campaign_name", "area_location" }
                .Select(key => Value(row, key)).FirstOrDefault(value => value.Length != 0) ?? "";
            visible.Rows.Add(id, code.Length == 0 ? $"LEAD-{id}" : code, Value(row, "student_name"), Value(row, "primary_phone"),
                Value(row, "email"), Value(row, "class_interest"), source, context, Value(row, "stage"), Value(row, "priority"),
                Value(row, "status"), AdmissionsBoard.Score(row), Value(row, "assigned_to"), Date(row, "follow_up_date"),
                Value(row, "next_action"));
        }
        registry.DataSource = visible;
        registry.Columns["ID"].IsVisible = false;
        registry.Columns["Email"].Width = 160;
        registry.Columns["Source"].Width = 145;
        registry.Columns["Partner / Campaign / Area"].Width = 165;
        registry.Columns["Next Action"].Width = 145;
        feedback.Text = visible.Rows.Count == 0 ? "No leads found." : $"{visible.Rows.Count} leads";
        ShowDetails();
    }

    private DataRow[] VisibleLeadRows(DataTable visible)
    {
        var ids = visible.Rows.Cast<DataRow>().Select(row => Value(row, "ID")).ToHashSet();
        return leads.Rows.Cast<DataRow>().Where(row => ids.Contains(Value(row, "id"))).ToArray();
    }

    private void AnalyticsClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled || registry.DataSource is not DataTable visible) return;
        using var dialog = new AdmissionsAnalytics(VisibleLeadRows(visible));
        dialog.ShowDialog(this);
    }

    private async void LeadBoardClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled || registry.DataSource is not DataTable visible) return;
        using var board = new AdmissionsBoard(VisibleLeadRows(visible), Selection(stage));
        board.ShowDialog(this);
        if (board.Changed && !IsDisposed) await LoadLeads();
    }

    private void FollowupDeskClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled) return;
        DataRow[] QueueRows() => leads.Rows.Cast<DataRow>().ToArray();
        using var desk = new AdmissionsFollowupHistory(QueueRows(), async () =>
        {
            await LoadLeads();
            return QueueRows();
        });
        desk.ShowDialog(this);
    }

    private async void FollowupsClicked(object? sender, EventArgs e)
    {
        if (registry.CurrentRow is not GridViewDataRowInfo row ||
            !int.TryParse(Convert.ToString(row.Cells["ID"].Value), out int id)) return;
        using var dialog = new AdmissionsFollowupHistory(id, Convert.ToString(row.Cells["Lead"].Value) ?? "", addFollowup.Enabled);
        dialog.ShowDialog(this);
        if (dialog.Changed && !IsDisposed) await LoadLeads();
    }

    private void SelectionChanged(object? sender, CurrentRowChangedEventArgs e) => ShowDetails();

    private async void ShowDetails()
    {
        int version = ++detailVersion;
        string? id = registry.CurrentRow is GridViewDataRowInfo selected && registry.Columns.Contains("ID")
            ? Convert.ToString(selected.Cells["ID"].Value) : null;
        var row = leads.Rows.Cast<DataRow>().FirstOrDefault(item => Value(item, "id") == id);
        followups.Enabled = row != null;
        SetContactActions(row);
        bool archived = row != null && Value(row, "archived") is "1" or "True";
        addFollowup.Enabled = row != null && Value(row, "status") == "open" && !archived;
        archiveReason.Enabled = archiveLead.Enabled = apply.Enabled && row != null && !archived;
        restoreLead.Enabled = apply.Enabled && archived;
        deleteLead.Enabled = apply.Enabled && row != null;
        closingDesk.Enabled = apply.Enabled;
        convertLead.Enabled = deleteLead.Enabled && !archived && Value(row!, "status") == "won";
        newLead.Enabled = leadBoard.Enabled = followupDesk.Enabled = analytics.Enabled = apply.Enabled;
        editLead.Enabled = deleteLead.Enabled && !archived;
        if (row == null)
        {
            details.Clear();
            return;
        }

        var fields = new[]
        {
            ("Status", "status"), ("Parent", "parent_name"), ("Primary Phone", "primary_phone"),
            ("Alternate Phone", "alternate_phone"), ("Email", "email"), ("Class Interest", "class_interest"),
            ("Academic Year", "academic_year"), ("Source Category", "source_category"), ("Source", "source"),
            ("Partner / Faculty", "source_partner"), ("Campaign", "campaign_name"), ("Lead Type", "lead_type"),
            ("Lead Quality", "lead_quality"), ("Fee Plan Interest", "expected_fee_plan"), ("Area / Location", "area_location"),
            ("Preferred Contact", "preferred_contact_time"), ("Transport", "transport_required"), ("Hostel", "hostel_required"),
            ("Assigned To", "assigned_to"), ("Priority", "priority"), ("Next Follow-up", "follow_up_date"),
            ("Next Action", "next_action"), ("Lead Score", ""), ("Address", "address"), ("Notes", "notes"),
            ("Lost Reason", "lost_reason"), ("Admission Number", "admission_number"), ("Joining Date", "joining_date"),
            ("Application Fee", "application_fee_status"), ("Documents", "document_checklist"), ("Archive Reason", "archive_reason")
        };
        string DetailValue(string field) => field switch
        {
            "" => $"{AdmissionsBoard.Score(row)}/100",
            "status" when archived => "Archived",
            "follow_up_date" or "joining_date" => Date(row, field),
            "document_checklist" => ReadLeadDocuments(Value(row, field)),
            _ => Value(row, field)
        };
        details.Text = string.Join(Environment.NewLine, fields.Select(field => (field.Item1, DetailValue(field.Item2)))
            .Where(field => field.Item2.Length != 0).Select(field => $"{field.Item1}  {field.Item2}")
            .Concat(new[] { $"Recorded follow-ups  {Value(row, "followup_count")}", $"Last follow-up  {Date(row, "last_followup_date")}" }));
        if (!apply.Enabled || !int.TryParse(id, out int leadId)) return;

        string capture = $"{TimelineDate(Value(row, "created_at"))}  Lead captured  ·  " +
            $"{WithFallback(Value(row, "parent_name"), "Parent")} - " +
            $"{WithFallback(Value(row, "primary_phone"), "No phone")} - " +
            WithFallback(Value(row, "source"), "Unknown source");
        string prefix = Environment.NewLine + Environment.NewLine + "Contact timeline" + Environment.NewLine + capture;
        try
        {
            var history = await AdmissionsFollowupHistory.ReadHistoryAsync(leadId);
            if (IsDisposed || version != detailVersion) return;
            var entries = history.Rows.Cast<DataRow>().Select(entry =>
            {
                string date = Value(entry, "Follow-up date");
                string title = WithFallback(Value(entry, "Outcome"), WithFallback(Value(entry, "Mode"), "Follow-up"));
                string note = WithFallback(Value(entry, "Remarks"),
                    WithFallback(Value(entry, "Next stage"), Value(entry, "Next follow-up")));
                return $"{TimelineDate(WithFallback(Value(entry, "Created"), date))}  {title}  ·  {date} - {note}";
            });
            details.Text += prefix + string.Concat(entries.Select(entry => Environment.NewLine + entry));
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == detailVersion)
                details.Text += prefix + Environment.NewLine + "Follow-up history could not be loaded.";
        }
    }

    private static string WithFallback(string value, string fallback) => value.Length == 0 ? fallback : value;

    private static string TimelineDate(string value) =>
        DateTime.TryParse(value, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var date)
            ? date.ToString("dd MMM yyyy HH:mm") : value;

    private static string ReadLeadDocuments(string checklist)
    {
        if (checklist.Length == 0) return "";
        try
        {
            var documents = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<string[]>(checklist);
            return documents == null ? "" : string.Join(", ", documents);
        }
        catch (ArgumentException) { return ""; }
        catch (InvalidOperationException) { return ""; }
    }
}
