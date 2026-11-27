using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Text;
using Telerik.WinControls;
using Telerik.WinControls.UI;
using Chart = System.Windows.Forms.DataVisualization.Charting.Chart;
using ChartImageFormat = System.Windows.Forms.DataVisualization.Charting.ChartImageFormat;

namespace Institute_Management_Software;

public sealed partial class MarksAnalysis
{
    private static readonly string[] ExportHeaders = ["Student ID", "Admission number", "Student", "Class", "Section",
        "Academic year", "Exam", "Subject", "Marks", "Maximum", "Pass mark", "Percentage", "Paper grade", "Paper status",
        "Overall grade", "Overall result", "Section rank"];

    private void ExpandChart(object? sender, EventArgs e)
    {
        if (analysis is not { } snapshot || !chart.Visible) return;
        using var dialog = new RadForm
        {
            Text = $"{FeeUi.Selected(view)} chart",
            ClientSize = new Size(1050, 650),
            StartPosition = FormStartPosition.CenterParent
        };
        var expanded = new Chart { Dock = DockStyle.Fill };
        expanded.MouseClick += ChartClick;
        dialog.Controls.Add(expanded);
        DrawChart(expanded, snapshot, FeeUi.Selected(view), FeeUi.Selected(subject));
        dialog.ShowDialog(this);
    }

