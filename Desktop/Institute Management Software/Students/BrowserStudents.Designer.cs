using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class BrowserStudents
{
    private RadTextBox classSearch = null!;
    private RadTextBox studentSearch = null!;
    private RadTreeView classTree = null!;
    private RadGridView studentGrid = null!;
    private PictureBox studentPhoto = null!;
    private RadLabel status = null!;
    private RadLabel rosterHeading = null!;
    private RadLabel year = null!;
    private RadButton openProfile = null!;
    private RadButton callStudent = null!;
    private RadButton refresh = null!;

    private void InitializeComponent()
    {
        SuspendLayout();
        BuildBrowserWorkspace();
        ClientSize = new Size(1370, 850);
        MinimumSize = new Size(1050, 600);
        Text = "Browser Students";
        Shown += LoadScopes;
        FormClosed += BrowserClosed;
        classSearch.TextChanged += RebuildTree;
        classTree.SelectedNodeChanged += ClassSelected;
        studentSearch.TextChanged += ShowStudents;
        studentGrid.CurrentRowChanged += StudentSelected;
        refresh.Click += RefreshClick;
        callStudent.Click += CallStudentClick;
        openProfile.Click += OpenProfileClick;
        ResumeLayout(false);
    }
}
