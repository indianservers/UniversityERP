using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class WhatsAppFeeDesk
{
    private RadLabel yearBadge = null!, stepTitle = null!, title = null!, context = null!, totals = null!, modeNote = null!, status = null!;
    private RadButton back = null!, classesButton = null!, sectionsButton = null!, studentsButton = null!, refresh = null!;
    private RadToggleButton reportMode = null!, paymentCheck = null!;
    private RadGridView directoryList = null!, ledger = null!, transactions = null!;
    private RadTextBox search = null!;
    private RadMultiColumnComboBox student = null!;
    private TableLayoutPanel directory = null!;
    private PictureBox photo = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn1 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn2 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn3 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn4 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn5 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            this.header = new System.Windows.Forms.FlowLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.yearBadge = new Telerik.WinControls.UI.RadLabel();
            this.close = new Telerik.WinControls.UI.RadButton();
            this.content = new System.Windows.Forms.TableLayoutPanel();
            this.directory = new System.Windows.Forms.TableLayoutPanel();
            this.stepTitle = new Telerik.WinControls.UI.RadLabel();
            this.steps = new System.Windows.Forms.FlowLayoutPanel();
            this.back = new Telerik.WinControls.UI.RadButton();
            this.classesButton = new Telerik.WinControls.UI.RadButton();
            this.sectionsButton = new Telerik.WinControls.UI.RadButton();
            this.studentsButton = new Telerik.WinControls.UI.RadButton();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.student = new Telerik.WinControls.UI.RadMultiColumnComboBox();
            this.directoryList = new Telerik.WinControls.UI.RadGridView();
            this.workspace = new System.Windows.Forms.TableLayoutPanel();
            this.identity = new System.Windows.Forms.FlowLayoutPanel();
            this.photo = new System.Windows.Forms.PictureBox();
            this.title = new Telerik.WinControls.UI.RadLabel();
            this.context = new Telerik.WinControls.UI.RadLabel();
            this.options = new System.Windows.Forms.FlowLayoutPanel();
            this.reportMode = new Telerik.WinControls.UI.RadToggleButton();
            this.paymentCheck = new Telerik.WinControls.UI.RadToggleButton();
            this.totals = new Telerik.WinControls.UI.RadLabel();
            this.modeNote = new Telerik.WinControls.UI.RadLabel();
            this.ledgerTitle = new Telerik.WinControls.UI.RadLabel();
            this.ledger = new Telerik.WinControls.UI.RadGridView();
            this.transactionsTitle = new Telerik.WinControls.UI.RadLabel();
            this.transactions = new Telerik.WinControls.UI.RadGridView();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.footer = new System.Windows.Forms.FlowLayoutPanel();
            this.refresh = new Telerik.WinControls.UI.RadButton();
            this.openReports = new Telerik.WinControls.UI.RadButton();
            this.openPayment = new Telerik.WinControls.UI.RadButton();
            this.header.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearBadge)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).BeginInit();
            this.content.SuspendLayout();
            this.directory.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.stepTitle)).BeginInit();
            this.steps.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.back)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.classesButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionsButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentsButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.student)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.student.EditorControl)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.student.EditorControl.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.directoryList)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.directoryList.MasterTemplate)).BeginInit();
            this.workspace.SuspendLayout();
            this.identity.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.photo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.title)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.context)).BeginInit();
            this.options.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.reportMode)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.paymentCheck)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.totals)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.modeNote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledgerTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledger)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledger.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactionsTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactions)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactions.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            this.footer.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.openReports)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.openPayment)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // header
            // 
            this.header.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(218)))), ((int)(((byte)(239)))), ((int)(((byte)(232)))));
            this.header.Controls.Add(this.heading);
            this.header.Controls.Add(this.yearBadge);
            this.header.Controls.Add(this.close);
            this.header.Dock = System.Windows.Forms.DockStyle.Top;
            this.header.Location = new System.Drawing.Point(0, 0);
            this.header.Name = "header";
            this.header.Padding = new System.Windows.Forms.Padding(10, 10, 0, 0);
            this.header.Size = new System.Drawing.Size(1130, 51);
            this.header.TabIndex = 2;
            // 
            // heading
            // 
            this.heading.Font = new System.Drawing.Font("Segoe UI", 14F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(13, 13);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(100, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Fee Desk";
            // 
            // yearBadge
            // 
            this.yearBadge.Location = new System.Drawing.Point(132, 16);
            this.yearBadge.Margin = new System.Windows.Forms.Padding(16, 6, 20, 0);
            this.yearBadge.Name = "yearBadge";
            this.yearBadge.Size = new System.Drawing.Size(79, 18);
            this.yearBadge.TabIndex = 1;
            this.yearBadge.Text = "Academic year";
            // 
            // close
            // 
            this.close.Location = new System.Drawing.Point(234, 13);
            this.close.Name = "close";
            this.close.Size = new System.Drawing.Size(135, 24);
            this.close.TabIndex = 2;
            this.close.Text = "Back to Dashboard";
            // 
            // content
            // 
            this.content.ColumnCount = 2;
            this.content.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 310F));
            this.content.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.content.Controls.Add(this.directory, 0, 0);
            this.content.Controls.Add(this.workspace, 1, 0);
            this.content.Dock = System.Windows.Forms.DockStyle.Fill;
            this.content.Location = new System.Drawing.Point(0, 51);
            this.content.Name = "content";
            this.content.RowCount = 1;
            this.content.Size = new System.Drawing.Size(1130, 587);
            this.content.TabIndex = 0;
            // 
            // directory
            // 
            this.directory.ColumnCount = 1;
            this.directory.Controls.Add(this.stepTitle, 0, 0);
            this.directory.Controls.Add(this.steps, 0, 1);
            this.directory.Controls.Add(this.search, 0, 2);
            this.directory.Controls.Add(this.student, 0, 3);
            this.directory.Controls.Add(this.directoryList, 0, 4);
            this.directory.Dock = System.Windows.Forms.DockStyle.Fill;
            this.directory.Location = new System.Drawing.Point(3, 3);
            this.directory.Name = "directory";
            this.directory.Padding = new System.Windows.Forms.Padding(10);
            this.directory.RowCount = 5;
            this.directory.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.directory.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.directory.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.directory.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 38F));
            this.directory.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.directory.Size = new System.Drawing.Size(304, 581);
            this.directory.TabIndex = 0;
            // 
            // stepTitle
            // 
            this.stepTitle.Font = new System.Drawing.Font("Segoe UI", 12F, System.Drawing.FontStyle.Bold);
            this.stepTitle.Location = new System.Drawing.Point(13, 13);
            this.stepTitle.Name = "stepTitle";
            this.stepTitle.Size = new System.Drawing.Size(100, 18);
            this.stepTitle.TabIndex = 0;
            this.stepTitle.Text = "Classes";
            // 
            // steps
            // 
            this.steps.Controls.Add(this.back);
            this.steps.Controls.Add(this.classesButton);
            this.steps.Controls.Add(this.sectionsButton);
            this.steps.Controls.Add(this.studentsButton);
            this.steps.Dock = System.Windows.Forms.DockStyle.Fill;
            this.steps.Location = new System.Drawing.Point(13, 43);
            this.steps.Name = "steps";
            this.steps.Size = new System.Drawing.Size(278, 28);
            this.steps.TabIndex = 1;
            // 
            // back
            // 
            this.back.Enabled = false;
            this.back.Location = new System.Drawing.Point(3, 3);
            this.back.Name = "back";
            this.back.Size = new System.Drawing.Size(45, 24);
            this.back.TabIndex = 0;
            this.back.Text = "Back";
            // 
            // classesButton
            // 
            this.classesButton.Location = new System.Drawing.Point(54, 3);
            this.classesButton.Name = "classesButton";
            this.classesButton.Size = new System.Drawing.Size(63, 24);
            this.classesButton.TabIndex = 1;
            this.classesButton.Text = "Classes";
            // 
            // sectionsButton
            // 
            this.sectionsButton.Enabled = false;
            this.sectionsButton.Location = new System.Drawing.Point(123, 3);
            this.sectionsButton.Name = "sectionsButton";
            this.sectionsButton.Size = new System.Drawing.Size(66, 24);
            this.sectionsButton.TabIndex = 2;
            this.sectionsButton.Text = "Sections";
            // 
            // studentsButton
            // 
            this.studentsButton.Enabled = false;
            this.studentsButton.Location = new System.Drawing.Point(195, 3);
            this.studentsButton.Name = "studentsButton";
            this.studentsButton.Size = new System.Drawing.Size(69, 24);
            this.studentsButton.TabIndex = 3;
            this.studentsButton.Text = "Students";
            // 
            // search
            // 
            this.search.AccessibleName = "Search directory";
            this.search.Dock = System.Windows.Forms.DockStyle.Fill;
            this.search.Location = new System.Drawing.Point(13, 77);
            this.search.Name = "search";
            this.search.NullText = "Search classes";
            this.search.Size = new System.Drawing.Size(278, 28);
            this.search.TabIndex = 2;
            // 
            // student
            // 
            this.student.AccessibleName = "Select student";
            this.student.DisplayMember = "Stud_Name";
            this.student.Dock = System.Windows.Forms.DockStyle.Fill;
            this.student.DropDownMinSize = new System.Drawing.Size(565, 0);
            this.student.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            // 
            // student.NestedRadGridView
            // 
            this.student.EditorControl.BackColor = System.Drawing.SystemColors.Window;
            this.student.EditorControl.Font = new System.Drawing.Font("Microsoft Sans Serif", 8.25F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point, ((byte)(0)));
            this.student.EditorControl.ForeColor = System.Drawing.SystemColors.ControlText;
            this.student.EditorControl.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.student.EditorControl.MasterTemplate.AllowAddNewRow = false;
            this.student.EditorControl.MasterTemplate.AllowCellContextMenu = false;
            this.student.EditorControl.MasterTemplate.AllowColumnChooser = false;
            this.student.EditorControl.MasterTemplate.AutoGenerateColumns = false;
            gridViewTextBoxColumn1.FieldName = "Stud_ID";
            gridViewTextBoxColumn1.HeaderText = "Stud_ID";
            gridViewTextBoxColumn1.Name = "Stud_ID";
            gridViewTextBoxColumn2.FieldName = "Stud_Name";
            gridViewTextBoxColumn2.HeaderText = "Stud_Name";
            gridViewTextBoxColumn2.Name = "Stud_Name";
            gridViewTextBoxColumn3.FieldName = "Father_Name";
            gridViewTextBoxColumn3.HeaderText = "Father_Name";
            gridViewTextBoxColumn3.Name = "Father_Name";
            gridViewTextBoxColumn4.FieldName = "AdmnNo";
            gridViewTextBoxColumn4.HeaderText = "AdmnNo";
            gridViewTextBoxColumn4.Name = "AdmnNo";
            this.student.EditorControl.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4});
            this.student.EditorControl.MasterTemplate.EnableGrouping = false;
            this.student.EditorControl.MasterTemplate.ShowFilteringRow = false;
            this.student.EditorControl.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.student.EditorControl.Name = "NestedRadGridView";
            this.student.EditorControl.ReadOnly = true;
            this.student.EditorControl.ShowGroupPanel = false;
            this.student.EditorControl.Size = new System.Drawing.Size(240, 150);
            this.student.EditorControl.TabIndex = 0;
            this.student.Location = new System.Drawing.Point(13, 111);
            this.student.Name = "student";
            this.student.Size = new System.Drawing.Size(278, 32);
            this.student.TabIndex = 3;
            this.student.TabStop = false;
            this.student.ValueMember = "Stud_ID";
            this.student.Visible = false;
            ((Telerik.WinControls.UI.RadMultiColumnComboBoxElement)(this.student.GetChildAt(0))).DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            // 
            // directoryList
            // 
            this.directoryList.Dock = System.Windows.Forms.DockStyle.Fill;
            this.directoryList.Location = new System.Drawing.Point(13, 149);
            // 
            // 
            // 
            this.directoryList.MasterTemplate.AllowAddNewRow = false;
            this.directoryList.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn5.FieldName = "Name";
            gridViewTextBoxColumn5.HeaderText = "Name";
            gridViewTextBoxColumn5.Name = "Name";
            gridViewTextBoxColumn5.Width = 257;
            this.directoryList.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn5});
            this.directoryList.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.directoryList.Name = "directoryList";
            this.directoryList.ReadOnly = true;
            this.directoryList.ShowGroupPanel = false;
            this.directoryList.Size = new System.Drawing.Size(278, 419);
            this.directoryList.TabIndex = 4;
            // 
            // workspace
            // 
            this.workspace.ColumnCount = 1;
            this.workspace.Controls.Add(this.identity, 0, 0);
            this.workspace.Controls.Add(this.context, 0, 1);
            this.workspace.Controls.Add(this.options, 0, 2);
            this.workspace.Controls.Add(this.totals, 0, 3);
            this.workspace.Controls.Add(this.modeNote, 0, 4);
            this.workspace.Controls.Add(this.ledgerTitle, 0, 5);
            this.workspace.Controls.Add(this.ledger, 0, 6);
            this.workspace.Controls.Add(this.transactionsTitle, 0, 7);
            this.workspace.Controls.Add(this.transactions, 0, 8);
            this.workspace.Controls.Add(this.status, 0, 9);
            this.workspace.Dock = System.Windows.Forms.DockStyle.Fill;
            this.workspace.Location = new System.Drawing.Point(313, 3);
            this.workspace.Name = "workspace";
            this.workspace.Padding = new System.Windows.Forms.Padding(10);
            this.workspace.RowCount = 10;
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 49F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 35F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 31F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 45F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 55F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.workspace.Size = new System.Drawing.Size(814, 581);
            this.workspace.TabIndex = 1;
            // 
            // identity
            // 
            this.identity.Controls.Add(this.photo);
            this.identity.Controls.Add(this.title);
            this.identity.Dock = System.Windows.Forms.DockStyle.Fill;
            this.identity.Location = new System.Drawing.Point(13, 13);
            this.identity.Name = "identity";
            this.identity.Size = new System.Drawing.Size(788, 43);
            this.identity.TabIndex = 0;
            // 
            // photo
            // 
            this.photo.Location = new System.Drawing.Point(3, 3);
            this.photo.Name = "photo";
            this.photo.Size = new System.Drawing.Size(44, 44);
            this.photo.SizeMode = System.Windows.Forms.PictureBoxSizeMode.Zoom;
            this.photo.TabIndex = 0;
            this.photo.TabStop = false;
            // 
            // title
            // 
            this.title.Font = new System.Drawing.Font("Segoe UI", 13F, System.Drawing.FontStyle.Bold);
            this.title.Location = new System.Drawing.Point(58, 9);
            this.title.Margin = new System.Windows.Forms.Padding(8, 9, 0, 0);
            this.title.Name = "title";
            this.title.Size = new System.Drawing.Size(100, 18);
            this.title.TabIndex = 1;
            this.title.Text = "Fee Reports and Fee Payment";
            // 
            // context
            // 
            this.context.Location = new System.Drawing.Point(13, 62);
            this.context.Name = "context";
            this.context.Size = new System.Drawing.Size(100, 18);
            this.context.TabIndex = 1;
            this.context.Text = "Choose class, section, and student to check fee transactions.";
            // 
            // options
            // 
            this.options.Controls.Add(this.reportMode);
            this.options.Controls.Add(this.paymentCheck);
            this.options.Dock = System.Windows.Forms.DockStyle.Fill;
            this.options.Location = new System.Drawing.Point(13, 87);
            this.options.Name = "options";
            this.options.Size = new System.Drawing.Size(788, 29);
            this.options.TabIndex = 2;
            // 
            // reportMode
            // 
            this.reportMode.CheckState = System.Windows.Forms.CheckState.Checked;
            this.reportMode.Location = new System.Drawing.Point(3, 3);
            this.reportMode.Name = "reportMode";
            this.reportMode.Size = new System.Drawing.Size(115, 24);
            this.reportMode.TabIndex = 0;
            this.reportMode.Text = "Fee Reports";
            this.reportMode.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // paymentCheck
            // 
            this.paymentCheck.Location = new System.Drawing.Point(124, 3);
            this.paymentCheck.Name = "paymentCheck";
            this.paymentCheck.Size = new System.Drawing.Size(115, 24);
            this.paymentCheck.TabIndex = 1;
            this.paymentCheck.Text = "Fee Payment";
            // 
            // totals
            // 
            this.totals.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.totals.Location = new System.Drawing.Point(13, 122);
            this.totals.Name = "totals";
            this.totals.Size = new System.Drawing.Size(100, 18);
            this.totals.TabIndex = 3;
            // 
            // modeNote
            // 
            this.modeNote.Location = new System.Drawing.Point(13, 156);
            this.modeNote.Name = "modeNote";
            this.modeNote.Size = new System.Drawing.Size(100, 18);
            this.modeNote.TabIndex = 4;
            // 
            // ledgerTitle
            // 
            this.ledgerTitle.Location = new System.Drawing.Point(13, 187);
            this.ledgerTitle.Name = "ledgerTitle";
            this.ledgerTitle.Size = new System.Drawing.Size(100, 18);
            this.ledgerTitle.TabIndex = 5;
            this.ledgerTitle.Text = "Fee Ledger";
            // 
            // ledger
            // 
            this.ledger.Dock = System.Windows.Forms.DockStyle.Fill;
            this.ledger.Location = new System.Drawing.Point(13, 212);
            // 
            // 
            // 
            this.ledger.MasterTemplate.AllowAddNewRow = false;
            this.ledger.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn6.FieldName = "FeeType";
            gridViewTextBoxColumn6.HeaderText = "FeeType";
            gridViewTextBoxColumn6.Name = "FeeType";
            gridViewTextBoxColumn6.Width = 154;
            gridViewDecimalColumn1.FieldName = "TotalFee";
            gridViewDecimalColumn1.HeaderText = "TotalFee";
            gridViewDecimalColumn1.Name = "TotalFee";
            gridViewDecimalColumn1.Width = 154;
            gridViewDecimalColumn2.FieldName = "Paid";
            gridViewDecimalColumn2.HeaderText = "Paid";
            gridViewDecimalColumn2.Name = "Paid";
            gridViewDecimalColumn2.Width = 154;
            gridViewDecimalColumn3.FieldName = "Concession";
            gridViewDecimalColumn3.HeaderText = "Concession";
            gridViewDecimalColumn3.Name = "Concession";
            gridViewDecimalColumn3.Width = 154;
            gridViewDecimalColumn4.FieldName = "Balance";
            gridViewDecimalColumn4.HeaderText = "Balance";
            gridViewDecimalColumn4.Name = "Balance";
            gridViewDecimalColumn4.Width = 155;
            this.ledger.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn6,
            gridViewDecimalColumn1,
            gridViewDecimalColumn2,
            gridViewDecimalColumn3,
            gridViewDecimalColumn4});
            this.ledger.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.ledger.Name = "ledger";
            this.ledger.ReadOnly = true;
            this.ledger.ShowGroupPanel = false;
            this.ledger.Size = new System.Drawing.Size(788, 129);
            this.ledger.TabIndex = 6;
            // 
            // transactionsTitle
            // 
            this.transactionsTitle.Location = new System.Drawing.Point(13, 347);
            this.transactionsTitle.Name = "transactionsTitle";
            this.transactionsTitle.Size = new System.Drawing.Size(89, 18);
            this.transactionsTitle.TabIndex = 7;
            this.transactionsTitle.Text = "Fee Transactions";
            // 
            // transactions
            // 
            this.transactions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.transactions.Location = new System.Drawing.Point(13, 372);
            // 
            // 
            // 
            this.transactions.MasterTemplate.AllowAddNewRow = false;
            this.transactions.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn7.FieldName = "Fee_Reciept_No";
            gridViewTextBoxColumn7.HeaderText = "Fee_Reciept_No";
            gridViewTextBoxColumn7.Name = "Fee_Reciept_No";
            gridViewTextBoxColumn7.Width = 154;
            gridViewTextBoxColumn8.FieldName = "Type";
            gridViewTextBoxColumn8.HeaderText = "Type";
            gridViewTextBoxColumn8.Name = "Type";
            gridViewTextBoxColumn8.Width = 154;
            gridViewTextBoxColumn9.FieldName = "On_Date";
            gridViewTextBoxColumn9.HeaderText = "On_Date";
            gridViewTextBoxColumn9.Name = "On_Date";
            gridViewTextBoxColumn9.Width = 154;
            gridViewDecimalColumn5.FieldName = "Amount_Paid";
            gridViewDecimalColumn5.HeaderText = "Amount_Paid";
            gridViewDecimalColumn5.Name = "Amount_Paid";
            gridViewDecimalColumn5.Width = 154;
            gridViewTextBoxColumn10.FieldName = "Payment_Mode";
            gridViewTextBoxColumn10.HeaderText = "Payment_Mode";
            gridViewTextBoxColumn10.Name = "Payment_Mode";
            gridViewTextBoxColumn10.Width = 155;
            this.transactions.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn7,
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewDecimalColumn5,
            gridViewTextBoxColumn10});
            this.transactions.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.transactions.Name = "transactions";
            this.transactions.ReadOnly = true;
            this.transactions.ShowGroupPanel = false;
            this.transactions.Size = new System.Drawing.Size(788, 159);
            this.transactions.TabIndex = 8;
            // 
            // status
            // 
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(13, 537);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(2, 2);
            this.status.TabIndex = 9;
            // 
            // footer
            // 
            this.footer.Controls.Add(this.refresh);
            this.footer.Controls.Add(this.openReports);
            this.footer.Controls.Add(this.openPayment);
            this.footer.Dock = System.Windows.Forms.DockStyle.Bottom;
            this.footer.Location = new System.Drawing.Point(0, 638);
            this.footer.Name = "footer";
            this.footer.Padding = new System.Windows.Forms.Padding(10, 5, 0, 0);
            this.footer.Size = new System.Drawing.Size(1130, 42);
            this.footer.TabIndex = 1;
            // 
            // refresh
            // 
            this.refresh.Location = new System.Drawing.Point(13, 8);
            this.refresh.Name = "refresh";
            this.refresh.Size = new System.Drawing.Size(86, 24);
            this.refresh.TabIndex = 0;
            this.refresh.Text = "Refresh";
            // 
            // openReports
            // 
            this.openReports.Location = new System.Drawing.Point(105, 8);
            this.openReports.Name = "openReports";
            this.openReports.Size = new System.Drawing.Size(150, 24);
            this.openReports.TabIndex = 1;
            this.openReports.Text = "Open Existing Reports";
            // 
            // openPayment
            // 
            this.openPayment.Location = new System.Drawing.Point(261, 8);
            this.openPayment.Name = "openPayment";
            this.openPayment.Size = new System.Drawing.Size(154, 24);
            this.openPayment.TabIndex = 2;
            this.openPayment.Text = "Open Existing Payment";
            // 
            // WhatsAppFeeDesk
            // 
            this.ClientSize = new System.Drawing.Size(1130, 680);
            this.Controls.Add(this.content);
            this.Controls.Add(this.footer);
            this.Controls.Add(this.header);
            this.MinimumSize = new System.Drawing.Size(825, 535);
            this.Name = "WhatsAppFeeDesk";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "WhatsApp Fee Desk";
            this.header.ResumeLayout(false);
            this.header.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearBadge)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).EndInit();
            this.content.ResumeLayout(false);
            this.directory.ResumeLayout(false);
            this.directory.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.stepTitle)).EndInit();
            this.steps.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.back)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.classesButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionsButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentsButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.student.EditorControl.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.student.EditorControl)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.student)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.directoryList.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.directoryList)).EndInit();
            this.workspace.ResumeLayout(false);
            this.workspace.PerformLayout();
            this.identity.ResumeLayout(false);
            this.identity.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.photo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.title)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.context)).EndInit();
            this.options.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.reportMode)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.paymentCheck)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.totals)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.modeNote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledgerTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledger.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.ledger)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactionsTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactions.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.transactions)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            this.footer.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.openReports)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.openPayment)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.close.Click += CloseClick;
            this.back.Click += BrowseBack;
            this.classesButton.Click += ClassesClick;
            this.sectionsButton.Click += SectionsClick;
            this.studentsButton.Click += StudentsClick;
            this.search.TextChanged += SearchChanged;
            this.student.SelectedValueChanged += StudentChanged;
            this.directoryList.CellClick += DirectorySelected;
            this.reportMode.Click += ReportModeClick;
            this.paymentCheck.Click += PaymentModeClick;
            this.refresh.Click += RefreshClick;
            this.openReports.Click += ReportsClick;
            this.openPayment.Click += PaymentClick;
            this.Shown += DeskShown;
            this.FormClosing += DeskClosing;
            this.FormClosed += DeskClosed;
            this.ResumeLayout(false);

    }

    private FlowLayoutPanel header;
    private RadLabel heading;
    private RadButton close;
    private TableLayoutPanel content;
    private FlowLayoutPanel steps;
    private TableLayoutPanel workspace;
    private FlowLayoutPanel identity;
    private FlowLayoutPanel options;
    private RadLabel ledgerTitle;
    private RadLabel transactionsTitle;
    private FlowLayoutPanel footer;
    private RadButton openReports;
    private RadButton openPayment;
}
