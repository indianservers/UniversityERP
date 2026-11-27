using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CollegeAssessmentRulesDialog
{
    private RadPageView pages = null!;
    private RadPageViewPage componentsPage = null!;
    private RadPageViewPage gradesPage = null!;
    private RadGridView components = null!;
    private RadGridView grades = null!;
    private RadTextBox overall = null!;
    private RadTextBox maxAll = null!;
    private RadTextBox passAll = null!;
    private FlowLayoutPanel componentTools = null!;
    private FlowLayoutPanel gradeTools = null!;
    private RadButton addComponent = null!;
    private RadButton removeComponent = null!;
    private RadButton addGrade = null!;
    private RadButton removeGrade = null!;
    private RadButton applyMarks = null!;
    private RadButton save = null!;
    private RadButton cancel = null!;
    private RadLabel weight = null!;
    private RadLabel feedback = null!;

    private void InitializeComponent()
    {
        pages = new RadPageView();
        componentsPage = new RadPageViewPage();
        gradesPage = new RadPageViewPage();
        components = new RadGridView();
        grades = new RadGridView();
        overall = new RadTextBox();
        maxAll = new RadTextBox();
        passAll = new RadTextBox();
        componentTools = new FlowLayoutPanel();
        gradeTools = new FlowLayoutPanel();
        addComponent = new RadButton();
        removeComponent = new RadButton();
        addGrade = new RadButton();
        removeGrade = new RadButton();
        applyMarks = new RadButton();
        save = new RadButton();
        cancel = new RadButton();
        weight = new RadLabel();
        feedback = new RadLabel();
        var bottom = new FlowLayoutPanel();
        var kindColumn = new GridViewComboBoxColumn();
        SuspendLayout();

        pages.Dock = DockStyle.Fill;
        componentsPage.Text = "Papers & components";
        gradesPage.Text = "Grade bands";
        pages.Pages.Add(componentsPage);
        pages.Pages.Add(gradesPage);
        componentTools.Dock = DockStyle.Top;
        componentTools.Height = 64;
        addComponent.Text = "Add component";
        addComponent.Width = 112;
        addComponent.Click += AddComponentClicked;
        removeComponent.Text = "Remove selected";
        removeComponent.Width = 118;
        removeComponent.Click += RemoveComponentClicked;
        maxAll.NullText = "Max for all";
        maxAll.AccessibleName = "Maximum marks for all";
        maxAll.Width = 100;
        passAll.NullText = "Pass for all";
        passAll.AccessibleName = "Pass marks for all";
        passAll.Width = 100;
        applyMarks.Text = "Apply marks to rows";
        applyMarks.Width = 144;
        applyMarks.Click += ApplyMarksClicked;
        weight.Text = "Total weight 0% / 100%";
        componentTools.Controls.AddRange([addComponent, removeComponent, maxAll, passAll, applyMarks, weight]);
        components.Dock = DockStyle.Fill;
        components.AllowAddNewRow = false;
        components.AllowDeleteRow = false;
        components.AllowDragToGroup = false;
        components.AllowColumnReorder = false;
        components.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        components.ShowGroupPanel = false;
        kindColumn.Name = "kind";
        kindColumn.HeaderText = "Assessment type";
        kindColumn.DataSource = CollegeAssessmentData.Kinds;
        kindColumn.DropDownStyle = RadDropDownStyle.DropDownList;
        components.Columns.AddRange([
            new GridViewTextBoxColumn { Name = "code", HeaderText = "Component code" },
            new GridViewTextBoxColumn { Name = "label", HeaderText = "Component name" },
            kindColumn,
            new GridViewTextBoxColumn { Name = "maximum", HeaderText = "Maximum marks" },
            new GridViewTextBoxColumn { Name = "minimum", HeaderText = "Pass marks" },
            new GridViewTextBoxColumn { Name = "weight", HeaderText = "Weight (%)" }
        ]);
        components.CellValueChanged += ComponentChanged;
        componentsPage.Controls.Add(components);
        componentsPage.Controls.Add(componentTools);

        gradeTools.Dock = DockStyle.Top;
        gradeTools.Height = 60;
        addGrade.Text = "Add grade band";
        addGrade.Width = 110;
        addGrade.Click += AddGradeClicked;
        removeGrade.Text = "Remove selected";
        removeGrade.Width = 118;
        removeGrade.Click += RemoveGradeClicked;
        overall.AccessibleName = "Overall pass percentage";
        overall.Width = 85;
        gradeTools.Controls.AddRange([addGrade, removeGrade, new RadLabel { Text = "Overall pass %" }, overall]);
        gradeTools.Controls.Add(new RadLabel { Text = "Each band ends before the next band begins. The highest band includes 100%." });
        grades.Dock = DockStyle.Fill;
        grades.AllowAddNewRow = false;
        grades.AllowDeleteRow = false;
        grades.AllowDragToGroup = false;
        grades.AllowColumnReorder = false;
        grades.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        grades.ShowGroupPanel = false;
        grades.Columns.AddRange([
            new GridViewTextBoxColumn { Name = "grade", HeaderText = "Grade" },
            new GridViewTextBoxColumn { Name = "minimum", HeaderText = "Minimum (%)" },
            new GridViewTextBoxColumn { Name = "upper", HeaderText = "Upper bound", ReadOnly = true },
            new GridViewTextBoxColumn { Name = "points", HeaderText = "Grade points" }
        ]);
        grades.CellValueChanged += GradeChanged;
        gradesPage.Controls.Add(grades);
        gradesPage.Controls.Add(gradeTools);

        bottom.Dock = DockStyle.Bottom;
        bottom.Height = 66;
        save.Text = "Save configuration";
        save.Width = 132;
        save.Click += SaveClicked;
        cancel.Text = "Close";
        cancel.DialogResult = DialogResult.Cancel;
        var export = new RadButton { Text = "Export internal marks JSON", Width = 177 };
        export.Click += ExportInternalMarksClicked;
        bottom.Controls.AddRange([save, cancel, export, feedback]);
        Controls.Add(pages);
        Controls.Add(bottom);
        CancelButton = cancel;
        Text = "Assessment configuration";
        ClientSize = new Size(840, 515);
        MinimumSize = new Size(670, 390);
        StartPosition = FormStartPosition.CenterParent;
        FormClosing += EditorClosing;
        ResumeLayout(false);
    }
}
