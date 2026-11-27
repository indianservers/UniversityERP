using System.Data;
using System.Globalization;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;
using static Institute_Management_Software.MarksAnalysisData;

namespace Institute_Management_Software;

public sealed partial class MarksAnalysis : RadForm
{
    private sealed record Line(string[] Cells, string? Student = null, string? Exam = null, string? Subject = null);
    private sealed record Table(string[] Headers, Line[] Lines);
    private sealed record Analysis(string Course, string Section, string Year, string[] Exams, Result[] Selected, Result[] Cohort);
    private static readonly string[] Views = ["Overview", "Students", "Subjects", "Exams", "Trends", "Insights", "Detailed marks"];
    private static readonly string[] Modes = ["Marks", "Percentage", "Grade", "Subject-wise", "Exam-wise",
        "Overall performance", "Improvement / decline", "Progress trend", "Rank"];
    private readonly HashSet<string> selectedStudents = new();
    private readonly HashSet<string> selectedExams = new();
    private string[] examOrder = [];
    private Student[] roster = [];
    private Line[] visibleLines = [];
    private string year = "";
    private bool loading;
    private bool binding;
    private bool refreshQueued;
    private Analysis? analysis;

    public MarksAnalysis()
    {
        InitializeComponent();
        var actions = new ContextMenuStrip();
        actions.Items.Add("Expand chart", null, ExpandChart);
        actions.Items.Add("Save chart as PNG", null, SaveChart);
        chart.ContextMenuStrip = actions;
        Disposed += (_, _) => actions.Dispose();
        InitializeAnalysisPersonalization();
    }

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        SetOptions(view, Views);
        SetOptions(mode, Modes, selected: "Percentage");
        SetOptions(display, ["Marks and grades", "Marks only", "Grades only"]);
        SetOptions(charts, new[] { "Line", "Column", "Bar", "Point", "Area", "Radar", "Spline", "Hide chart" }
            .Concat(AnalysisChartOptions));
        var context = await MasteringMarksData.LoadContextAsync();
        year = context.Year;
        yearLabel.Text = $"Academic year: {year}";
        SetOptions(course, context.Courses);
        await LoadClassAsync();
        if (roster.Length > 0 && selectedExams.Count > 0) await AnalyzeAsync(false);
        RestoreAnalysisPreferences();
    });

    private async void ClassChanged(object? sender, EventArgs e) => await RunAsync(LoadClassAsync);
    private async void SectionChanged(object? sender, EventArgs e) => await RunAsync(LoadRosterAsync);

    private async Task LoadClassAsync()
    {
        ClearAnalysis();
        examOrder = [];
        selectedExams.Clear();
        BindExams();
        string selectedCourse = Selected(course);
        SetOptions(section, []);
        await LoadRosterAsync();
        if (selectedCourse.Length == 0 || year.Length == 0) return;
        var sections = MasteringMarksData.LoadSectionsAsync(selectedCourse);
        var names = MasteringMarksData.LoadExamsAsync(selectedCourse, year);
        await Task.WhenAll(sections, names);
        examOrder = names.Result.Length == 0 ? [] : await OrderExamsAsync(selectedCourse, year, names.Result);
        selectedExams.UnionWith(examOrder);
        BindExams();
        SetOptions(section, sections.Result);
        await LoadRosterAsync();
    }

    private async Task LoadRosterAsync()
    {
        ClearAnalysis();
        selectedStudents.Clear();
        roster = [];
        BindStudents();
        string selectedCourse = Selected(course), selectedSection = Selected(section);
        if (selectedCourse.Length == 0 || selectedSection.Length == 0) return;
        roster = await MarksAnalysisData.LoadRosterAsync(selectedCourse, selectedSection);
        selectedStudents.UnionWith(roster.Take(3).Select(student => student.Id));
        studentFilter.Clear();
        BindStudents();
        status.Text = roster.Length == 0 ? "No active students in this section." :
            "Choose students and exams, then Analyze & Compare.";
    }

    private void ClearAnalysis()
    {
        analysis = null;
        visibleLines = [];
        results.DataSource = null;
        chart.Visible = false;
        report.Enabled = false;
        details.Enabled = false;
        SetOptions(subject, ["All subjects"]);
        status.Text = "Select a class and section.";
    }

    private void StudentSearchChanged(object? sender, EventArgs e) => BindStudents();
    private void ExamSearchChanged(object? sender, EventArgs e) => BindExams();

    private void BindStudents()
    {
        BindChecks(students, roster.Where(student =>
            Contains($"{student.Name} {student.Id} {student.Admission}", studentFilter.Text)), student => student.Id, selectedStudents);
        UpdateStudentPickerPortrait();
    }

    private void BindExams() => BindChecks(exams, examOrder.Where(exam => Contains(exam, examFilter.Text)),
        exam => exam, selectedExams);

    private sealed record StudentChoice(Student Student)
    {
        public override string ToString() => $"{Student.Name} ({Student.Admission})";
    }

    private void BindChecks<T>(CheckedListBox control, IEnumerable<T> items, Func<T, string> key, HashSet<string> picked)
    {
        binding = true;
        control.BeginUpdate();
        try
        {
            control.Items.Clear();
            foreach (var item in items)
                control.Items.Add(item is Student student ? (object)new StudentChoice(student) : item!, picked.Contains(key(item)));
        }
        finally
        {
            control.EndUpdate();
            binding = false;
        }
    }

    private void StudentChecked(object? sender, ItemCheckEventArgs e)
    {
        if (!binding && e.Index >= 0 && e.Index < students.Items.Count)
            Check(selectedStudents, ((StudentChoice)students.Items[e.Index]).Student.Id, e.NewValue);
    }

    private void ExamChecked(object? sender, ItemCheckEventArgs e)
    {
        if (!binding && e.Index >= 0 && e.Index < exams.Items.Count)
            Check(selectedExams, (string)exams.Items[e.Index], e.NewValue);
    }

    private void Check(HashSet<string> selected, string key, CheckState value)
    {
        if (value == CheckState.Checked) selected.Add(key);
        else selected.Remove(key);
        MarkDirty();
    }

    private void AllStudentsClick(object? sender, EventArgs e)
    {
        selectedStudents.UnionWith(roster.Select(student => student.Id));
        BindStudents();
        MarkDirty();
    }

    private void NoStudentsClick(object? sender, EventArgs e)
    {
        selectedStudents.Clear();
        BindStudents();
        MarkDirty();
    }

    private void AllExamsClick(object? sender, EventArgs e)
    {
        selectedExams.UnionWith(examOrder);
        BindExams();
        MarkDirty();
    }

    private void NoExamsClick(object? sender, EventArgs e)
    {
        selectedExams.Clear();
        BindExams();
        MarkDirty();
    }

    private void EarlierClick(object? sender, EventArgs e) => MoveExam(-1);
    private void LaterClick(object? sender, EventArgs e) => MoveExam(1);

    private void MoveExam(int direction)
    {
        if (exams.SelectedItem is not string exam) return;
        int current = Array.IndexOf(examOrder, exam), next = current + direction;
        if (next < 0 || next >= examOrder.Length) return;
        (examOrder[current], examOrder[next]) = (examOrder[next], examOrder[current]);
        BindExams();
        exams.SelectedItem = exam;
        MarkDirty();
    }

    private void MarkDirty()
    {
        if (analysis != null) status.Text = "Selections changed. Analyze again to update results.";
    }

    private void ModeChanged(object? sender, EventArgs e)
    {
        if (loading) return;
        string? choice = Selected(mode) switch { "Marks" => "Marks only", "Grade" => "Grades only",
            "Percentage" => "Marks and grades", _ => null };
        if (choice != null && IsHandleCreated)
            BeginInvoke(new Action(() =>
            {
                if (!IsDisposed && Selected(display) != choice) display.SelectedIndex = display.FindStringExact(choice);
            }));
        MarkDirty();
    }

    private async void AnalyzeClick(object? sender, EventArgs e) => await RunAsync(() => AnalyzeAsync(true));

    private async Task AnalyzeAsync(bool navigate)
    {
        string selectedCourse = Selected(course), selectedSection = Selected(section);
        string[] ordered = examOrder.Where(selectedExams.Contains).ToArray();
        if (selectedCourse.Length == 0 || selectedSection.Length == 0 || ordered.Length == 0 || selectedStudents.Count == 0)
        {
            status.Text = "Select a class, section, at least one student and one exam.";
            return;
        }
        if (ordered.Length < 2 && Selected(mode) is "Improvement / decline" or "Progress trend")
        {
            status.Text = "Select at least two exams for this comparison.";
            return;
        }
        status.Text = "Loading recorded marks and section results…";
        var cohort = await LoadResultsAsync(selectedCourse, selectedSection, year, ordered, roster);
        if (IsDisposed) return;
        var chosen = cohort.Where(row => selectedStudents.Contains(row.Student.Id)).ToArray();
        analysis = new Analysis(selectedCourse, selectedSection, year, ordered, chosen, cohort);
        SetOptions(subject, new[] { "All subjects" }.Concat(SubjectNames(chosen)), selected: Selected(subject));
        ApplyPendingAnalysisSubject();
        if (navigate)
        {
            string target = Selected(mode) switch
            {
                "Subject-wise" => "Subjects", "Exam-wise" => "Exams", "Overall performance" => "Overview",
                "Improvement / decline" or "Progress trend" => "Trends", _ => "Students"
            };
            view.SelectedIndex = Array.IndexOf(Views, target);
        }
        search.Clear();
        RefreshResults();
        report.Enabled = true;
        status.Text = chosen.Any(row => row.Complete) ? $"{chosen.Select(row => row.Student.Id).Distinct().Count()} students · {ordered.Length} exams" :
            "No complete results. Open Detailed marks to see missing, incomplete and exempt papers.";
        QueueAnalysisPreferenceSave();
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (loading) return;
        loading = true;
        filters.Enabled = false;
        UseWaitCursor = true;
        try { await action(); }
        catch (Exception error) { if (!IsDisposed) status.Text = error.Message; }
        finally
        {
            loading = false;
            if (!IsDisposed)
            {
                filters.Enabled = true;
                UseWaitCursor = false;
            }
        }
    }

    private void ViewChanged(object? sender, EventArgs e)
    {
        if (loading || analysis == null || refreshQueued || !IsHandleCreated) return;
        refreshQueued = true;
        BeginInvoke(new Action(() =>
        {
            refreshQueued = false;
            if (!loading && analysis != null && !IsDisposed) RefreshResults();
        }));
    }

    private void RefreshResults()
    {
        if (analysis == null) return;
        string selectedView = Selected(view), selectedSubject = Selected(subject);
        var table = BuildTable(analysis, selectedView, selectedSubject, Selected(display));
        visibleLines = table.Lines.Where(line => Contains(string.Join(" ", line.Cells), search.Text)).ToArray();
        BindGrid(results, table.Headers, visibleLines);
        details.Enabled = visibleLines.Length > 0;
        DrawChart(chart, analysis, selectedView, selectedSubject);
    }

    private static void BindGrid(RadGridView grid, string[] headers, Line[] lines)
    {
        var source = new DataTable();
        foreach (string header in headers) source.Columns.Add(header);
        foreach (var line in lines) source.Rows.Add(line.Cells);
        grid.DataSource = null;
        grid.Columns.Clear();
        grid.DataSource = source;
    }

    private static Table BuildTable(Analysis snapshot, string selectedView, string selectedSubject, string displayMode)
    {
        var rows = snapshot.Selected;
        var valid = rows.Where(row => row.Complete).ToArray();
        var byStudent = rows.GroupBy(row => row.Student.Id).OrderBy(group => group.First().Student.Name).ToArray();
        switch (selectedView)
        {
            case "Trends":
                return new Table(["Student", "First complete", "Latest complete", "Change", "Std. deviation"],
                    byStudent.Select(group =>
                    {
                        var complete = group.Where(row => row.Complete).ToArray();
                        decimal? mean = complete.Average(row => (decimal?)row.Percentage);
                        decimal? variance = complete.Average(row => (row.Percentage - mean) * (row.Percentage - mean));
                        return new Line([group.First().Student.Name, Percent(complete.FirstOrDefault()?.Percentage),
                            Percent(complete.LastOrDefault()?.Percentage), Points(Change(group)),
                            Percent(complete.Length > 1 && variance.HasValue ? (decimal)Math.Sqrt((double)variance.Value) : null)], group.Key);
                    }).ToArray());
            case "Students":
                return new Table(["Student", "Exam", "Marks / max", "Percentage", "Grade", "Result", "Rank", "Change"],
                    byStudent.SelectMany(group =>
                    {
                        decimal? change = Change(group);
                        return group.Select(row => new Line([row.Student.Name, row.Exam,
                            $"{Number(row.Total)} / {Number(row.Maximum)}", Percent(row.Complete ? row.Percentage : null),
                            GradeText(row.Grade), row.Status, row.Rank?.ToString() ?? "—", Points(change)], row.Student.Id, row.Exam));
                    }).ToArray());
            case "Subjects":
                return new Table(["Subject", "Average", "Pass rate", "Std. deviation", "Highest scorer", "Highest"],
                    SubjectNames(rows).Where(name => selectedSubject == "All subjects" || name == selectedSubject).Select(name =>
                    {
                        var entries = rows.SelectMany(row => row.Scores.Where(score => score.Paper.Name == name)
                            .Select(score => (Row: row, Score: score))).Where(entry => entry.Score.Percentage.HasValue).ToArray();
                        decimal? average = entries.Average(entry => entry.Score.Percentage);
                        var top = entries.Where(entry => entry.Score.Mark is decimal)
                            .OrderByDescending(entry => entry.Score.Percentage).FirstOrDefault();
                        decimal? variance = entries.Average(entry => (entry.Score.Percentage - average) * (entry.Score.Percentage - average));
                        return new Line([name, Percent(average), Percent(PassRate(entries.Length, entries.Count(entry => entry.Score.Status == "Pass"))),
                            Percent(variance.HasValue ? (decimal)Math.Sqrt((double)variance.Value) : null),
                            top.Row?.Student.Name ?? "—", Percent(top.Score?.Percentage)], Subject: name);
                    }).ToArray());
            case "Exams":
                return new Table(["Exam", "Selected average", "Section average", "Pass rate", "Highest", "Lowest"],
                    snapshot.Exams.Select(exam =>
                    {
                        var selected = valid.Where(row => row.Exam == exam).ToArray();
                        var values = selected.Select(row => (decimal?)row.Percentage).ToArray();
                        return new Line([exam, Percent(values.Average()),
                            Percent(snapshot.Cohort.Where(row => row.Exam == exam && row.Complete).Average(row => (decimal?)row.Percentage)),
                            Percent(PassRate(selected.Length, selected.Count(row => row.Status == "Pass"))),
                            Percent(values.Max()), Percent(values.Min())], Exam: exam);
                    }).ToArray());
            case "Detailed marks":
                return PaperTable(rows, selectedSubject == "All subjects" ? null : selectedSubject, displayMode);
            case "Insights":
                string? weakest = SubjectNames(rows).Select(name => (Name: name, Mean: rows.SelectMany(row => row.Scores)
                    .Where(score => score.Paper.Name == name).Average(score => score.Percentage)))
                    .Where(item => item.Mean.HasValue).OrderBy(item => item.Mean).FirstOrDefault().Name;
                var recommendations = new List<Line>();
                var changes = byStudent.Select(group => (Student: group.First().Student, Change: Change(group)))
                    .Where(item => item.Change.HasValue).OrderByDescending(item => item.Change).ToArray();
                if (changes.Length > 0)
                {
                    var best = changes[0];
                    var last = changes[changes.Length - 1];
                    recommendations.Add(new Line(["Best improvement", $"{best.Student.Name} · {Points(best.Change)}"], best.Student.Id));
                    if (last.Change < 0)
                        recommendations.Add(new Line(["Largest decline", $"{last.Student.Name} · {Points(last.Change)}"], last.Student.Id));
                }
                if (weakest != null) recommendations.Add(new Line(["Subject practice", $"Prioritize additional practice in {weakest}."], Subject: weakest));
                recommendations.AddRange(byStudent.Select(group => group.LastOrDefault(row => row.Complete))
                    .Where(row => row?.Status == "Fail").Select(row =>
                        new Line([row!.Student.Name, "Review failed or absent papers with the subject teachers."], row.Student.Id)));
                return new Table(["Area", "Recommendation"], recommendations.ToArray());
            default:
                var strongest = SubjectNames(rows).Select(name => (Name: name, Mean: rows.SelectMany(row => row.Scores)
                    .Where(score => score.Paper.Name == name).Average(score => score.Percentage)))
                    .Where(item => item.Mean.HasValue).OrderByDescending(item => item.Mean).FirstOrDefault();
                return new Table(["Metric", "Value"],
                [
                    new Line(["Selected students", byStudent.Length.ToString()]),
                    new Line(["Selected exams", snapshot.Exams.Length.ToString()]),
                    new Line(["Average percentage", Percent(valid.Average(row => (decimal?)row.Percentage))]),
                    new Line(["Pass rate", Percent(PassRate(valid.Length, valid.Count(row => row.Status == "Pass")))]),
                    new Line(["Highest percentage", Percent(valid.Select(row => (decimal?)row.Percentage).Max())]),
                    new Line(["Average change", Points(byStudent.Average(Change))]),
                    new Line(["Top subject", strongest.Name == null ? "—" : $"{strongest.Name} ({Percent(strongest.Mean)})"],
                        Subject: strongest.Name)
                ]);
        }
    }

    private static Table PaperTable(IEnumerable<Result> rows, string? focus, string displayMode)
    {
        bool showMarks = displayMode != "Grades only", showGrades = displayMode != "Marks only";
        var headers = new List<string> { "Student", "Exam", "Subject" };
        if (showMarks) headers.AddRange(["Mark / max", "Pass mark", "Percentage"]);
        if (showGrades) headers.Add("Grade");
        headers.Add("Status");
        return new Table(headers.ToArray(), rows.SelectMany(row => row.Scores.Where(score => focus == null || score.Paper.Name == focus)
            .Select(score =>
            {
                var values = new List<string> { row.Student.Name, row.Exam, score.Paper.Name };
                if (showMarks) values.AddRange([$"{score.Mark ?? "Not Entered"} / {Number(score.Paper.Maximum)}",
                    Number(score.Paper.Pass), Percent(score.Percentage)]);
                if (showGrades) values.Add(GradeText(score.Grade));
                values.Add(score.Status);
                return new Line(values.ToArray(), row.Student.Id, row.Exam, score.Paper.Name);
            })).ToArray());
    }

    private void DrawChart(Chart plot, Analysis snapshot, string selectedView, string selectedSubject)
    {
        plot.Series.Clear();
        plot.ChartAreas.Clear();
        plot.Legends.Clear();
        plot.Titles.Clear();
        string selectedChart = Selected(charts);
        bool analysisChart = AnalysisChartOptions.Contains(selectedChart);
        bool show = selectedChart != "Hide chart" && selectedView != "Detailed marks";
        plot.Visible = show;
        if (!show) return;
        if (analysisChart)
        {
            DrawAnalysisChart(plot, snapshot, selectedChart);
            return;
        }
        string metric = Selected(mode);
        bool bySubject = selectedView is "Subjects" or "Overview";
        bool focused = !bySubject && selectedSubject != "All subjects" && metric != "Rank";
        bool byRank = !bySubject && metric == "Rank";
        var area = new ChartArea("Marks") { AxisY = { Title = metric == "Marks" ? "Marks" : byRank ? "Rank" : "%",
            IsReversed = byRank }, AxisX = { Interval = 1 } };
        plot.ChartAreas.Add(area);
        plot.Legends.Add(new Legend { Docking = Docking.Bottom });
        Enum.TryParse(selectedChart, out SeriesChartType chartType);
        if (bySubject)
        {
            foreach (var group in snapshot.Selected.GroupBy(row => row.Student.Id))
            {
                var series = NewSeries(plot, group.First().Student.Name, chartType);
                foreach (string name in SubjectNames(snapshot.Selected).Where(name => selectedSubject == "All subjects" || name == selectedSubject))
                    AddPoint(series, name, group.SelectMany(row => row.Scores).Where(score => score.Paper.Name == name)
                        .Average(score => PaperValue(score, metric)), new Line([], group.Key, Subject: name));
            }
            return;
        }
        if (selectedView == "Exams" && !focused)
        {
            var selected = NewSeries(plot, "Selected students", chartType);
            var sectionSeries = NewSeries(plot, "Section", chartType);
            foreach (string exam in snapshot.Exams)
            {
                var drill = new Line([], Exam: exam);
                AddPoint(selected, exam, snapshot.Selected.Where(row => row.Exam == exam && row.Complete).Average(ChartValue), drill);
                AddPoint(sectionSeries, exam, snapshot.Cohort.Where(row => row.Exam == exam && row.Complete).Average(ChartValue), drill);
            }
            return;
        }
        foreach (var group in snapshot.Selected.GroupBy(row => row.Student.Id))
        {
            var series = NewSeries(plot, group.First().Student.Name, chartType);
            foreach (var row in group)
            {
                decimal? value = focused
                    ? row.Scores.Where(score => score.Paper.Name == selectedSubject).Average(score => PaperValue(score, metric))
                    : row.Complete ? ChartValue(row) : null;
                AddPoint(series, row.Exam, value, new Line([], group.Key, row.Exam, focused ? selectedSubject : null));
            }
        }
        if (selectedView == "Trends" && !focused && !byRank)
        {
            var sectionSeries = NewSeries(plot, "Section average", chartType);
            foreach (string exam in snapshot.Exams)
                AddPoint(sectionSeries, exam, snapshot.Cohort.Where(row => row.Exam == exam && row.Complete).Average(ChartValue),
                    new Line([], Exam: exam));
        }
    }

    private static decimal? PaperValue(Score score, string metric) =>
        metric != "Marks" ? score.Percentage : score.Mark is decimal mark ? mark : score.Status == "Absent" ? 0 : null;

    private decimal? ChartValue(Result row) => Selected(mode) switch
    {
        "Rank" => row.Rank, "Marks" => row.Total, _ => row.Percentage
    };

    private static Series NewSeries(Chart plot, string label, SeriesChartType chartType)
    {
        var series = new Series($"Series {plot.Series.Count + 1}")
        {
            LegendText = label, ChartType = chartType, IsXValueIndexed = true, MarkerStyle = MarkerStyle.Circle
        };
        plot.Series.Add(series);
        return series;
    }

    private static void AddPoint(Series series, string label, decimal? value, Line line)
    {
        series.Points.Add(new DataPoint { AxisLabel = label, YValues = [(double)(value ?? 0)],
            IsEmpty = !value.HasValue, Tag = line, ToolTip = $"{label}: {Number(value)}" });
    }

    private void ChartClick(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left || sender is not Chart plot) return;
        if (plot.HitTest(e.X, e.Y).Object is not DataPoint point) return;
        if (point.Tag is Line line) Drill(line);
        else if (point.Tag is ResultChartDrill drill) ShowChartResults(drill);
    }

    private void ResultDoubleClick(object? sender, GridViewCellEventArgs e) => DetailsClick(sender, EventArgs.Empty);

    private void DetailsClick(object? sender, EventArgs e)
    {
        if (results.CurrentRow?.DataBoundItem is not DataRowView row || row.Row.Table.Rows.IndexOf(row.Row) < 0) return;
        Drill(visibleLines[row.Row.Table.Rows.IndexOf(row.Row)]);
    }

    private void Drill(Line line)
    {
        if (analysis == null) return;
        var rows = analysis.Selected.Where(row => (line.Student == null || row.Student.Id == line.Student) &&
            (line.Exam == null || row.Exam == line.Exam)).ToArray();
        using var dialog = new RadForm { Text = line.Subject ?? line.Exam ?? rows.FirstOrDefault()?.Student.Name ?? "Recorded marks",
            Width = 960, Height = 600, StartPosition = FormStartPosition.CenterParent };
        var grid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            AllowDeleteRow = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var table = PaperTable(rows, line.Subject, Selected(display));
        BindGrid(grid, table.Headers, table.Lines);
        dialog.Controls.Add(grid);
        if (line.Student != null && rows.Length > 0) AddStudentPortrait(dialog, rows[0].Student);
        dialog.ShowDialog(this);
    }

    private static string[] SubjectNames(IEnumerable<Result> rows) =>
        rows.SelectMany(row => row.Scores.Select(score => score.Paper.Name)).Distinct().ToArray();

    private static decimal? Change(IEnumerable<Result> rows)
    {
        var entered = rows.Where(row => row.Complete).ToArray();
        return entered.Length > 1 ? entered.Last().Percentage - entered[0].Percentage : null;
    }

    private static decimal? PassRate(int count, int passed) => count == 0 ? null : 100m * passed / count;
    private static bool Contains(string text, string query) => text.IndexOf(query.Trim(), StringComparison.OrdinalIgnoreCase) >= 0;
    private static string Number(decimal? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "—";
    private static string Percent(decimal? value) => value.HasValue
        ? Math.Round(value.Value, 1, MidpointRounding.AwayFromZero).ToString("0.#", CultureInfo.InvariantCulture) + "%" : "—";
    private static string Points(decimal? value) => value.HasValue
        ? (value > 0 ? "+" : "") + Number(Math.Round(value.Value, 1, MidpointRounding.AwayFromZero)) + " pp" : "Needs 2 exams";
    private static string GradeText(string grade) => grade.Length == 0 ? "—" : grade;
}
