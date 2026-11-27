using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateIssueHistory
{
    private RadTextBox search = null!;
    private RadGridView history = null!;
    private RadButton refresh = null!;
    private RadButton openSnapshot = null!;
    private RadButton close = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        history = new RadGridView();
        refresh = new RadButton();
        openSnapshot = new RadButton();
        close = new RadButton();
        status = new RadLabel();
        FlowLayoutPanel tools = new FlowLayoutPanel();
        SuspendLayout();
        history.Dock = DockStyle.Fill;
        history.ReadOnly = true;
        history.AllowAddNewRow = false;
        history.ShowGroupPanel = false;
        history.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        history.Columns.Add(new GridViewTextBoxColumn("Student"));
        history.Columns.Add(new GridViewTextBoxColumn("Certificate number"));
        history.Columns.Add(new GridViewTextBoxColumn("Certificate type"));
        history.Columns.Add(new GridViewTextBoxColumn("Academic year"));
        history.Columns.Add(new GridViewTextBoxColumn("Status"));
        history.Columns.Add(new GridViewTextBoxColumn("Issued at"));
        history.CurrentRowChanged += SelectionChanged;
        tools.Dock = DockStyle.Bottom;
        tools.Height = 55;
        tools.Padding = new Padding(8, 4, 8, 0);
        search = new RadTextBox { Width = 230, MaxLength = 150,
            NullText = "Student, certificate, type or year", AccessibleName = "Search issued certificates" };
        search.KeyDown += (_, e) =>
        {
            if (e.KeyCode != Keys.Enter) return;
            e.SuppressKeyPress = true;
            ReloadClicked(search, EventArgs.Empty);
        };
        refresh.Text = "Search / refresh";
        refresh.Width = 110;
        refresh.Click += ReloadClicked;
        openSnapshot.Text = "Download / reprint";
        openSnapshot.Width = 145;
        openSnapshot.Enabled = false;
        openSnapshot.Click += OpenSnapshotClicked;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        status.Text = "Loading issuance history…";
        tools.Controls.Add(search);
        tools.Controls.Add(refresh);
        tools.Controls.Add(openSnapshot);
        tools.Controls.Add(close);
        tools.Controls.Add(status);
        Controls.Add(history);
        Controls.Add(tools);
        CancelButton = close;
        Text = "Issue history & reprint";
        ClientSize = new Size(900, 500);
        MinimumSize = new Size(620, 400);
        StartPosition = FormStartPosition.CenterParent;
        Shown += ReloadClicked;
        ResumeLayout(false);
    }
}
