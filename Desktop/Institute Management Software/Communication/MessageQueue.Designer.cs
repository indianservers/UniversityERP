using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MessageQueue
{
    private RadPageView statusTabs = null!;
    private RadDropDownList channel = null!, campaign = null!;
    private RadTextBox search = null!, detail = null!;
    private RadGridView grid = null!;
    private RadLabel counts = null!, feedback = null!, detailHeading = null!;
    private RadLabel waitingHealth = null!, oldestHealth = null!, channelHealth = null!;
    private RadButton refresh = null!;
    private RadButton selectVisible = null!, clearVisible = null!, saveMobile = null!;
    private RadButton deleteSelected = null!;
    private RadCheckBox allVisible = null!;
    private RadTextBox mobile = null!;
    private RadLabel selectionCount = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn1 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.mode = new Telerik.WinControls.UI.RadLabel();
            this.statusTabs = new Telerik.WinControls.UI.RadPageView();
            this.allPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.pendingPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.failedPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.sentPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.filters = new System.Windows.Forms.FlowLayoutPanel();
            this.channelLabel = new Telerik.WinControls.UI.RadLabel();
            this.channel = new Telerik.WinControls.UI.RadDropDownList();
            this.campaignLabel = new Telerik.WinControls.UI.RadLabel();
            this.campaign = new Telerik.WinControls.UI.RadDropDownList();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.refresh = new Telerik.WinControls.UI.RadButton();
            this.counts = new Telerik.WinControls.UI.RadLabel();
            this.queueHealth = new System.Windows.Forms.TableLayoutPanel();
            this.healthTitle = new Telerik.WinControls.UI.RadLabel();
            this.waitingHealth = new Telerik.WinControls.UI.RadLabel();
            this.oldestHealth = new Telerik.WinControls.UI.RadLabel();
            this.channelHealth = new Telerik.WinControls.UI.RadLabel();
            this.selectionPanel = new System.Windows.Forms.FlowLayoutPanel();
            this.allVisible = new Telerik.WinControls.UI.RadCheckBox();
            this.selectVisible = new Telerik.WinControls.UI.RadButton();
            this.clearVisible = new Telerik.WinControls.UI.RadButton();
            this.deleteSelected = new Telerik.WinControls.UI.RadButton();
            this.selectionCount = new Telerik.WinControls.UI.RadLabel();
            this.grid = new Telerik.WinControls.UI.RadGridView();
            this.detailHeading = new Telerik.WinControls.UI.RadLabel();
            this.correction = new System.Windows.Forms.FlowLayoutPanel();
            this.mobileLabel = new Telerik.WinControls.UI.RadLabel();
            this.mobile = new Telerik.WinControls.UI.RadTextBox();
            this.saveMobile = new Telerik.WinControls.UI.RadButton();
            this.detail = new Telerik.WinControls.UI.RadTextBox();
            this.feedback = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.mode)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusTabs)).BeginInit();
            this.statusTabs.SuspendLayout();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.channelLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.channel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.campaignLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.campaign)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.counts)).BeginInit();
            this.queueHealth.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.healthTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.waitingHealth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.oldestHealth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.channelHealth)).BeginInit();
            this.selectionPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.allVisible)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectVisible)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearVisible)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.deleteSelected)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectionCount)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.detailHeading)).BeginInit();
            this.correction.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.mobileLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.mobile)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveMobile)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.detail)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // layout
            // 
            this.layout.ColumnCount = 1;
            this.layout.Controls.Add(this.mode, 0, 0);
            this.layout.Controls.Add(this.statusTabs, 0, 1);
            this.layout.Controls.Add(this.filters, 0, 2);
            this.layout.Controls.Add(this.counts, 0, 3);
            this.layout.Controls.Add(this.queueHealth, 0, 4);
            this.layout.Controls.Add(this.selectionPanel, 0, 5);
            this.layout.Controls.Add(this.grid, 0, 6);
            this.layout.Controls.Add(this.detailHeading, 0, 7);
            this.layout.Controls.Add(this.correction, 0, 8);
            this.layout.Controls.Add(this.detail, 0, 9);
            this.layout.Controls.Add(this.feedback, 0, 10);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(10);
            this.layout.RowCount = 11;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 37F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 51F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 125F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.layout.Size = new System.Drawing.Size(1070, 650);
            this.layout.TabIndex = 0;
            // 
            // mode
            // 
            this.mode.Dock = System.Windows.Forms.DockStyle.Fill;
            this.mode.Location = new System.Drawing.Point(13, 13);
            this.mode.Name = "mode";
            this.mode.Size = new System.Drawing.Size(429, 18);
            this.mode.TabIndex = 0;
            this.mode.Text = "Review the queue and correct mobile numbers. Delivery actions are unavailable her" +
    "e.";
            // 
            // statusTabs
            // 
            this.statusTabs.Controls.Add(this.allPage);
            this.statusTabs.Controls.Add(this.pendingPage);
            this.statusTabs.Controls.Add(this.failedPage);
            this.statusTabs.Controls.Add(this.sentPage);
            this.statusTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.statusTabs.Location = new System.Drawing.Point(13, 38);
            this.statusTabs.Name = "statusTabs";
            this.statusTabs.SelectedPage = this.allPage;
            this.statusTabs.Size = new System.Drawing.Size(1044, 31);
            this.statusTabs.TabIndex = 1;
            // 
            // allPage
            // 
            this.allPage.ItemSize = new System.Drawing.SizeF(81F, 28F);
            this.allPage.Location = new System.Drawing.Point(10, 37);
            this.allPage.Name = "all";
            this.allPage.Size = new System.Drawing.Size(1023, 0);
            this.allPage.Text = "All Messages";
            // 
            // pendingPage
            // 
            this.pendingPage.ItemSize = new System.Drawing.SizeF(57F, 28F);
            this.pendingPage.Location = new System.Drawing.Point(0, 0);
            this.pendingPage.Name = "pending";
            this.pendingPage.Size = new System.Drawing.Size(200, 100);
            this.pendingPage.Text = "Pending";
            // 
            // failedPage
            // 
            this.failedPage.ItemSize = new System.Drawing.SizeF(46F, 28F);
            this.failedPage.Location = new System.Drawing.Point(0, 0);
            this.failedPage.Name = "failed";
            this.failedPage.Size = new System.Drawing.Size(200, 100);
            this.failedPage.Text = "Failed";
            // 
            // sentPage
            // 
            this.sentPage.ItemSize = new System.Drawing.SizeF(38F, 28F);
            this.sentPage.Location = new System.Drawing.Point(0, 0);
            this.sentPage.Name = "sent";
            this.sentPage.Size = new System.Drawing.Size(200, 100);
            this.sentPage.Text = "Sent";
            // 
            // filters
            // 
            this.filters.Controls.Add(this.channelLabel);
            this.filters.Controls.Add(this.channel);
            this.filters.Controls.Add(this.campaignLabel);
            this.filters.Controls.Add(this.campaign);
            this.filters.Controls.Add(this.search);
            this.filters.Controls.Add(this.refresh);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(13, 75);
            this.filters.Name = "filters";
            this.filters.Size = new System.Drawing.Size(1044, 30);
            this.filters.TabIndex = 2;
            this.filters.WrapContents = false;
            // 
            // channelLabel
            // 
            this.channelLabel.Location = new System.Drawing.Point(3, 3);
            this.channelLabel.Name = "channelLabel";
            this.channelLabel.Size = new System.Drawing.Size(100, 18);
            this.channelLabel.TabIndex = 0;
            this.channelLabel.Text = "Channel";
            // 
            // channel
            // 
            this.channel.AccessibleName = "Channel";
            this.channel.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.channel.Location = new System.Drawing.Point(109, 3);
            this.channel.Name = "channel";
            this.channel.Size = new System.Drawing.Size(120, 20);
            this.channel.TabIndex = 1;
            // 
            // campaignLabel
            // 
            this.campaignLabel.Location = new System.Drawing.Point(235, 3);
            this.campaignLabel.Name = "campaignLabel";
            this.campaignLabel.Size = new System.Drawing.Size(100, 18);
            this.campaignLabel.TabIndex = 2;
            this.campaignLabel.Text = "Campaign";
            // 
            // campaign
            // 
            this.campaign.AccessibleName = "Campaign";
            this.campaign.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.campaign.Location = new System.Drawing.Point(341, 3);
            this.campaign.Name = "campaign";
            this.campaign.Size = new System.Drawing.Size(155, 20);
            this.campaign.TabIndex = 3;
            // 
            // search
            // 
            this.search.AccessibleName = "Search queue";
            this.search.Location = new System.Drawing.Point(502, 3);
            this.search.Name = "search";
            this.search.NullText = "Student, mobile, parent, message";
            this.search.Size = new System.Drawing.Size(235, 20);
            this.search.TabIndex = 4;
            // 
            // refresh
            // 
            this.refresh.Location = new System.Drawing.Point(743, 3);
            this.refresh.Name = "refresh";
            this.refresh.Size = new System.Drawing.Size(112, 24);
            this.refresh.TabIndex = 5;
            this.refresh.Text = "Refresh Queue";
            // 
            // counts
            // 
            this.counts.Dock = System.Windows.Forms.DockStyle.Fill;
            this.counts.Location = new System.Drawing.Point(13, 111);
            this.counts.Name = "counts";
            this.counts.Size = new System.Drawing.Size(2, 2);
            this.counts.TabIndex = 3;
            // 
            // queueHealth
            // 
            this.queueHealth.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(231)))), ((int)(((byte)(242)))), ((int)(((byte)(247)))));
            this.queueHealth.ColumnCount = 2;
            this.queueHealth.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 51F));
            this.queueHealth.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 49F));
            this.queueHealth.Controls.Add(this.healthTitle, 0, 0);
            this.queueHealth.Controls.Add(this.waitingHealth, 1, 0);
            this.queueHealth.Controls.Add(this.oldestHealth, 0, 1);
            this.queueHealth.Controls.Add(this.channelHealth, 1, 1);
            this.queueHealth.Dock = System.Windows.Forms.DockStyle.Fill;
            this.queueHealth.Location = new System.Drawing.Point(13, 136);
            this.queueHealth.Name = "queueHealth";
            this.queueHealth.RowCount = 2;
            this.queueHealth.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.queueHealth.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.queueHealth.Size = new System.Drawing.Size(1044, 45);
            this.queueHealth.TabIndex = 4;
            // 
            // healthTitle
            // 
            this.healthTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.healthTitle.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold);
            this.healthTitle.Location = new System.Drawing.Point(3, 3);
            this.healthTitle.Name = "healthTitle";
            this.healthTitle.Padding = new System.Windows.Forms.Padding(3, 0, 0, 0);
            this.healthTitle.Size = new System.Drawing.Size(139, 19);
            this.healthTitle.TabIndex = 0;
            this.healthTitle.Text = "Waiting Queue Health";
            // 
            // waitingHealth
            // 
            this.waitingHealth.Dock = System.Windows.Forms.DockStyle.Fill;
            this.waitingHealth.Location = new System.Drawing.Point(535, 3);
            this.waitingHealth.Name = "waitingHealth";
            this.waitingHealth.Size = new System.Drawing.Size(319, 18);
            this.waitingHealth.TabIndex = 1;
            this.waitingHealth.Text = "Waiting: —       Queued: —       Draft: —       Missing mobile: —";
            // 
            // oldestHealth
            // 
            this.oldestHealth.Dock = System.Windows.Forms.DockStyle.Fill;
            this.oldestHealth.Location = new System.Drawing.Point(3, 25);
            this.oldestHealth.Name = "oldestHealth";
            this.oldestHealth.Padding = new System.Windows.Forms.Padding(3, 0, 0, 0);
            this.oldestHealth.Size = new System.Drawing.Size(103, 18);
            this.oldestHealth.TabIndex = 2;
            this.oldestHealth.Text = "Oldest pending: —";
            // 
            // channelHealth
            // 
            this.channelHealth.Dock = System.Windows.Forms.DockStyle.Fill;
            this.channelHealth.Location = new System.Drawing.Point(535, 25);
            this.channelHealth.Name = "channelHealth";
            this.channelHealth.Size = new System.Drawing.Size(121, 18);
            this.channelHealth.TabIndex = 3;
            this.channelHealth.Text = "Pending by channel: —";
            // 
            // selectionPanel
            // 
            this.selectionPanel.Controls.Add(this.allVisible);
            this.selectionPanel.Controls.Add(this.selectVisible);
            this.selectionPanel.Controls.Add(this.clearVisible);
            this.selectionPanel.Controls.Add(this.deleteSelected);
            this.selectionPanel.Controls.Add(this.selectionCount);
            this.selectionPanel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.selectionPanel.Location = new System.Drawing.Point(13, 187);
            this.selectionPanel.Name = "selectionPanel";
            this.selectionPanel.Size = new System.Drawing.Size(1044, 28);
            this.selectionPanel.TabIndex = 5;
            this.selectionPanel.WrapContents = false;
            // 
            // allVisible
            // 
            this.allVisible.Enabled = false;
            this.allVisible.Location = new System.Drawing.Point(3, 3);
            this.allVisible.Name = "allVisible";
            this.allVisible.Size = new System.Drawing.Size(100, 18);
            this.allVisible.TabIndex = 0;
            this.allVisible.Text = "All visible";
            // 
            // selectVisible
            // 
            this.selectVisible.Enabled = false;
            this.selectVisible.Location = new System.Drawing.Point(109, 3);
            this.selectVisible.Name = "selectVisible";
            this.selectVisible.Size = new System.Drawing.Size(110, 24);
            this.selectVisible.TabIndex = 1;
            this.selectVisible.Text = "Select Visible";
            // 
            // clearVisible
            // 
            this.clearVisible.Enabled = false;
            this.clearVisible.Location = new System.Drawing.Point(225, 3);
            this.clearVisible.Name = "clearVisible";
            this.clearVisible.Size = new System.Drawing.Size(115, 24);
            this.clearVisible.TabIndex = 2;
            this.clearVisible.Text = "Clear Selection";
            // 
            // deleteSelected
            // 
            this.deleteSelected.Enabled = false;
            this.deleteSelected.Location = new System.Drawing.Point(346, 3);
            this.deleteSelected.Name = "deleteSelected";
            this.deleteSelected.Size = new System.Drawing.Size(115, 24);
            this.deleteSelected.TabIndex = 3;
            this.deleteSelected.Text = "Delete Selected";
            // 
            // selectionCount
            // 
            this.selectionCount.Location = new System.Drawing.Point(467, 3);
            this.selectionCount.Name = "selectionCount";
            this.selectionCount.Size = new System.Drawing.Size(100, 18);
            this.selectionCount.TabIndex = 4;
            this.selectionCount.Text = "0 selected";
            // 
            // grid
            // 
            this.grid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.grid.Location = new System.Drawing.Point(13, 221);
            // 
            // 
            // 
            this.grid.MasterTemplate.AllowAddNewRow = false;
            this.grid.MasterTemplate.AllowDeleteRow = false;
            this.grid.MasterTemplate.AutoGenerateColumns = false;
            gridViewCheckBoxColumn1.EditMode = Telerik.WinControls.UI.EditMode.OnValueChange;
            gridViewCheckBoxColumn1.FieldName = "Selected";
            gridViewCheckBoxColumn1.HeaderText = "Select";
            gridViewCheckBoxColumn1.Name = "Selected";
            gridViewCheckBoxColumn1.Width = 60;
            gridViewTextBoxColumn1.FieldName = "display_status";
            gridViewTextBoxColumn1.HeaderText = "Status";
            gridViewTextBoxColumn1.Name = "display_status";
            gridViewTextBoxColumn1.ReadOnly = true;
            gridViewTextBoxColumn1.Width = 125;
            gridViewTextBoxColumn2.FieldName = "campaign_type";
            gridViewTextBoxColumn2.HeaderText = "Campaign";
            gridViewTextBoxColumn2.Name = "campaign_type";
            gridViewTextBoxColumn2.ReadOnly = true;
            gridViewTextBoxColumn2.Width = 130;
            gridViewTextBoxColumn3.FieldName = "display_student";
            gridViewTextBoxColumn3.HeaderText = "Student";
            gridViewTextBoxColumn3.Name = "stud_name";
            gridViewTextBoxColumn3.ReadOnly = true;
            gridViewTextBoxColumn3.Width = 125;
            gridViewTextBoxColumn4.FieldName = "recipient_name";
            gridViewTextBoxColumn4.HeaderText = "Recipient";
            gridViewTextBoxColumn4.Name = "recipient_name";
            gridViewTextBoxColumn4.ReadOnly = true;
            gridViewTextBoxColumn4.Width = 120;
            gridViewTextBoxColumn5.FieldName = "mobile_number";
            gridViewTextBoxColumn5.HeaderText = "Mobile";
            gridViewTextBoxColumn5.Name = "mobile_number";
            gridViewTextBoxColumn5.ReadOnly = true;
            gridViewTextBoxColumn5.Width = 110;
            gridViewTextBoxColumn6.FieldName = "channel";
            gridViewTextBoxColumn6.HeaderText = "Channel";
            gridViewTextBoxColumn6.Name = "channel";
            gridViewTextBoxColumn6.ReadOnly = true;
            gridViewTextBoxColumn6.Width = 85;
            gridViewTextBoxColumn7.FieldName = "subject";
            gridViewTextBoxColumn7.HeaderText = "Subject";
            gridViewTextBoxColumn7.Name = "subject";
            gridViewTextBoxColumn7.ReadOnly = true;
            gridViewTextBoxColumn7.Width = 140;
            gridViewTextBoxColumn8.FieldName = "created_at";
            gridViewTextBoxColumn8.HeaderText = "Created";
            gridViewTextBoxColumn8.Name = "created_at";
            gridViewTextBoxColumn8.ReadOnly = true;
            gridViewTextBoxColumn8.Width = 125;
            this.grid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewCheckBoxColumn1,
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7,
            gridViewTextBoxColumn8});
            this.grid.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.grid.Name = "grid";
            this.grid.ShowGroupPanel = false;
            this.grid.Size = new System.Drawing.Size(1044, 208);
            this.grid.TabIndex = 6;
            // 
            // detailHeading
            // 
            this.detailHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.detailHeading.Location = new System.Drawing.Point(13, 435);
            this.detailHeading.Name = "detailHeading";
            this.detailHeading.Size = new System.Drawing.Size(263, 18);
            this.detailHeading.TabIndex = 7;
            this.detailHeading.Text = "Select a row to see its message and delivery details.";
            // 
            // correction
            // 
            this.correction.Controls.Add(this.mobileLabel);
            this.correction.Controls.Add(this.mobile);
            this.correction.Controls.Add(this.saveMobile);
            this.correction.Dock = System.Windows.Forms.DockStyle.Fill;
            this.correction.Location = new System.Drawing.Point(13, 459);
            this.correction.Name = "correction";
            this.correction.Size = new System.Drawing.Size(1044, 28);
            this.correction.TabIndex = 8;
            this.correction.WrapContents = false;
            // 
            // mobileLabel
            // 
            this.mobileLabel.Location = new System.Drawing.Point(3, 3);
            this.mobileLabel.Name = "mobileLabel";
            this.mobileLabel.Size = new System.Drawing.Size(100, 18);
            this.mobileLabel.TabIndex = 0;
            this.mobileLabel.Text = "Mobile number";
            // 
            // mobile
            // 
            this.mobile.AccessibleName = "Mobile number for selected queue row";
            this.mobile.Enabled = false;
            this.mobile.Location = new System.Drawing.Point(109, 3);
            this.mobile.MaxLength = 30;
            this.mobile.Name = "mobile";
            this.mobile.Size = new System.Drawing.Size(180, 20);
            this.mobile.TabIndex = 1;
            // 
            // saveMobile
            // 
            this.saveMobile.Enabled = false;
            this.saveMobile.Location = new System.Drawing.Point(295, 3);
            this.saveMobile.Name = "saveMobile";
            this.saveMobile.Size = new System.Drawing.Size(105, 24);
            this.saveMobile.TabIndex = 2;
            this.saveMobile.Text = "Save Mobile";
            // 
            // detail
            // 
            this.detail.AccessibleName = "Message and delivery details";
            this.detail.Dock = System.Windows.Forms.DockStyle.Fill;
            this.detail.Location = new System.Drawing.Point(13, 493);
            this.detail.Multiline = true;
            this.detail.Name = "detail";
            this.detail.ReadOnly = true;
            // 
            // 
            // 
            this.detail.RootElement.StretchVertically = true;
            this.detail.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.detail.Size = new System.Drawing.Size(1044, 119);
            this.detail.TabIndex = 9;
            // 
            // feedback
            // 
            this.feedback.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feedback.Location = new System.Drawing.Point(13, 618);
            this.feedback.Name = "feedback";
            this.feedback.Size = new System.Drawing.Size(88, 18);
            this.feedback.TabIndex = 10;
            this.feedback.Text = "Loading queue...";
            // 
            // MessageQueue
            // 
            this.ClientSize = new System.Drawing.Size(1070, 650);
            this.Controls.Add(this.layout);
            this.MinimumSize = new System.Drawing.Size(830, 450);
            this.Name = "MessageQueue";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Message Queue";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.mode)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusTabs)).EndInit();
            this.statusTabs.ResumeLayout(false);
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.channelLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.channel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.campaignLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.campaign)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.counts)).EndInit();
            this.queueHealth.ResumeLayout(false);
            this.queueHealth.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.healthTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.waitingHealth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.oldestHealth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.channelHealth)).EndInit();
            this.selectionPanel.ResumeLayout(false);
            this.selectionPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.allVisible)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectVisible)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearVisible)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.deleteSelected)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectionCount)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.detailHeading)).EndInit();
            this.correction.ResumeLayout(false);
            this.correction.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.mobileLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.mobile)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveMobile)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.detail)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.statusTabs.SelectedPageChanged += FilterChanged;
            this.channel.SelectedValueChanged += FilterChanged;
            this.campaign.SelectedValueChanged += FilterChanged;
            this.search.TextChanged += FilterChanged;
            this.refresh.Click += LoadClick;
            this.allVisible.ToggleStateChanged += AllVisibleChanged;
            this.selectVisible.Click += SelectVisibleClick;
            this.clearVisible.Click += ClearVisibleClick;
            this.deleteSelected.Click += DeleteSelectedClick;
            this.grid.CurrentRowChanged += DetailChanged;
            this.grid.CellValueChanged += SelectionChanged;
            this.mobile.TextChanged += MobileChanged;
            this.saveMobile.Click += SaveMobileClick;
            this.Shown += LoadClick;
            this.ResumeLayout(false);

    }

    private FlowLayoutPanel selectionPanel;
    private TableLayoutPanel layout;
    private RadLabel mode;
    private RadPageViewPage allPage;
    private RadPageViewPage pendingPage;
    private RadPageViewPage failedPage;
    private RadPageViewPage sentPage;
    private FlowLayoutPanel filters;
    private RadLabel channelLabel;
    private RadLabel campaignLabel;
    private TableLayoutPanel queueHealth;
    private RadLabel healthTitle;
    private FlowLayoutPanel correction;
    private RadLabel mobileLabel;
}
