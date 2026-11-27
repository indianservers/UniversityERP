using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceTicketDetails : RadForm
{
    public GrievanceTicketDetails() => InitializeComponent();

    internal GrievanceTicketDetails(string id, IEnumerable<(string Name, string Value)> fields) : this()
    {
        Text = $"Ticket #{id}";
        details.Text = string.Join(Environment.NewLine + Environment.NewLine,
            fields.Select(field => field.Name + Environment.NewLine + field.Value));
    }
}
