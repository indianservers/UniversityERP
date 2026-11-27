namespace Institute_Management_Software;

public sealed class ExaminationOffice : HostedExamWorkspace
{
    public ExaminationOffice() : base("Examination Office", "COE.html",
        "Open the controller’s exam workspace. Sign in with the role assigned to you by your institution.") { }
}
