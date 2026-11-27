using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class AttendanceAbsenteesShare
{
    private TableLayoutPanel layout = null!;
    private FlowLayoutPanel choices = null!;
    private FlowLayoutPanel filters = null!;
    private RadButton previous = null!;
    private RadButton next = null!;
    private RadDateTimePicker date = null!;
    private RadDropDownList scope = null!;
    private RadDropDownList course = null!;
    private RadDropDownList section = null!;
    private RadCheckedDropDownList courses = null!;
    private RadButton refresh = null!;
    private RadDropDownList kind = null!;
    private RadCheckedDropDownList periods = null!;
    private RadTextBox search = null!;
    private RadDropDownList validation = null!;
    private RadCheckBox parents = null!;
    private RadCheckBox students = null!;
    private RadCheckBox fathers = null!;
    private RadCheckBox mothers = null!;
    private RadCheckBox guardians = null!;
    private RadButton today = null!;
    private RadButton yesterday = null!;
    private RadButton workingDay = null!;
    private RadLabel metrics = null!;
    private RadLabel feedback = null!;
    private RadPageView tabs = null!;
    private RadPageViewPage summaryPage = null!;
    private RadPageViewPage alertsPage = null!;
    private TextBox summary = null!;
    private RadGridView recipients = null!;

    private FlowLayoutPanel alertBar = null!;
    private RadButton selectAll = null!;
    private RadButton deselectAll = null!;
    private RadLabel selectionStatus = null!;
    private RadPageViewPage composePage = null!;
    private TableLayoutPanel composeLayout = null!;
    private FlowLayoutPanel composeBar = null!;
    private RadDropDownList previewContact = null!;
    private RadDropDownList placeholder = null!;
    private RadButton insertPlaceholder = null!;
    private RadButton resetTemplate = null!;
    private TextBox template = null!;
    private TextBox preview = null!;

    private RadPageViewPage historyPage = null!;
    private FlowLayoutPanel historyBar = null!;
    private RadTextBox historySearch = null!;
    private RadButton historyRefresh = null!;
    private RadLabel historyStatus = null!;
    private RadGridView historyGrid = null!;

    private FlowLayoutPanel summaryBar = null!;
    private RadCheckedDropDownList summaryFields = null!;
    private RadTextBox summaryRemarks = null!;
    private RadButton downloadSummary = null!;
    private RadButton printSummary = null!;

    private RadButton copySummary = null!;
    private FlowLayoutPanel shareBar = null!;
    private RadButton copyPreview = null!;
    private RadButton downloadPreview = null!;
    private RadButton printPreview = null!;
    private RadDropDownList draftChannel = null!;
    private RadButton saveDrafts = null!;

    private void InitializeComponent()
    {
        this.layout = new TableLayoutPanel();
        this.choices = new FlowLayoutPanel();
        this.filters = new FlowLayoutPanel();
        this.previous = new RadButton();
        this.next = new RadButton();
        this.date = new RadDateTimePicker();
        this.scope = new RadDropDownList();
        this.course = new RadDropDownList();
        this.section = new RadDropDownList();
        this.courses = new RadCheckedDropDownList();
        this.refresh = new RadButton();
        this.kind = new RadDropDownList();
        this.periods = new RadCheckedDropDownList();
        this.search = new RadTextBox();
        this.validation = new RadDropDownList();
        this.parents = new RadCheckBox();
        this.students = new RadCheckBox();
        this.fathers = new RadCheckBox();
        this.mothers = new RadCheckBox();
        this.guardians = new RadCheckBox();
        this.today = new RadButton();
        this.yesterday = new RadButton();
        this.workingDay = new RadButton();
        this.metrics = new RadLabel();
        this.feedback = new RadLabel();
        this.tabs = new RadPageView();
        this.summaryPage = new RadPageViewPage();
        this.alertsPage = new RadPageViewPage();
        this.summary = new TextBox();
        this.recipients = new RadGridView();
        this.alertBar = new FlowLayoutPanel();
        this.selectAll = new RadButton();
        this.deselectAll = new RadButton();
        this.selectionStatus = new RadLabel();
        this.composePage = new RadPageViewPage();
        this.composeLayout = new TableLayoutPanel();
        this.composeBar = new FlowLayoutPanel();
        this.previewContact = new RadDropDownList();
        this.placeholder = new RadDropDownList();
        this.insertPlaceholder = new RadButton();
        this.resetTemplate = new RadButton();
        this.template = new TextBox();
        this.preview = new TextBox();
        this.historyPage = new RadPageViewPage();
        this.historyBar = new FlowLayoutPanel();
        this.historySearch = new RadTextBox();
        this.historyRefresh = new RadButton();
        this.historyStatus = new RadLabel();
        this.historyGrid = new RadGridView();
        this.summaryBar = new FlowLayoutPanel();
        this.summaryFields = new RadCheckedDropDownList();
        this.summaryRemarks = new RadTextBox();
        this.downloadSummary = new RadButton();
        this.printSummary = new RadButton();
        this.copySummary = new RadButton();
        this.shareBar = new FlowLayoutPanel();
        this.copyPreview = new RadButton();
        this.downloadPreview = new RadButton();
        this.printPreview = new RadButton();
        this.draftChannel = new RadDropDownList();
        this.saveDrafts = new RadButton();
        GridViewTextBoxColumn historyCreated = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyRecipient = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyMobile = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyState = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyActor = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyMessage = new GridViewTextBoxColumn();
        GridViewTextBoxColumn historyError = new GridViewTextBoxColumn();
        GridViewCheckBoxColumn selectedColumn = new GridViewCheckBoxColumn();
        GridViewTextBoxColumn studentColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn admissionColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn classColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn absenceColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn periodColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn contactColumn = new GridViewTextBoxColumn();
        GridViewTextBoxColumn validationColumn = new GridViewTextBoxColumn();

        this.layout.Name = "layout";
        this.layout.Dock = DockStyle.Fill;
        this.layout.ColumnCount = 1;
        this.layout.RowCount = 5;
        this.layout.Padding = new Padding(12);

        this.choices.Name = "choices";
        this.choices.Dock = DockStyle.Fill;
        this.choices.WrapContents = true;

        this.filters.Name = "filters";
        this.filters.Dock = DockStyle.Fill;
        this.filters.WrapContents = true;

        this.previous.Name = "previous";
        this.previous.Text = "<";
        this.previous.AccessibleName = "Previous day";
        this.previous.Width = 32;

        this.next.Name = "next";
        this.next.Text = ">";
        this.next.AccessibleName = "Next day";
        this.next.Width = 32;

        this.date.Name = "date";
        this.date.AccessibleName = "Attendance date";
        this.date.Format = DateTimePickerFormat.Short;
        this.date.Width = 110;

        this.scope.Name = "scope";
        this.scope.AccessibleName = "Attendance scope";
        this.scope.Width = 130;
        this.scope.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.course.Name = "course";
        this.course.AccessibleName = "Class / Course";
        this.course.Width = 130;
        this.course.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.section.Name = "section";
        this.section.AccessibleName = "Section";
        this.section.Width = 115;
        this.section.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.courses.Name = "courses";
        this.courses.AccessibleName = "Multiple classes";
        this.courses.Width = 145;

        this.refresh.Name = "refresh";
        this.refresh.Text = "Refresh Attendance";
        this.refresh.Width = 140;

        this.kind.Name = "kind";
        this.kind.AccessibleName = "Absence filter";
        this.kind.Width = 130;
        this.kind.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.periods.Name = "periods";
        this.periods.AccessibleName = "Absent periods";
        this.periods.Width = 125;

        this.search.Name = "search";
        this.search.AccessibleName = "Search name or admission number";
        this.search.NullText = "Name or admission number";
        this.search.Width = 170;

        this.validation.Name = "validation";
        this.validation.AccessibleName = "Recipient validation";
        this.validation.Width = 150;
        this.validation.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.parents.Name = "parents";
        this.parents.Text = "Parents / Guardians";

        this.students.Name = "students";
        this.students.Text = "Student mobile";

        this.fathers.Name = "fathers";
        this.fathers.Text = "Father's mobile";
        this.fathers.Width = 110;

        this.mothers.Name = "mothers";
        this.mothers.Text = "Mother's mobile";
        this.mothers.Width = 110;

        this.guardians.Name = "guardians";
        this.guardians.Text = "Guardian's mobile";
        this.guardians.Width = 118;

        this.today.Name = "today";
        this.today.Text = "Today";
        this.today.Width = 64;

        this.yesterday.Name = "yesterday";
        this.yesterday.Text = "Yesterday";
        this.yesterday.Width = 76;

        this.workingDay.Name = "workingDay";
        this.workingDay.Text = "Last Working Day";
        this.workingDay.Width = 112;

        this.metrics.Name = "metrics";
        this.metrics.Dock = DockStyle.Fill;
        this.metrics.AutoSize = false;

        this.feedback.Name = "feedback";
        this.feedback.Text = "Loading saved attendance...";
        this.feedback.Dock = DockStyle.Fill;
        this.feedback.AutoSize = false;

        this.tabs.Name = "tabs";
        this.tabs.Dock = DockStyle.Fill;

        this.summaryPage.Name = "summaryPage";
        this.summaryPage.Text = "Class Attendance Summary";

        this.alertsPage.Name = "alertsPage";
        this.alertsPage.Text = "Absentee Alerts";

        this.summary.Name = "summary";
        this.summary.Dock = DockStyle.Fill;
        this.summary.Multiline = true;
        this.summary.ReadOnly = true;
        this.summary.WordWrap = true;
        this.summary.ScrollBars = ScrollBars.Vertical;

        this.recipients.Name = "recipients";
        this.recipients.Dock = DockStyle.Fill;
        this.recipients.ReadOnly = false;
        this.recipients.MasterTemplate.AllowAddNewRow = false;
        this.recipients.MasterTemplate.EnableGrouping = false;
        this.recipients.ShowGroupPanel = false;
        this.recipients.AutoSizeRows = true;
        this.recipients.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;

        this.alertBar.Name = "alertBar";
        this.alertBar.Dock = DockStyle.Top;
        this.alertBar.Height = 34;

        this.selectAll.Name = "selectAll";
        this.selectAll.Text = "Select All";
        this.selectAll.Width = 100;

        this.deselectAll.Name = "deselectAll";
        this.deselectAll.Text = "Deselect All";
        this.deselectAll.Width = 100;

        this.selectionStatus.Name = "selectionStatus";
        this.selectionStatus.Text = "0 selected";

        this.composePage.Name = "composePage";
        this.composePage.Text = "Message Composition & Preview";

        this.composeLayout.Name = "composeLayout";
        this.composeLayout.Dock = DockStyle.Fill;
        this.composeLayout.ColumnCount = 1;
        this.composeLayout.RowCount = 4;

        this.composeBar.Name = "composeBar";
        this.composeBar.Dock = DockStyle.Fill;

        this.previewContact.Name = "previewContact";
        this.previewContact.AccessibleName = "Preview recipient";
        this.previewContact.Width = 280;
        this.previewContact.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.placeholder.Name = "placeholder";
        this.placeholder.AccessibleName = "Message placeholder";
        this.placeholder.Width = 125;
        this.placeholder.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.insertPlaceholder.Name = "insertPlaceholder";
        this.insertPlaceholder.Text = "Insert Placeholder";
        this.insertPlaceholder.Width = 125;

        this.resetTemplate.Name = "resetTemplate";
        this.resetTemplate.Text = "Reset to Default";
        this.resetTemplate.Width = 125;

        this.template.Name = "template";
        this.template.AccessibleName = "Message template";
        this.template.Dock = DockStyle.Fill;
        this.template.Multiline = true;
        this.template.ScrollBars = ScrollBars.Vertical;

        this.preview.Name = "preview";
        this.preview.AccessibleName = "Rendered message";
        this.preview.Dock = DockStyle.Fill;
        this.preview.Multiline = true;
        this.preview.ReadOnly = true;
        this.preview.ScrollBars = ScrollBars.Vertical;

        this.copySummary.Name = "copySummary";
        this.copySummary.Text = "Copy";
        this.copySummary.Width = 60;
        this.copySummary.Enabled = false;

        this.shareBar.Name = "shareBar";
        this.shareBar.Dock = DockStyle.Fill;

        this.copyPreview.Name = "copyPreview";
        this.copyPreview.Text = "Copy";
        this.copyPreview.Width = 60;
        this.copyPreview.Enabled = false;

        this.downloadPreview.Name = "downloadPreview";
        this.downloadPreview.Text = "Download Message";
        this.downloadPreview.Width = 140;
        this.downloadPreview.Enabled = false;

        this.printPreview.Name = "printPreview";
        this.printPreview.Text = "Print";
        this.printPreview.Width = 65;
        this.printPreview.Enabled = false;

        this.draftChannel.Name = "draftChannel";
        this.draftChannel.Width = 115;
        this.draftChannel.AccessibleName = "Draft channel";
        this.draftChannel.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;

        this.saveDrafts.Name = "saveDrafts";
        this.saveDrafts.Text = "Review Drafts";
        this.saveDrafts.Width = 125;
        this.saveDrafts.Enabled = false;

        this.summaryBar.Name = "summaryBar";
        this.summaryBar.Dock = DockStyle.Top;
        this.summaryBar.Height = 35;

        this.summaryFields.Name = "summaryFields";
        this.summaryFields.Width = 200;
        this.summaryFields.AccessibleName = "Summary fields";

        this.summaryRemarks.Name = "summaryRemarks";
        this.summaryRemarks.Width = 220;
        this.summaryRemarks.NullText = "Custom remarks";
        this.summaryRemarks.AccessibleName = "Custom remarks";

        this.downloadSummary.Name = "downloadSummary";
        this.downloadSummary.Text = "Download Summary";
        this.downloadSummary.Width = 135;
        this.downloadSummary.Enabled = false;

        this.printSummary.Name = "printSummary";
        this.printSummary.Text = "Print";
        this.printSummary.Width = 65;
        this.printSummary.Enabled = false;

        this.historyPage.Name = "historyPage";
        this.historyPage.Text = "Message History";

        this.historyBar.Name = "historyBar";
        this.historyBar.Dock = DockStyle.Top;
        this.historyBar.Height = 36;

        this.historySearch.Name = "historySearch";
        this.historySearch.NullText = "Search recipient, status or message";
        this.historySearch.AccessibleName = "Search message history";
        this.historySearch.Width = 230;

        this.historyRefresh.Name = "historyRefresh";
        this.historyRefresh.Text = "Recheck Status";
        this.historyRefresh.Width = 110;

        this.historyStatus.Name = "historyStatus";
        this.historyStatus.Text = "Loading history...";

        this.historyGrid.Name = "historyGrid";
        this.historyGrid.Dock = DockStyle.Fill;
        this.historyGrid.ReadOnly = true;
        this.historyGrid.MasterTemplate.AllowAddNewRow = false;
        this.historyGrid.MasterTemplate.EnableGrouping = false;
        this.historyGrid.ShowGroupPanel = false;
        this.historyGrid.AutoSizeRows = true;
        this.historyGrid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;

        historyCreated.Name = "historyCreated";
        historyCreated.HeaderText = "Created";
        historyCreated.Width = 95;
        this.historyGrid.MasterTemplate.Columns.Add(historyCreated);
        historyRecipient.Name = "historyRecipient";
        historyRecipient.HeaderText = "Recipient";
        historyRecipient.Width = 110;
        this.historyGrid.MasterTemplate.Columns.Add(historyRecipient);
        historyMobile.Name = "historyMobile";
        historyMobile.HeaderText = "Mobile";
        historyMobile.Width = 95;
        this.historyGrid.MasterTemplate.Columns.Add(historyMobile);
        historyState.Name = "historyState";
        historyState.HeaderText = "Status";
        historyState.Width = 95;
        this.historyGrid.MasterTemplate.Columns.Add(historyState);
        historyActor.Name = "historyActor";
        historyActor.HeaderText = "Created By";
        historyActor.Width = 80;
        this.historyGrid.MasterTemplate.Columns.Add(historyActor);
        historyMessage.Name = "historyMessage";
        historyMessage.HeaderText = "Message";
        historyMessage.Width = 220;
        historyMessage.WrapText = true;
        this.historyGrid.MasterTemplate.Columns.Add(historyMessage);
        historyError.Name = "historyError";
        historyError.HeaderText = "Error";
        historyError.Width = 160;
        historyError.WrapText = true;
        this.historyGrid.MasterTemplate.Columns.Add(historyError);

        selectedColumn.Name = "selectedColumn";
        selectedColumn.HeaderText = "Select";
        selectedColumn.Width = 62;
        selectedColumn.EditMode = EditMode.OnValueChange;
        this.recipients.MasterTemplate.Columns.Add(selectedColumn);
        studentColumn.ReadOnly = true;
        studentColumn.Name = "studentColumn";
        studentColumn.HeaderText = "Student";
        studentColumn.Width = 120;
        this.recipients.MasterTemplate.Columns.Add(studentColumn);
        admissionColumn.ReadOnly = true;
        admissionColumn.Name = "admissionColumn";
        admissionColumn.HeaderText = "Admission No.";
        admissionColumn.Width = 90;
        this.recipients.MasterTemplate.Columns.Add(admissionColumn);
        classColumn.ReadOnly = true;
        classColumn.Name = "classColumn";
        classColumn.HeaderText = "Class / Section";
        classColumn.Width = 120;
        this.recipients.MasterTemplate.Columns.Add(classColumn);
        absenceColumn.ReadOnly = true;
        absenceColumn.Name = "absenceColumn";
        absenceColumn.HeaderText = "Absence";
        absenceColumn.Width = 80;
        this.recipients.MasterTemplate.Columns.Add(absenceColumn);
        periodColumn.ReadOnly = true;
        periodColumn.Name = "periodColumn";
        periodColumn.HeaderText = "Absent Periods";
        periodColumn.Width = 110;
        this.recipients.MasterTemplate.Columns.Add(periodColumn);
        contactColumn.ReadOnly = true;
        contactColumn.Name = "contactColumn";
        contactColumn.HeaderText = "Recipients";
        contactColumn.Width = 195;
        contactColumn.WrapText = true;
        this.recipients.MasterTemplate.Columns.Add(contactColumn);
        validationColumn.ReadOnly = true;
        validationColumn.Name = "validationColumn";
        validationColumn.HeaderText = "Validation";
        validationColumn.Width = 145;
        this.recipients.MasterTemplate.Columns.Add(validationColumn);

        this.choices.Controls.Add(this.previous);
        this.choices.Controls.Add(this.date);
        this.choices.Controls.Add(this.next);
        this.choices.Controls.Add(this.scope);
        this.choices.Controls.Add(this.course);
        this.choices.Controls.Add(this.section);
        this.choices.Controls.Add(this.courses);
        this.choices.Controls.Add(this.refresh);
        this.choices.Controls.Add(this.today);
        this.choices.Controls.Add(this.yesterday);
        this.choices.Controls.Add(this.workingDay);
        this.filters.Controls.Add(this.kind);
        this.filters.Controls.Add(this.periods);
        this.filters.Controls.Add(this.search);
        this.filters.Controls.Add(this.validation);
        this.filters.Controls.Add(this.parents);
        this.filters.Controls.Add(this.students);
        this.filters.Controls.Add(this.fathers);
        this.filters.Controls.Add(this.mothers);
        this.filters.Controls.Add(this.guardians);
        this.summaryPage.Controls.Add(this.summary);
        this.summaryPage.Controls.Add(this.summaryBar);
        this.summaryBar.Controls.Add(this.summaryFields);
        this.summaryBar.Controls.Add(this.summaryRemarks);
        this.summaryBar.Controls.Add(this.copySummary);
        this.summaryBar.Controls.Add(this.downloadSummary);
        this.summaryBar.Controls.Add(this.printSummary);
        this.alertsPage.Controls.Add(this.recipients);
        this.tabs.Controls.Add(this.summaryPage);
        this.alertsPage.Controls.Add(this.alertBar);
        this.alertBar.Controls.Add(this.selectAll);
        this.alertBar.Controls.Add(this.deselectAll);
        this.alertBar.Controls.Add(this.selectionStatus);
        this.composeBar.Controls.Add(this.previewContact);
        this.composeBar.Controls.Add(this.placeholder);
        this.composeBar.Controls.Add(this.insertPlaceholder);
        this.composeBar.Controls.Add(this.resetTemplate);
        this.composeLayout.Controls.Add(this.composeBar, 0, 0);
        this.composeLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38F));
        this.composeLayout.Controls.Add(this.template, 0, 1);
        this.composeLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 50F));
        this.composeLayout.Controls.Add(this.preview, 0, 2);
        this.composeLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 50F));
        this.composeLayout.Controls.Add(this.shareBar, 0, 3);
        this.composeLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35F));
        this.shareBar.Controls.Add(this.copyPreview);
        this.shareBar.Controls.Add(this.downloadPreview);
        this.shareBar.Controls.Add(this.printPreview);
        this.shareBar.Controls.Add(this.draftChannel);
        this.shareBar.Controls.Add(this.saveDrafts);
        this.composePage.Controls.Add(this.composeLayout);
        this.tabs.Controls.Add(this.alertsPage);
        this.tabs.Controls.Add(this.composePage);
        this.historyPage.Controls.Add(this.historyGrid);
        this.historyPage.Controls.Add(this.historyBar);
        this.historyBar.Controls.Add(this.historySearch);
        this.historyBar.Controls.Add(this.historyRefresh);
        this.historyBar.Controls.Add(this.historyStatus);
        this.tabs.Controls.Add(this.historyPage);
        this.layout.Controls.Add(this.choices, 0, 0);
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 62F));
        this.layout.Controls.Add(this.filters, 0, 1);
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 62F));
        this.layout.Controls.Add(this.metrics, 0, 2);
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        this.layout.Controls.Add(this.tabs, 0, 3);
        this.layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        this.layout.Controls.Add(this.feedback, 0, 4);
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 25F));
        this.tabs.SelectedPage = this.summaryPage;
        this.Controls.Add(this.layout);
        this.ClientSize = new Size(1030, 690);
        this.MinimumSize = new Size(760, 480);
        this.Text = "Attendance Info Sharing";
        this.Shown += FormShown;
        this.refresh.Click += RefreshClick;
        this.previous.Click += DateStep;
        this.next.Click += DateStep;
        this.today.Click += DatePresetClick;
        this.yesterday.Click += DatePresetClick;
        this.workingDay.Click += DatePresetClick;
        this.date.ValueChanged += ScopeChanged;
        this.scope.SelectedIndexChanged += ScopeChanged;
        this.course.SelectedIndexChanged += ScopeChanged;
        this.section.SelectedIndexChanged += ScopeChanged;
        this.courses.ItemCheckedChanged += ScopeChanged;
        this.kind.SelectedIndexChanged += FiltersChanged;
        this.periods.ItemCheckedChanged += FiltersChanged;
        this.search.TextChanged += FiltersChanged;
        this.validation.SelectedIndexChanged += FiltersChanged;
        this.parents.ToggleStateChanged += FiltersChanged;
        this.fathers.ToggleStateChanged += FiltersChanged;
        this.mothers.ToggleStateChanged += FiltersChanged;
        this.guardians.ToggleStateChanged += FiltersChanged;
        this.students.ToggleStateChanged += FiltersChanged;
        this.recipients.CellBeginEdit += BeginRecipientEdit;
        this.recipients.CellValueChanged += RecipientSelectionChanged;
        this.recipients.CurrentRowChanged += PreviewStudentChanged;
        this.selectAll.Click += SelectVisible;
        this.deselectAll.Click += SelectVisible;
        this.previewContact.SelectedIndexChanged += UpdatePreview;
        this.template.TextChanged += UpdatePreview;
        this.insertPlaceholder.Click += InsertPlaceholder;
        this.resetTemplate.Click += ResetTemplate;
        this.historyRefresh.Click += HistoryRefreshClick;
        this.historySearch.TextChanged += RenderHistory;
        this.summaryFields.ItemCheckedChanged += RenderSummary;
        this.summaryRemarks.TextChanged += RenderSummary;
        this.downloadSummary.Click += DownloadOutput;
        this.printSummary.Click += PrintOutput;
        this.downloadPreview.Click += DownloadOutput;
        this.printPreview.Click += PrintOutput;
        this.copySummary.Click += CopyOutput;
        this.copyPreview.Click += CopyOutput;
        this.saveDrafts.Click += SaveDraftsClick;
    }
}
