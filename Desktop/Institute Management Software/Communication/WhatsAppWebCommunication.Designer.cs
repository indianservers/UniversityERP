using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class WhatsAppWebCommunication
{
    private TableLayoutPanel inbox = null!;
    private RadTextBox search = null!;
    private RadButton searchButton = null!, older = null!, attachment = null!, openStudent = null!;
    private RadCheckBox unread = null!;
    private RadLabel unreadTotal = null!, title = null!, status = null!;
    private RadGridView conversations = null!, thread = null!, linkedStudents = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            this.inbox = new System.Windows.Forms.TableLayoutPanel();
            this.left = new System.Windows.Forms.TableLayoutPanel();
            this.filters = new System.Windows.Forms.FlowLayoutPanel();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.searchButton = new Telerik.WinControls.UI.RadButton();
            this.unread = new Telerik.WinControls.UI.RadCheckBox();
            this.unreadTotal = new Telerik.WinControls.UI.RadLabel();
            this.conversations = new Telerik.WinControls.UI.RadGridView();
            this.right = new System.Windows.Forms.TableLayoutPanel();
            this.title = new Telerik.WinControls.UI.RadLabel();
            this.connection = new Telerik.WinControls.UI.RadLabel();
            this.actions = new System.Windows.Forms.FlowLayoutPanel();
            this.refresh = new Telerik.WinControls.UI.RadButton();
            this.older = new Telerik.WinControls.UI.RadButton();
            this.attachment = new Telerik.WinControls.UI.RadButton();
            this.close = new Telerik.WinControls.UI.RadButton();
            this.thread = new Telerik.WinControls.UI.RadGridView();
            this.studentActions = new System.Windows.Forms.FlowLayoutPanel();
            this.linkedTitle = new Telerik.WinControls.UI.RadLabel();
            this.openStudent = new Telerik.WinControls.UI.RadButton();
            this.linkedStudents = new Telerik.WinControls.UI.RadGridView();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.inbox.SuspendLayout();
            this.left.SuspendLayout();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.searchButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.unread)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.unreadTotal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.conversations)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.conversations.MasterTemplate)).BeginInit();
            this.right.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.title)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.connection)).BeginInit();
            this.actions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.older)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachment)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.thread)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.thread.MasterTemplate)).BeginInit();
            this.studentActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.linkedTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.openStudent)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.linkedStudents)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.linkedStudents.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // inbox
            // 
            this.inbox.ColumnCount = 2;
            this.inbox.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 37F));
            this.inbox.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 63F));
            this.inbox.Controls.Add(this.left, 0, 0);
            this.inbox.Controls.Add(this.right, 1, 0);
            this.inbox.Dock = System.Windows.Forms.DockStyle.Fill;
            this.inbox.Location = new System.Drawing.Point(0, 0);
            this.inbox.Name = "inbox";
            this.inbox.Padding = new System.Windows.Forms.Padding(10);
            this.inbox.RowCount = 1;
            this.inbox.Size = new System.Drawing.Size(1140, 655);
            this.inbox.TabIndex = 0;
            // 
            // left
            // 
            this.left.ColumnCount = 1;
            this.left.Controls.Add(this.filters, 0, 0);
            this.left.Controls.Add(this.unreadTotal, 0, 1);
            this.left.Controls.Add(this.conversations, 0, 2);
            this.left.Dock = System.Windows.Forms.DockStyle.Fill;
            this.left.Location = new System.Drawing.Point(13, 13);
            this.left.Name = "left";
            this.left.RowCount = 3;
            this.left.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.left.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.left.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.left.Size = new System.Drawing.Size(408, 629);
            this.left.TabIndex = 0;
            // 
            // filters
            // 
            this.filters.Controls.Add(this.search);
            this.filters.Controls.Add(this.searchButton);
            this.filters.Controls.Add(this.unread);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(3, 3);
            this.filters.Name = "filters";
            this.filters.Size = new System.Drawing.Size(402, 28);
            this.filters.TabIndex = 0;
            this.filters.WrapContents = false;
            // 
            // search
            // 
            this.search.AccessibleName = "Search conversations";
            this.search.Location = new System.Drawing.Point(3, 3);
            this.search.MaxLength = 150;
            this.search.Name = "search";
            this.search.NullText = "Search name, phone or message";
            this.search.Size = new System.Drawing.Size(155, 20);
            this.search.TabIndex = 0;
            // 
            // searchButton
            // 
            this.searchButton.Location = new System.Drawing.Point(164, 3);
            this.searchButton.Name = "searchButton";
            this.searchButton.Size = new System.Drawing.Size(63, 24);
            this.searchButton.TabIndex = 1;
            this.searchButton.Text = "Search";
            // 
            // unread
            // 
            this.unread.Location = new System.Drawing.Point(233, 3);
            this.unread.Name = "unread";
            this.unread.Size = new System.Drawing.Size(100, 18);
            this.unread.TabIndex = 2;
            this.unread.Text = "Unread only";
            // 
            // unreadTotal
            // 
            this.unreadTotal.Location = new System.Drawing.Point(3, 37);
            this.unreadTotal.Name = "unreadTotal";
            this.unreadTotal.Padding = new System.Windows.Forms.Padding(4, 0, 0, 0);
            this.unreadTotal.Size = new System.Drawing.Size(100, 18);
            this.unreadTotal.TabIndex = 1;
            this.unreadTotal.Text = "Conversations";
            // 
            // conversations
            // 
            this.conversations.Dock = System.Windows.Forms.DockStyle.Fill;
            this.conversations.Location = new System.Drawing.Point(3, 66);
            // 
            // 
            // 
            this.conversations.MasterTemplate.AllowAddNewRow = false;
            this.conversations.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "Name";
            gridViewTextBoxColumn1.HeaderText = "Name";
            gridViewTextBoxColumn1.Name = "Name";
            gridViewTextBoxColumn1.Width = 96;
            gridViewTextBoxColumn2.FieldName = "Phone";
            gridViewTextBoxColumn2.HeaderText = "Phone";
            gridViewTextBoxColumn2.Name = "Phone";
            gridViewTextBoxColumn2.Width = 96;
            gridViewTextBoxColumn3.FieldName = "Preview";
            gridViewTextBoxColumn3.HeaderText = "Preview";
            gridViewTextBoxColumn3.Name = "Preview";
            gridViewTextBoxColumn3.Width = 96;
            gridViewTextBoxColumn4.FieldName = "Unread";
            gridViewTextBoxColumn4.HeaderText = "Unread";
            gridViewTextBoxColumn4.Name = "Unread";
            gridViewTextBoxColumn4.Width = 96;
            this.conversations.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4});
            this.conversations.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.conversations.Name = "conversations";
            this.conversations.ReadOnly = true;
            this.conversations.ShowGroupPanel = false;
            this.conversations.Size = new System.Drawing.Size(402, 560);
            this.conversations.TabIndex = 2;
            // 
            // right
            // 
            this.right.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(236)))), ((int)(((byte)(246)))), ((int)(((byte)(242)))));
            this.right.ColumnCount = 1;
            this.right.Controls.Add(this.title, 0, 0);
            this.right.Controls.Add(this.connection, 0, 1);
            this.right.Controls.Add(this.actions, 0, 2);
            this.right.Controls.Add(this.thread, 0, 3);
            this.right.Controls.Add(this.studentActions, 0, 4);
            this.right.Controls.Add(this.linkedStudents, 0, 5);
            this.right.Controls.Add(this.status, 0, 6);
            this.right.Dock = System.Windows.Forms.DockStyle.Fill;
            this.right.Location = new System.Drawing.Point(427, 13);
            this.right.Name = "right";
            this.right.Padding = new System.Windows.Forms.Padding(9, 3, 9, 5);
            this.right.RowCount = 7;
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 78F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 22F));
            this.right.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.right.Size = new System.Drawing.Size(700, 629);
            this.right.TabIndex = 1;
            // 
            // title
            // 
            this.title.Font = new System.Drawing.Font("Segoe UI", 14F, System.Drawing.FontStyle.Bold);
            this.title.Location = new System.Drawing.Point(12, 6);
            this.title.Name = "title";
            this.title.Size = new System.Drawing.Size(100, 18);
            this.title.TabIndex = 0;
            this.title.Text = "Parent conversations";
            // 
            // connection
            // 
            this.connection.Location = new System.Drawing.Point(12, 38);
            this.connection.Name = "connection";
            this.connection.Size = new System.Drawing.Size(100, 18);
            this.connection.TabIndex = 1;
            this.connection.Text = "Local inbox · Live WhatsApp delivery requires the connected web service.";
            // 
            // actions
            // 
            this.actions.Controls.Add(this.refresh);
            this.actions.Controls.Add(this.older);
            this.actions.Controls.Add(this.attachment);
            this.actions.Controls.Add(this.close);
            this.actions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.actions.Location = new System.Drawing.Point(12, 65);
            this.actions.Name = "actions";
            this.actions.Size = new System.Drawing.Size(676, 30);
            this.actions.TabIndex = 2;
            // 
            // refresh
            // 
            this.refresh.Location = new System.Drawing.Point(3, 3);
            this.refresh.Name = "refresh";
            this.refresh.Size = new System.Drawing.Size(72, 24);
            this.refresh.TabIndex = 0;
            this.refresh.Text = "Refresh";
            // 
            // older
            // 
            this.older.Enabled = false;
            this.older.Location = new System.Drawing.Point(81, 3);
            this.older.Name = "older";
            this.older.Size = new System.Drawing.Size(85, 24);
            this.older.TabIndex = 1;
            this.older.Text = "Load older";
            // 
            // attachment
            // 
            this.attachment.Enabled = false;
            this.attachment.Location = new System.Drawing.Point(172, 3);
            this.attachment.Name = "attachment";
            this.attachment.Size = new System.Drawing.Size(112, 24);
            this.attachment.TabIndex = 2;
            this.attachment.Text = "Save attachment";
            // 
            // close
            // 
            this.close.Location = new System.Drawing.Point(290, 3);
            this.close.Name = "close";
            this.close.Size = new System.Drawing.Size(62, 24);
            this.close.TabIndex = 3;
            this.close.Text = "Close";
            // 
            // thread
            // 
            this.thread.AutoSizeRows = true;
            this.thread.Dock = System.Windows.Forms.DockStyle.Fill;
            this.thread.Location = new System.Drawing.Point(12, 101);
            // 
            // 
            // 
            this.thread.MasterTemplate.AllowAddNewRow = false;
            this.thread.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn5.FieldName = "Time";
            gridViewTextBoxColumn5.HeaderText = "Time";
            gridViewTextBoxColumn5.Name = "Time";
            gridViewTextBoxColumn5.Width = 132;
            gridViewTextBoxColumn6.FieldName = "Direction";
            gridViewTextBoxColumn6.HeaderText = "Direction";
            gridViewTextBoxColumn6.Name = "Direction";
            gridViewTextBoxColumn6.Width = 132;
            gridViewTextBoxColumn7.FieldName = "Message";
            gridViewTextBoxColumn7.HeaderText = "Message";
            gridViewTextBoxColumn7.Name = "Message";
            gridViewTextBoxColumn7.Width = 132;
            gridViewTextBoxColumn8.FieldName = "Status";
            gridViewTextBoxColumn8.HeaderText = "Status";
            gridViewTextBoxColumn8.Name = "Status";
            gridViewTextBoxColumn8.Width = 132;
            gridViewTextBoxColumn9.FieldName = "Attachment";
            gridViewTextBoxColumn9.HeaderText = "Attachment";
            gridViewTextBoxColumn9.Name = "Attachment";
            gridViewTextBoxColumn9.Width = 131;
            this.thread.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7,
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9});
            this.thread.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.thread.Name = "thread";
            this.thread.ReadOnly = true;
            this.thread.ShowGroupPanel = false;
            this.thread.Size = new System.Drawing.Size(676, 354);
            this.thread.TabIndex = 3;
            // 
            // studentActions
            // 
            this.studentActions.Controls.Add(this.linkedTitle);
            this.studentActions.Controls.Add(this.openStudent);
            this.studentActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentActions.Location = new System.Drawing.Point(12, 461);
            this.studentActions.Name = "studentActions";
            this.studentActions.Size = new System.Drawing.Size(676, 30);
            this.studentActions.TabIndex = 4;
            // 
            // linkedTitle
            // 
            this.linkedTitle.Location = new System.Drawing.Point(3, 8);
            this.linkedTitle.Margin = new System.Windows.Forms.Padding(3, 8, 12, 0);
            this.linkedTitle.Name = "linkedTitle";
            this.linkedTitle.Size = new System.Drawing.Size(100, 18);
            this.linkedTitle.TabIndex = 0;
            this.linkedTitle.Text = "Linked students";
            // 
            // openStudent
            // 
            this.openStudent.Enabled = false;
            this.openStudent.Location = new System.Drawing.Point(118, 3);
            this.openStudent.Name = "openStudent";
            this.openStudent.Size = new System.Drawing.Size(138, 24);
            this.openStudent.TabIndex = 1;
            this.openStudent.Text = "Open Student Profile";
            // 
            // linkedStudents
            // 
            this.linkedStudents.Dock = System.Windows.Forms.DockStyle.Fill;
            this.linkedStudents.Location = new System.Drawing.Point(12, 497);
            // 
            // 
            // 
            this.linkedStudents.MasterTemplate.AllowAddNewRow = false;
            this.linkedStudents.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn10.FieldName = "Student";
            gridViewTextBoxColumn10.HeaderText = "Student";
            gridViewTextBoxColumn10.Name = "Student";
            gridViewTextBoxColumn10.Width = 219;
            gridViewTextBoxColumn11.FieldName = "Class";
            gridViewTextBoxColumn11.HeaderText = "Class";
            gridViewTextBoxColumn11.Name = "Class";
            gridViewTextBoxColumn11.Width = 219;
            gridViewTextBoxColumn12.FieldName = "Section";
            gridViewTextBoxColumn12.HeaderText = "Section";
            gridViewTextBoxColumn12.Name = "Section";
            gridViewTextBoxColumn12.Width = 219;
            this.linkedStudents.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn10,
            gridViewTextBoxColumn11,
            gridViewTextBoxColumn12});
            this.linkedStudents.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.linkedStudents.Name = "linkedStudents";
            this.linkedStudents.ReadOnly = true;
            this.linkedStudents.ShowGroupPanel = false;
            this.linkedStudents.Size = new System.Drawing.Size(676, 95);
            this.linkedStudents.TabIndex = 5;
            // 
            // status
            // 
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(12, 598);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(2, 2);
            this.status.TabIndex = 6;
            // 
            // WhatsAppWebCommunication
            // 
            this.ClientSize = new System.Drawing.Size(1140, 655);
            this.Controls.Add(this.inbox);
            this.MinimumSize = new System.Drawing.Size(940, 540);
            this.Name = "WhatsAppWebCommunication";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "WhatsApp Web Communication";
            this.inbox.ResumeLayout(false);
            this.left.ResumeLayout(false);
            this.left.PerformLayout();
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.searchButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.unread)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.unreadTotal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.conversations.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.conversations)).EndInit();
            this.right.ResumeLayout(false);
            this.right.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.title)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.connection)).EndInit();
            this.actions.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.older)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachment)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.close)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.thread.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.thread)).EndInit();
            this.studentActions.ResumeLayout(false);
            this.studentActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.linkedTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.openStudent)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.linkedStudents.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.linkedStudents)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.search.KeyDown += SearchKeyDown;
            this.searchButton.Click += SearchClick;
            this.unread.ToggleStateChanged += FilterChanged;
            this.conversations.CellClick += ConversationClick;
            this.refresh.Click += RefreshClick;
            this.older.Click += OlderClick;
            this.attachment.Click += AttachmentClick;
            this.close.Click += CloseClick;
            this.thread.CurrentRowChanged += ThreadSelectionChanged;
            this.openStudent.Click += OpenStudentClick;
            this.Shown += InboxShown;
            this.FormClosing += InboxClosing;
            this.ResumeLayout(false);

    }

    private TableLayoutPanel left;
    private FlowLayoutPanel filters;
    private TableLayoutPanel right;
    private RadLabel connection;
    private FlowLayoutPanel actions;
    private RadButton refresh;
    private RadButton close;
    private FlowLayoutPanel studentActions;
    private RadLabel linkedTitle;
}
