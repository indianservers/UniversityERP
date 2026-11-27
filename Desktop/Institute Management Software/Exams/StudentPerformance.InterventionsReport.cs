using static Institute_Management_Software.StudentPerformanceInterventionData;

namespace Institute_Management_Software;

public sealed partial class StudentPerformanceInterventionView
{
    internal IReadOnlyList<WorkflowTask> ReportTasks => tasks;
}
