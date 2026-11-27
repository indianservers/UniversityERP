using System.Data;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsClosingDesk : RadForm
{
    private string[] classes = [];

    internal AdmissionsClosingDesk(DataRow? lead, IEnumerable<string> classes, IEnumerable<DataRow> leads) : this()
    {
        this.classes = classes.ToArray();
        DataRow[] register = leads.ToArray();
        LoadReports(register);
        selectedLead.Items.Add(new RadListDataItem("Select lead"));
        foreach (DataRow row in register.Where(IsActive))
        {
            string label = $"{RowValue(row, "lead_code")}  {RowValue(row, "student_name")}".Trim();
            selectedLead.Items.Add(new RadListDataItem(label) { Tag = row });
        }
        selectedLead.SelectedItem = selectedLead.Items.FirstOrDefault(item => item.Tag != null && ReferenceEquals(item.Tag, lead))
            ?? selectedLead.Items[0];
        LoadLead(selectedLead.SelectedItem?.Tag as DataRow);
    }

    private static string RowValue(DataRow row, string column) =>
        row.Table.Columns.Contains(column) && !row.IsNull(column) ? LocalQuery.Text(row, column) : "";

    private static bool IsActive(DataRow row) => RowValue(row, "archived") is not ("1" or "True") &&
        RowValue(row, "status") != "archived";

    private void SelectedLeadChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (e.Position >= 0 && e.Position < selectedLead.Items.Count)
            LoadLead(selectedLead.Items[e.Position].Tag as DataRow);
    }

    private void LoadLead(DataRow? lead)
    {
        string Read(string column) => lead == null ? "" : RowValue(lead, column);
        SelectedLeadId = lead == null ? null : Convert.ToInt32(lead["id"]);
        bool enabled = lead != null && Read("converted_student_id").Length == 0;
        convert.Enabled = Read("status") == "won";
        admissionNumber.Enabled = admissionClass.Enabled = joiningDate.Enabled = feeStatus.Enabled =
            lostReason.Enabled = documents.Enabled = won.Enabled = lost.Enabled = enabled;
        feedback.Text = "";
        admissionNumber.Text = Read("admission_number");
        string currentClass = Read("class_interest");
        SetChoices(admissionClass, "Select class", classes.Append(currentClass).Where(value => value.Length != 0).Distinct(), currentClass);
        SetChoices(feeStatus, "Select status", new[] { "Pending", "Paid", "Waived", "Refunded" }, Read("application_fee_status"));
        SetChoices(lostReason, "Select lost reason", new[] { "Fees Too High", "Distance / Transport", "Chose Another School",
            "No Response", "Not Eligible", "Parent Not Interested" }, Read("lost_reason"));
        if (lead != null && lead.Table.Columns.Contains("joining_date") && lead["joining_date"] is DateTime joining)
            joiningDate.Value = joining.Date;
        else if (DateTime.TryParse(Read("joining_date"), System.Globalization.CultureInfo.InvariantCulture,
                     System.Globalization.DateTimeStyles.None, out joining)) joiningDate.Value = joining.Date;
        else joiningDate.SetToNullValue();

        foreach (RadCheckBox document in documents.Controls) document.Checked = false;
        string checklist = Read("document_checklist");
        if (checklist.Length == 0) return;
        try
        {
            var checkedDocuments = new JavaScriptSerializer().Deserialize<string[]>(checklist) ?? Array.Empty<string>();
            foreach (RadCheckBox document in documents.Controls)
                document.Checked = checkedDocuments.Contains(document.Text);
        }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
    }

    internal int? SelectedLeadId { get; private set; }

    public AdmissionsClosingDesk() => InitializeComponent();

    internal string Outcome { get; private set; } = "";
    internal string AdmissionNumber => admissionNumber.Text.Trim();
    internal string AdmissionClass => Choice(admissionClass);
    internal string FeeStatus => Choice(feeStatus);
    internal string LostReason => Choice(lostReason);
    internal DateTime? JoiningDate => joiningDate.NullableValue?.Date;
    internal string[] Documents => documents.Controls.Cast<RadCheckBox>().Where(box => box.Checked).Select(box => box.Text).ToArray();

    private void LoadReports(IEnumerable<DataRow> leads)
    {
        static string Value(DataRow row, string field) =>
            row.Table.Columns.Contains(field) && !row.IsNull(field) ? LocalQuery.Text(row, field) : "";
        static string ChoiceOr(DataRow row, string field, string fallback) =>
            Value(row, field) is { Length: > 0 } value ? value : fallback;

        var active = leads.Where(row => Value(row, "archived") is not ("1" or "True") &&
            Value(row, "status") != "archived").ToArray();
        var wonLeads = active.Where(row => Value(row, "status") == "won").ToArray();
        var lostLeads = active.Where(row => Value(row, "status") == "lost").ToArray();
        int rate = active.Length == 0 ? 0 :
            (int)Math.Round(wonLeads.Length * 100.0 / active.Length, MidpointRounding.AwayFromZero);

        var totals = new DataTable();
        totals.Columns.Add("Outcome");
        totals.Columns.Add("Total");
        totals.Rows.Add("Won", wonLeads.Length);
        totals.Rows.Add("Lost", lostLeads.Length);
        totals.Rows.Add("Conversion Rate", $"{rate}%");
        summary.DataSource = totals;
        reasons.DataSource = GroupCounts(lostLeads, "Reason", row => ChoiceOr(row, "lost_reason", "Not recorded"));
        sources.DataSource = GroupCounts(wonLeads.Concat(lostLeads), "Source",
            row => $"{ChoiceOr(row, "source", "Unknown")} - {Value(row, "status")}");
    }

    private static DataTable GroupCounts(IEnumerable<DataRow> leads, string heading, Func<DataRow, string> label)
    {
        var table = new DataTable();
        table.Columns.Add(heading);
        table.Columns.Add("Leads", typeof(int));
        foreach (var group in leads.GroupBy(label).OrderByDescending(group => group.Count())
            .ThenBy(group => group.Key, StringComparer.CurrentCulture))
            table.Rows.Add(group.Key, group.Count());
        return table;
    }

    private static string Choice(RadDropDownList field) => Convert.ToString(field.SelectedValue) ?? "";

    private static void SetChoices(RadDropDownList field, string prompt, IEnumerable<string> values, string selected)
    {
        field.Items.Clear();
        field.Items.Add(new RadListDataItem(prompt, ""));
        foreach (string value in values) field.Items.Add(new RadListDataItem(value, value));
        field.SelectedIndex = 0;
        if (values.Contains(selected)) field.SelectedValue = selected;
    }

    private void ConvertClicked(object? sender, EventArgs e)
    {
        if (!convert.Enabled || SelectedLeadId == null) return;
        Outcome = "convert";
        DialogResult = DialogResult.OK;
    }

    private void WonClicked(object? sender, EventArgs e) => CloseAs("won");
    private void LostClicked(object? sender, EventArgs e) => CloseAs("lost");

    private void CloseAs(string outcome)
    {
        if (SelectedLeadId == null) return;
        feedback.Text = outcome switch
        {
            "won" when AdmissionNumber.Length == 0 => "Admission number is required to close as won.",
            "won" when AdmissionNumber.Length > 45 => "Admission number must be at most 45 characters.",
            "won" when Documents.Length < 3 => "Select at least three valid admission documents.",
            "lost" when LostReason.Length == 0 => "Lost reason is required.",
            _ => ""
        };
        if (feedback.Text.Length != 0) return;
        Outcome = outcome;
        DialogResult = DialogResult.OK;
    }
}
