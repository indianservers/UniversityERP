using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ImportFromExcel
{
    private RadButton download = null!;
    private RadButton preview = null!;
    private RadButton import = null!;
    private RadLabel status = null!;
    private RadGridView results = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var heading = new RadLabel();
        var actions = new FlowLayoutPanel();
        download = new RadButton();
        preview = new RadButton();
        import = new RadButton();
        status = new RadLabel();
        results = new RadGridView();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(12);
        layout.ColumnCount = 1;
        layout.RowCount = 4;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        heading.Text = "Import Students From Excel";
        heading.Font = new Font("Segoe UI", 13F, FontStyle.Bold);
        heading.AutoSize = false;
        heading.Dock = DockStyle.Fill;
        actions.Dock = DockStyle.Fill;
        actions.WrapContents = false;
        download.Text = "Download Template";
        download.Width = 135;
        download.Click += DownloadClick;
        preview.Text = "Choose Workbook and Preview";
        preview.Width = 185;
        preview.Click += PreviewClick;
        import.Text = "Import Students";
        import.Width = 125;
        import.Enabled = false;
        import.Click += ImportClick;
        actions.Controls.Add(download);
        actions.Controls.Add(preview);
        actions.Controls.Add(import);
        status.Text = "Choose an .xlsx workbook with the template headers.";
        status.AutoSize = false;
        status.Dock = DockStyle.Fill;
        results.Dock = DockStyle.Fill;
        results.ReadOnly = true;
        results.AllowAddNewRow = false;
        results.AllowDeleteRow = false;
        results.EnableGrouping = false;
        results.ShowGroupPanel = false;
        results.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        layout.Controls.Add(heading, 0, 0);
        layout.Controls.Add(actions, 0, 1);
        layout.Controls.Add(status, 0, 2);
        layout.Controls.Add(results, 0, 3);
        Controls.Add(layout);
        Text = "Import From Excel";
        ClientSize = new Size(845, 480);
        ResumeLayout(false);
    }
}
