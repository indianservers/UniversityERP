using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MessageTemplates
{
    private TableLayoutPanel shell = null!;
    private RadLabel heading = null!;
    private RadButton back = null!;
    private TableLayoutPanel workspace = null!;
    private TableLayoutPanel savedPanel = null!;
    private RadLabel savedTitle = null!;
    private FlowLayoutPanel listActions = null!;
    private RadButton newTemplate = null!;
    private RadButton reload = null!;
    private RadGridView savedTemplates = null!;
    private GridViewTextBoxColumn savedNameColumn = null!;
    private GridViewTextBoxColumn savedSubjectColumn = null!;
    private GridViewTextBoxColumn savedChannelColumn = null!;
    private GridViewTextBoxColumn savedStatusColumn = null!;
    private RadLabel listStatus = null!;
    private Panel editorViewport = null!;
    private TableLayoutPanel editor = null!;
    private RadLabel editorTitle = null!;
    private RadLabel nameLabel = null!;
    private RadLabel channelLabel = null!;
    private RadTextBox templateName = null!;
    private RadDropDownList templateChannel = null!;
    private RadListDataItem multichannelChannelItem = null!;
    private RadListDataItem whatsappChannelItem = null!;
    private RadListDataItem smsChannelItem = null!;
    private RadListDataItem emailChannelItem = null!;
    private RadLabel subjectLabel = null!;
    private RadTextBox subject = null!;
    private RadLabel placeholderLabel = null!;
    private RadDropDownList placeholderSelector = null!;
    private RadButton insertPlaceholder = null!;
    private RadLabel bodyLabel = null!;
    private RadTextBox body = null!;
    private RadLabel placeholderNotesLabel = null!;
    private RadTextBox placeholderNotes = null!;
    private RadLabel notesLabel = null!;
    private RadTextBox notes = null!;
    private RadCheckBox templateActive = null!;
    private FlowLayoutPanel editActions = null!;
    private RadButton saveTemplate = null!;
    private RadButton resetTemplate = null!;
    private RadButton deleteTemplate = null!;
    private RadLabel status = null!;
    private RadLabel previewMeta = null!;
    private RadLabel previewSubject = null!;
    private RadTextBox previewBody = null!;
    private RadLabel previewSummaryLabel = null!;
    private RadTextBox previewSummary = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.RadListDataItem radListDataItem1 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem2 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem3 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem4 = new Telerik.WinControls.UI.RadListDataItem();
            this.shell = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.back = new Telerik.WinControls.UI.RadButton();
            this.workspace = new System.Windows.Forms.TableLayoutPanel();
            this.savedPanel = new System.Windows.Forms.TableLayoutPanel();
            this.savedTitle = new Telerik.WinControls.UI.RadLabel();
            this.listActions = new System.Windows.Forms.FlowLayoutPanel();
            this.newTemplate = new Telerik.WinControls.UI.RadButton();
            this.reload = new Telerik.WinControls.UI.RadButton();
            this.savedTemplates = new Telerik.WinControls.UI.RadGridView();
            this.listStatus = new Telerik.WinControls.UI.RadLabel();
            this.editorViewport = new System.Windows.Forms.Panel();
            this.editor = new System.Windows.Forms.TableLayoutPanel();
            this.editorTitle = new Telerik.WinControls.UI.RadLabel();
            this.nameLabel = new Telerik.WinControls.UI.RadLabel();
            this.channelLabel = new Telerik.WinControls.UI.RadLabel();
            this.templateName = new Telerik.WinControls.UI.RadTextBox();
            this.templateChannel = new Telerik.WinControls.UI.RadDropDownList();
            this.subjectLabel = new Telerik.WinControls.UI.RadLabel();
            this.subject = new Telerik.WinControls.UI.RadTextBox();
            this.placeholderLabel = new Telerik.WinControls.UI.RadLabel();
            this.placeholderSelector = new Telerik.WinControls.UI.RadDropDownList();
            this.insertPlaceholder = new Telerik.WinControls.UI.RadButton();
            this.bodyLabel = new Telerik.WinControls.UI.RadLabel();
            this.body = new Telerik.WinControls.UI.RadTextBox();
            this.placeholderNotesLabel = new Telerik.WinControls.UI.RadLabel();
            this.placeholderNotes = new Telerik.WinControls.UI.RadTextBox();
            this.notesLabel = new Telerik.WinControls.UI.RadLabel();
            this.notes = new Telerik.WinControls.UI.RadTextBox();
            this.templateActive = new Telerik.WinControls.UI.RadCheckBox();
            this.editActions = new System.Windows.Forms.FlowLayoutPanel();
            this.saveTemplate = new Telerik.WinControls.UI.RadButton();
            this.resetTemplate = new Telerik.WinControls.UI.RadButton();
            this.deleteTemplate = new Telerik.WinControls.UI.RadButton();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.previewMeta = new Telerik.WinControls.UI.RadLabel();
            this.previewSubject = new Telerik.WinControls.UI.RadLabel();
            this.previewBody = new Telerik.WinControls.UI.RadTextBox();
            this.previewSummaryLabel = new Telerik.WinControls.UI.RadLabel();
            this.previewSummary = new Telerik.WinControls.UI.RadTextBox();
            this.shell.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.back)).BeginInit();
            this.workspace.SuspendLayout();
            this.savedPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.savedTitle)).BeginInit();
            this.listActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.newTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reload)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedTemplates)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedTemplates.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.listStatus)).BeginInit();
            this.editorViewport.SuspendLayout();
            this.editor.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.editorTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.nameLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.channelLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateName)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateChannel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.subjectLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.subject)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderSelector)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.insertPlaceholder)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bodyLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.body)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderNotesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderNotes)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.notesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.notes)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateActive)).BeginInit();
            this.editActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.saveTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.deleteTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewMeta)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSubject)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewBody)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSummaryLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // shell
            // 
            this.shell.ColumnCount = 2;
            this.shell.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.shell.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.shell.Controls.Add(this.heading, 0, 0);
            this.shell.Controls.Add(this.back, 1, 0);
            this.shell.Controls.Add(this.workspace, 0, 1);
            this.shell.Dock = System.Windows.Forms.DockStyle.Fill;
            this.shell.Location = new System.Drawing.Point(0, 0);
            this.shell.Name = "shell";
            this.shell.Padding = new System.Windows.Forms.Padding(12);
            this.shell.RowCount = 2;
            this.shell.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.shell.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.shell.Size = new System.Drawing.Size(1200, 770);
            this.shell.TabIndex = 0;
            // 
            // heading
            // 
            this.heading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.heading.Location = new System.Drawing.Point(15, 15);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(105, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Message Templates";
            // 
            // back
            // 
            this.back.AutoSize = true;
            this.back.Location = new System.Drawing.Point(1084, 15);
            this.back.Name = "back";
            this.back.Size = new System.Drawing.Size(101, 18);
            this.back.TabIndex = 1;
            this.back.Text = "Back to Dashboard";
            // 
            // workspace
            // 
            this.workspace.ColumnCount = 2;
            this.shell.SetColumnSpan(this.workspace, 2);
            this.workspace.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 29F));
            this.workspace.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 71F));
            this.workspace.Controls.Add(this.savedPanel, 0, 0);
            this.workspace.Controls.Add(this.editorViewport, 1, 0);
            this.workspace.Dock = System.Windows.Forms.DockStyle.Fill;
            this.workspace.Location = new System.Drawing.Point(15, 39);
            this.workspace.Name = "workspace";
            this.workspace.RowCount = 1;
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.workspace.Size = new System.Drawing.Size(1170, 716);
            this.workspace.TabIndex = 2;
            // 
            // savedPanel
            // 
            this.savedPanel.ColumnCount = 1;
            this.savedPanel.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.savedPanel.Controls.Add(this.savedTitle, 0, 0);
            this.savedPanel.Controls.Add(this.listActions, 0, 1);
            this.savedPanel.Controls.Add(this.savedTemplates, 0, 2);
            this.savedPanel.Controls.Add(this.listStatus, 0, 3);
            this.savedPanel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.savedPanel.Location = new System.Drawing.Point(3, 3);
            this.savedPanel.Name = "savedPanel";
            this.savedPanel.Padding = new System.Windows.Forms.Padding(8);
            this.savedPanel.RowCount = 4;
            this.savedPanel.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.savedPanel.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.savedPanel.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.savedPanel.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.savedPanel.Size = new System.Drawing.Size(333, 710);
            this.savedPanel.TabIndex = 0;
            // 
            // savedTitle
            // 
            this.savedTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.savedTitle.Location = new System.Drawing.Point(11, 11);
            this.savedTitle.Name = "savedTitle";
            this.savedTitle.Size = new System.Drawing.Size(90, 18);
            this.savedTitle.TabIndex = 0;
            this.savedTitle.Text = "Saved Templates";
            // 
            // listActions
            // 
            this.listActions.AutoSize = true;
            this.listActions.Controls.Add(this.newTemplate);
            this.listActions.Controls.Add(this.reload);
            this.listActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.listActions.Location = new System.Drawing.Point(11, 35);
            this.listActions.Name = "listActions";
            this.listActions.Size = new System.Drawing.Size(311, 30);
            this.listActions.TabIndex = 1;
            // 
            // newTemplate
            // 
            this.newTemplate.AutoSize = true;
            this.newTemplate.Location = new System.Drawing.Point(3, 3);
            this.newTemplate.Name = "newTemplate";
            this.newTemplate.Size = new System.Drawing.Size(110, 24);
            this.newTemplate.TabIndex = 0;
            this.newTemplate.Text = "New Template";
            // 
            // reload
            // 
            this.reload.AutoSize = true;
            this.reload.Location = new System.Drawing.Point(119, 3);
            this.reload.Name = "reload";
            this.reload.Size = new System.Drawing.Size(41, 18);
            this.reload.TabIndex = 1;
            this.reload.Text = "Reload";
            // 
            // savedTemplates
            // 
            this.savedTemplates.Dock = System.Windows.Forms.DockStyle.Fill;
            this.savedTemplates.Location = new System.Drawing.Point(11, 71);
            // 
            // 
            // 
            this.savedTemplates.MasterTemplate.AllowAddNewRow = false;
            this.savedTemplates.MasterTemplate.AutoGenerateColumns = false;
            this.savedTemplates.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "Name";
            gridViewTextBoxColumn1.HeaderText = "Template";
            gridViewTextBoxColumn1.MinWidth = 70;
            gridViewTextBoxColumn1.Name = "Name";
            gridViewTextBoxColumn1.Width = 84;
            gridViewTextBoxColumn2.FieldName = "Subject";
            gridViewTextBoxColumn2.HeaderText = "Subject";
            gridViewTextBoxColumn2.MinWidth = 64;
            gridViewTextBoxColumn2.Name = "Subject";
            gridViewTextBoxColumn2.Width = 77;
            gridViewTextBoxColumn3.FieldName = "Channel";
            gridViewTextBoxColumn3.HeaderText = "Channel";
            gridViewTextBoxColumn3.MinWidth = 60;
            gridViewTextBoxColumn3.Name = "Channel";
            gridViewTextBoxColumn3.Width = 72;
            gridViewTextBoxColumn4.FieldName = "Status";
            gridViewTextBoxColumn4.HeaderText = "Status";
            gridViewTextBoxColumn4.MinWidth = 44;
            gridViewTextBoxColumn4.Name = "Status";
            gridViewTextBoxColumn4.Width = 60;
            this.savedTemplates.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4});
            this.savedTemplates.MasterTemplate.EnableGrouping = false;
            this.savedTemplates.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.savedTemplates.Name = "savedTemplates";
            this.savedTemplates.ReadOnly = true;
            this.savedTemplates.ShowGroupPanel = false;
            this.savedTemplates.Size = new System.Drawing.Size(311, 620);
            this.savedTemplates.TabIndex = 2;
            // 
            // listStatus
            // 
            this.listStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.listStatus.Location = new System.Drawing.Point(11, 697);
            this.listStatus.Name = "listStatus";
            this.listStatus.Size = new System.Drawing.Size(2, 2);
            this.listStatus.TabIndex = 3;
            // 
            // editorViewport
            // 
            this.editorViewport.AutoScroll = true;
            this.editorViewport.Controls.Add(this.editor);
            this.editorViewport.Dock = System.Windows.Forms.DockStyle.Fill;
            this.editorViewport.Location = new System.Drawing.Point(342, 3);
            this.editorViewport.Name = "editorViewport";
            this.editorViewport.Size = new System.Drawing.Size(825, 710);
            this.editorViewport.TabIndex = 1;
            // 
            // editor
            // 
            this.editor.AutoSize = true;
            this.editor.AutoSizeMode = System.Windows.Forms.AutoSizeMode.GrowAndShrink;
            this.editor.ColumnCount = 2;
            this.editor.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.editor.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.editor.Controls.Add(this.editorTitle, 0, 0);
            this.editor.Controls.Add(this.nameLabel, 0, 1);
            this.editor.Controls.Add(this.channelLabel, 1, 1);
            this.editor.Controls.Add(this.templateName, 0, 2);
            this.editor.Controls.Add(this.templateChannel, 1, 2);
            this.editor.Controls.Add(this.subjectLabel, 0, 3);
            this.editor.Controls.Add(this.subject, 0, 4);
            this.editor.Controls.Add(this.placeholderLabel, 0, 5);
            this.editor.Controls.Add(this.placeholderSelector, 0, 6);
            this.editor.Controls.Add(this.insertPlaceholder, 1, 6);
            this.editor.Controls.Add(this.bodyLabel, 0, 7);
            this.editor.Controls.Add(this.body, 0, 8);
            this.editor.Controls.Add(this.placeholderNotesLabel, 0, 9);
            this.editor.Controls.Add(this.placeholderNotes, 0, 10);
            this.editor.Controls.Add(this.notesLabel, 0, 11);
            this.editor.Controls.Add(this.notes, 0, 12);
            this.editor.Controls.Add(this.templateActive, 0, 13);
            this.editor.Controls.Add(this.editActions, 0, 14);
            this.editor.Controls.Add(this.status, 0, 15);
            this.editor.Controls.Add(this.previewMeta, 0, 16);
            this.editor.Controls.Add(this.previewSubject, 0, 17);
            this.editor.Controls.Add(this.previewBody, 0, 18);
            this.editor.Controls.Add(this.previewSummaryLabel, 0, 19);
            this.editor.Controls.Add(this.previewSummary, 0, 20);
            this.editor.Dock = System.Windows.Forms.DockStyle.Top;
            this.editor.Location = new System.Drawing.Point(0, 0);
            this.editor.Name = "editor";
            this.editor.Padding = new System.Windows.Forms.Padding(8);
            this.editor.RowCount = 21;
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 104F));
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 70F));
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 65F));
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 68F));
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.editor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 58F));
            this.editor.Size = new System.Drawing.Size(808, 751);
            this.editor.TabIndex = 0;
            // 
            // editorTitle
            // 
            this.editor.SetColumnSpan(this.editorTitle, 2);
            this.editorTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.editorTitle.Location = new System.Drawing.Point(11, 11);
            this.editorTitle.Name = "editorTitle";
            this.editorTitle.Size = new System.Drawing.Size(133, 18);
            this.editorTitle.TabIndex = 0;
            this.editorTitle.Text = "Message Template Editor";
            // 
            // nameLabel
            // 
            this.nameLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.nameLabel.Location = new System.Drawing.Point(11, 35);
            this.nameLabel.Name = "nameLabel";
            this.nameLabel.Size = new System.Drawing.Size(86, 18);
            this.nameLabel.TabIndex = 1;
            this.nameLabel.Text = "Template Name";
            // 
            // channelLabel
            // 
            this.channelLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.channelLabel.Location = new System.Drawing.Point(407, 35);
            this.channelLabel.Name = "channelLabel";
            this.channelLabel.Size = new System.Drawing.Size(74, 18);
            this.channelLabel.TabIndex = 2;
            this.channelLabel.Text = "Channel Type";
            // 
            // templateName
            // 
            this.templateName.AccessibleName = "Template Name";
            this.templateName.Dock = System.Windows.Forms.DockStyle.Fill;
            this.templateName.Location = new System.Drawing.Point(11, 59);
            this.templateName.MaxLength = 180;
            this.templateName.Name = "templateName";
            this.templateName.Size = new System.Drawing.Size(390, 20);
            this.templateName.TabIndex = 3;
            // 
            // templateChannel
            // 
            this.templateChannel.AccessibleName = "Channel Type";
            this.templateChannel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.templateChannel.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem1.Text = "Multichannel";
            radListDataItem1.Value = "multichannel";
            radListDataItem2.Text = "WhatsApp";
            radListDataItem2.Value = "whatsapp";
            radListDataItem3.Text = "SMS";
            radListDataItem3.Value = "sms";
            radListDataItem4.Text = "Email";
            radListDataItem4.Value = "email";
            this.templateChannel.Items.Add(radListDataItem1);
            this.templateChannel.Items.Add(radListDataItem2);
            this.templateChannel.Items.Add(radListDataItem3);
            this.templateChannel.Items.Add(radListDataItem4);
            this.templateChannel.Location = new System.Drawing.Point(407, 59);
            this.templateChannel.Name = "templateChannel";
            this.templateChannel.Size = new System.Drawing.Size(390, 20);
            this.templateChannel.TabIndex = 4;
            // 
            // subjectLabel
            // 
            this.editor.SetColumnSpan(this.subjectLabel, 2);
            this.subjectLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.subjectLabel.Location = new System.Drawing.Point(11, 85);
            this.subjectLabel.Name = "subjectLabel";
            this.subjectLabel.Size = new System.Drawing.Size(96, 18);
            this.subjectLabel.TabIndex = 5;
            this.subjectLabel.Text = "Subject / Heading";
            // 
            // subject
            // 
            this.subject.AccessibleName = "Subject / Heading";
            this.editor.SetColumnSpan(this.subject, 2);
            this.subject.Dock = System.Windows.Forms.DockStyle.Fill;
            this.subject.Location = new System.Drawing.Point(11, 109);
            this.subject.MaxLength = 255;
            this.subject.Name = "subject";
            this.subject.Size = new System.Drawing.Size(786, 20);
            this.subject.TabIndex = 6;
            // 
            // placeholderLabel
            // 
            this.editor.SetColumnSpan(this.placeholderLabel, 2);
            this.placeholderLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.placeholderLabel.Location = new System.Drawing.Point(11, 135);
            this.placeholderLabel.Name = "placeholderLabel";
            this.placeholderLabel.Size = new System.Drawing.Size(101, 18);
            this.placeholderLabel.TabIndex = 7;
            this.placeholderLabel.Text = "Placeholder Library";
            // 
            // placeholderSelector
            // 
            this.placeholderSelector.AccessibleName = "Placeholder Library";
            this.placeholderSelector.Dock = System.Windows.Forms.DockStyle.Fill;
            this.placeholderSelector.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.placeholderSelector.Location = new System.Drawing.Point(11, 159);
            this.placeholderSelector.Name = "placeholderSelector";
            this.placeholderSelector.Size = new System.Drawing.Size(390, 20);
            this.placeholderSelector.TabIndex = 8;
            // 
            // insertPlaceholder
            // 
            this.insertPlaceholder.AutoSize = true;
            this.insertPlaceholder.Location = new System.Drawing.Point(407, 159);
            this.insertPlaceholder.Name = "insertPlaceholder";
            this.insertPlaceholder.Size = new System.Drawing.Size(96, 18);
            this.insertPlaceholder.TabIndex = 9;
            this.insertPlaceholder.Text = "Insert Placeholder";
            // 
            // bodyLabel
            // 
            this.editor.SetColumnSpan(this.bodyLabel, 2);
            this.bodyLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bodyLabel.Location = new System.Drawing.Point(11, 185);
            this.bodyLabel.Name = "bodyLabel";
            this.bodyLabel.Size = new System.Drawing.Size(55, 18);
            this.bodyLabel.TabIndex = 10;
            this.bodyLabel.Text = "Body Text";
            // 
            // body
            // 
            this.body.AcceptsReturn = true;
            this.body.AccessibleName = "Body Text";
            this.editor.SetColumnSpan(this.body, 2);
            this.body.Dock = System.Windows.Forms.DockStyle.Fill;
            this.body.Location = new System.Drawing.Point(11, 209);
            this.body.Multiline = true;
            this.body.Name = "body";
            // 
            // 
            // 
            this.body.RootElement.StretchVertically = true;
            this.body.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.body.Size = new System.Drawing.Size(786, 98);
            this.body.TabIndex = 11;
            // 
            // placeholderNotesLabel
            // 
            this.editor.SetColumnSpan(this.placeholderNotesLabel, 2);
            this.placeholderNotesLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.placeholderNotesLabel.Location = new System.Drawing.Point(11, 313);
            this.placeholderNotesLabel.Name = "placeholderNotesLabel";
            this.placeholderNotesLabel.Size = new System.Drawing.Size(165, 18);
            this.placeholderNotesLabel.TabIndex = 12;
            this.placeholderNotesLabel.Text = "Extra Notes / Placeholder Notes";
            // 
            // placeholderNotes
            // 
            this.placeholderNotes.AcceptsReturn = true;
            this.placeholderNotes.AccessibleName = "Extra Notes / Placeholder Notes";
            this.editor.SetColumnSpan(this.placeholderNotes, 2);
            this.placeholderNotes.Dock = System.Windows.Forms.DockStyle.Fill;
            this.placeholderNotes.Location = new System.Drawing.Point(11, 337);
            this.placeholderNotes.Multiline = true;
            this.placeholderNotes.Name = "placeholderNotes";
            // 
            // 
            // 
            this.placeholderNotes.RootElement.StretchVertically = true;
            this.placeholderNotes.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.placeholderNotes.Size = new System.Drawing.Size(786, 64);
            this.placeholderNotes.TabIndex = 13;
            // 
            // notesLabel
            // 
            this.editor.SetColumnSpan(this.notesLabel, 2);
            this.notesLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.notesLabel.Location = new System.Drawing.Point(11, 407);
            this.notesLabel.Name = "notesLabel";
            this.notesLabel.Size = new System.Drawing.Size(77, 18);
            this.notesLabel.TabIndex = 14;
            this.notesLabel.Text = "Internal Notes";
            // 
            // notes
            // 
            this.notes.AcceptsReturn = true;
            this.notes.AccessibleName = "Internal Notes";
            this.editor.SetColumnSpan(this.notes, 2);
            this.notes.Dock = System.Windows.Forms.DockStyle.Fill;
            this.notes.Location = new System.Drawing.Point(11, 431);
            this.notes.MaxLength = 500;
            this.notes.Multiline = true;
            this.notes.Name = "notes";
            // 
            // 
            // 
            this.notes.RootElement.StretchVertically = true;
            this.notes.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.notes.Size = new System.Drawing.Size(786, 59);
            this.notes.TabIndex = 15;
            // 
            // templateActive
            // 
            this.templateActive.CheckState = System.Windows.Forms.CheckState.Checked;
            this.editor.SetColumnSpan(this.templateActive, 2);
            this.templateActive.Location = new System.Drawing.Point(11, 496);
            this.templateActive.Name = "templateActive";
            this.templateActive.Size = new System.Drawing.Size(282, 18);
            this.templateActive.TabIndex = 16;
            this.templateActive.Text = "Keep this template active for future messaging flows";
            this.templateActive.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // editActions
            // 
            this.editActions.AutoSize = true;
            this.editor.SetColumnSpan(this.editActions, 2);
            this.editActions.Controls.Add(this.saveTemplate);
            this.editActions.Controls.Add(this.resetTemplate);
            this.editActions.Controls.Add(this.deleteTemplate);
            this.editActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.editActions.Location = new System.Drawing.Point(11, 520);
            this.editActions.Name = "editActions";
            this.editActions.Size = new System.Drawing.Size(786, 30);
            this.editActions.TabIndex = 17;
            // 
            // saveTemplate
            // 
            this.saveTemplate.AutoSize = true;
            this.saveTemplate.Location = new System.Drawing.Point(3, 3);
            this.saveTemplate.Name = "saveTemplate";
            this.saveTemplate.Size = new System.Drawing.Size(110, 24);
            this.saveTemplate.TabIndex = 0;
            this.saveTemplate.Text = "Save Template";
            // 
            // resetTemplate
            // 
            this.resetTemplate.AutoSize = true;
            this.resetTemplate.Location = new System.Drawing.Point(119, 3);
            this.resetTemplate.Name = "resetTemplate";
            this.resetTemplate.Size = new System.Drawing.Size(62, 18);
            this.resetTemplate.TabIndex = 1;
            this.resetTemplate.Text = "Reset Form";
            // 
            // deleteTemplate
            // 
            this.deleteTemplate.AutoSize = true;
            this.deleteTemplate.Location = new System.Drawing.Point(187, 3);
            this.deleteTemplate.Name = "deleteTemplate";
            this.deleteTemplate.Size = new System.Drawing.Size(88, 18);
            this.deleteTemplate.TabIndex = 2;
            this.deleteTemplate.Text = "Delete Template";
            // 
            // status
            // 
            this.editor.SetColumnSpan(this.status, 2);
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(11, 556);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(2, 2);
            this.status.TabIndex = 18;
            // 
            // previewMeta
            // 
            this.editor.SetColumnSpan(this.previewMeta, 2);
            this.previewMeta.Dock = System.Windows.Forms.DockStyle.Fill;
            this.previewMeta.Location = new System.Drawing.Point(11, 564);
            this.previewMeta.Name = "previewMeta";
            this.previewMeta.Size = new System.Drawing.Size(2, 2);
            this.previewMeta.TabIndex = 19;
            // 
            // previewSubject
            // 
            this.editor.SetColumnSpan(this.previewSubject, 2);
            this.previewSubject.Dock = System.Windows.Forms.DockStyle.Fill;
            this.previewSubject.Location = new System.Drawing.Point(11, 572);
            this.previewSubject.Name = "previewSubject";
            this.previewSubject.Size = new System.Drawing.Size(131, 18);
            this.previewSubject.TabIndex = 20;
            this.previewSubject.Text = "Message subject preview";
            // 
            // previewBody
            // 
            this.previewBody.AccessibleName = "Message body preview";
            this.editor.SetColumnSpan(this.previewBody, 2);
            this.previewBody.Dock = System.Windows.Forms.DockStyle.Fill;
            this.previewBody.Location = new System.Drawing.Point(11, 596);
            this.previewBody.Multiline = true;
            this.previewBody.Name = "previewBody";
            this.previewBody.ReadOnly = true;
            // 
            // 
            // 
            this.previewBody.RootElement.StretchVertically = true;
            this.previewBody.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.previewBody.Size = new System.Drawing.Size(786, 62);
            this.previewBody.TabIndex = 21;
            // 
            // previewSummaryLabel
            // 
            this.editor.SetColumnSpan(this.previewSummaryLabel, 2);
            this.previewSummaryLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.previewSummaryLabel.Location = new System.Drawing.Point(11, 664);
            this.previewSummaryLabel.Name = "previewSummaryLabel";
            this.previewSummaryLabel.Size = new System.Drawing.Size(166, 18);
            this.previewSummaryLabel.TabIndex = 22;
            this.previewSummaryLabel.Text = "Rendered Placeholder Snapshot";
            // 
            // previewSummary
            // 
            this.previewSummary.AccessibleName = "Rendered placeholder snapshot";
            this.editor.SetColumnSpan(this.previewSummary, 2);
            this.previewSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.previewSummary.Location = new System.Drawing.Point(11, 688);
            this.previewSummary.Multiline = true;
            this.previewSummary.Name = "previewSummary";
            this.previewSummary.ReadOnly = true;
            // 
            // 
            // 
            this.previewSummary.RootElement.StretchVertically = true;
            this.previewSummary.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.previewSummary.Size = new System.Drawing.Size(786, 52);
            this.previewSummary.TabIndex = 23;
            // 
            // MessageTemplates
            // 
            this.ClientSize = new System.Drawing.Size(1200, 770);
            this.Controls.Add(this.shell);
            this.MinimumSize = new System.Drawing.Size(840, 440);
            this.Name = "MessageTemplates";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Message Templates";
            this.shell.ResumeLayout(false);
            this.shell.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.back)).EndInit();
            this.workspace.ResumeLayout(false);
            this.savedPanel.ResumeLayout(false);
            this.savedPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.savedTitle)).EndInit();
            this.listActions.ResumeLayout(false);
            this.listActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.newTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reload)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedTemplates.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedTemplates)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.listStatus)).EndInit();
            this.editorViewport.ResumeLayout(false);
            this.editorViewport.PerformLayout();
            this.editor.ResumeLayout(false);
            this.editor.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.editorTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.nameLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.channelLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateName)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateChannel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.subjectLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.subject)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderSelector)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.insertPlaceholder)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bodyLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.body)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderNotesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.placeholderNotes)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.notesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.notes)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.templateActive)).EndInit();
            this.editActions.ResumeLayout(false);
            this.editActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.saveTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.deleteTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewMeta)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSubject)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewBody)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSummaryLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.previewSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.Shown += this.FormShown;
            this.back.Click += this.BackClick;
            this.newTemplate.Click += this.NewTemplateClick;
            this.reload.Click += this.ReloadClick;
            this.savedTemplates.CurrentRowChanged += this.TemplateSelected;
            this.insertPlaceholder.Click += this.InsertPlaceholderClick;
            this.templateName.TextChanged += this.UpdatePreview;
            this.templateChannel.SelectedValueChanged += this.UpdatePreview;
            this.subject.TextChanged += this.UpdatePreview;
            this.body.TextChanged += this.UpdatePreview;
            this.templateActive.ToggleStateChanged += this.UpdatePreview;
            this.saveTemplate.Click += this.SaveClick;
            this.resetTemplate.Click += this.NewTemplateClick;
            this.deleteTemplate.Click += this.DeleteClick;
            this.ResumeLayout(false);

    }
}