    private void SaveChart(object? sender, EventArgs e)
    {
        using var picker = new SaveFileDialog { Filter = "PNG image (*.png)|*.png", FileName = "Marks-Analysis-Chart.png" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try { chart.SaveImage(picker.FileName, ChartImageFormat.Png); }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            MessageBox.Show(this, error.Message, "Chart export failed", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void ReportClick(object? sender, EventArgs e)
    {
        if (analysis is not { } snapshot) return;
        using var dialog = new RadForm { Text = "Marks Analysis Report", ClientSize = new Size(930, 610),
            StartPosition = FormStartPosition.CenterParent };
        var settings = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 76, Padding = new Padding(8) };
        var output = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 43, Padding = new Padding(8) };
        var reportChart = new Panel { Dock = DockStyle.Top, Height = 122 };
        var preview = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            AllowDeleteRow = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var reportPortrait = new StudentPortrait(90) { Dock = DockStyle.Right, Width = 120, Visible = false,
            Name = "studentReportPortrait" };
        var type = Picker(settings, "Report type", ["Comparison report", "Parent progress report", "Subject analysis"], 175);
        var grouped = snapshot.Selected.GroupBy(row => row.Student.Id).Select(group => group.First().Student).ToArray();
        var scope = Picker(settings, "Student scope", new[] { "Selected students" }.Concat(grouped.Select(student =>
            $"{student.Name} ({student.Id})")), 180);
        var format = Picker(settings, "Report detail", ["Detailed", "Summary"], 105);
        var summary = Checkbox(settings, "Summary");
        var includeChart = Checkbox(settings, "Chart");
        var recommendations = Checkbox(settings, "Recommendations");
        Table document = new([], []);
        Analysis current = snapshot;
        async Task RefreshPortraitAsync()
        {
            if (dialog.IsDisposed) return;
            string? id = null;
            if (preview.CurrentRow?.DataBoundItem is DataRowView data)
            {
                int index = data.Row.Table.Rows.IndexOf(data.Row);
                if (index >= 0 && index < document.Lines.Length) id = document.Lines[index].Student;
            }
            await BindPortraitAsync(reportPortrait, id == null ? current.Selected.Select(row => row.Student).FirstOrDefault()
                : grouped.FirstOrDefault(student => student.Id == id));
        }
        void Refresh()
        {
            current = scope.SelectedIndex <= 0 ? snapshot : snapshot with
            {
                Selected = snapshot.Selected.Where(row => row.Student.Id == grouped[scope.SelectedIndex - 1].Id).ToArray()
            };
            document = BuildReport(current, type.Text, format.SelectedIndex == 0, summary.Checked, recommendations.Checked);
            BindGrid(preview, document.Headers, document.Lines);
            reportChart.Invalidate();
        }
        async Task RunOutputAsync(Func<Task> run)
        {
            output.Enabled = false;
            try { await run(); }
            finally { if (!output.IsDisposed) output.Enabled = true; }
        }
        type.SelectedIndexChanged += (_, _) => Refresh();
        scope.SelectedIndexChanged += (_, _) => Refresh();
        format.SelectedIndexChanged += (_, _) => Refresh();
        summary.ToggleStateChanged += (_, _) => Refresh();
        recommendations.ToggleStateChanged += (_, _) => Refresh();
        preview.CurrentRowChanged += async (_, _) => await RefreshPortraitAsync();
        dialog.Shown += async (_, _) => await RefreshPortraitAsync();
        includeChart.ToggleStateChanged += (_, _) => reportChart.Visible = includeChart.Checked;
        reportChart.Paint += (_, e) => DrawReportChart(e.Graphics, new RectangleF(12, 4,
            Math.Max(1, reportChart.ClientSize.Width - 24), reportChart.ClientSize.Height - 8), current, reportChart.Font);
        ActionButton(output, "CSV", async () => await RunOutputAsync(() => SaveOutputAsync(dialog, "csv", current, type.Text, document, includeChart.Checked)));
        ActionButton(output, "Excel", async () => await RunOutputAsync(() => SaveOutputAsync(dialog, "xlsx", current, type.Text, document, includeChart.Checked)));
        ActionButton(output, "PDF", async () => await RunOutputAsync(() => SaveOutputAsync(dialog, "pdf", current, type.Text, document, includeChart.Checked)));
        ActionButton(output, "Print Preview", async () => await RunOutputAsync(() => PrintReportAsync(dialog, current, type.Text, document, includeChart.Checked)));
        dialog.Controls.Add(preview);
        dialog.Controls.Add(reportPortrait);
        dialog.Controls.Add(reportChart);
        dialog.Controls.Add(settings);
        dialog.Controls.Add(output);
        Refresh();
        dialog.ShowDialog(this);
    }

    private static RadDropDownList Picker(Control container, string label, IEnumerable<string> options, int width)
    {
        var wrapper = new Panel { Width = width, Height = 49 };
        var caption = new RadLabel { Text = label, Dock = DockStyle.Top };
        var picker = new RadDropDownList { Dock = DockStyle.Bottom, DropDownStyle = RadDropDownStyle.DropDownList };
        FeeUi.SetOptions(picker, options);
        wrapper.Controls.Add(picker);
        wrapper.Controls.Add(caption);
        container.Controls.Add(wrapper);
        return picker;
    }

    private static RadCheckBox Checkbox(Control container, string label)
    {
        var input = new RadCheckBox { Text = label, Checked = true, AutoSize = true, Margin = new Padding(6, 24, 3, 0) };
        container.Controls.Add(input);
        return input;
    }

    private static void ActionButton(Control panel, string label, Action click)
    {
        var button = new RadButton { Text = label, AutoSize = true };
        button.Click += (_, _) => click();
        panel.Controls.Add(button);
    }

    private static Table BuildReport(Analysis current, string type, bool detailed, bool summary, bool recommendations)
    {
        var entries = new List<Line>();
        void Append(string group, Table table)
        {
            entries.AddRange(table.Lines.Select(line => new Line([group, line.Cells[0],
                string.Join(" · ", line.Cells.Skip(1).Select((value, index) => $"{table.Headers[index + 1]}: {value}"))], line.Student)));
        }

        if (summary) Append("Summary", BuildTable(current, "Overview", "", ""));
        if (type == "Subject analysis")
            Append("Subject", BuildTable(current, "Subjects", "All subjects", ""));
        else
            Append(type == "Parent progress report" ? "Progress" : "Comparison", BuildTable(current, "Students", "", ""));
        if (detailed) Append("Paper", PaperTable(current.Selected, null, "Marks and grades"));
        if (recommendations) Append("Recommendation", BuildTable(current, "Insights", "", ""));
        entries.Add(new Line(["Method", "Complete results", "Percentages use applicable maximum marks. Section rank uses competition ranking by total. Change is in percentage points."]));
        return new Table(["Group", "Item", "Results"], entries.ToArray());
    }

    private static IEnumerable<object[]> ExportRows(Analysis snapshot) => snapshot.Selected.SelectMany(row =>
        row.Scores.Select(score => new object[] { row.Student.Id, row.Student.Admission, row.Student.Name,
            snapshot.Course, snapshot.Section, snapshot.Year, row.Exam, score.Paper.Name, score.Mark ?? "Not Entered",
            score.Paper.Maximum, score.Paper.Pass, score.Percentage.HasValue ?
                (object)Math.Round(score.Percentage.Value, 1, MidpointRounding.AwayFromZero) : "",
            GradeText(score.Grade), score.Status, GradeText(row.Grade), row.Status, (object?)row.Rank ?? "" }));

    private async Task SaveOutputAsync(Control owner, string extension, Analysis snapshot, string title, Table reportTable, bool includeChart)
    {
        using var dialog = new SaveFileDialog { FileName = $"Marks-Analysis.{extension}", DefaultExt = extension,
            Filter = $"{extension.ToUpperInvariant()} (*.{extension})|*.{extension}" };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return;
        try
        {
            if (extension != "pdf")
                WriteOutput(dialog.FileName, extension, snapshot, title, reportTable, includeChart);
            else
            {
                var portraits = await LoadReportPortraitsAsync(owner, snapshot, reportTable);
                if (!owner.IsDisposed) WriteReportPdf(dialog.FileName, snapshot, title, reportTable, includeChart, portraits);
            }
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            if (!owner.IsDisposed) MessageBox.Show(owner, error.Message, "Export failed", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static void WriteOutput(string path, string extension, Analysis snapshot, string title, Table reportTable, bool includeChart)
    {
        switch (extension)
        {
            case "csv":
                File.WriteAllLines(path, new[] { ExportHeaders }.Concat(ExportRows(snapshot).Select(row =>
                    row.Select(cell => Convert.ToString(cell, CultureInfo.InvariantCulture) ?? "").ToArray()))
                    .Select(row => string.Join(",", row.Select(FeeReportExport.CsvCell))), new UTF8Encoding(true));
                break;
            case "xlsx":
                var columns = ExportHeaders.Select((header, i) => (Key: i.ToString(), Header: header)).ToArray();
                var rows = ExportRows(snapshot).Select(row => row.Select((value, i) => (Value: value, Index: i.ToString()))
                    .ToDictionary(pair => pair.Index, pair => pair.Value)).ToArray();
                FeeReportExport.Excel(path, new FeeReportExport.Worksheet("Marks Analysis", columns, rows));
                break;
            case "pdf":
                WriteReportPdf(path, snapshot, title, reportTable, includeChart, new());
                break;
        }
    }

    private static void WriteReportPdf(string path, Analysis snapshot, string title, Table table, bool includeChart,
        Dictionary<string, ReportPortrait> portraits)
    {
        int index = 0;
        var rendered = new HashSet<string>(StringComparer.Ordinal);
        FeeReportExport.PdfPages(path, 842, 595, (page, graphics, _) =>
        {
            if (page > 0 && index >= table.Lines.Length) return false;
            var state = graphics.Save();
            try
            {
                graphics.PageUnit = GraphicsUnit.Point;
                DrawReport(graphics, new RectangleF(32, 26, 778, 543), title, snapshot, table, ref index,
                    includeChart && page == 0, portraits, rendered);
            }
            finally { graphics.Restore(state); }
            return true;
        });
    }

    private async Task PrintReportAsync(Control owner, Analysis snapshot, string title, Table table, bool includeChart)
    {
        using var document = new PrintDocument { DocumentName = "Marks Analysis" };
        if (!document.PrinterSettings.IsValid)
        {
            MessageBox.Show(owner, "Set a printer in Windows to preview this report.");
            return;
        }
        document.DefaultPageSettings.Landscape = true;
        document.DefaultPageSettings.Margins = new Margins(40, 40, 40, 40);
        var portraits = await LoadReportPortraitsAsync(owner, snapshot, table);
        if (owner.IsDisposed) return;
        int index = 0;
        var rendered = new HashSet<string>(StringComparer.Ordinal);
        document.BeginPrint += (_, _) => { index = 0; rendered.Clear(); };
        document.PrintPage += (_, page) =>
        {
            DrawReport(page.Graphics, page.MarginBounds, title, snapshot, table, ref index, includeChart && index == 0,
                portraits, rendered);
            page.HasMorePages = index < table.Lines.Length;
        };
        using var preview = new PrintPreviewDialog { Document = document, Width = 990, Height = 720 };
        preview.ShowDialog(owner);
    }

    private static void DrawReport(Graphics graphics, RectangleF bounds, string title, Analysis snapshot, Table table,
        ref int index, bool includeChart, Dictionary<string, ReportPortrait> portraits, HashSet<string> rendered)
    {
        using var heading = new Font("Segoe UI", 16, FontStyle.Bold);
        using var font = new Font("Segoe UI", 9);
        graphics.DrawString(title, heading, Brushes.MidnightBlue, bounds.Left, bounds.Top);
        graphics.DrawString($"{snapshot.Course} · Section {snapshot.Section} · {snapshot.Year}",
            font, Brushes.Black, bounds.Left, bounds.Top + 32);
        float y = bounds.Top + 56;
        if (includeChart && bounds.Height > 235)
        {
            DrawReportChart(graphics, new RectangleF(bounds.Left, y, bounds.Width, 110), snapshot, font);
            y += 115;
        }

        int start = index;
        while (index < table.Lines.Length)
        {
            var line = table.Lines[index];
            string[] cells = line.Cells;
            string entry = $"{cells[0]} · {cells[1]}    {cells[2]}";
            ReportPortrait? portrait = null;
            if (line.Student != null && !rendered.Contains(line.Student))
                portraits.TryGetValue(line.Student, out portrait);
            int inset = portrait == null ? 7 : 44;
            var size = graphics.MeasureString(entry, font, Math.Max(1, (int)bounds.Width - inset - 7));
            float height = Math.Max(size.Height + 10, portrait == null ? 0 : 40);
            if (y + height > bounds.Bottom && index > start) break;
            if (y + height > bounds.Bottom && includeChart) return;
            if (y + height > bounds.Bottom) height = bounds.Bottom - y;
            if (index % 2 == 0) graphics.FillRectangle(Brushes.AliceBlue, bounds.Left, y, bounds.Width, height);
            if (portrait != null)
            {
                DrawReportPortrait(graphics, new RectangleF(bounds.Left + 5, y + 3, 32, Math.Min(34, height - 6)), font, portrait);
                rendered.Add(portrait.Student.Id);
            }
            graphics.DrawString(entry, font, Brushes.Black,
                new RectangleF(bounds.Left + inset, y + 5, Math.Max(1, bounds.Width - inset - 7), Math.Max(1, height - 5)));
            y += height;
            index++;
        }
    }

    private static void DrawReportChart(Graphics graphics, RectangleF bounds, Analysis snapshot, Font font)
    {
        var complete = snapshot.Selected.Where(row => row.Complete).ToLookup(row => row.Exam);
        graphics.DrawString("Selected average by exam", font, Brushes.Black, bounds.Left, bounds.Top);
        float cell = bounds.Width / Math.Max(1, snapshot.Exams.Length);
        for (int i = 0; i < snapshot.Exams.Length; i++)
        {
            string exam = snapshot.Exams[i];
            float x = bounds.Left + cell * i;
            decimal? average = complete[exam].Average(row => (decimal?)row.Percentage);
            float height = (float)Math.Min(100, Math.Max(0, average ?? 0)) * .6f;
            if (height > 0) graphics.FillRectangle(Brushes.RoyalBlue, x, bounds.Top + 80 - height, Math.Max(1, cell - 5), height);
            graphics.DrawString($"{exam} {Percent(average)}", font, Brushes.Black,
                new RectangleF(x, bounds.Top + 81, cell, 29));
        }
    }
}
