using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceExportDialog : RadForm
{
    internal enum Output { Excel, Csv, Calendar, Pdf, Print }

    public ClassAttendanceExportDialog() => InitializeComponent();

    internal Output Format => (Output)format.SelectedIndex;
    internal bool IncludeDraft => draft.IsChecked;
    internal string Context { set => context.Text = value; }
}
