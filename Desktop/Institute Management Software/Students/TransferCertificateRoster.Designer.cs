using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class TransferCertificateRoster
{
    private RadLabel scope = null!;
    private RadGridView students = null!;
    private RadButton close = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn13 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn14 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            this.scope = new Telerik.WinControls.UI.RadLabel();
            this.students = new Telerik.WinControls.UI.RadGridView();
            this.close = new Telerik.WinControls.UI.RadButton();
            ((System.ComponentModel.ISupportInitialize)(this.scope)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.students)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.students.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // scope
            // 
            this.scope.AutoSize = false;
            this.scope.Dock = System.Windows.Forms.DockStyle.Top;
            this.scope.Location = new System.Drawing.Point(0, 0);
            this.scope.Name = "scope";
            this.scope.Size = new System.Drawing.Size(850, 32);
            this.scope.TabIndex = 1;
            // 
            // students
            // 
            this.students.Dock = System.Windows.Forms.DockStyle.Fill;
            this.students.Location = new System.Drawing.Point(0, 32);
            // 
            // 
            // 
            this.students.MasterTemplate.AllowAddNewRow = false;
            this.students.MasterTemplate.AutoGenerateColumns = false;
            gridViewTextBoxColumn8.FieldName = "Stud_ID";
            gridViewTextBoxColumn8.HeaderText = "Student ID";
            gridViewTextBoxColumn8.Name = "Stud_ID";
            gridViewTextBoxColumn8.Width = 90;
            gridViewTextBoxColumn9.FieldName = "Stud_Name";
            gridViewTextBoxColumn9.HeaderText = "Student name";
            gridViewTextBoxColumn9.Name = "Stud_Name";
            gridViewTextBoxColumn9.Width = 160;
            gridViewTextBoxColumn10.FieldName = "AdmnNo";
            gridViewTextBoxColumn10.HeaderText = "Admission no.";
            gridViewTextBoxColumn10.Name = "AdmnNo";
            gridViewTextBoxColumn10.Width = 100;
            gridViewTextBoxColumn11.FieldName = "Course";
            gridViewTextBoxColumn11.HeaderText = "Class";
            gridViewTextBoxColumn11.Name = "Course";
            gridViewTextBoxColumn11.Width = 75;
            gridViewTextBoxColumn12.FieldName = "Section";
            gridViewTextBoxColumn12.HeaderText = "Section";
            gridViewTextBoxColumn12.Name = "Section";
            gridViewTextBoxColumn12.Width = 75;
            gridViewTextBoxColumn13.FieldName = "Father_Name";
            gridViewTextBoxColumn13.HeaderText = "Father\'s name";
            gridViewTextBoxColumn13.Name = "Father_Name";
            gridViewTextBoxColumn13.Width = 155;
            gridViewTextBoxColumn14.FieldName = "IssueStatus";
            gridViewTextBoxColumn14.HeaderText = "Certificate status";
            gridViewTextBoxColumn14.Name = "IssueStatus";
            gridViewTextBoxColumn14.Width = 150;
            this.students.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewTextBoxColumn10,
            gridViewTextBoxColumn11,
            gridViewTextBoxColumn12,
            gridViewTextBoxColumn13,
            gridViewTextBoxColumn14});
            this.students.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.students.Name = "students";
            this.students.ReadOnly = true;
            this.students.ShowGroupPanel = false;
            this.students.Size = new System.Drawing.Size(850, 396);
            this.students.TabIndex = 0;
            // 
            // close
            // 
            this.close.DialogResult = System.Windows.Forms.DialogResult.Cancel;
            this.close.Dock = System.Windows.Forms.DockStyle.Bottom;
            this.close.Location = new System.Drawing.Point(0, 428);
            this.close.Name = "close";
            this.close.Size = new System.Drawing.Size(850, 32);
            this.close.TabIndex = 2;
            this.close.Text = "Close";
            // 
            // TransferCertificateRoster
            // 
            this.CancelButton = this.close;
            this.ClientSize = new System.Drawing.Size(850, 460);
            this.Controls.Add(this.students);
            this.Controls.Add(this.scope);
            this.Controls.Add(this.close);
            this.MinimumSize = new System.Drawing.Size(500, 300);
            this.Name = "TransferCertificateRoster";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterParent;
            this.Text = "1\\AppData\\Local\\Temp\\ims-";
            ((System.ComponentModel.ISupportInitialize)(this.scope)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.students.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.students)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }
}
