using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Text;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ClassExamMarks : RadForm
{
    private StudentResults[] records = [];
    private StudentResults? current;
    private bool busy, binding;

    public ClassExamMarks() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var years = await LocalQuery.RunAsync(async db =>
            (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC")
                .ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => DbText(row, "AcademicYears")).ToArray());
        SetOptions(year, new[] { context.Year }.Concat(years), "Select year", context.Year);
        SetOptions(course, context.Courses, "Select class");
        SetOptions(section, [], "Select section");
        SetOptions(sort, ["Name", "Admission number", "Latest percentage", "Class rank", "Improvement", "Needs attention"]);
        SetOptions(grade, ["All grades", "Needs attention"]);
        SetOptions(reportType, ["Student Marks Report", "Subject-wise Report", "Exam Comparison", "Progress Report"]);
        SetOptions(chartMode, ["Exam Performance Trend", "Subject Performance"]);
        SetOptions(chartType, ["Line", "Column", "Bar", "Area", "Scatter"]);
        status.Text = "Select a class and section.";
    });

    private async void ScopeChanged(object? sender, EventArgs e)
    {
        if (!busy) await LoadScope(false);
    }

    private async void RefreshClick(object? sender, EventArgs e) => await LoadScope(true);

    private Task LoadScope(bool keepSelection) => RunAsync(async () =>
    {
        string chosenCourse = Selected(course), chosenYear = Selected(year);
        string oldSection = keepSelection ? Selected(section) : "";
        string oldStudent = keepSelection ? current?.Student.Id ?? "" : "";
        string[] oldExams = exams.CheckedItems.Cast<string>().ToArray();
        records = [];
        RenderDirectory();
        SetOptions(section, [], "Select section");
        exams.Items.Clear();
        if (chosenCourse.Length == 0 || chosenYear.Length == 0)
        {
            status.Text = "Select an academic year and class.";
            return;
        }
        var sections = MasteringMarksData.LoadSectionsAsync(chosenCourse);
        var examNames = ReadExamNames(chosenCourse, chosenYear);
        await Task.WhenAll(sections, examNames);
        SetOptions(section, sections.Result, "Select section", sections.Result.Contains(oldSection) ? oldSection : sections.Result.FirstOrDefault());
        foreach (string exam in examNames.Result) exams.Items.Add(exam, !keepSelection || oldExams.Contains(exam));
        await LoadResults(oldStudent);
    });

    private async void ApplyClick(object? sender, EventArgs e) => await RunAsync(() => LoadResults());

    private async Task LoadResults(string? student = null)
    {
        var picked = exams.CheckedItems.Cast<string>().ToArray();
        records = await ReadClassResults(Selected(course), Selected(year), picked);
        SetOptions(grade, new[] { "All grades", "Needs attention" }.Concat(records.Select(item => item.Latest?.Grade ?? "")
            .Where(value => value.Length > 0).Distinct().OrderBy(value => value)));
        RenderDirectory(student);
        status.Text = picked.Length == 0 ? "No examinations selected. Students are available below." : $"{picked.Length} examinations applied.";
    }

    private void DirectoryChanged(object? sender, EventArgs e)
    {
        if (!busy) RenderDirectory();
    }

    private void ExamSearchChanged(object? sender, EventArgs e)
    {
        int index = Enumerable.Range(0, exams.Items.Count)
            .Where(i => Convert.ToString(exams.Items[i])!.IndexOf(examSearch.Text, StringComparison.CurrentCultureIgnoreCase) >= 0).DefaultIfEmpty(-1).First();
        if (index >= 0 && examSearch.Text.Length > 0) exams.SelectedIndex = index;
    }

    private void AllClick(object? sender, EventArgs e) => SetExamChecks(true);
    private void ClearClick(object? sender, EventArgs e) => SetExamChecks(false);
    private void SetExamChecks(bool next)
    {
        for (int i = 0; i < exams.Items.Count; i++) exams.SetItemChecked(i, next);
    }

    private void RenderDirectory(string? preferredId = null)
    {
        string id = preferredId ?? current?.Student.Id ?? "";
        string selectedSection = Selected(section), query = search.Text.Trim(), filter = Selected(grade);
        var shown = records.Where(item => item.Student.Section == selectedSection &&
            $"{item.Student.Name} {item.Student.Id} {item.Student.Admission} {item.Student.Section}"
                .IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0 &&
            (filter is "" or "All grades" || (filter == "Needs attention" ? item.Latest?.Status == "Fail" : item.Latest?.Grade == filter)));
        shown = Selected(sort) switch
        {
            "Admission number" => shown.OrderBy(item => item.Student.Admission),
            "Latest percentage" => shown.OrderByDescending(item => item.Latest is { Complete: true } ? item.Latest.Percentage : null),
            "Class rank" => shown.OrderBy(item => item.Latest?.ClassRank ?? int.MaxValue),
            "Improvement" => shown.OrderByDescending(item => item.Change),
            "Needs attention" => shown.OrderBy(item => item.Latest is { Complete: true } ? item.Latest.Percentage ?? 101 : 101),
            _ => shown.OrderBy(item => item.Student.Name)
        };
        binding = true;
        directory.Rows.Clear();
        foreach (var item in shown)
        {
            int row = directory.Rows.Add(item.Student.Id, item.Student.Name, item.Student.Admission,
                item.Latest?.Grade ?? "", item.Latest?.Status ?? "");
            directory.Rows[row].Tag = item;
        }
        directory.CurrentRow = directory.Rows.FirstOrDefault(row => ((StudentResults)row.Tag).Student.Id == id)
            ?? directory.Rows.FirstOrDefault();
        binding = false;
        ShowStudent();
    }

    private void StudentChanged(object? sender, CurrentRowChangedEventArgs e)
    {
        if (!binding) ShowStudent();
    }

    private void ShowStudent()
    {
        current = directory.CurrentRow?.Tag as StudentResults;
        examsGrid.Rows.Clear();
        subjectsGrid.Rows.Clear();
        overview.Series.Clear();
        SetOptions(chartExam, current?.Exams.Select(exam => exam.Exam) ?? Enumerable.Empty<string>(),
            selected: current?.Latest?.Exam);
        if (current == null)
        {
            identity.Text = "Select a student";
            metrics.Text = "Choose a class and section to explore recorded examinations.";
            RenderChart(overview);
            UpdateActions();
            return;
        }

        var s = current.Student;
        identity.Text = $"{s.Name}  ·  {s.Id}  ·  Admission {s.Admission}  ·  Section {s.Section}";
        var complete = current.Exams.Where(exam => exam.Complete).ToArray();
        metrics.Text = complete.Length == 0 ? "No complete exam results for the selected examinations." :
            $"Mean exam {complete.Average(exam => exam.Percentage!.Value):0.#}%   ·   Passed {complete.Count(exam => exam.Status == "Pass")}   ·   Failed {complete.Count(exam => exam.Status == "Fail")}   ·   Improvement {ChangeText(current.Change)}";
        foreach (var exam in current.Exams)
        {
            examsGrid.Rows.Add(exam.Exam, $"{(exam.Complete ? $"{exam.Total:0.##}" : "—")}/{exam.Maximum:0.##}",
                Percent(exam.Complete ? exam.Percentage : null), exam.Grade,
                exam.Status, exam.ClassRank, exam.SectionRank);
            foreach (var score in exam.Scores)
                subjectsGrid.Rows.Add(exam.Exam, score.Paper.Name, score.Mark.Length == 0 ? "—" : score.Mark,
                    score.Paper.Maximum, score.Paper.Pass, score.Grade, score.Status);
        }
        RenderChart(overview);
        UpdateActions();
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        filters.Enabled = false;
        status.Text = "Loading…";
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException) { status.Text = error.Message; }
        finally
        {
            busy = false;
            filters.Enabled = true;
            UpdateActions();
        }
    }

    private void UpdateActions()
    {
        section.Enabled = section.Items.Count > 1;
        apply.Enabled = all.Enabled = clear.Enabled = !busy && exams.Items.Count > 0;
        csv.Enabled = pdf.Enabled = print.Enabled = !busy && current is { Exams.Length: > 0 };
    }

    private static string Percent(decimal? value) => value.HasValue ? $"{value:0.#}%" : "—";
    private static string ChangeText(decimal? value) => value.HasValue ? $"{value:+0.0;-0.0;0.0} pp" : "—";

    private (string[] Columns, string[][] Rows) ReportData()
    {
        var item = current!;
        if (Selected(reportType) == "Subject-wise Report")
            return (["Exam", "Subject", "Mark", "Max", "Pass", "Grade", "Result"],
                item.Exams.SelectMany(exam => exam.Scores.Select(score => new[] { exam.Exam, score.Paper.Name, score.Mark,
                    $"{score.Paper.Maximum:0.##}", $"{score.Paper.Pass:0.##}", score.Grade, score.Status })).ToArray());
        if (Selected(reportType) == "Exam Comparison")
            return (["Exam", "Student %", "Class Avg %", "Class Rank", "Section Rank"],
                item.Exams.Select(exam => new[] { exam.Exam, Percent(exam.Percentage), Percent(exam.ClassAverage),
                    exam.ClassRank?.ToString() ?? "—", exam.SectionRank?.ToString() ?? "—" }).ToArray());
        if (Selected(reportType) == "Progress Report")
        {
            decimal? last = null;
            return (["Exam", "Student %", "Class Avg %", "Change", "Grade", "Result"],
                item.Exams.Select(exam =>
                {
                    decimal? score = exam.Complete ? exam.Percentage : null;
                    string change = ChangeText(score - last);
                    if (score.HasValue) last = score;
                    return new[] { exam.Exam, Percent(score), Percent(exam.ClassAverage), change, exam.Grade, exam.Status };
                }).ToArray());
        }
        return (["Exam", "Total", "Maximum", "Percentage", "Grade", "Result"],
            item.Exams.Select(exam => new[] { exam.Exam, exam.Complete ? $"{exam.Total:0.##}" : "—", $"{exam.Maximum:0.##}",
                Percent(exam.Complete ? exam.Percentage : null),
                exam.Grade, exam.Status }).ToArray());
    }

    private (string[] Columns, string[][] Rows) CsvData()
    {
        var item = current!;
        string className = Selected(course), sectionName = Selected(section), academicYear = Selected(year);
        static string Number(decimal? value) => value?.ToString(CultureInfo.InvariantCulture) ?? "";
        return (["Student ID", "Admission", "Student", "Class", "Section", "Academic Year", "Exam",
            "Class Rank", "Class Rank Total", "Section Rank", "Section Rank Total", "Total", "Applicable Max",
            "Percentage", "Class Avg Marks", "Class Avg %", "Class Max Marks", "Class Max %", "Section Avg %",
            "Grade", "Result", "Remark", "Subject", "Mark", "Subject Max", "Pass Mark", "Subject %", "Subject Grade", "Subject Status"],
            item.Exams.SelectMany(exam => exam.Scores.Select(score => new[]
            {
                item.Student.Id, item.Student.Admission.Length == 0 ? item.Student.Id : item.Student.Admission, item.Student.Name,
                className, sectionName, academicYear, exam.Exam, Number(exam.ClassRank), Number(exam.ClassRankTotal),
                Number(exam.SectionRank), Number(exam.SectionRankTotal), Number(exam.Total), Number(exam.Maximum),
                Number(exam.Complete ? exam.Percentage : null), Number(exam.ClassAverageTotal), Number(exam.ClassAverage),
                Number(exam.ClassMaximumTotal), Number(exam.ClassMaximumPercentage), Number(exam.SectionAverage),
                exam.Grade.Length == 0 ? "—" : exam.Grade, exam.Status, exam.Remark.Length == 0 ? "—" : exam.Remark,
                score.Paper.Name, score.Mark.Length == 0 ? "Not Entered" : score.Mark,
                Number(score.Paper.Maximum), Number(score.Paper.Pass), Number(score.Percentage.HasValue ? Round(score.Percentage.Value) : null),
                score.Grade.Length == 0 ? "—" : score.Grade, score.Status
            })).ToArray());
    }

    private void CsvClick(object? sender, EventArgs e) => SaveReport(false);
    private void PdfClick(object? sender, EventArgs e) => SaveReport(true);

    private void SaveReport(bool asPdf)
    {
        if (current == null) return;
        var data = asPdf ? ReportData() : CsvData();
        if (data.Rows.Length == 0) { status.Text = "No rows are available for this report."; return; }
        string extension = asPdf ? "pdf" : "csv";
        using var picker = new SaveFileDialog { Filter = $"{extension.ToUpperInvariant()} (*.{extension})|*.{extension}", DefaultExt = extension,
            FileName = $"Class_Exam_Marks_{string.Concat(current.Student.Id.Select(c => char.IsLetterOrDigit(c) ? c : '_'))}.{extension}" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            if (asPdf) SavePdf(picker.FileName, ReportCaption(), data);
            else File.WriteAllLines(picker.FileName, new[] { data.Columns }.Concat(data.Rows)
                .Select(row => string.Join(",", row.Select(FeeReportExport.CsvCell))), new UTF8Encoding(true));
            status.Text = $"{extension.ToUpperInvariant()} exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { status.Text = error.Message; }
    }

    private string ReportCaption() => $"{Selected(reportType)} · {current!.Student.Name} ({current.Student.Id}) · {Selected(course)} / {Selected(section)} · {Selected(year)}";

    private static void SavePdf(string path, string caption, (string[] Columns, string[][] Rows) data)
    {
        string target = Path.GetFullPath(path);
        string temporary = Path.Combine(Path.GetDirectoryName(target)!, Path.GetRandomFileName());
        int index = 0;
        try
        {
            FeeReportExport.PdfPages(temporary, 842, 595, (_, graphics, _) =>
            {
                if (index >= data.Rows.Length) return false;
                var state = graphics.Save();
                try
                {
                    const float scale = 1.44F;
                    graphics.ScaleTransform(scale, scale);
                    DrawReportPage(graphics, new Rectangle(45, 45, 1079, 737), caption, data, ref index, 1F / scale);
                    return true;
                }
                finally { graphics.Restore(state); }
            });
            if (File.Exists(target)) File.Replace(temporary, target, null);
            else File.Move(temporary, target);
        }
        finally { File.Delete(temporary); }
    }

    private void PrintClick(object? sender, EventArgs e)
    {
        if (current == null) return;
        var data = ReportData();
        if (data.Rows.Length == 0) { status.Text = "No rows are available for this report."; return; }
        using var document = new PrintDocument { DocumentName = "Class Exam Marks" };
        if (!document.PrinterSettings.IsValid) { status.Text = "Set a printer in Windows to preview this report."; return; }
        document.DefaultPageSettings.Landscape = true;
        document.DefaultPageSettings.Margins = new System.Drawing.Printing.Margins(45, 45, 45, 45);
        var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(size => size.Kind == PaperKind.A4);
        if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
        string title = ReportCaption();
        int index = 0;
        document.BeginPrint += (_, _) => index = 0;
        document.PrintPage += (_, page) =>
        {
            DrawReportPage(page.Graphics, page.MarginBounds, title, data, ref index, 1F);
            page.HasMorePages = index < data.Rows.Length;
        };
        using var dialog = new PrintPreviewDialog { Document = document, Width = 900, Height = 700, Text = "Class Exam Marks Print Preview" };
        dialog.ShowDialog(this);
    }

    private static void DrawReportPage(Graphics graphics, Rectangle area, string caption, (string[] Columns, string[][] Rows) data,
        ref int index, float fontScale)
    {
        using var heading = new Font("Segoe UI", 17 * fontScale, FontStyle.Bold);
        using var text = new Font("Segoe UI", 10 * fontScale);
        using var format = new StringFormat { FormatFlags = StringFormatFlags.NoWrap, Trimming = StringTrimming.EllipsisCharacter };
        float y = area.Top;
        graphics.FillRectangle(Brushes.RoyalBlue, area.Left, y, area.Width, 3);
        graphics.DrawString("Class Exam Marks", heading, Brushes.Black, new RectangleF(area.Left, y + 12, area.Width, 29), format);
        graphics.DrawString(caption, text, Brushes.Black, new RectangleF(area.Left, y + 42, area.Width, 24), format);
        y += 68;
        float width = (float)area.Width / data.Columns.Length;
        void Draw(string[] row, Brush background, Brush foreground)
        {
            graphics.FillRectangle(background, area.Left, y, area.Width, 25);
            for (int column = 0; column < row.Length; column++)
                graphics.DrawString(row[column], text, foreground,
                    new RectangleF(area.Left + column * width + 6, y + 4, width - 12, 20), format);
            y += 25;
        }
        Draw(data.Columns, Brushes.RoyalBlue, Brushes.White);
        int first = index;
        while (index < data.Rows.Length && y + 25 < area.Bottom)
            Draw(data.Rows[index++], index % 2 == 0 ? Brushes.AliceBlue : Brushes.White, Brushes.Black);
        if (first == index && index < data.Rows.Length)
            throw new InvalidOperationException("The selected paper margins leave no room for exam results.");
    }
}
