using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FacultyImportDialog
{
    private RadButton template = null!, choose = null!, save = null!, cancel = null!;
    private RadLabel feedback = null!;
    private RadGridView preview = null!;
    private FlowLayoutPanel header = null!, footer = null!;

    private void InitializeComponent()
    {
        this.template = new RadButton();
        this.choose = new RadButton();
        this.save = new RadButton();
        this.cancel = new RadButton();
        this.feedback = new RadLabel();
        this.preview = new RadGridView();
        this.header = new FlowLayoutPanel();
        this.footer = new FlowLayoutPanel();
        GridViewDecimalColumn rowColumn = new GridViewDecimalColumn();
        GridViewTextBoxColumn facultyIdColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn facultyNameColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn departmentColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn resultColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn notesColumn = new GridViewTextBoxColumn();

        this.template.Name = "template";
        this.template.Text = "Download template";
        this.template.Width = 140;

        this.choose.Name = "choose";
        this.choose.Text = "Choose file";
        this.choose.Width = 115;

        this.save.Name = "save";
        this.save.Text = "Import ready rows";
        this.save.Width = 140;
        this.save.Enabled = false;

        this.cancel.Name = "cancel";
        this.cancel.Text = "Cancel";
        this.cancel.Width = 88;
        this.cancel.DialogResult = DialogResult.Cancel;

        this.feedback.Name = "feedback";
        this.feedback.Text = "Choose a CSV, XLSX or XLS file to preview.";
        this.feedback.Dock = DockStyle.Top;
        this.feedback.AutoSize = false;
        this.feedback.Height = 44;

        this.preview.Name = "preview";
        this.preview.Dock = DockStyle.Fill;
        this.preview.MasterTemplate.AutoGenerateColumns = false;
        this.preview.ReadOnly = true;
        this.preview.MasterTemplate.AllowAddNewRow = false;
        this.preview.MasterTemplate.AllowDeleteRow = false;
        this.preview.MasterTemplate.EnableGrouping = false;
        this.preview.ShowGroupPanel = false;
        this.preview.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        this.preview.AutoSizeRows = true;

        this.header.Name = "header";
        this.header.Dock = DockStyle.Top;
        this.header.Height = 34;

        this.footer.Name = "footer";
        this.footer.Dock = DockStyle.Bottom;
        this.footer.Height = 34;
        this.footer.FlowDirection = FlowDirection.RightToLeft;

        rowColumn.FieldName = "Row";
        rowColumn.Name = "Row";
        rowColumn.HeaderText = "Row";
        rowColumn.Width = 45;
        rowColumn.DecimalPlaces = 0;
        this.preview.MasterTemplate.Columns.Add(rowColumn);
        facultyIdColumn.FieldName = "FacultyId";
        facultyIdColumn.Name = "FacultyId";
        facultyIdColumn.HeaderText = "Faculty ID";
        facultyIdColumn.Width = 90;
        this.preview.MasterTemplate.Columns.Add(facultyIdColumn);
        facultyNameColumn.FieldName = "FacultyName";
        facultyNameColumn.Name = "FacultyName";
        facultyNameColumn.HeaderText = "Faculty Name";
        facultyNameColumn.Width = 140;
        this.preview.MasterTemplate.Columns.Add(facultyNameColumn);
        departmentColumn.FieldName = "Department";
        departmentColumn.Name = "Department";
        departmentColumn.HeaderText = "Department";
        departmentColumn.Width = 120;
        this.preview.MasterTemplate.Columns.Add(departmentColumn);
        resultColumn.FieldName = "Result";
        resultColumn.Name = "Result";
        resultColumn.HeaderText = "Status";
        resultColumn.Width = 65;
        this.preview.MasterTemplate.Columns.Add(resultColumn);
        notesColumn.FieldName = "Notes";
        notesColumn.Name = "Notes";
        notesColumn.HeaderText = "Notes";
        notesColumn.Width = 350;
        notesColumn.WrapText = true;
        this.preview.MasterTemplate.Columns.Add(notesColumn);

        this.header.Controls.Add(this.choose);
        this.header.Controls.Add(this.template);
        this.footer.Controls.Add(this.save);
        this.footer.Controls.Add(this.cancel);

        template.Click += TemplateClick;
        choose.Click += ChooseClick;
        save.Click += SaveClick;
        FormClosing += ImportClosing;
        AcceptButton = save;
        CancelButton = cancel;
        ClientSize = new Size(900, 510);
        MinimumSize = new Size(650, 375);
        Text = "Import Faculty";
        StartPosition = FormStartPosition.CenterParent;
        Controls.Add(preview);
        Controls.Add(feedback);
        Controls.Add(header);
        Controls.Add(footer);
    }
}
