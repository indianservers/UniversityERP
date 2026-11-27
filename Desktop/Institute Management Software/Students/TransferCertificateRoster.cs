using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class TransferCertificateRoster : RadForm
{
    public TransferCertificateRoster() => InitializeComponent();

    internal void LoadRoster(DataTable roster, string course, string section)
    {
        scope.Text = $"{course} / {(section.Length == 0 ? "Whole Class" : section)} · {roster.Rows.Count:N0} students";
        students.DataSource = roster;
    }
}
