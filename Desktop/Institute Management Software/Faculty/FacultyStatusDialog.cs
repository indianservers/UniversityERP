using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FacultyStatusDialog : RadForm
{
    private readonly bool allowReason = true;
    private readonly string fallbackReason = "Marked inactive from faculty management";

    public FacultyStatusDialog() => InitializeComponent();

    internal FacultyStatusDialog(string facultyId, bool activate) : this()
    {
        Text = activate ? "Reactivate Faculty" : "Mark Faculty Inactive";
        question.Text = activate ? $"Reactivate faculty member {facultyId}?" : $"Mark faculty member {facultyId} inactive?";
        allowReason = !activate;
        reason.Visible = allowReason;
        reasonLabel.Visible = allowReason;
        if (activate) fallbackReason = "Reactivated from faculty management";
    }

    internal string Reason => allowReason && !string.IsNullOrWhiteSpace(reason.Text) ? reason.Text.Trim() : fallbackReason;
}
