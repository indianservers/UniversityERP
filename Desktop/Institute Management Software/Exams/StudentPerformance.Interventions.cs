using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private Task LoadInterventionsAsync(string studentName, Assessment[] assessments)
    {
        var scope = new StudentPerformanceInterventionData.Scope(
            Convert.ToString(student.SelectedValue) ?? "", Selected(year), Selected(course), Selected(section));
        var examResults = assessments.Select(assessment => new StudentPerformanceInterventionView.Exam(
            assessment.Exam, assessment.Score, assessment.Incomplete,
            assessment.Papers.GroupBy(paper => paper.Paper.Name, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.First().Percentage, StringComparer.Ordinal))).ToArray();
        return interventionView.LoadPlanAsync(scope, studentName, examResults, examOrder);
    }
}
