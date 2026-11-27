using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ExamSeatingMoveDialog
{
    private readonly RadMultiColumnComboBox student = new();
    private readonly RadDropDownList seat = new();
    private readonly RadCheckBox lockAssignment = new();
    private readonly RadButton apply = new();
    private readonly RadLabel error = new();

    private void InitializeComponent()
    {
        Text = "Manual assignment";
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(625, 185);
        MinimumSize = new Size(530, 220);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), ColumnCount = 2, RowCount = 5 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 100));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        for (int i = 0; i < 5; i++) layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        student.Dock = DockStyle.Top;
        student.AccessibleName = "Student";
        student.DropDownStyle = RadDropDownStyle.DropDownList;
        student.DisplayMember = "Name";
        student.ValueMember = "ID";
        student.SelectedValueChanged += StudentChanged;
        seat.Dock = DockStyle.Top;
        seat.AccessibleName = "Seat";
        seat.DropDownStyle = RadDropDownStyle.DropDownList;
        lockAssignment.Text = "Lock assignment on regeneration";
        lockAssignment.AutoSize = true;
        apply.Text = "Apply manual assignment";
        apply.AutoSize = true;
        apply.Click += ApplyClick;
        var cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel, AutoSize = true };
        CancelButton = cancel;
        error.Dock = DockStyle.Fill;
        error.ForeColor = Color.Firebrick;
        var actions = new FlowLayoutPanel { AutoSize = true };
        actions.Controls.Add(apply);
        actions.Controls.Add(cancel);
        layout.Controls.Add(new RadLabel { Text = "Student" }, 0, 0);
        layout.Controls.Add(student, 1, 0);
        layout.Controls.Add(new RadLabel { Text = "Seat" }, 0, 1);
        layout.Controls.Add(seat, 1, 1);
        layout.Controls.Add(lockAssignment, 1, 2);
        layout.Controls.Add(error, 1, 3);
        layout.Controls.Add(actions, 1, 4);
        Controls.Add(layout);
    }
}
