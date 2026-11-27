using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsLeadEditor : RadForm
{
    private DataRow? lead;
    private DataRow[] register = [];
    private readonly Dictionary<string, string[]> choices = new()
    {
        ["source_category"] = ["Direct", "Digital", "Partner", "Internal", "Referral", "Event"],
        ["lead_type"] = ["New Admission", "Transfer Admission", "Hostel Admission", "Transport Enquiry", "Scholarship Enquiry", "Lateral Entry"],
        ["lead_quality"] = ["High Intent", "Qualified", "Nurture", "Low Fit"],
        ["expected_fee_plan"] = ["Regular Fee", "Installments Needed", "Scholarship Needed", "Corporate / Sponsor", "Fee Concern"],
        ["transport_required"] = ["Required", "Not Required", "Maybe"],
        ["hostel_required"] = ["Required", "Not Required", "Maybe"],
        ["stage"] = ["new", "contacted", "visit_scheduled", "visit_done", "application_started", "closing"],
        ["priority"] = ["warm", "hot", "cold"],
        ["status"] = ["open", "won", "lost", "closed", "archived"],
    };
    private string currentYear = "";
    private bool saving;
    private bool binding;
    private (string Category, string Name)[] sources = [];

    private readonly Dictionary<string, Control> inputs;

    public AdmissionsLeadEditor()
    {
        InitializeComponent();
        inputs = new Dictionary<string, Control>
        {
            ["student_name"] = studentName,
            ["parent_name"] = parentName,
            ["primary_phone"] = primaryPhone,
            ["alternate_phone"] = alternatePhone,
            ["email"] = email,
            ["class_interest"] = classInterest,
            ["academic_year"] = academicYear,
            ["source_category"] = sourceCategory,
            ["source"] = source,
            ["source_partner"] = sourcePartner,
            ["campaign_name"] = campaignName,
            ["lead_type"] = leadType,
            ["lead_quality"] = leadQuality,
            ["expected_fee_plan"] = expectedFeePlan,
            ["area_location"] = areaLocation,
            ["preferred_contact_time"] = preferredContactTime,
            ["transport_required"] = transportRequired,
            ["hostel_required"] = hostelRequired,
            ["stage"] = stage,
            ["priority"] = priority,
            ["status"] = status,
            ["assigned_to"] = assignedTo,
            ["follow_up_date"] = followUpDate,
            ["next_action"] = nextAction,
            ["address"] = address,
            ["notes"] = notes,
        };
    }

    internal AdmissionsLeadEditor(DataRow? lead, string[] classes, string[] years, string[] owners, string currentYear, (string Category, string Name)[] sources, DataRow[] register) : this()
    {
        this.lead = lead;
        this.register = register;
        this.currentYear = currentYear;
        this.sources = sources;
        if (sources.Length != 0) choices["source_category"] = sources.Select(item => item.Category).Distinct().ToArray();
        choices["class_interest"] = classes;
        choices["academic_year"] = years;
        choices["assigned_to"] = owners.Append("Admissions Office").Distinct().ToArray();
        choices["source"] = ["Walk-in", "Phone Call", "WhatsApp", "Website", "Google Ads", "Facebook", "Instagram",
            "Education Consultancy", "Admission Agent", "Faculty Referral", "Staff Referral", "Existing Parent",
            "Alumni Referral", "School Event", "Education Fair"];
        Text = lead == null ? "New Lead" : $"Edit Lead {Read("lead_code")}";
        ResetInputs();
    }

    internal int SavedId { get; private set; }
    internal bool SavedAsNew => lead == null;

    private string Read(string field) => lead != null && lead.Table.Columns.Contains(field)
        ? LocalQuery.Text(lead, field) : "";

    private void ResetClicked(object? sender, EventArgs e)
    {
        lead = null;
        Text = "New Lead";
        ResetInputs();
    }

    private void PrimaryPhoneChanged(object? sender, EventArgs e)
    {
        if (!binding && inputs != null) UpdatePhoneWarning();
    }

    private void UpdatePhoneWarning()
    {
        string phone = AdmissionsLeadData.Phone(inputs["primary_phone"].Text);
        string id = Read("id");
        var matches = register.Where(row => phone.Length != 0 && LocalQuery.Text(row, "id") != id &&
            (AdmissionsLeadData.Phone(LocalQuery.Text(row, "primary_phone")) == phone ||
             AdmissionsLeadData.Phone(LocalQuery.Text(row, "alternate_phone")) == phone))
            .Select(row => LocalQuery.Text(row, "lead_code")).ToArray();
        phoneWarning.Text = matches.Length == 0 ? "" : "Shared family phone — review existing enquiries: " + string.Join(", ", matches);
    }

    private void ResetInputs()
    {
        binding = true;
        foreach (var pair in inputs)
        {
            string value = lead == null ? pair.Key switch
            {
                "stage" => "new",
                "priority" => "warm",
                "status" => "open",
                "academic_year" => currentYear,
                _ => ""
            } : Read(pair.Key);
            switch (pair.Value)
            {
                case RadTextBox text:
                    text.Text = value;
                    break;
                case RadDropDownList choice:
                    choice.Items.Clear();
                    choice.Items.Add(new RadListDataItem("Select", ""));
                    if (choices.TryGetValue(pair.Key, out var list))
                    {
                        foreach (string option in list)
                            choice.Items.Add(new RadListDataItem(option.Replace('_', ' '), option));
                    }
                    if (value.Length != 0 && !choice.Items.Any(item => Equals(item.Value, value)))
                        choice.Items.Add(new RadListDataItem(value, value));
                    choice.SelectedValue = value;
                    break;
                case RadDateTimePicker picker:
                    if (DateTime.TryParse(value, out var date)) picker.Value = date.Date;
                    else picker.SetToNullValue();
                    break;
            }
        }
        binding = false;
        RefreshSources(Read("source"));
        UpdatePhoneWarning();
        feedback.Text = "";
    }

    private void SourceCategoryChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (binding || inputs == null) return;
        var source = (RadDropDownList)inputs["source"];
        RefreshSources(Convert.ToString(source.SelectedValue) ?? "");
    }

    private void SourceChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (binding || inputs == null) return;
        var category = (RadDropDownList)inputs["source_category"];
        var source = (RadDropDownList)inputs["source"];
        if (!string.IsNullOrEmpty(Convert.ToString(category.SelectedValue))) return;
        string selected = Convert.ToString(source.SelectedValue) ?? "";
        var match = sources.FirstOrDefault(item => item.Name == selected);
        if (!string.IsNullOrEmpty(match.Category)) category.SelectedValue = match.Category;
    }

    private void RefreshSources(string selected)
    {
        var category = (RadDropDownList)inputs["source_category"];
        var source = (RadDropDownList)inputs["source"];
        string filter = Convert.ToString(category.SelectedValue) ?? "";
        var available = sources.Where(item => filter.Length == 0 || item.Category == filter)
            .Select(item => item.Name).Distinct().ToArray();
        if (available.Length == 0) available = choices["source"];
        binding = true;
        source.Items.Clear();
        source.Items.Add(new RadListDataItem("Select source", ""));
        foreach (string name in available) source.Items.Add(new RadListDataItem(name, name));
        source.SelectedValue = available.Contains(selected) ? selected : "";
        binding = false;
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving) return;
        var values = inputs.ToDictionary(pair => pair.Key, pair => pair.Value switch
        {
            RadDropDownList list => Convert.ToString(list.SelectedValue)?.Trim() ?? "",
            RadDateTimePicker date => date.NullableValue?.ToString("yyyy-MM-dd") ?? "",
            _ => pair.Value.Text.Trim()
        });
        saving = true;
        save.Enabled = reset.Enabled = close.Enabled = false;
        try
        {
            SavedId = await AdmissionsLeadData.SaveAsync(lead == null ? null : Convert.ToInt32(lead["id"]), values);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
        finally
        {
            saving = false;
            save.Enabled = reset.Enabled = close.Enabled = true;
        }
        if (SavedId != 0) DialogResult = DialogResult.OK;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (saving) e.Cancel = true;
    }
}
