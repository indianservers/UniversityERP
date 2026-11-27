using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AttendanceAbsenteesShare : RadForm
{
    private ClassAttendanceData.Metadata? metadata;
    private AttendanceAbsenteesShareData.Snapshot? snapshot;
    private bool updating;
    private bool loading;
    private bool rendering;
    private bool savingDrafts;
    private readonly Dictionary<string, RecipientRow> eligibleRecipients = new(StringComparer.Ordinal);
    private AttendanceAbsenteesShareData.HistoryEntry[] history = [];
    private readonly HashSet<string> selected = new(StringComparer.Ordinal);
    private sealed record RecipientRow(StudentAttendancePeriodData.CalendarStudent Student,
        AttendanceAbsenteesShareData.Contact[] Contacts, bool Eligible);

    private static readonly string[] SummaryFields =
    [
        "School Name", "Attendance Date", "Class and Section", "Total Students",
        "Present Count", "Full-Day Absent Count", "Partial Absent Count", "Attendance Percentage",
        "Student-wise Absentees List", "Admission Numbers", "Absent Period Numbers", "School Contact Number", "Custom Remarks"
    ];

    private const string DefaultTemplate = "{{SchoolName}}\r\nStudent Absence Notification\r\n\r\n" +
        "Dear {{ParentName}},\r\nThis is to inform you that {{StudentName}}, studying in {{Class}} - {{Section}}, was absent on {{AttendanceDate}}.\r\n\r\n" +
        "Attendance Status: {{AttendanceStatus}}\r\nAbsent Periods: {{AbsentPeriods}}\r\n\r\n" +
        "Kindly contact the school office if you require any clarification.\r\n\r\nRegards,\r\n{{SchoolName}}";

    public AttendanceAbsenteesShare() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        updating = true;
        try
        {
            metadata = await ClassAttendanceData.LoadMetadataAsync();
            if (IsDisposed) return;
            scope.Items.AddRange(new[] { "Whole Institute", "Class / Section", "Multiple Classes" });
            scope.SelectedIndex = 0;
            foreach (string name in metadata.Scopes.Select(item => item.Course).Distinct())
            {
                course.Items.Add(name);
                courses.Items.Add(new RadCheckedListDataItem(name));
            }
            course.SelectedIndex = course.Items.Count > 0 ? 0 : -1;
            kind.Items.AddRange(new[] { "All Absences", "Full Day", "Partial", "Selected Periods" });
            kind.SelectedIndex = 0;
            draftChannel.Items.AddRange(new[] { "SMS", "WhatsApp" });
            draftChannel.SelectedIndex = 0;
            validation.Items.AddRange(new[] { "All Recipients", "Missing / invalid mobile", "Already notified" });
            validation.SelectedIndex = 0;
            foreach (string period in StudentAttendancePeriodData.Periods)
                periods.Items.Add(new RadCheckedListDataItem(period));
            date.Value = DateTime.Today;
            parents.IsChecked = true;
            template.Text = DefaultTemplate;
            for (int index = 0; index < SummaryFields.Length; index++)
            {
                var item = new RadCheckedListDataItem(SummaryFields[index]);
                summaryFields.Items.Add(item);
                item.Checked = index < 9;
            }
            placeholder.Items.AddRange(new[] { "SchoolName", "StudentName", "AdmissionNo", "Class", "Section",
                "AttendanceDate", "AttendanceStatus", "AbsentPeriods", "ParentName", "GuardianName", "SchoolContact" });
            PopulateSections();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
        finally
        {
            updating = false;
        }
        UpdateScope();
        await RefreshHistoryAsync();
        await LoadAsync();
    }

    private async void RefreshClick(object? sender, EventArgs e) => await LoadAsync();

    private void ScopeChanged(object? sender, EventArgs e)
    {
        if (updating) return;
        if (sender == course) PopulateSections();
        UpdateScope();
        snapshot = null;
        selected.Clear();
        Render();
        feedback.Text = "Refresh attendance for the selected date and scope.";
    }

    private async void DateStep(object? sender, EventArgs e)
    {
        if (loading) return;
        DateTime candidate = date.Value.AddDays(sender == previous ? -1 : 1);
        if (candidate < date.MinDate || candidate > date.MaxDate) return;
        date.Value = candidate;
        await LoadAsync();
    }

    private async void DatePresetClick(object? sender, EventArgs e)
    {
        if (loading) return;
        try
        {
            DateTime candidate = DateTime.Today;
            if (sender == yesterday) candidate = candidate.AddDays(-1);
            if (sender == workingDay)
            {
                var working = await AttendanceAbsenteesShareData.LastWorkingDateAsync(candidate);
                if (!working.HasValue)
                {
                    feedback.Text = "No earlier working date recorded in this year’s institute calendar.";
                    return;
                }
                candidate = working.Value;
            }
            if (IsDisposed) return;
            date.Value = candidate;
            await LoadAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
    }

    private void PopulateSections()
    {
        bool wasUpdating = updating;
        updating = true;
        section.Items.Clear();
        section.Items.Add("All Sections");
        foreach (string name in (metadata?.Scopes ?? []).Where(item => item.Course == course.Text)
            .Select(item => item.Section).Where(name => name.Length > 0).Distinct())
            section.Items.Add(name);
        section.SelectedIndex = 0;
        updating = wasUpdating;
    }

    private void UpdateScope()
    {
        course.Enabled = section.Enabled = !loading && scope.SelectedIndex == 1;
        courses.Enabled = !loading && scope.SelectedIndex == 2;
    }

    private async Task LoadAsync()
    {
        if (loading || metadata == null) return;
        if (metadata.CurrentYear.Length == 0)
        {
            feedback.Text = "Set the current academic year before loading attendance.";
            return;
        }
        string[] selectedCourses = scope.SelectedIndex switch
        {
            1 when course.SelectedIndex >= 0 => [course.Text],
            1 => [],
            2 => courses.CheckedItems.Cast<RadCheckedListDataItem>().Select(item => item.Text).ToArray(),
            _ => [""]
        };
        if (selectedCourses.Length == 0)
        {
            feedback.Text = "Select at least one class.";
            return;
        }
        loading = true;
        refresh.Enabled = scope.Enabled = date.Enabled = previous.Enabled = next.Enabled = false;
        today.Enabled = yesterday.Enabled = workingDay.Enabled = false;
        UpdateScope();
        feedback.Text = "Loading saved attendance…";
        try
        {
            string selectedSection = scope.SelectedIndex == 1 && section.SelectedIndex > 0 ? section.Text : "";
            snapshot = await AttendanceAbsenteesShareData.LoadAsync(metadata.CurrentYear, date.Value.Date, selectedCourses, selectedSection);
            if (!IsDisposed)
            {
                selected.Clear();
                feedback.Text = $"{snapshot.Students.Length:N0} students loaded";
                Render();
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = "Attendance unavailable. " + error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed)
            {
                refresh.Enabled = scope.Enabled = date.Enabled = previous.Enabled = next.Enabled = true;
                today.Enabled = yesterday.Enabled = workingDay.Enabled = true;
                UpdateScope();
            }
        }
    }

    private void FiltersChanged(object? sender, EventArgs e)
    {
        if (!updating) Render();
    }

    private void Render()
    {
        rendering = true;
        var activeId = (recipients.CurrentRow?.Tag as RecipientRow)?.Student.Id;
        var all = snapshot?.Students ?? [];
        var absentees = all.Where(student => student.Working && student.AbsentCount > 0).ToArray();
        metrics.Text = $"Total Absentees: {absentees.Length:N0}     Full Day: {absentees.Count(student => student.Status == "Absent"):N0}     Partial: {absentees.Count(student => student.Status == "Partial"):N0}";
        eligibleRecipients.Clear();
        periods.Enabled = kind.SelectedIndex == 3;
        var selectedPeriods = periods.CheckedItems.Cast<RadCheckedListDataItem>().Select(item => item.Text).ToHashSet();
        recipients.Rows.Clear();
        foreach (var student in absentees)
        {
            IEnumerable<AttendanceAbsenteesShareData.Contact> contacts = snapshot == null ? [] : snapshot.Parents[student.Id]
                .Where(contact => parents.IsChecked || contact.Role == "father" && fathers.IsChecked ||
                    contact.Role == "mother" && mothers.IsChecked || contact.Role == "guardian" && guardians.IsChecked);
            if (students.IsChecked)
                contacts = contacts.Append(new AttendanceAbsenteesShareData.Contact(student.Name, "student", student.Mobile));
            var unique = contacts.Where(contact => contact.Mobile.Length > 0)
                .GroupBy(contact =>
                {
                    string phone = AttendanceAbsenteesShareData.NormalizePhone(contact.Mobile);
                    return phone.Length == 0 ? contact.Mobile : phone;
                }).Select(group => group.First()).ToArray();
            int valid = unique.Count(contact => AttendanceAbsenteesShareData.NormalizePhone(contact.Mobile).Length > 0);
            var entry = new RecipientRow(student, unique, valid > 0);
            if (entry.Eligible) eligibleRecipients[student.Id] = entry;
            if (kind.SelectedIndex == 1 && student.Status != "Absent" ||
                kind.SelectedIndex == 2 && student.Status != "Partial" ||
                kind.SelectedIndex == 3 && !student.AbsentPeriods.Split(new[] { ", " }, StringSplitOptions.RemoveEmptyEntries).Any(selectedPeriods.Contains) ||
                (student.Name + " " + student.Admission).IndexOf(search.Text.Trim(), StringComparison.OrdinalIgnoreCase) < 0) continue;
            bool notified = unique.Any(contact => PreviouslyNotified(student.Id, contact.Mobile));
            if (validation.SelectedIndex == 1 && valid != 0 || validation.SelectedIndex == 2 && !notified) continue;
            int index = recipients.Rows.Add(valid > 0 && selected.Contains(student.Id), student.Name, student.Admission, $"{student.Course} - {student.Section}",
                student.Status == "Absent" ? "Full Day" : "Partial", student.AbsentPeriods,
                string.Join(Environment.NewLine, unique.Select(contact => $"{contact.Mobile} · {contact.Name} ({contact.Role})")),
                valid == 0 ? "Missing / invalid mobile" : notified ? "Already notified" : $"{valid} valid recipient(s)");
            var row = recipients.Rows[index];
            row.Tag = entry;
            if (activeId == student.Id) recipients.CurrentRow = row;
        }
        selected.IntersectWith(eligibleRecipients.Keys);
        RenderSummary(this, EventArgs.Empty);
        rendering = false;
        UpdateSelection();
        PreviewStudentChanged(this, EventArgs.Empty);
    }

    private bool PreviouslyNotified(string studentId, string mobile)
    {
        string phone = AttendanceAbsenteesShareData.NormalizePhone(mobile);
        if (phone.Length == 0) return false;
        string dateKey = date.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        return history.Any(entry => entry.StudentId == studentId && entry.Date == dateKey &&
            entry.Status is not ("draft" or "failed") &&
            AttendanceAbsenteesShareData.NormalizePhone(entry.Mobile) == phone);
    }

    private async void HistoryRefreshClick(object? sender, EventArgs e) => await RefreshHistoryAsync();

    private async Task RefreshHistoryAsync()
    {
        historyRefresh.Enabled = false;
        try
        {
            history = await AttendanceAbsenteesShareData.LoadHistoryAsync();
            if (IsDisposed) return;
            RenderHistory(this, EventArgs.Empty);
            if (snapshot != null) Render();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) historyStatus.Text = "History unavailable. " + error.Message;
        }
        finally
        {
            if (!IsDisposed) historyRefresh.Enabled = true;
        }
    }

    private void RenderHistory(object? sender, EventArgs e)
    {
        string query = historySearch.Text.Trim();
        historyGrid.Rows.Clear();
        foreach (var entry in history)
        {
            string recipient = entry.Recipient.Length > 0 ? entry.Recipient : entry.Student;
            string searchable = string.Join(" ", recipient, entry.Message, entry.Status, entry.Mobile);
            if (searchable.IndexOf(query, StringComparison.OrdinalIgnoreCase) < 0) continue;
            historyGrid.Rows.Add(entry.CreatedAt, recipient, entry.Mobile,
                entry.Status == "sent" ? "Handed to sender" : entry.Status,
                entry.CreatedBy, entry.Message, entry.Error);
        }
        historyStatus.Text = historyGrid.Rows.Count == 0 ? "No matching attendance communication records."
            : $"{historyGrid.Rows.Count:N0} attendance communication records";
    }

    private void BeginRecipientEdit(object? sender, GridViewCellCancelEventArgs e)
    {
        if (e.Row.Tag is not RecipientRow { Eligible: true }) e.Cancel = true;
    }

    private void RecipientSelectionChanged(object? sender, GridViewCellEventArgs e)
    {
        if (rendering || e.Column?.Name != "selectedColumn" || e.Row.Tag is not RecipientRow { Eligible: true } row) return;
        if (e.Value is true) selected.Add(row.Student.Id);
        else selected.Remove(row.Student.Id);
        UpdateSelection();
    }

    private void SelectVisible(object? sender, EventArgs e)
    {
        rendering = true;
        bool check = sender == selectAll;
        if (!check) selected.Clear();
        foreach (var row in recipients.Rows)
        {
            if (row.Tag is not RecipientRow { Eligible: true } entry) continue;
            if (check) selected.Add(entry.Student.Id);
            row.Cells["selectedColumn"].Value = check;
        }
        rendering = false;
        UpdateSelection();
    }

    private void UpdateSelection()
    {
        selectionStatus.Text = $"{selected.Count:N0} selected";
        selectAll.Enabled = recipients.Rows.Any(row => row.Tag is RecipientRow { Eligible: true });
        deselectAll.Enabled = selected.Count > 0;
        saveDrafts.Enabled = selected.Count > 0 && !savingDrafts;
    }

    private void PreviewStudentChanged(object? sender, EventArgs e)
    {
        if (rendering) return;
        rendering = true;
        try
        {
            previewContact.Items.Clear();
            if (recipients.CurrentRow?.Tag is RecipientRow row)
            {
                foreach (var contact in row.Contacts)
                    previewContact.Items.Add(new RadListDataItem($"{contact.Name} ({contact.Role}) · {contact.Mobile}", contact));
                previewContact.SelectedIndex = previewContact.Items.Count > 0 ? 0 : -1;
            }
        }
        finally { rendering = false; }
        UpdatePreview(this, EventArgs.Empty);
    }

    private void UpdatePreview(object? sender, EventArgs e)
    {
        if (rendering) return;
        if (recipients.CurrentRow?.Tag is not RecipientRow row)
        {
            preview.Text = "Select an absentee in the Absentee Alerts tab.";
            copyPreview.Enabled = downloadPreview.Enabled = printPreview.Enabled = false;
            return;
        }

        var contact = previewContact.SelectedItem?.Value as AttendanceAbsenteesShareData.Contact;
        preview.Text = ComposeMessage(row.Student, contact, template.Text, date.Value.Date);
        copyPreview.Enabled = downloadPreview.Enabled = printPreview.Enabled = preview.Text.Length > 0;
    }

    private string ComposeMessage(StudentAttendancePeriodData.CalendarStudent student,
        AttendanceAbsenteesShareData.Contact? contact, string messageTemplate, DateTime selectedDate)
    {
        var values = new Dictionary<string, string>
        {
            ["SchoolName"] = snapshot?.SchoolName ?? "Institute ERP",
            ["SchoolContact"] = snapshot?.SchoolPhone ?? "",
            ["StudentName"] = student.Name, ["AdmissionNo"] = student.Admission,
            ["Class"] = student.Course, ["Section"] = student.Section,
            ["AttendanceDate"] = selectedDate.ToString("dd MMMM yyyy", CultureInfo.CurrentCulture),
            ["AttendanceStatus"] = student.Status == "Absent" ? "Full-Day Absent" : "Partial-Day Absent",
            ["AbsentPeriods"] = student.AbsentPeriods,
            ["ParentName"] = contact?.Name ?? "Parent", ["GuardianName"] = contact?.Name ?? "Guardian"
        };
        return System.Text.RegularExpressions.Regex.Replace(messageTemplate, @"{{\s*([\w]+)\s*}}", match =>
            values.TryGetValue(match.Groups[1].Value, out var value) && value.Length > 0 ? value : match.Value);
    }

    private async void SaveDraftsClick(object? sender, EventArgs e)
    {
        if (savingDrafts || loading || selected.Count == 0 || snapshot == null) return;
        DateTime selectedDate = date.Value.Date;
        string channel = draftChannel.SelectedIndex == 1 ? "whatsapp" : "sms";
        string messageTemplate = template.Text;
        var drafts = new List<AttendanceAbsenteesShareDrafts.Draft>();
        int invalid = 0, notified = 0;
        foreach (var entry in eligibleRecipients.Values.Where(entry => selected.Contains(entry.Student.Id)))
        {
            foreach (var contact in entry.Contacts)
            {
                string phone = AttendanceAbsenteesShareData.NormalizePhone(contact.Mobile);
                if (phone.Length == 0) { invalid++; continue; }
                if (PreviouslyNotified(entry.Student.Id, phone)) { notified++; continue; }
                drafts.Add(new AttendanceAbsenteesShareDrafts.Draft(entry.Student, contact, phone,
                    ComposeMessage(entry.Student, contact, messageTemplate, selectedDate)));
            }
        }
        if (drafts.Count == 0)
        {
            feedback.Text = "No new valid recipients. Check your selection or review Message History.";
            return;
        }
        if (drafts.Count > 500)
        {
            feedback.Text = "Select no more than 500 recipient messages per batch.";
            return;
        }
        if (drafts.Any(draft => string.IsNullOrWhiteSpace(draft.Message) || draft.Message.Length > 4096 ||
            draft.Message.Contains("{{") || draft.Message.Contains("}}")))
        {
            feedback.Text = "Resolve all placeholders and enter 1 to 4,096 characters in each message.";
            return;
        }
        var confirmed = MessageBox.Show(this,
            $"Prepare {drafts.Count:N0} {draftChannel.Text} draft(s)? {invalid:N0} invalid and {notified:N0} already notified skipped.\r\n\r\n" +
            "Choose Yes to confirm attendance is finalized and these recipients may receive these messages.",
            "Review attendance drafts", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
        if (confirmed != DialogResult.Yes) return;

        savingDrafts = true;
        UpdateSelection();
        try
        {
            int count = await AttendanceAbsenteesShareDrafts.SaveAsync(selectedDate, channel, messageTemplate, drafts.ToArray());
            if (IsDisposed) return;
            await RefreshHistoryAsync();
            if (!IsDisposed)
                feedback.Text = count == 0 ? "These drafts are already recorded in Message History."
                    : $"{count:N0} attendance draft(s) saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            savingDrafts = false;
            if (!IsDisposed) UpdateSelection();
        }
    }

    private void ResetTemplate(object? sender, EventArgs e) => template.Text = DefaultTemplate;

    private void InsertPlaceholder(object? sender, EventArgs e)
    {
        if (placeholder.SelectedIndex >= 0) template.SelectedText = "{{" + placeholder.Text + "}}";
        template.Focus();
    }

    private void RenderSummary(object? sender, EventArgs e)
    {
        if (updating) return;
        var all = snapshot?.Students ?? [];
        summary.Text = all.Length == 0 ? "" : string.Join(Environment.NewLine, SummaryLines(all));
        copySummary.Enabled = downloadSummary.Enabled = printSummary.Enabled = summary.Text.Length > 0;
    }

    private void CopyOutput(object? sender, EventArgs e)
    {
        string output = sender == copySummary ? summary.Text : preview.Text;
        if (output.Length == 0) return;
        try
        {
            Clipboard.SetText(output);
            feedback.Text = "Attendance text copied.";
        }
        catch (System.Runtime.InteropServices.ExternalException error)
        {
            feedback.Text = error.Message;
        }
    }

    private void PrintOutput(object? sender, EventArgs e)
    {
        bool isSummary = sender == printSummary;
        string output = isSummary ? summary.Text : preview.Text;
        if (string.IsNullOrWhiteSpace(output)) return;
        try
        {
            FeeUi.PrintText(this, isSummary ? "Attendance Summary" : "Attendance Message", output);
        }
        catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or
            System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            feedback.Text = error.Message;
        }
    }

    private void DownloadOutput(object? sender, EventArgs e)
    {
        bool isSummary = sender == downloadSummary;
        string output = isSummary ? summary.Text : preview.Text;
        if (output.Length == 0) return;
        using var dialog = new SaveFileDialog
        {
            Filter = "Text file|*.txt",
            FileName = $"attendance-{(isSummary ? "summary" : "message")}-{date.Value:yyyy-MM-dd}.txt"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllText(dialog.FileName, output, new System.Text.UTF8Encoding(false));
            feedback.Text = "Attendance text saved.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            feedback.Text = error.Message;
        }
    }

    private IEnumerable<string> SummaryLines(StudentAttendancePeriodData.CalendarStudent[] studentsForSummary)
    {
        var options = summaryFields.CheckedItems.Cast<RadCheckedListDataItem>().Select(item => item.Text).ToHashSet();
        if (options.Contains("School Name")) yield return snapshot?.SchoolName ?? "Institute ERP";
        yield return "Class Attendance Summary";
        if (options.Contains("Attendance Date"))
            yield return $"Date: {date.Value.ToString("dd MMMM yyyy", CultureInfo.CurrentCulture)}";
        foreach (var group in studentsForSummary.GroupBy(student => (student.Course, student.Section)))
        {
            var working = group.Where(student => student.Working).ToArray();
            yield return "";
            if (options.Contains("Class and Section")) yield return $"Class: {group.Key.Course} - {group.Key.Section}";
            if (options.Contains("Total Students")) yield return $"Total Students: {group.Count():N0}";
            if (working.Length == 0)
            {
                yield return "No saved working-day attendance.";
                continue;
            }
            var full = working.Where(student => student.Status == "Absent").ToArray();
            var partial = working.Where(student => student.Status == "Partial").ToArray();
            int present = working.Count(student => student.Status == "Present");
            if (options.Contains("Present Count")) yield return $"Present: {present:N0}";
            if (options.Contains("Full-Day Absent Count")) yield return $"Full-Day Absent: {full.Length:N0}";
            if (options.Contains("Partial Absent Count")) yield return $"Partial: {partial.Length:N0}";
            if (options.Contains("Attendance Percentage"))
                yield return $"Attendance (fully present): {100m * present / working.Length:0.00}%";
            if (options.Contains("Student-wise Absentees List"))
            {
                yield return "Absentees:";
                int index = 0;
                foreach (var student in full.Concat(partial))
                {
                    string admission = options.Contains("Admission Numbers")
                        ? $" ({(student.Admission.Length > 0 ? student.Admission : "—")})" : "";
                    string periodsText = options.Contains("Absent Period Numbers") ? $" ({student.AbsentPeriods})" : "";
                    yield return $"{++index}. {student.Name}{admission} — {(student.Status == "Absent" ? "Full Day" : "Partial")}{periodsText}";
                }
            }
        }
        if (options.Contains("School Contact Number") && snapshot is { SchoolPhone.Length: > 0 })
            yield return "School Contact: " + snapshot.SchoolPhone;
        if (options.Contains("Custom Remarks") && summaryRemarks.Text.Length > 0)
            yield return summaryRemarks.Text;
    }
}
