using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

internal sealed partial class LessonsPlanEditor : RadForm
{
    private LessonsPlanData.Reference? references;
    private DataRow? existing;
    private bool filling;
    internal LessonsPlanData.Plan? Draft { get; private set; }

    public LessonsPlanEditor() => InitializeComponent();

    internal void LoadPlan(LessonsPlanData.Reference data, DataRow? row)
    {
        references = data;
        existing = row;
        string Value(string field) => row == null ? "" : LessonsPlanData.Text(row, field);
        filling = true;
        try
        {
            faculty.Items.Add(new RadListDataItem("Select Faculty", ""));
            foreach (var person in data.Faculty)
                faculty.Items.Add(new RadListDataItem(person.Designation.Length > 0 ? $"{person.Name} · {person.Designation}" : person.Name, person.Id));
            faculty.SelectedItem = faculty.Items.FirstOrDefault(item => Equals(item.Value, Value("FacultyID"))) ?? faculty.Items[0];
            SetOptions(course, data.Courses.Append(Value("Course")), "Select Class", Value("Course"));
            SetOptions(statusChoice, LessonsPlanData.PlanStatuses, null, row == null ? "planned" : Value("PlanStatus"));
            SetOptions(method, LessonsPlanData.Methods.Append(Value("TeachingMethod")), "Select Teaching Method", Value("TeachingMethod"));
            SetOptions(mode, LessonsPlanData.Modes.Append(Value("DeliveryMode")), "Select Delivery Mode", row == null ? "Offline" : Value("DeliveryMode"));
            lessonDate.NullableValue = row == null ? DateTime.Today :
                DateTime.TryParse(Value("LessonDate"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date : null;
            period.Text = Value("PeriodNo");
            start.Text = Value("PlannedStartTime");
            end.Text = Value("PlannedEndTime");
            topic.Text = Value("Topic");
            chapter.Text = Value("ChapterName");
            objective.Text = Value("LearningObjective");
            activity.Text = Value("PlannedActivity");
            aids.Text = Value("TeachingAids");
            assessment.Text = Value("AssessmentMode");
            homework.Text = Value("Homework");
            remarks.Text = Value("Remarks");
            nextAction.Text = Value("NextAction");
            RefreshSections(Value("Section"));
            RefreshSubjects(Value("SubjectName"));
            Text = row == null ? "Create Lesson Plan" : "Edit Lesson Plan";
        }
        finally { filling = false; }
    }

    private void FacultyChanged(object? sender, EventArgs e)
    {
        if (filling) return;
        RefreshSections(Selected(section));
        RefreshSubjects(subject.Text);
    }

    private void ClassChanged(object? sender, EventArgs e)
    {
        if (!filling) RefreshSections(Selected(section));
    }

    private void RefreshSections(string current)
    {
        string selectedCourse = Selected(course), selectedFaculty = Selected(faculty);
        if (references == null || selectedCourse.Length == 0)
        {
            SetOptions(section, [], "Select Section");
            return;
        }
        var sections = references.Sections.TryGetValue(selectedCourse, out string[]? found) ? found : [];
        var restricted = references.Assignments.Where(item => item.Course == selectedCourse && item.Faculty == selectedFaculty)
            .Select(item => item.Section).ToHashSet();
        IEnumerable<string> choices = restricted.Count > 0 ? sections.Where(restricted.Contains) : sections;
        if (existing != null && selectedCourse == LessonsPlanData.Text(existing, "Course") && selectedFaculty == LessonsPlanData.Text(existing, "FacultyID"))
            choices = choices.Append(LessonsPlanData.Text(existing, "Section"));
        SetOptions(section, choices, "Select Section", current);
    }

    private void RefreshSubjects(string current)
    {
        subject.Items.Clear();
        if (references?.Subjects.TryGetValue(Selected(faculty), out string[]? choices) == true)
            foreach (string value in choices) subject.Items.Add(new RadListDataItem(value, value));
        subject.Text = current;
    }

    private void SaveClick(object? sender, EventArgs e)
    {
        string staff = Selected(faculty), selectedCourse = Selected(course), selectedSection = Selected(section);
        if (staff.Length == 0 || selectedCourse.Length == 0 || selectedSection.Length == 0 ||
            lessonDate.NullableValue is not DateTime date || string.IsNullOrWhiteSpace(subject.Text) || string.IsNullOrWhiteSpace(topic.Text))
        {
            feedback.Text = "Enter faculty, date, class, section, subject and topic.";
            return;
        }
        if (subject.Text.Trim().Length > 100)
        {
            feedback.Text = "Subject must be 100 characters or fewer.";
            return;
        }
        int? periodNo = null;
        if (period.Text.Trim().Length > 0)
        {
            if (!int.TryParse(period.Text, out int value) || value is < 1 or > 20)
            {
                feedback.Text = "Period must be a whole number from 1 to 20.";
                return;
            }
            periodNo = value;
        }
        string NormalTime(string value) => TimeSpan.TryParseExact(value.Trim(), new[] { @"h\:mm", @"hh\:mm", @"hh\:mm\:ss" },
            CultureInfo.InvariantCulture, out var time) && time.TotalHours < 24 ? time.ToString(@"hh\:mm", CultureInfo.InvariantCulture) : "";
        string starts = NormalTime(start.Text), ends = NormalTime(end.Text);
        if (starts.Length == 0 && !string.IsNullOrWhiteSpace(start.Text) || ends.Length == 0 && !string.IsNullOrWhiteSpace(end.Text))
        {
            feedback.Text = "Enter valid HH:mm times.";
            return;
        }
        Draft = new LessonsPlanData.Plan(staff, date, selectedCourse, selectedSection, subject.Text.Trim(), topic.Text.Trim(),
            chapter.Text, periodNo, starts, ends, Selected(statusChoice), Selected(method), Selected(mode), objective.Text,
            activity.Text, aids.Text, assessment.Text, homework.Text, remarks.Text, nextAction.Text);
        DialogResult = DialogResult.OK;
    }
}
