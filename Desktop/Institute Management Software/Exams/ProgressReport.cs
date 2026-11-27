using System.Data;
using System.Drawing.Printing;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ProgressReport : RadForm
{
    private bool busy;
    private ClasswiseExamComparison.Exam[] report = [];
    private StudentProfileAttendance.View? attendance;
    private bool hasReport;
    private sealed record GeneratedReport(ReportStudent Student, ClasswiseExamComparison.Exam[] Exams, StudentProfileAttendance.View Attendance);
    private readonly List<GeneratedReport> generated = new();

    public ProgressReport()
    {
        InitializeComponent();
        profile.BackColor = activeStyle.Surface;
        profile.ForeColor = ReportInk;
        profile.Padding = new Padding(12, 4, 12, 4);
        foreach (var grid in new[] { examResults, papers, attendanceGrid, matrixGrid })
        {
            grid.EnableAlternatingRowColor = true;
            grid.ViewCellFormatting += (_, e) =>
            {
                if (e.CellElement is not GridHeaderCellElement) return;
                e.CellElement.DrawFill = true;
                e.CellElement.GradientStyle = Telerik.WinControls.GradientStyles.Solid;
                e.CellElement.BackColor = activeStyle.Tint;
                e.CellElement.ForeColor = activeStyle.Accent;
            };
        }
    }

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var years = await LocalQuery.RunAsync(async db =>
            (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC")
                .ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "AcademicYears")).ToArray());
        SetOptions(year, new[] { context.Year }.Concat(years), "Select year", context.Year);
        SetOptions(style, ReportStyles.Select(option => option.Name));
        SetOptions(chartType, ChartNames);
        SetOptions(chartPlacement, ["Inside Report", "Separate Chart Page"]);
        SetOptions(course, context.Courses, "Select course");
        SetOptions(section, [], "Select section");
        SetOptions(display, ["Marks and grades", "Marks only", "Grades only"]);
        SetOptions(attendanceOption, ["Include Attendance", "Hide Attendance"]);
        SetOptions(remarksPreset, RemarksLibrary.Select(item => item.Name));
        SetOptions(scope, ["Student", "Section", "Class"]);
        status.Text = "Select a course, section, student and exams.";
    });

    private async void CourseChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        ResetPreview();
        await RunAsync(async () =>
        {
            SetOptions(section, [], "Select section");
            student.DataSource = null;
            exams.Items.Clear();
            if (Selected(course).Length == 0 || Selected(year).Length == 0) return;
            var sections = MasteringMarksData.LoadSectionsAsync(Selected(course));
            var available = MasteringMarksData.LoadExamsAsync(Selected(course), Selected(year));
            await Task.WhenAll(sections, available);
            SetOptions(section, sections.Result, "Select section");
            foreach (string exam in available.Result) exams.Items.Add(exam, false);
            status.Text = available.Result.Length == 0 ? "No exams are configured for this course and academic year." :
                "Select a section, student and exams.";
        });
    }

    private async void SectionChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        ResetPreview();
        await RunAsync(async () =>
        {
            student.DataSource = null;
            if (Selected(section).Length == 0) return;
            student.DataSource = await ReadRosterAsync(Selected(course), Selected(section), Selected(year));
            student.SelectedIndex = -1;
            status.Text = student.EditorControl.Rows.Count == 0 ? "No students in this section." : "Select a student and exams.";
        });
    }

    private static Task<DataTable> ReadRosterAsync(string course, string section, string year) =>
        LocalQuery.RunAsync(db => ReadRosterAsync(db, course, section, year));

    private static async Task<DataTable> ReadRosterAsync(MySqlConnection db, string course, string section, string year)
    {
        bool historical = await LocalQuery.HasColumnAsync(db, "school_student_promotions", "source_year").ConfigureAwait(false);
        string joins = historical ? """
            LEFT JOIN school_student_promotions p ON BINARY p.student_id=BINARY s.Stud_ID AND p.source_year=@year
            LEFT JOIN school_student_promotions n ON BINARY n.student_id=BINARY s.Stud_ID AND n.target_year=@year
            """ : "";
        string scope = historical ? """
            COALESCE(p.source_course,s.Course)=@course AND COALESCE(p.source_section,s.Section)=@section
            AND (p.student_id IS NOT NULL OR n.student_id IS NULL OR n.target_course IS NOT NULL)
            """ : "s.Course=@course AND s.Section=@section";
        return await LocalQuery.ReadAsync(db, $"""
            SELECT DISTINCT s.Stud_ID, s.Stud_Name, s.Father_Name, s.Mother_Name, s.AdmnNo
            FROM studfulldetails s {joins}
            WHERE {scope} ORDER BY s.Stud_Name, s.Stud_ID
            """, ("course", course), ("section", section), ("year", year)).ConfigureAwait(false);
    }

    private void SelectionChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        ResetPreview();
        UpdateActions();
    }

    private void ExamChecked(object? sender, ItemCheckEventArgs e)
    {
        if (!busy) BeginInvoke(new Action(() => SelectionChanged(sender, e)));
    }

    private void SelectAllClick(object? sender, EventArgs e) => SetExamChecks(true);

    private void ClearClick(object? sender, EventArgs e) => SetExamChecks(false);

    private void SetExamChecks(bool value)
    {
        busy = true;
        for (int index = 0; index < exams.Items.Count; index++) exams.SetItemChecked(index, value);
        busy = false;
        SelectionChanged(null, EventArgs.Empty);
    }

    private async void GenerateClick(object? sender, EventArgs e)
    {
        var chosen = exams.CheckedItems.Cast<string>().ToArray();
        string id = Convert.ToString(student.SelectedValue) ?? "";
        string selectedCourse = Selected(course), selectedSection = Selected(section), selectedYear = Selected(year);
        string selectedScope = Selected(scope);
        var sections = selectedScope == "Class"
            ? section.Items.Skip(1).Select(item => item.Text).ToArray() : [selectedSection];
        ResetPreview();
        await RunAsync(async () =>
        {
            var reports = await LocalQuery.RunAsync(async db =>
            {
                var school = await ReadReportSchoolAsync(db).ConfigureAwait(false);
                var reports = new List<GeneratedReport>();
                var processed = new HashSet<string>(StringComparer.Ordinal);
                foreach (string group in sections)
                {
                    var roster = await ReadRosterAsync(db, selectedCourse, group, selectedYear).ConfigureAwait(false);
                    foreach (DataRow row in roster.Rows)
                    {
                        string studentId = LocalQuery.Text(row, "Stud_ID");
                        if ((selectedScope == "Student" && studentId != id) || !processed.Add(studentId)) continue;
                        var details = new ReportStudent(LocalQuery.Text(row, "Stud_Name"), studentId, selectedCourse, group,
                            selectedYear, LocalQuery.Text(row, "AdmnNo"), LocalQuery.Text(row, "Father_Name"), LocalQuery.Text(row, "Mother_Name"));
                        var examData = await ClasswiseExamComparison.ReadAsync(db, studentId, selectedCourse, group, selectedYear)
                            .ConfigureAwait(false);
                        var attendanceData = await StudentProfileAttendance.ReadAsync(db, studentId, selectedCourse, group, selectedYear)
                            .ConfigureAwait(false);
                        var matching = chosen.Select(name => examData.FirstOrDefault(item => item.Name == name))
                            .OfType<ClasswiseExamComparison.Exam>().ToArray();
                        reports.Add(new GeneratedReport(details, matching, attendanceData));
                    }
                }
                return (School: school, Items: reports);
            });
            reportSchool = reports.School;
            generated.AddRange(reports.Items);
            if (generated.Count == 0)
            {
                status.Text = "No students were found in this scope.";
                return;
            }
            hasReport = true;
            SetOptions(reportChoice, generated.Select(item => $"{item.Student.Name} · {item.Student.Id} · {item.Student.Section}"));
            reportChoice.Visible = selectedScope != "Student";
            preview.RowStyles[4].Height = reportChoice.Visible ? 32 : 0;
            ShowGenerated(0);
            status.Text = selectedScope != "Student" ? $"{generated.Count} student reports generated." :
                report.Length == 0 ? "No results for the selected exams." : $"{report.Length} of {chosen.Length} selected exams have results.";
        });
    }

    private void ReportChoiceChanged(object? sender, EventArgs e)
    {
        if (!busy && reportChoice.SelectedIndex >= 0 && reportChoice.SelectedIndex < generated.Count)
            ShowGenerated(reportChoice.SelectedIndex);
    }

    private void ShowGenerated(int index)
    {
        var item = generated[index];
        var student = item.Student;
        report = item.Exams;
        attendance = item.Attendance;
        profile.Text = $"{reportSchool.Name}\n{student.Name}  ·  {student.Id}  ·  {student.Course} / {student.Section}  ·  {student.Year}\n" +
            $"Admission no. {student.Admission}   |   Father: {student.Father}   |   Mother: {student.Mother}";
        RenderReport();
        RenderAttendance();
    }

    private void DisplayChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        RenderReport();
        UpdateChartOptions();
    }

    private void StyleChanged(object? sender, EventArgs e)
    {
        activeStyle = ReportStyles.FirstOrDefault(option => option.Name == Selected(style)) ?? ReportStyles[0];
        profile.BackColor = activeStyle.Surface;
        UpdateChartOptions();
        foreach (var grid in new[] { examResults, papers, attendanceGrid, matrixGrid })
            grid.TableElement.Invalidate();
        if (!hasReport) return;
        RenderReport();
        RenderAttendance();
    }

    private bool IncludeExamCharts => (ChartStyle || printCharts.IsChecked) && Selected(display) != "Grades only";

    private void PrintChartsChanged(object? sender, EventArgs e) => UpdateChartOptions();

    private void UpdateChartOptions()
    {
        printCharts.Enabled = !ChartStyle && Selected(display) != "Grades only";
        chartType.Enabled = chartPlacement.Enabled = IncludeExamCharts;
    }

    private void AttendanceChanged(object? sender, EventArgs e)
    {
        if (!busy) RenderAttendance();
    }

    private void RenderAttendance()
    {
        attendanceGrid.Rows.Clear();
        bool show = !ChartStyle && attendance != null && Selected(attendanceOption) != "Hide Attendance";
        attendancePanel.Visible = show;
        preview.RowStyles[3].Height = show ? 142 : 0;
        if (!show || attendance == null) return;
        attendanceSummary.Text = attendance.Summary;
        foreach (var month in attendance.Months.Skip(5).Concat(attendance.Months.Take(5)))
            attendanceGrid.Rows.Add(month.Name, month.Working, month.Present, month.Percentage);
    }

    private void RenderReport()
    {
        bool showMarks = Selected(display) != "Grades only", showGrades = Selected(display) != "Marks only";
        examResults.Rows.Clear();
        papers.Rows.Clear();
        examResults.Columns["Grade"].IsVisible = papers.Columns["Grade"].IsVisible = showGrades;
        foreach (string column in new[] { "Total", "Percent", "ClassAvg" }) examResults.Columns[column].IsVisible = showMarks;
        foreach (string column in new[] { "Mark", "Maximum", "Pass", "ClassAvg" }) papers.Columns[column].IsVisible = showMarks;
        foreach (var exam in report)
        {
            examResults.Rows.Add(exam.Name, $"{exam.Total:0.##} / {exam.Maximum:0.##}", exam.Percentage, exam.ClassAverage,
                exam.Rank, exam.ClassStrength, exam.Percentile, exam.Grade, exam.Result);
            foreach (var paper in exam.Subjects)
                papers.Rows.Add(exam.Name, paper.Name, paper.EnteredMark, paper.Maximum, paper.PassMark,
                    paper.ClassAverageMark, paper.Grade, paper.Status);
        }
        RenderAlternateLayout(showMarks, showGrades);
    }

    private void ResetPreview()
    {
        hasReport = false;
        generated.Clear();
        reportChoice.Items.Clear();
        reportChoice.Visible = false;
        preview.RowStyles[4].Height = 0;
        report = [];
        attendance = null;
        attendanceGrid.Rows.Clear();
        attendancePanel.Visible = false;
        preview.RowStyles[3].Height = 0;
        profile.Text = "Progress report preview will appear here.";
        examResults.Rows.Clear();
        papers.Rows.Clear();
        matrixGrid.Visible = chartPanel.Visible = false;
        papers.Visible = true;
    }

    private void UpdateActions()
    {
        string selectedScope = Selected(scope);
        section.Enabled = !busy && selectedScope != "Class" && section.Items.Count > 1;
        student.Enabled = !busy && selectedScope == "Student" && student.EditorControl.Rows.Count > 0;
        selectAll.Enabled = clear.Enabled = !busy && exams.Items.Count > 0;
        generate.Enabled = !busy && section.Items.Count > 1 && exams.CheckedItems.Count > 0 && selectedScope switch
        {
            "Class" => true,
            "Section" => Selected(section).Length > 0,
            _ => student.SelectedValue != null
        };
        print.Enabled = pdf.Enabled = !busy && hasReport;
    }

    private void PrintClick(object? sender, EventArgs e)
    {
        if (!hasReport) return;
        using var document = CreateReportDocument();

        if (!document.PrinterSettings.IsValid)
        {
            status.Text = "Select a printer in Windows to preview the report.";
            return;
        }
        using var dialog = new PrintPreviewDialog { Document = document, Width = 900, Height = 700, Text = "Progress Report Print Preview" };
        dialog.ShowDialog(this);
    }

    private async Task RunAsync(Func<Task> action)
    {
        busy = true;
        filters.Enabled = false;
        status.Text = "Loading…";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException)
        {
            status.Text = error.Message;
        }
        finally
        {
            busy = false;
            filters.Enabled = true;
            UpdateActions();
        }
    }
}
