using Microsoft.VisualBasic;

namespace Institute_Management_Software;

partial class Administration
{
    private async void WipeCourseClick(object? sender, EventArgs e)
    {
        if (wipeCourse.SelectedItem?.Text is not { Length: > 0 } course)
        {
            feedback.Text = "Please select a course first.";
            return;
        }

        if (MessageBox.Show(this,
                $"Permanently delete all student data and associated records for every student in \"{course}\"? This action cannot be undone.",
                "Danger Zone", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;

        string confirmation = Interaction.InputBox($"Type the course name exactly to confirm: \"{course}\"", "Confirm course wipe");
        if (!string.Equals(confirmation, course, StringComparison.Ordinal))
        {
            feedback.Text = "Course name did not match. Operation aborted.";
            return;
        }

        await RunAsync(async () =>
        {
            int students = await AdministrationCourseWipe.DeleteAsync(course);
            if (IsDisposed) return;
            await RefreshDataAsync();
            if (IsDisposed) return;
            feedback.Text = students == 0 ? "No students found in this course." : $"Deleted records for {students} students.";
        });
    }
}
