using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyAttendance
{
    private FlowLayoutPanel controls = null!;
    private RadDateTimePicker date = null!;
    private RadTextBox search = null!;
    private RadButton load = null!, export = null!;
    private RadGridView register = null!;
    private RadLabel metrics = null!, status = null!;

    private void InitializeComponent()
    {
        var heading = new RadLabel();
        controls = new FlowLayoutPanel();
        var dateLabel = new RadLabel();
        date = new RadDateTimePicker();
        search = new RadTextBox();
        load = new RadButton();
        var reset = new RadButton();
        export = new RadButton();
        metrics = new RadLabel();
        status = new RadLabel();
        register = new RadGridView();
        SuspendLayout();
        heading.Text = "Daily Faculty Attendance";
        heading.Dock = DockStyle.Top;
        heading.Height = 39;
        heading.Padding = new Padding(9, 6, 0, 0);
        heading.Font = new Font("Segoe UI", 14F, FontStyle.Bold);
        controls.Dock = DockStyle.Top;
        controls.Height = 42;
        controls.Padding = new Padding(8, 6, 0, 0);
        controls.BackColor = Color.FromArgb(226, 239, 248);
        dateLabel.Text = "Attendance date";
        dateLabel.Margin = new Padding(3, 7, 5, 0);
        date.AccessibleName = "Attendance date";
        date.Width = 108;
        date.Format = DateTimePickerFormat.Short;
        date.NullableValue = null;
        date.ValueChanged += DateChanged;
        search.AccessibleName = "Search faculty";
        search.NullText = "ID, name, department, designation";
        search.Width = 224;
        search.TextChanged += FiltersChanged;
        load.Text = "Refresh";
        load.Width = 76;
        load.Click += LoadClick;
        reset.Text = "Reset";
        reset.Width = 65;
        reset.Click += ResetClick;
        export.Text = "CSV";
        export.Width = 72;
        export.Enabled = false;
        export.Click += ExportClick;
        controls.Controls.Add(dateLabel);
        controls.Controls.Add(date);
        controls.Controls.Add(search);
        controls.Controls.Add(load);
        controls.Controls.Add(reset);
        controls.Controls.Add(export);

        metrics.Text = "Faculty  —    Present  —    Absent  —    Unmarked  —    Face scans  —    Review  —";
        metrics.Dock = DockStyle.Top;
        metrics.Height = 35;
        metrics.Padding = new Padding(9, 5, 0, 0);
        metrics.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
        status.Text = "Load a date to view the local attendance register.";
        status.Dock = DockStyle.Bottom;
        status.Height = 27;
        status.Padding = new Padding(9, 4, 0, 0);
        register.Dock = DockStyle.Fill;
        register.ReadOnly = true;
        register.AllowAddNewRow = false;
        register.ShowGroupPanel = false;
        register.AllowColumnReorder = false;
        register.Columns.Add(new GridViewTextBoxColumn("Id") { HeaderText = "Faculty ID", Width = 87 });
        register.Columns.Add(new GridViewTextBoxColumn("Name") { HeaderText = "Name", Width = 151 });
        register.Columns.Add(new GridViewTextBoxColumn("Department") { HeaderText = "Department", Width = 105 });
        register.Columns.Add(new GridViewTextBoxColumn("Designation") { HeaderText = "Designation", Width = 106 });
        register.Columns.Add(new GridViewTextBoxColumn("FaceFirst") { HeaderText = "Face first", Width = 87 });
        register.Columns.Add(new GridViewTextBoxColumn("FaceLast") { HeaderText = "Face last", Width = 87 });
        register.Columns.Add(new GridViewDecimalColumn("FaceScans") { HeaderText = "Face scans", Width = 76 });
        register.Columns.Add(new GridViewTextBoxColumn("FaceDevices") { HeaderText = "Face devices", Width = 116 });
        register.Columns.Add(new GridViewTextBoxColumn("Status") { HeaderText = "Status", Width = 104 });
        register.Columns.Add(new GridViewTextBoxColumn("Source") { HeaderText = "Source", Width = 112 });
        register.Columns.Add(new GridViewTextBoxColumn("Leave") { HeaderText = "Approved leave", Width = 110 });
        register.Columns.Add(new GridViewDecimalColumn("Corrections") { HeaderText = "Pending corrections", Width = 115 });
        register.Columns.Add(new GridViewTextBoxColumn("Review") { HeaderText = "Review", Width = 105 });
        register.Columns.Add(new GridViewTextBoxColumn("Remarks") { HeaderText = "Remarks", Width = 142 });

        Controls.Add(register);
        Controls.Add(metrics);
        Controls.Add(controls);
        Controls.Add(status);
        Controls.Add(heading);
        Text = "Faculty Attendance";
        ClientSize = new Size(1160, 658);
        MinimumSize = new Size(760, 485);
        Shown += AttendanceShown;
        ResumeLayout(false);
    }
}
