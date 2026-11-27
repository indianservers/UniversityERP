using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassExamMarksDrilldown : RadForm
{
    public ClassExamMarksDrilldown() => InitializeComponent();

    internal ClassExamMarksDrilldown(string title, object[][] rows, bool examColumn = false) : this()
    {
        Text = title;
        if (examColumn) details.Columns[0].HeaderText = "Examination";
        foreach (var row in rows) details.Rows.Add(row);
    }
}
