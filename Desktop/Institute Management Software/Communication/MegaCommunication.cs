using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MegaCommunication : RadForm
{
    private MegaCommunicationData.Metadata metadata = new("", "Institute ERP", []);
    private DataTable? recipients;
    private bool loading;
    private bool loadingExams;
    private int examRequest;

    public MegaCommunication()
    {
        InitializeComponent();
        campaign.SelectedIndex = audience.SelectedIndex = channel.SelectedIndex = greeting.SelectedIndex = 0;
        date.Value = DateTime.Today;
        CampaignChanged(this, EventArgs.Empty);
    }

    private bool IsAttendance => campaign.SelectedIndex == 0;
    private bool IsExam => campaign.SelectedIndex == 2;
    private bool IsGreeting => campaign.SelectedIndex == 3;
    private string CampaignCode => Convert.ToString(campaign.SelectedValue) ?? "absentees";
    private string CourseCode => Convert.ToString(course.SelectedValue) ?? "";

    private async void FormLoaded(object? sender, EventArgs args)
    {
        SetLoading(true);
        try
        {
            metadata = await MegaCommunicationData.LoadMetadataAsync();
            if (IsDisposed) return;
            foreach (string item in metadata.Classes) course.Items.Add(new RadListDataItem(item, item));
            year.Text = metadata.Year.Length > 0 ? "Academic year " + metadata.Year : "Academic year unavailable";
            feedback.Text = "Choose the campaign scope and load recipients.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) SetLoading(false);
        }
    }

    private void CampaignChanged(object? sender, EventArgs args)
    {
        greeting.Enabled = greetingLabel.Enabled = !IsAttendance;
        date.Visible = dateLabel.Visible = IsAttendance || IsGreeting;
        greeting.Visible = greetingLabel.Visible = IsGreeting;
        exam.Visible = examLabel.Visible = IsExam;
        grid.Columns["Balance"].IsVisible = campaign.SelectedIndex == 1;
        grid.Columns["TotalMarks"].IsVisible = IsExam;
        (subject.Text, message.Text) = CampaignCode switch
        {
            "fee_reminders" => ("Fee Reminder", "Dear Parent, %StudName% of %class% has a pending fee balance of %Amt% for AY %academic_year%. Pending fee types: %Fees%. - %school%"),
            "exam_results" => ("Exam Result Update", "Dear Parent, %StudName% completed %EXAM%. Total Marks: %total%. Grade: %grade%. Regards, %school%"),
            "greetings" => ("Warm Greetings", "Dear %StudName%, warm wishes from %school% on %date%."),
            _ => ("Attendance Alert", "Dear Parent, %StudName% was absent on %date%. Please contact the school if leave was already informed. - %school%")
        };
        ExamScopeChanged(sender, args);
    }

    private async void ExamScopeChanged(object? sender, EventArgs args)
    {
        ScopeChanged(sender, args);
        int revision = ++examRequest;
        exam.Items.Clear();
        exam.Items.Add(new RadListDataItem("Select exam", ""));
        exam.SelectedIndex = 0;
        loadingExams = IsExam && CourseCode.Length > 0;
        SetLoading(loading);
        if (!loadingExams) return;

        try
        {
            foreach (string name in await MegaCommunicationData.LoadExamNamesAsync(metadata.Year, CourseCode, section.Text.Trim()))
            {
                if (IsDisposed || revision != examRequest) return;
                exam.Items.Add(new RadListDataItem(name, name));
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && revision == examRequest) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed && revision == examRequest)
            {
                loadingExams = false;
                SetLoading(loading);
            }
        }
    }

    private void ScopeChanged(object? sender, EventArgs args)
    {
        if (recipients == null) return;
        recipients = null;
        grid.DataSource = null;
        UpdateSelection(sender, args);
        UpdatePreview(sender, args);
        feedback.Text = "Scope changed. Load recipients for the current filters.";
    }

    private async void LoadRecipientsClick(object? sender, EventArgs args)
    {
        if (loading || loadingExams) return;
        string examName = Convert.ToString(exam.SelectedValue) ?? "";
        if (IsExam && (CourseCode.Length == 0 || examName.Length == 0))
        {
            feedback.Text = CourseCode.Length == 0 ? "Select a class for exam results." : "Select an exam first.";
            return;
        }
        SetLoading(true);
        feedback.Text = "Loading recipients…";
        try
        {
            var rows = await MegaCommunicationData.LoadRecipientsAsync(CampaignCode, IsGreeting && greeting.SelectedIndex == 0,
                audience.SelectedIndex == 0, CourseCode, section.Text.Trim(), date.Value.Date, metadata.Year, examName);
            if (IsDisposed) return;
            recipients = rows;
            grid.DataSource = rows;
            if (grid.Rows.Count > 0) grid.CurrentRow = grid.Rows[0];
            feedback.Text = rows.Rows.Count == 0 ? "No recipients match the current scope." : "Choose a row to preview the personalized message.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                SetLoading(false);
                UpdateSelection(sender, args);
                UpdatePreview(sender, args);
            }
        }
    }

    private void SetLoading(bool value)
    {
        loading = value;
        campaign.Enabled = audience.Enabled = course.Enabled = section.Enabled = date.Enabled = !value;
        loadRecipients.Enabled = !value && !loadingExams;
        greeting.Enabled = greetingLabel.Enabled = !value && IsGreeting;
        exam.Enabled = !value && !loadingExams && IsExam && CourseCode.Length > 0;
        grid.Enabled = !value;
        channel.Enabled = subject.Enabled = message.Enabled = !value;
        UpdateSelection(this, EventArgs.Empty);
    }

    private void SelectAllClick(object? sender, EventArgs args) => SetSelection(true);

    private void ClearSelectionClick(object? sender, EventArgs args) => SetSelection(false);

    private void SetSelection(bool selected)
    {
        if (recipients == null) return;
        grid.EndEdit();
        foreach (DataRow row in recipients.Rows)
            row["Selected"] = selected;
        UpdateSelection(this, EventArgs.Empty);
    }

    private void UpdateSelection(object? sender, EventArgs args)
    {
        int total = recipients?.Rows.Count ?? 0;
        int selected = recipients?.Rows.Cast<DataRow>().Count(row => row["Selected"] is true) ?? 0;
        selectionCount.Text = $"{selected} of {total} selected";
        selectAll.Enabled = !loading && selected < total;
        clearSelection.Enabled = !loading && selected > 0;
        saveDrafts.Enabled = !loading && selected > 0;
    }

    private async void SaveDraftsClick(object? sender, EventArgs args)
    {
        if (loading || recipients == null) return;
        grid.EndEdit();
        string template = message.Text.Trim();
        if (template.Length == 0)
        {
            feedback.Text = "Enter a message before saving drafts.";
            return;
        }

        string channelCode = channel.Text.ToLowerInvariant();
        string audienceCode = audience.SelectedIndex == 0 ? "parent" : "student";
        DateTime selectedDate = date.Value.Date;
        var drafts = new List<MegaCommunicationData.Draft>();
        int missingDestination = 0;
        foreach (DataRow row in recipients.Rows)
        {
            if (row["Selected"] is not true) continue;
            string Text(string field) => MegaCommunicationData.Text(row, field);
            string parent = Text("ParentUsername");
            string mobile = Text("MobileNumber");
            string rendered = MegaCommunicationData.Render(template, row, selectedDate, metadata).Trim();
            string renderedSubject = MegaCommunicationData.Render(subject.Text.Trim(), row, selectedDate, metadata).Trim();
            if (rendered.Length == 0 || renderedSubject.Length > 255)
            {
                feedback.Text = "Each draft requires a message and a subject of at most 255 characters.";
                return;
            }
            if (channelCode == "email" || (channelCode == "portal" && audienceCode == "parent" && parent.Length == 0) ||
                ((channelCode == "sms" || channelCode == "whatsapp") && mobile.Length == 0))
                missingDestination++;
            drafts.Add(new MegaCommunicationData.Draft(Text("Stud_ID"), Text("Stud_Name"), Text("Course"), Text("Section"),
                Text("Recipient"), parent, mobile, MegaCommunicationData.OptionalText(row, "Exam"), renderedSubject, rendered));
        }
        if (drafts.Count == 0) return;

        string review = $"Save {drafts.Count} {channel.Text} draft(s) for {audience.Text.ToLowerInvariant()}? Drafts appear in Message Queue.";
        if (missingDestination > 0) review += $"\r\n\r\n{missingDestination} recipient(s) have no saved destination for this channel.";
        if (MessageBox.Show(this, review, "Save Message Drafts", MessageBoxButtons.OKCancel,
            MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;

        SetLoading(true);
        feedback.Text = "Saving drafts…";
        try
        {
            int saved = await MegaCommunicationData.SaveDraftsAsync(CampaignCode,
                audienceCode, channelCode, MegaCommunicationData.DateText(selectedDate), template, drafts);
            if (IsDisposed) return;
            SetSelection(false);
            feedback.Text = $"Saved {saved} draft(s) in Message Queue.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) SetLoading(false);
        }
    }

    private void UpdatePreview(object? sender, EventArgs args)
    {
        if (recipients == null || grid.CurrentRow?.DataBoundItem is not DataRowView item)
        {
            preview.Text = "";
            return;
        }

        string recipient = MegaCommunicationData.Text(item.Row, "Recipient");
        string mobile = MegaCommunicationData.Text(item.Row, "MobileNumber");
        string parentUsername = MegaCommunicationData.Text(item.Row, "ParentUsername");
        string address = string.Join(" · ", new[] { recipient, mobile, parentUsername }.Where(value => value.Length > 0));
        preview.Text = string.Join(Environment.NewLine,
            $"To: {address} ({channel.Text})",
            $"Subject: {MegaCommunicationData.Render(subject.Text, item.Row, date.Value, metadata)}",
            "",
            MegaCommunicationData.Render(message.Text, item.Row, date.Value, metadata));
    }
}
