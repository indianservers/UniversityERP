using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SearchStudent
{
    private RadTextBox quick = null!;
    private RadButton search = null!;
    private RadButton reset = null!;
    private RadDropDownList academicYear = null!;
    private RadLabel total = null!;
    private RadLabel status = null!;
    private RadDropDownList savedSearches = null!;
    private RadTextBox presetName = null!;
    private RadButton saveSearch = null!;
    private RadMenuItem exportCsv = null!;
    private RadMenuItem exportExcel = null!;
    private RadMenuItem exportSelected = null!;
    private RadButton printResults = null!;
    private RadDropDownButton chooseColumns = null!;
    private RadDropDownList resultView = null!;
    private RadGridView results = null!;
    private RadTextBox admission = null!;
    private RadTextBox studentId = null!;
    private RadTextBox pen = null!;
    private RadTextBox apaar = null!;
    private RadTextBox studentAadhar = null!;
    private RadTextBox fatherAadhar = null!;
    private RadTextBox motherAadhar = null!;
    private RadTextBox name = null!;
    private RadTextBox surname = null!;
    private RadTextBox father = null!;
    private RadTextBox mother = null!;
    private RadTextBox phone = null!;
    private RadTextBox village = null!;
    private RadCheckedDropDownList course = null!;
    private RadCheckedDropDownList section = null!;
    private RadCheckedDropDownList gender = null!;
    private RadCheckedDropDownList category = null!;
    private RadCheckedDropDownList subcategory = null!;
    private RadCheckedDropDownList blood = null!;
    private RadCheckedDropDownList seat = null!;
    private RadCheckedDropDownList hostel = null!;

    private void InitializeComponent()
    {
        SuspendLayout();
        BuildSearchWorkspace();
        Text = "Search Student";
        ClientSize = new Size(1410, 685);
        MinimumSize = new Size(1030, 550);
        Shown += SearchStudentShown;
        ResumeLayout(false);
    }
}
