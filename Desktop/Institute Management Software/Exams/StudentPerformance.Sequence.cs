using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private void RefreshSequence(string? focus = null)
    {
        focus ??= examSequence.SelectedItem?.Text;
        examSequence.BeginUpdate();
        try
        {
            examSequence.Items.Clear();
            foreach (string exam in selectedExams) examSequence.Items.Add(new RadListDataItem(exam));
            examSequence.SelectedItem = examSequence.Items.FirstOrDefault(item => item.Text == focus)
                ?? examSequence.Items.FirstOrDefault();
        }
        finally { examSequence.EndUpdate(); }
        SequenceSelectionChanged(this, EventArgs.Empty);
    }

    private void SequenceSelectionChanged(object? sender, EventArgs e)
    {
        int index = examSequence.SelectedIndex;
        moveExamEarlier.Enabled = index > 0;
        moveExamLater.Enabled = index >= 0 && index < selectedExams.Count - 1;
        removeExam.Enabled = index >= 0;
    }

    private void MoveEarlierClicked(object? sender, EventArgs e) => MoveExam(-1);
    private void MoveLaterClicked(object? sender, EventArgs e) => MoveExam(1);

    private void MoveExam(int offset)
    {
        int index = examSequence.SelectedIndex, destination = index + offset;
        if (busy || index < 0 || destination < 0 || destination >= selectedExams.Count) return;
        string exam = selectedExams[index];
        selectedExams.RemoveAt(index);
        selectedExams.Insert(destination, exam);
        RefreshSequence(exam);
        if (subjects.Length != 0) AnalyzeClicked(this, EventArgs.Empty);
    }

    private void RemoveExamClicked(object? sender, EventArgs e)
    {
        if (busy || examSequence.SelectedItem is not RadListDataItem item) return;
        bool hadAnalysis = subjects.Length != 0;
        selectedExams.Remove(item.Text);
        BindExams();
        RefreshSequence();
        if (hadAnalysis) AnalyzeClicked(this, EventArgs.Empty);
    }
}
