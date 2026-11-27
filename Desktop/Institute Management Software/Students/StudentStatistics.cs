using System.Data;
using System.Drawing;
using System.Drawing.Printing;
using System.Text;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.StudentStatisticsData;

namespace Institute_Management_Software;

public sealed partial class StudentStatistics : RadForm
{
    private bool busy;
    private DataTable? matrix;
    private Overview? overview;
    private string sectionsFor = "";
    private string operationsSectionsFor = "";

    public StudentStatistics() => InitializeComponent();

    private async void StatisticsShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        LoadCommandLayout();
        UpdateCommandFilterVisibility();
        await RefreshOverviewAsync();
    }

    private async void RefreshClick(object? sender, EventArgs e) => await RefreshOverviewAsync();

    private Task RefreshOverviewAsync() => RunAsync(async () =>
    {
        string course = Selection(segmentCourse);
        string selectedOperationsCourse = Selection(operationsCourse);
        string category = Selection(matrixCategory);
        ClearOverview();
        overview = await LoadOverviewAsync();
        if (IsDisposed) return;
        metricsGrid.DataSource = overview.Metrics;
        Fill(segmentCourse, "Select course", overview.Courses, course);
        Fill(operationsCourse, "All Courses", overview.Courses, selectedOperationsCourse);
        academicYearDisplay.Text = overview.CurrentYear.Length == 0
            ? "Academic year unavailable"
            : $"Academic year {overview.CurrentYear}";
        if (operationsSection.Items.Count == 0) Fill(operationsSection, "All Sections", []);
        Fill(matrixCategory, "All Categories", overview.Categories, category);
        Fill(distributionGroup, "All distributions", overview.Distributions.Select(item => item.Group).Distinct().ToArray(),
            Selection(distributionGroup));
        FilterDistributions();
        RenderChart(categoryChart, overview.Distributions.Where(item => item.Group == "Category"), SeriesChartType.Column);
        await UpdateSegmentAsync();
        if (!IsDisposed && IsCommandCenterPage) await RefreshCommandCenterAsync();
        if (!IsDisposed) status.Text = $"Updated {DateTime.Now:t}";
    });

    private void ClearOverview()
    {
        overview = null;
        metricsGrid.DataSource = null;
        distributionGrid.DataSource = null;
        segmentMetrics.DataSource = null;
        segmentGrid.DataSource = null;
        genderChart.Series.Clear();
        categoryChart.Series.Clear();
        overviewStrengthChart.Series.Clear();
    }

    private async void SegmentChanged(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(UpdateSegmentAsync);
    }

    private async Task UpdateSegmentAsync()
    {
        string course = Selection(segmentCourse);
        if (course != sectionsFor)
        {
            var sections = course.Length == 0 ? [] : await LoadSectionsAsync(course);
            if (IsDisposed) return;
            Fill(segmentSection, "All Sections", sections);
            sectionsFor = course;
        }
        segmentMetrics.DataSource = null;
        segmentGrid.DataSource = null;
        if (course.Length == 0)
        {
            segmentStatus.Text = "Select a course to view its statistics.";
            return;
        }
        string section = Selection(segmentSection);
        var result = await LoadSegmentAsync(course, section);
        if (IsDisposed) return;
        segmentMetrics.DataSource = result.Metrics;
        segmentGrid.DataSource = result.Distributions;
        segmentStatus.Text = $"{course}{(section.Length == 0 ? "" : " / " + section)}";
    }

    private void DistributionChanged(object? sender, EventArgs e)
    {
        if (!busy) FilterDistributions();
    }

    private void FilterDistributions()
    {
        string group = Selection(distributionGroup);
        distributionGrid.DataSource = overview?.Distributions
            .Where(item => group.Length == 0 || item.Group == group).ToArray();
    }

    private async void MatrixClick(object? sender, EventArgs e)
    {
        int start = (int)minimumAge.Value, end = (int)maximumAge.Value;
        if (start > end)
        {
            status.Text = "Start age must be no greater than end age.";
            return;
        }
        await RunAsync(async () =>
        {
            matrix = null;
            matrixGrid.DataSource = null;
            matrixGrid.Columns.Clear();
            var table = await LoadMatrixAsync(start, end, matrixDate.Value.Date, Selection(matrixCategory));
            if (IsDisposed) return;
            matrixGrid.BeginUpdate();
            try
            {
                foreach (DataColumn column in table.Columns)
                {
                    matrixGrid.Columns.Add(new GridViewTextBoxColumn
                    {
                        Name = column.ColumnName, FieldName = column.ColumnName, HeaderText = column.ColumnName,
                        Width = column.Ordinal == 0 ? 76 : 136, IsPinned = column.Ordinal == 0
                    });
                }
                matrixGrid.DataSource = table;
            }
            finally { matrixGrid.EndUpdate(); }
            matrix = table;
            status.Text = $"{table.Rows.Count - 1:N0} age groups";
        });
    }

    private void MatrixFilterChanged(object? sender, EventArgs e)
    {
        matrix = null;
        matrixGrid.DataSource = null;
        exportMatrix.Enabled = false;
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        if (matrix == null) return;
        using var dialog = new SaveFileDialog { Filter = "CSV file (*.csv)|*.csv", FileName = "age-wise-matrix.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            SaveQuotedCsv(dialog.FileName, matrix, "age");
            status.Text = "Age-wise matrix exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { status.Text = error.Message; }
    }

    private static void SaveQuotedCsv(string path, DataTable table, string? firstHeader = null)
    {
        static string Csv(string value) => "\"" + value.Replace("\"", "\"\"") + "\"";
        var lines = new List<string>
        {
            string.Join(",", table.Columns.Cast<DataColumn>()
                .Select(column => Csv(column.Ordinal == 0 && firstHeader != null ? firstHeader : column.ColumnName)))
        };
        foreach (DataRow row in table.Rows)
            lines.Add(string.Join(",", row.ItemArray.Select(value => Csv(Convert.ToString(value) ?? ""))));
        File.WriteAllText(path, string.Join("\n", lines), new UTF8Encoding(false));
    }

    private async void BirthdayChanged(object? sender, EventArgs e)
    {
        if (!busy && tabs.SelectedPage == birthdayPage) await RefreshBirthdaysAsync();
    }

    private async void PageChanged(object? sender, EventArgs e)
    {
        UpdateCommandFilterVisibility();
        if (!busy && IsCommandCenterPage) await RunAsync(RefreshCommandCenterAsync);
        if (!busy && tabs.SelectedPage == birthdayPage) await RefreshBirthdaysAsync();
    }

    private void UpdateCommandFilterVisibility()
    {
        operationsFilters.Visible = IsCommandCenterPage;
        layout.RowStyles[1].Height = IsCommandCenterPage ? 40 : 0;
    }

    private bool IsCommandCenterPage => tabs.SelectedPage == overviewPage || tabs.SelectedPage == operationsPage ||
        tabs.SelectedPage == academicsPage || tabs.SelectedPage == admissionsPage ||
        tabs.SelectedPage == campusSystemPage || tabs.SelectedPage == actionCenterPage;

    private async void CommandFilterChanged(object? sender, EventArgs e)
    {
        if (!busy && IsCommandCenterPage) await RunAsync(RefreshCommandCenterAsync);
    }

    private async Task RefreshCommandCenterAsync()
    {
        string course = Selection(operationsCourse);
        if (course != operationsSectionsFor)
        {
            var sections = course.Length == 0 ? [] : await LoadSectionsAsync(course);
            if (IsDisposed) return;
            Fill(operationsSection, "All Sections", sections);
            operationsSectionsFor = course;
        }
        string section = Selection(operationsSection);
        string year = overview?.CurrentYear ?? "";
        if (tabs.SelectedPage == overviewPage)
            await RefreshScopedOverviewAsync(course, section, year);
        else if (tabs.SelectedPage == academicsPage)
            await RefreshAcademicsAsync(course, section, year);
        else if (tabs.SelectedPage == admissionsPage)
            await RefreshAdmissionsAsync();
        else if (tabs.SelectedPage == campusSystemPage)
            await RefreshCampusSystemAsync();
        else if (tabs.SelectedPage == actionCenterPage)
            await RefreshActionCenterAsync(course, section, year);
        else
            await RefreshOperationsAsync(course, section, year);
    }

    private async Task RefreshScopedOverviewAsync(string course, string section, string year)
    {
        if (overview == null) return;
        metricsGrid.DataSource = null;
        genderChart.Series.Clear();
        overviewStrengthChart.Series.Clear();
        var scope = await LoadOperationsAsync(course, section, year);
        if (IsDisposed || overview == null) return;
        var metrics = overview.Metrics.Select(metric => metric.MetricName switch
        {
            "Total Students" => new Metric(metric.MetricName, scope.TotalStudents.ToString("N0")),
            "Male" => new Metric(metric.MetricName, scope.MaleStudents.ToString("N0")),
            "Female" => new Metric(metric.MetricName, scope.FemaleStudents.ToString("N0")),
            _ => metric
        });
        metricsGrid.DataSource = metrics.Concat(new Metric[]
        {
            new("Classes Active", scope.ClassStrength.Length.ToString("N0")),
            new("Sections Active", scope.SectionsActive.ToString("N0")),
            new("Male Share", scope.TotalStudents == 0 ? "—" : $"{scope.MaleStudents / scope.TotalStudents:P1}"),
            new("Fee Assigned", $"₹{scope.AssignedFees:N2}"),
            new("Fee Pending", $"₹{scope.PendingFees:N2}"),
            new("Completeness", $"{scope.QualityFraction:P1}")
        }).ToArray();
        RenderChart(genderChart, [("Male", scope.MaleStudents), ("Female", scope.FemaleStudents)], SeriesChartType.Doughnut);
        RenderChart(overviewStrengthChart, scope.ClassStrength, SeriesChartType.Column);
    }

    private async Task RefreshOperationsAsync(string course, string section, string year)
    {
        operationsMetrics.DataSource = null;
        recentActivityGrid.DataSource = null;
        dataQualityGrid.DataSource = null;
        classStrengthChart.Series.Clear();
        paymentModeChart.Series.Clear();
        var operations = await LoadOperationsAsync(course, section, year);
        if (IsDisposed) return;
        operationsMetrics.DataSource = operations.Metrics;
        recentActivityGrid.DataSource = operations.Activity;
        dataQualityGrid.DataSource = operations.Quality;
        RenderChart(classStrengthChart, operations.ClassStrength, SeriesChartType.Column);
        RenderChart(paymentModeChart, operations.PaymentModes, SeriesChartType.Doughnut);
    }

    private async Task RefreshAcademicsAsync(string course, string section, string year)
    {
        academicMetrics.DataSource = null;
        academicInsights.DataSource = null;
        attendanceHealthChart.Series.Clear();
        examOverviewChart.Series.Clear();
        var academics = await LoadAcademicsAsync(course, section, year);
        if (IsDisposed) return;
        academicMetrics.DataSource = academics.Metrics;
        academicInsights.DataSource = academics.Insights;
        RenderChart(attendanceHealthChart,
            [("Present %", academics.AttendancePercent), ("Absent %", 100 - academics.AttendancePercent)],
            SeriesChartType.Doughnut);
        RenderChart(examOverviewChart, [("Average Marks", academics.AverageMarks), ("Needs Attention", academics.NeedsAttention)],
            SeriesChartType.Column);
    }

    private async Task RefreshAdmissionsAsync()
    {
        admissionsMetrics.DataSource = null;
        lostReasonsGrid.DataSource = null;
        parentCommunicationGrid.DataSource = null;
        leadStageChart.Series.Clear();
        leadSourceChart.Series.Clear();
        lostReasonsTitle.Text = "Lost Reasons";
        var admissions = await LoadAdmissionsAsync();
        if (IsDisposed) return;
        admissionsMetrics.DataSource = admissions.Metrics;
        lostReasonsGrid.DataSource = admissions.LostReasons;
        parentCommunicationGrid.DataSource = admissions.ParentCommunication;
        if (admissions.LostReasons.Length == 0) lostReasonsTitle.Text = "Lost Reasons  ·  No lost reason data";
        RenderChart(leadStageChart, admissions.LeadStages, SeriesChartType.Column);
        RenderChart(leadSourceChart, admissions.LeadSources, SeriesChartType.Doughnut);
    }

    private async Task RefreshCampusSystemAsync()
    {
        campusSystemMetrics.DataSource = null;
        systemDetails.DataSource = null;
        systemHealthChart.Series.Clear();
        campusMixChart.Series.Clear();
        var campus = await LoadCampusSystemAsync();
        if (IsDisposed) return;
        campusSystemMetrics.DataSource = campus.Metrics;
        systemDetails.DataSource = campus.Details;
        RenderChart(systemHealthChart, campus.Disk, SeriesChartType.Doughnut);
        RenderChart(campusMixChart, campus.Campus, SeriesChartType.Column);
    }

    private async Task RefreshActionCenterAsync(string course, string section, string year)
    {
        actionCenterGrid.DataSource = null;
        var operations = LoadOperationsAsync(course, section, year);
        var admissions = LoadAdmissionsAsync();
        await Task.WhenAll(operations, admissions);
        if (!IsDisposed) actionCenterGrid.DataSource = DescribeActions(await operations, await admissions);
    }

    private void PreviewAsAdminClick(object? sender, EventArgs e) => tabs.SelectedPage = operationsPage;

    private void LoadCommandLayout()
    {
        try
        {
            string? path = CommandLayoutPath();
            compactCommandLayout.IsChecked = File.Exists(path) && File.ReadAllText(path!) == "compact";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            compactCommandLayout.IsChecked = false;
        }
    }

    private static string? CommandLayoutPath() => Path.ChangeExtension(WorkspacePreferences.CurrentScope(), ".statistics-layout");

    private void SaveCommandLayoutClick(object? sender, EventArgs e)
    {
        string? path = CommandLayoutPath();
        if (path == null)
        {
            status.Text = "Configure database settings to save the layout.";
            return;
        }
        string temporary = path + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(temporary, compactCommandLayout.IsChecked ? "compact" : "standard");
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
            status.Text = "Statistics layout saved.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { status.Text = error.Message; }
        finally
        {
            try { File.Delete(temporary); }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
        }
    }

    private void CompactCommandLayoutChanged(object? sender, EventArgs e)
    {
        int height = compactCommandLayout.IsChecked ? 18 : 24;
        foreach (var grid in new[] { metricsGrid, operationsMetrics, recentActivityGrid, dataQualityGrid, academicMetrics,
            academicInsights, admissionsMetrics, lostReasonsGrid, parentCommunicationGrid, campusSystemMetrics,
            systemDetails, actionCenterGrid })
            grid.TableElement.RowHeight = height;
    }

    private async Task<RawMetric[]> LoadReportAsync(bool raw = false)
    {
        string course = Selection(operationsCourse);
        string section = Selection(operationsSection);
        string year = overview?.CurrentYear ?? "";
        var operations = LoadOperationsAsync(course, section, year);
        var academics = LoadAcademicsAsync(course, section, year);
        var admissions = LoadAdmissionsAsync();
        var campus = LoadCampusSystemAsync();
        await Task.WhenAll(operations, academics, admissions, campus);
        if (raw)
        {
            return (await operations).Raw.Where(row => row.Section != "quality")
                .Concat((await academics).Raw).Concat((await admissions).Raw).Concat((await campus).Raw)
                .Concat((await operations).Raw.Where(row => row.Section == "quality")).ToArray();
        }
        return new[]
        {
            ("Operations", (await operations).Metrics),
            ("Academics", (await academics).Metrics),
            ("Admissions", (await admissions).Metrics),
            ("Parent & Communication", (await admissions).ParentCommunication),
            ("Campus & System", (await campus).Metrics),
            ("Data Quality", (await operations).Quality)
        }.SelectMany(group => group.Item2.Select(metric => new RawMetric(group.Item1, metric.MetricName, metric.Value))).ToArray();
    }

    private async void ExportCommandCsvClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        using var dialog = new SaveFileDialog
        {
            Filter = "CSV file (*.csv)|*.csv",
            FileName = "statistics-command-center.csv"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var rows = await LoadReportAsync(raw: true);
        if (IsDisposed) return;
        var report = new DataTable();
        report.Columns.Add("Section");
        report.Columns.Add("Metric");
        report.Columns.Add("Value");
        foreach (var row in rows) report.Rows.Add(row.Section, row.Metric, row.Value);
        SaveQuotedCsv(dialog.FileName, report);
        status.Text = "Statistics CSV exported.";
    });

    private async void PreviewCommandPdfClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var rows = await LoadReportAsync();
        if (IsDisposed) return;
        using var document = new PrintDocument { DocumentName = "Institutional Intelligence" };
        using var titleFont = new Font("Segoe UI", 15, FontStyle.Bold);
        using var rowFont = new Font("Segoe UI", 10);
        int rowIndex = 0;
        document.BeginPrint += (_, _) => rowIndex = 0;
        document.PrintPage += (_, page) =>
        {
            var area = page.MarginBounds;
            float step = rowFont.GetHeight(page.Graphics) + 9;
            float y = area.Top;
            page.Graphics.DrawString("Institutional Intelligence", titleFont, Brushes.Black, area.Left, y);
            y += titleFont.GetHeight(page.Graphics) + 14;
            DrawReportRow(page.Graphics, area, y, step, rowFont, "Section", "Metric", "Value");
            y += step;
            while (rowIndex < rows.Length && y + step <= area.Bottom)
            {
                var row = rows[rowIndex++];
                DrawReportRow(page.Graphics, area, y, step, rowFont, row.Section, row.Metric, row.Value);
                y += step;
            }
            page.HasMorePages = rowIndex < rows.Length;
        };
        if (!document.PrinterSettings.IsValid)
        {
            status.Text = "A Windows printer is required for PDF preview.";
            return;
        }
        using var preview = new PrintPreviewDialog { Document = document, Width = 950, Height = 740 };
        preview.ShowDialog(this);
    });

    private static void DrawReportRow(Graphics graphics, Rectangle area, float y, float height, Font font,
        string section, string metric, string value)
    {
        float first = area.Width * .26f;
        float second = area.Width * .39f;
        graphics.DrawString(section, font, Brushes.Black, new RectangleF(area.Left, y, first - 5, height));
        graphics.DrawString(metric, font, Brushes.Black, new RectangleF(area.Left + first, y, second - 5, height));
        graphics.DrawString(value, font, Brushes.Black, new RectangleF(area.Left + first + second, y, area.Width - first - second, height));
    }

    private Task RefreshBirthdaysAsync() => RunAsync(async () =>
    {
        birthdayGrid.DataSource = null;
        birthdayCount.Text = "Loading birthdays...";
        var rows = await LoadBirthdaysAsync(birthdayDate.Value.Date);
        if (IsDisposed) return;
        birthdayGrid.DataSource = rows;
        birthdayCount.Text = $"{rows.Length:N0} Birthdays";
    });

    private async Task RunAsync(Func<Task> action)
    {
        if (busy || IsDisposed) return;
        busy = true;
        refresh.Enabled = tabs.Enabled = exportCommandCsv.Enabled = previewCommandPdf.Enabled = false;
        operationsFilters.Enabled = false;
        status.Text = "Loading local statistics...";
        try
        {
            await action();
            if (!IsDisposed && status.Text == "Loading local statistics...") status.Text = "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                tabs.Enabled = true;
                operationsFilters.Enabled = true;
                exportCommandCsv.Enabled = previewCommandPdf.Enabled = true;
                segmentSection.Enabled = Selection(segmentCourse).Length > 0;
                operationsSection.Enabled = Selection(operationsCourse).Length > 0;
                exportMatrix.Enabled = matrix != null;
                if (birthdayCount.Text == "Loading birthdays...") birthdayCount.Text = "Birthdays unavailable";
                refresh.Enabled = true;
            }
        }
    }

    private static string Selection(RadDropDownList field) => Convert.ToString(field.SelectedItem?.Value) ?? "";

    private static void Fill(RadDropDownList field, string any, string[] options, string selected = "")
    {
        field.Items.Clear();
        field.Items.Add(new RadListDataItem(any, ""));
        foreach (string value in options) field.Items.Add(new RadListDataItem(value, value));
        field.SelectedItem = field.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? field.Items[0];
    }

    private static void RenderChart(Chart chart, IEnumerable<Distribution> values, SeriesChartType style) =>
        RenderChart(chart, values.Where(item => item.Count > 0).Select(item => (item.Label, (decimal)item.Count)), style);

    private static void RenderChart(Chart chart, IEnumerable<(string Label, decimal Count)> values, SeriesChartType style)
    {
        chart.Series.Clear();
        var rows = values.ToArray();
        if (rows.Length == 0) return;
        var series = new Series { ChartType = style, IsValueShownAsLabel = true };
        foreach (var row in rows)
        {
            int index = series.Points.AddY((double)row.Count);
            series.Points[index].AxisLabel = row.Label;
            series.Points[index].LegendText = row.Label;
        }
        chart.Series.Add(series);
    }
}
