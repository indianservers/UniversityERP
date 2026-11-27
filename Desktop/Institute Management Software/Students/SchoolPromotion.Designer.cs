using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class SchoolPromotion
{
    private TableLayoutPanel workspace = null!;
    private FlowLayoutPanel filters = null!;
    private RadLabel heading = null!;
    private RadLabel feedback = null!;
    private RadLabel context = null!;
    private RadLabel sourceLabel = null!;
    private RadLabel targetLabel = null!;
    private RadLabel courseLabel = null!;
    private RadLabel sectionLabel = null!;
    private RadDropDownList sourceYear = null!;
    private RadDropDownList targetYear = null!;
    private RadDropDownList course = null!;
    private RadDropDownList section = null!;
    private RadButton loadRoster = null!;
    private RadPageView reviewTabs = null!;
    private RadPageViewPage rosterPage = null!;
    private RadPageViewPage historyPage = null!;
    private RadLabel rosterCaption = null!;
    private RadLabel historyCaption = null!;
    private RadGridView rosterGrid = null!;
    private RadDropDownList destinationCourse = null!;
    private RadDropDownList destinationSection = null!;
    private RadButton applyDecisions = null!;
    private RadGridView historyGrid = null!;
    private GridViewTextBoxColumn studentIdColumn = null!;
    private GridViewTextBoxColumn studentNameColumn = null!;
    private GridViewTextBoxColumn admissionColumn = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewComboBoxColumn gridViewComboBoxColumn1 = new Telerik.WinControls.UI.GridViewComboBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDateTimeColumn gridViewDateTimeColumn1 = new Telerik.WinControls.UI.GridViewDateTimeColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            this.workspace = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.filters = new System.Windows.Forms.FlowLayoutPanel();
            this.sourceLabel = new Telerik.WinControls.UI.RadLabel();
            this.sourceYear = new Telerik.WinControls.UI.RadDropDownList();
            this.targetLabel = new Telerik.WinControls.UI.RadLabel();
            this.targetYear = new Telerik.WinControls.UI.RadDropDownList();
            this.courseLabel = new Telerik.WinControls.UI.RadLabel();
            this.course = new Telerik.WinControls.UI.RadDropDownList();
            this.sectionLabel = new Telerik.WinControls.UI.RadLabel();
            this.section = new Telerik.WinControls.UI.RadDropDownList();
            this.loadRoster = new Telerik.WinControls.UI.RadButton();
            this.context = new Telerik.WinControls.UI.RadLabel();
            this.reviewTabs = new Telerik.WinControls.UI.RadPageView();
            this.rosterPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.rosterGrid = new Telerik.WinControls.UI.RadGridView();
            this.decisionControls = new System.Windows.Forms.FlowLayoutPanel();
            this.destinationLabel = new Telerik.WinControls.UI.RadLabel();
            this.destinationCourse = new Telerik.WinControls.UI.RadDropDownList();
            this.destinationSection = new Telerik.WinControls.UI.RadDropDownList();
            this.defaultPromote = new Telerik.WinControls.UI.RadButton();
            this.applyDecisions = new Telerik.WinControls.UI.RadButton();
            this.rosterCaption = new Telerik.WinControls.UI.RadLabel();
            this.historyPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.historyGrid = new Telerik.WinControls.UI.RadGridView();
            this.historyCaption = new Telerik.WinControls.UI.RadLabel();
            this.feedback = new Telerik.WinControls.UI.RadLabel();
            this.workspace.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.sourceLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sourceYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.targetLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.targetYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadRoster)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.context)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewTabs)).BeginInit();
            this.reviewTabs.SuspendLayout();
            this.rosterPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.rosterGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.rosterGrid.MasterTemplate)).BeginInit();
            this.decisionControls.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.destinationLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.destinationCourse)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.destinationSection)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPromote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDecisions)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.rosterCaption)).BeginInit();
            this.historyPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.historyGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.historyGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.historyCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // workspace
            // 
            this.workspace.ColumnCount = 1;
            this.workspace.Controls.Add(this.heading, 0, 0);
            this.workspace.Controls.Add(this.filters, 0, 1);
            this.workspace.Controls.Add(this.context, 0, 2);
            this.workspace.Controls.Add(this.reviewTabs, 0, 3);
            this.workspace.Controls.Add(this.feedback, 0, 4);
            this.workspace.Dock = System.Windows.Forms.DockStyle.Fill;
            this.workspace.Location = new System.Drawing.Point(0, 0);
            this.workspace.Name = "workspace";
            this.workspace.Padding = new System.Windows.Forms.Padding(12);
            this.workspace.RowCount = 5;
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 37F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 42F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.workspace.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.workspace.Size = new System.Drawing.Size(1100, 650);
            this.workspace.TabIndex = 0;
            // 
            // heading
            // 
            this.heading.Font = new System.Drawing.Font("Segoe UI", 14F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(15, 15);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(171, 29);
            this.heading.TabIndex = 0;
            this.heading.Text = "School Promotion";
            // 
            // filters
            // 
            this.filters.AutoScroll = true;
            this.filters.Controls.Add(this.sourceLabel);
            this.filters.Controls.Add(this.sourceYear);
            this.filters.Controls.Add(this.targetLabel);
            this.filters.Controls.Add(this.targetYear);
            this.filters.Controls.Add(this.courseLabel);
            this.filters.Controls.Add(this.course);
            this.filters.Controls.Add(this.sectionLabel);
            this.filters.Controls.Add(this.section);
            this.filters.Controls.Add(this.loadRoster);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(15, 52);
            this.filters.Name = "filters";
            this.filters.Size = new System.Drawing.Size(1070, 36);
            this.filters.TabIndex = 1;
            this.filters.WrapContents = false;
            // 
            // sourceLabel
            // 
            this.sourceLabel.AutoSize = false;
            this.sourceLabel.Location = new System.Drawing.Point(3, 3);
            this.sourceLabel.Name = "sourceLabel";
            this.sourceLabel.Size = new System.Drawing.Size(76, 18);
            this.sourceLabel.TabIndex = 0;
            this.sourceLabel.Text = "Source year";
            // 
            // sourceYear
            // 
            this.sourceYear.AccessibleName = "Source year";
            this.sourceYear.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.sourceYear.Location = new System.Drawing.Point(85, 3);
            this.sourceYear.Name = "sourceYear";
            this.sourceYear.Size = new System.Drawing.Size(115, 20);
            this.sourceYear.TabIndex = 1;
            // 
            // targetLabel
            // 
            this.targetLabel.AutoSize = false;
            this.targetLabel.Location = new System.Drawing.Point(206, 3);
            this.targetLabel.Name = "targetLabel";
            this.targetLabel.Size = new System.Drawing.Size(76, 18);
            this.targetLabel.TabIndex = 2;
            this.targetLabel.Text = "Target year";
            // 
            // targetYear
            // 
            this.targetYear.AccessibleName = "Target year";
            this.targetYear.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.targetYear.Location = new System.Drawing.Point(288, 3);
            this.targetYear.Name = "targetYear";
            this.targetYear.Size = new System.Drawing.Size(115, 20);
            this.targetYear.TabIndex = 3;
            // 
            // courseLabel
            // 
            this.courseLabel.AutoSize = false;
            this.courseLabel.Location = new System.Drawing.Point(409, 3);
            this.courseLabel.Name = "courseLabel";
            this.courseLabel.Size = new System.Drawing.Size(48, 18);
            this.courseLabel.TabIndex = 4;
            this.courseLabel.Text = "Class";
            // 
            // course
            // 
            this.course.AccessibleName = "Class";
            this.course.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.course.Location = new System.Drawing.Point(463, 3);
            this.course.Name = "course";
            this.course.Size = new System.Drawing.Size(115, 20);
            this.course.TabIndex = 5;
            // 
            // sectionLabel
            // 
            this.sectionLabel.AutoSize = false;
            this.sectionLabel.Location = new System.Drawing.Point(584, 3);
            this.sectionLabel.Name = "sectionLabel";
            this.sectionLabel.Size = new System.Drawing.Size(53, 18);
            this.sectionLabel.TabIndex = 6;
            this.sectionLabel.Text = "Section";
            // 
            // section
            // 
            this.section.AccessibleName = "Section";
            this.section.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.section.Location = new System.Drawing.Point(643, 3);
            this.section.Name = "section";
            this.section.Size = new System.Drawing.Size(85, 20);
            this.section.TabIndex = 7;
            // 
            // loadRoster
            // 
            this.loadRoster.AutoSize = true;
            this.loadRoster.Location = new System.Drawing.Point(734, 3);
            this.loadRoster.Name = "loadRoster";
            this.loadRoster.Size = new System.Drawing.Size(63, 18);
            this.loadRoster.TabIndex = 8;
            this.loadRoster.Text = "Load roster";
            // 
            // context
            // 
            this.context.Location = new System.Drawing.Point(15, 94);
            this.context.Name = "context";
            this.context.Size = new System.Drawing.Size(2, 2);
            this.context.TabIndex = 2;
            // 
            // reviewTabs
            // 
            this.reviewTabs.Controls.Add(this.rosterPage);
            this.reviewTabs.Controls.Add(this.historyPage);
            this.reviewTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reviewTabs.Enabled = false;
            this.reviewTabs.Location = new System.Drawing.Point(15, 122);
            this.reviewTabs.Name = "reviewTabs";
            this.reviewTabs.SelectedPage = this.rosterPage;
            this.reviewTabs.Size = new System.Drawing.Size(1070, 481);
            this.reviewTabs.TabIndex = 3;
            // 
            // rosterPage
            // 
            this.rosterPage.Controls.Add(this.rosterGrid);
            this.rosterPage.Controls.Add(this.decisionControls);
            this.rosterPage.Controls.Add(this.rosterCaption);
            this.rosterPage.ItemSize = new System.Drawing.SizeF(97F, 28F);
            this.rosterPage.Location = new System.Drawing.Point(10, 37);
            this.rosterPage.Name = "rosterPage";
            this.rosterPage.Size = new System.Drawing.Size(1049, 433);
            this.rosterPage.Text = "Review students";
            // 
            // rosterGrid
            // 
            this.rosterGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.rosterGrid.Location = new System.Drawing.Point(0, 36);
            // 
            // 
            // 
            this.rosterGrid.MasterTemplate.AllowAddNewRow = false;
            this.rosterGrid.MasterTemplate.AllowDeleteRow = false;
            this.rosterGrid.MasterTemplate.AutoGenerateColumns = false;
            this.rosterGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "student_id";
            gridViewTextBoxColumn1.HeaderText = "Student ID";
            gridViewTextBoxColumn1.Name = "student_id";
            gridViewTextBoxColumn1.ReadOnly = true;
            gridViewTextBoxColumn1.Width = 172;
            gridViewTextBoxColumn2.FieldName = "student_name";
            gridViewTextBoxColumn2.HeaderText = "Student";
            gridViewTextBoxColumn2.Name = "student_name";
            gridViewTextBoxColumn2.ReadOnly = true;
            gridViewTextBoxColumn2.Width = 172;
            gridViewTextBoxColumn3.FieldName = "admission_no";
            gridViewTextBoxColumn3.HeaderText = "Admission no.";
            gridViewTextBoxColumn3.Name = "admission_no";
            gridViewTextBoxColumn3.ReadOnly = true;
            gridViewTextBoxColumn3.Width = 172;
            gridViewComboBoxColumn1.FieldName = "decision";
            gridViewComboBoxColumn1.HeaderText = "Decision";
            gridViewComboBoxColumn1.Name = "decision";
            gridViewComboBoxColumn1.Width = 172;
            gridViewTextBoxColumn4.FieldName = "reason";
            gridViewTextBoxColumn4.HeaderText = "Reason";
            gridViewTextBoxColumn4.MaxLength = 255;
            gridViewTextBoxColumn4.Name = "reason";
            gridViewTextBoxColumn4.Width = 172;
            gridViewDateTimeColumn1.FieldName = "leaving_date";
            gridViewDateTimeColumn1.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            gridViewDateTimeColumn1.HeaderText = "Leaving date";
            gridViewDateTimeColumn1.Name = "leaving_date";
            gridViewDateTimeColumn1.Width = 173;
            this.rosterGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewComboBoxColumn1,
            gridViewTextBoxColumn4,
            gridViewDateTimeColumn1});
            this.rosterGrid.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.rosterGrid.Name = "rosterGrid";
            this.rosterGrid.ShowGroupPanel = false;
            this.rosterGrid.Size = new System.Drawing.Size(1049, 397);
            this.rosterGrid.TabIndex = 0;
            // 
            // decisionControls
            // 
            this.decisionControls.Controls.Add(this.destinationLabel);
            this.decisionControls.Controls.Add(this.destinationCourse);
            this.decisionControls.Controls.Add(this.destinationSection);
            this.decisionControls.Controls.Add(this.defaultPromote);
            this.decisionControls.Controls.Add(this.applyDecisions);
            this.decisionControls.Dock = System.Windows.Forms.DockStyle.Top;
            this.decisionControls.Location = new System.Drawing.Point(0, 2);
            this.decisionControls.Name = "decisionControls";
            this.decisionControls.Size = new System.Drawing.Size(1049, 34);
            this.decisionControls.TabIndex = 1;
            this.decisionControls.WrapContents = false;
            // 
            // destinationLabel
            // 
            this.destinationLabel.AutoSize = false;
            this.destinationLabel.Location = new System.Drawing.Point(3, 3);
            this.destinationLabel.Name = "destinationLabel";
            this.destinationLabel.Size = new System.Drawing.Size(150, 18);
            this.destinationLabel.TabIndex = 0;
            this.destinationLabel.Text = "Promotion destination";
            // 
            // destinationCourse
            // 
            this.destinationCourse.AccessibleName = "Destination class";
            this.destinationCourse.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.destinationCourse.Location = new System.Drawing.Point(159, 3);
            this.destinationCourse.Name = "destinationCourse";
            this.destinationCourse.Size = new System.Drawing.Size(130, 20);
            this.destinationCourse.TabIndex = 1;
            // 
            // destinationSection
            // 
            this.destinationSection.AccessibleName = "Destination section";
            this.destinationSection.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.destinationSection.Location = new System.Drawing.Point(295, 3);
            this.destinationSection.Name = "destinationSection";
            this.destinationSection.Size = new System.Drawing.Size(110, 20);
            this.destinationSection.TabIndex = 2;
            // 
            // defaultPromote
            // 
            this.defaultPromote.Location = new System.Drawing.Point(411, 3);
            this.defaultPromote.Name = "defaultPromote";
            this.defaultPromote.Size = new System.Drawing.Size(135, 24);
            this.defaultPromote.TabIndex = 3;
            this.defaultPromote.Text = "Promote undecided";
            // 
            // applyDecisions
            // 
            this.applyDecisions.Location = new System.Drawing.Point(552, 3);
            this.applyDecisions.Name = "applyDecisions";
            this.applyDecisions.Size = new System.Drawing.Size(120, 24);
            this.applyDecisions.TabIndex = 4;
            this.applyDecisions.Text = "Apply decisions";
            // 
            // rosterCaption
            // 
            this.rosterCaption.Dock = System.Windows.Forms.DockStyle.Top;
            this.rosterCaption.Location = new System.Drawing.Point(0, 0);
            this.rosterCaption.Name = "rosterCaption";
            this.rosterCaption.Size = new System.Drawing.Size(2, 2);
            this.rosterCaption.TabIndex = 2;
            // 
            // historyPage
            // 
            this.historyPage.Controls.Add(this.historyGrid);
            this.historyPage.Controls.Add(this.historyCaption);
            this.historyPage.ItemSize = new System.Drawing.SizeF(104F, 28F);
            this.historyPage.Location = new System.Drawing.Point(0, 0);
            this.historyPage.Name = "historyPage";
            this.historyPage.Size = new System.Drawing.Size(200, 100);
            this.historyPage.Text = "Applied decisions";
            // 
            // historyGrid
            // 
            this.historyGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.historyGrid.Location = new System.Drawing.Point(0, 18);
            // 
            // 
            // 
            this.historyGrid.MasterTemplate.AllowAddNewRow = false;
            this.historyGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.historyGrid.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.historyGrid.Name = "historyGrid";
            this.historyGrid.ReadOnly = true;
            this.historyGrid.ShowGroupPanel = false;
            this.historyGrid.Size = new System.Drawing.Size(200, 82);
            this.historyGrid.TabIndex = 0;
            // 
            // historyCaption
            // 
            this.historyCaption.Dock = System.Windows.Forms.DockStyle.Top;
            this.historyCaption.Location = new System.Drawing.Point(0, 0);
            this.historyCaption.Name = "historyCaption";
            this.historyCaption.Size = new System.Drawing.Size(200, 18);
            this.historyCaption.TabIndex = 1;
            // 
            // feedback
            // 
            this.feedback.Location = new System.Drawing.Point(15, 609);
            this.feedback.Name = "feedback";
            this.feedback.Size = new System.Drawing.Size(2, 2);
            this.feedback.TabIndex = 4;
            // 
            // SchoolPromotion
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(6F, 13F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1100, 650);
            this.Controls.Add(this.workspace);
            this.MinimumSize = new System.Drawing.Size(825, 480);
            this.Name = "SchoolPromotion";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "School Promotion";
            this.Shown += this.WorkspaceShown;
            this.sourceYear.SelectedIndexChanged += this.InvalidateReview;
            this.targetYear.SelectedIndexChanged += this.InvalidateReview;
            this.course.SelectedIndexChanged += this.CourseChanged;
            this.section.SelectedIndexChanged += this.InvalidateReview;
            this.loadRoster.Click += this.LoadRosterClick;
            this.destinationCourse.SelectedIndexChanged += this.DestinationCourseChanged;
            this.defaultPromote.Click += this.DefaultPromoteClick;
            this.rosterGrid.CellBeginEdit += this.RosterCellBeginEdit;
            this.applyDecisions.Click += this.ApplyDecisionsClick;
            this.workspace.ResumeLayout(false);
            this.workspace.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.sourceLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sourceYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.targetLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.targetYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadRoster)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.context)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewTabs)).EndInit();
            this.reviewTabs.ResumeLayout(false);
            this.rosterPage.ResumeLayout(false);
            this.rosterPage.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.rosterGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.rosterGrid)).EndInit();
            this.decisionControls.ResumeLayout(false);
            this.decisionControls.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.destinationLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.destinationCourse)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.destinationSection)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPromote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDecisions)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.rosterCaption)).EndInit();
            this.historyPage.ResumeLayout(false);
            this.historyPage.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.historyGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.historyGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.historyCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }

    private FlowLayoutPanel decisionControls;
    private RadLabel destinationLabel;
    private RadButton defaultPromote;
}

