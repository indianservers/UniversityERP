using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FacultyExportDialog : RadForm
{
    private static readonly (string Key, string Header, bool Default)[] Fields =
    [
        ("Facultyid", "Faculty ID", true), ("FullName", "Name", true), ("department", "Department", true),
        ("Designation", "Designation", true), ("Teaching_Nonteaching", "Type", true),
        ("Employment_Type", "Employment", true), ("MobileNo", "Mobile", true), ("email", "Email", true),
        ("Qualification", "Qualification", false), ("PrimarySubject", "Primary Subject", false),
        ("SecondarySubject", "Secondary Subject", false), ("SalaryGrade", "Salary Grade", false),
        ("BankAccountNo", "Bank Account", false), ("BankName", "Bank Name", false), ("IFSCCode", "IFSC", false),
        ("AadhaarNo", "Aadhaar", false), ("PanNo", "PAN", false), ("UANNo", "UAN", false),
        ("PFNo", "PF No", false), ("ESINo", "ESI No", false), ("RegistryStatus", "Status", true),
        ("Completion", "Completion", true)
    ];

    public FacultyExportDialog()
    {
        InitializeComponent();
        foreach (var field in Fields) checklist.Items.Add(field.Header, field.Default);
    }

    internal FacultyExportDialog(int count, bool selected) : this() =>
        countLabel.Text = $"{(selected ? "Selected visible records" : "Visible records")}: {count:N0}";

    internal (string Key, string Header)[] SelectedColumns =>
        Fields.Where((field, index) => checklist.CheckedIndices.Count == 0 ? field.Default : checklist.GetItemChecked(index))
            .Select(field => (field.Key, field.Header)).ToArray();
}
