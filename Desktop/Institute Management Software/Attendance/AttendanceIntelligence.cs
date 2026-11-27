using System.Data;
using System.Globalization;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.AttendanceIntelligenceData;
using AttendancePoint = Institute_Management_Software.AttendanceIntelligenceData.Point;

namespace Institute_Management_Software;

public sealed partial class AttendanceIntelligence : RadForm
{
    private Options options = new("", [], [], false);
    private Snapshot? snapshot;
    private bool changing;
    private bool busy;

    public AttendanceIntelligence() => InitializeComponent();

    private async void IntelligenceShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        await RunAsync(async () =>
        {
            options = await LoadOptionsAsync();
            if (IsDisposed) return;
            ResetFields();
            if (Take(year).Length > 0) await ApplyAsync();
            else status.Text = "Configure an academic year before loading attendance.";
        });
    }

    private void ResetFields()
    {
        changing = true;
        Set(mode,"", [("Period-wise attendance","period_wise"),("Day totals · monthly register","month_wise")]);
        mode.SelectedIndex = options.Monthly ? 2 : 1;
        Set(year,"Select academic year",options.Years.Select(value=>(value,value)),options.Year);
        if (year.SelectedIndex==0 && year.Items.Count>1) year.SelectedIndex=1;
        Set(course,"All classes",options.Choices.Select(item=>item.Course).Distinct().Select(value=>(value,value)));
        BindSections("");
        Set(month,"Whole session",Enumerable.Range(0,12).Select(index=>(index+5)%12+1)
            .Select(value=>(CultureInfo.InvariantCulture.DateTimeFormat.GetMonthName(value),value.ToString(CultureInfo.InvariantCulture))));
        from.NullableValue=through.NullableValue=null;
        Set(kind,"All students",[("At risk","attention"),("Critical","critical"),("Perfect attendance","perfect"),
            ("Has absences","missed"),("Eligible students","eligible"),("Unrecorded","unrecorded"),
            ("Repeated periods","repeat"),("Deteriorating","deteriorating")]);
        Set(output,"",[("CSV","csv"),("Excel","xlsx")]);
        output.SelectedIndex=1;
        Set(auditMode,"Workflow audit events",[("Correction requests","corrections")]);
        Set(auditState,"All statuses",[("Pending","pending"),("Approved","approved"),("Rejected","rejected")]);
        auditSearch.Text="";
        search.Text="";
        changing=false;
    }

    private void BindSections(string selected) => Set(section,"All sections",options.Choices
        .Where(item=>Take(course).Length==0 || item.Course==Take(course)).Select(item=>item.Section)
        .Where(item=>item.Length>0).Distinct().OrderBy(item=>item).Select(value=>(value,value)),selected);

    private async void ApplyClick(object? sender,EventArgs e) => await RunAsync(ApplyAsync);
    private async void ResetClick(object? sender,EventArgs e)
    {
        if (busy) return;
        ResetFields();
        await RunAsync(ApplyAsync);
    }
    private void CourseChanged(object? sender,EventArgs e)
    {
        if (!changing) BindSections("");
    }

    private async Task ApplyAsync()
    {
        Snapshot loaded = await LoadAsync(ReadScope());
        if (IsDisposed) return;
        snapshot=loaded;
        var scope=loaded.Scope;
        scopeText.Text=$"{scope.Year}   ·   {(scope.Course.Length==0?"All classes":scope.Course)}   ·   " +
            $"{(scope.Section.Length==0?"All sections":scope.Section)}   ·   {(scope.Monthly?"Monthly day totals":"Saved period register")}";
        status.Text=loaded.Overall.Working==0 ? "No usable saved attendance in this scope." : "";
        Render();
        currentAuditPage=1;
        await LoadAuditPageAsync();
    }

    private Scope ReadScope() => new(Take(year),Take(course),Take(section),int.TryParse(Take(month),out int value)?value:0,
        from.NullableValue?.Date,through.NullableValue?.Date,Take(mode)=="month_wise");

    private void Render()
    {
        if (snapshot is not { } data) return;
        var overall=data.Overall;
        string units=data.Scope.Monthly ? "Days" : "Periods";
        overallKpi.Text=$"Overall Attendance  {Rate(overall.Rate)}";
        recordedKpi.Text=$"Recorded {units}  {Number(overall.Working)}";
        riskKpi.Text=$"At-risk Students  {data.Students.Count(student=>student.Rate<data.Thresholds.Watch)}";
        perfectKpi.Text=$"Perfect Attendance  {data.Students.Count(student=>student.Working>0 && student.Absent==0)}";
        missedKpi.Text=$"Missed {units}  {Number(overall.Absent)}";
        eligibleKpi.Text=$"Eligible Students  {data.Students.Count(student=>student.Working>0)}";
        string[] totals=["Scope","Recorded","Present","Absent","Attendance"];
        var classes=data.Students.GroupBy(student=>(student.Course,student.Section)).Select(group=>
            Summarize($"{group.Key.Course} · {group.Key.Section}",group.SelectMany(student=>student.Evidence))).ToArray();
        var evidence=data.Students.SelectMany(student=>student.Evidence).ToArray();
        DateTime start=AttendanceIntelligenceData.Validate(data.Scope);
        var months=Enumerable.Range(0,12).Select(start.AddMonths).Where(date=>
            (data.Scope.Month==0 || data.Scope.Month==date.Month) &&
            (!data.Scope.From.HasValue || date.AddMonths(1)>data.Scope.From) &&
            (!data.Scope.Through.HasValue || date<=data.Scope.Through))
            .Select(date=>Summarize(date.ToString("MMM yyyy",CultureInfo.InvariantCulture),evidence.Where(item=>item.Date.Year==date.Year && item.Date.Month==date.Month))).ToArray();
        var periods=Periods.Select(period=>new AttendancePoint(period,evidence.Count(item=>item.Periods.Contains(period)),
            evidence.Count(item=>item.Periods.Contains(period) && !item.Missed.Contains(period)))).Where(item=>item.Working>0).ToArray();
        var weekdays=evidence.Where(item=>!data.Scope.Monthly).GroupBy(item=>item.Date.DayOfWeek).OrderBy(group=>group.Key)
            .Select(group=>Summarize(group.Key.ToString(),group)).ToArray();
        Plot(trend,months.Select(point=>(point.Label,point.Rate)),SeriesChartType.Line);
        Plot(distribution,[("Present",overall.Present),("Absent",overall.Absent)],SeriesChartType.Doughnut);
        BindGrid(classGrid,totals,classes.OrderByDescending(item=>item.Rate).Select(Row));
        coverage.Text=data.Scope.Monthly ? "Monthly totals do not contain period or weekday observations."
            : data.Expected==0 ? "Coverage requires explicit class/date calendar entries."
            : $"Calendar coverage {data.Submitted:N0} of {data.Expected:N0} expected periods";
        var risks=data.Students.GroupBy(student=>data.Thresholds.Risk(student.Rate)).Select(group=>(group.Key,(decimal?)group.Count()));
        Plot(riskChart,risks,SeriesChartType.Doughnut);
        BindStudents(riskGrid,data.Students.Where(student=>student.Rate<data.Thresholds.Watch));
        BindGrid(analysisGrid,["Breakdown",..totals],months.Select(point=>(string[])["Month",..Row(point)])
            .Concat(periods.Select(point=>(string[])["Period",..Row(point)]))
            .Concat(weekdays.Select(point=>(string[])["Weekday",..Row(point)])));
        Plot(periodChart,periods.Select(point=>(point.Label,point.Rate)),SeriesChartType.Column);
        RenderStudents();
    }

    private void RenderStudents()
    {
        if (snapshot is not { } data) return;
        string selected=Take(kind);
        string query=search.Text.Trim();
        var visible=data.Students.Where(student=>((student.Id+" "+student.Name+" "+student.Course+" "+student.Section)
            .IndexOf(query,StringComparison.OrdinalIgnoreCase)>=0) && Matches(student,data.Thresholds,selected));
        BindStudents(studentGrid,visible);
        BindStudents(intelligenceGrid,visible.OrderBy(student=>student.Rate ?? 101));
        export.Enabled=!busy && data.Students.Length>0;
    }

    private static bool Matches(Student student,Thresholds thresholds,string filter) => filter switch
    {
        "attention"=>student.Rate<thresholds.Watch,
        "critical"=>student.Rate<thresholds.Critical,
        "perfect"=>student.Working>0 && student.Absent==0,
        "missed"=>student.Absent>0,
        "eligible"=>student.Working>0,
        "unrecorded"=>student.Working==0,
        "repeat"=>student.Evidence.SelectMany(item=>item.Missed).GroupBy(value=>value).Any(group=>group.Count()>=2),
        "deteriorating"=>Decline(student)<=-5,
        _=>true
    };

    private static decimal? Decline(Student student)
    {
        int half=student.Evidence.Length/2;
        if (half==0 || student.Evidence.Any(item=>item.Periods.Length==0)) return null;
        var last=student.Evidence.Skip(student.Evidence.Length-half).ToArray();
        var before=student.Evidence.Skip(student.Evidence.Length-2*half).Take(half).ToArray();
        return Percent(last.Sum(item=>item.Present),last.Sum(item=>item.Working)) -
            Percent(before.Sum(item=>item.Present),before.Sum(item=>item.Working));
    }

    private void BindStudents(RadGridView grid,IEnumerable<Student> rows)
    {
        if (snapshot is not { } data) return;
        BindGrid(grid,["Student","ID","Class","Section","Attendance","Recorded","Present","Absent","Risk","Follow-up"],
            rows.Select(student=>new[]{student.Name,student.Id,student.Course,student.Section,Rate(student.Rate),
                Number(student.Working),Number(student.Present),Number(student.Absent),data.Thresholds.Risk(student.Rate),student.Followup}));
    }

    private static string[] Row(AttendancePoint point)=>[point.Label,Number(point.Working),Number(point.Present),Number(point.Absent),Rate(point.Rate)];
    private static string Number(decimal value)=>value.ToString("0.#",CultureInfo.InvariantCulture);
    private static string Rate(decimal? value)=>value.HasValue ? Number(value.Value)+"%" : "—";

    private static void BindGrid(RadGridView grid,string[] headers,IEnumerable<string[]> values)
    {
        var table=new DataTable();
        foreach (string title in headers) table.Columns.Add(title);
        foreach (var row in values) table.Rows.Add(row.Cast<object>().ToArray());
        grid.DataSource=table;
    }

    private static void Plot(Chart chart,IEnumerable<(string Label,decimal? Value)> values,SeriesChartType style)
    {
        chart.Series.Clear();
        var series=new Series { ChartType=style, IsValueShownAsLabel=true };
        foreach (var point in values)
        {
            if (!point.Value.HasValue) continue;
            int index=series.Points.AddY((double)point.Value.Value);
            series.Points[index].AxisLabel=series.Points[index].LegendText=point.Label;
        }
        if (series.Points.Count>0) chart.Series.Add(series);
    }

    private void EvidenceClick(object? sender,GridViewCellEventArgs e)
    {
        if (snapshot==null || e.Row?.DataBoundItem is not DataRowView row) return;
        var student=snapshot.Students.FirstOrDefault(item=>item.Id==Convert.ToString(row["ID"]) &&
            item.Course==Convert.ToString(row["Class"]) && item.Section==Convert.ToString(row["Section"]));
        if (student==null) return;
        OpenStudentWorkflow(student,snapshot.Scope);
    }

    private void PolicyClick(object? sender,EventArgs e)
    {
        if (snapshot is not { } data) return;
        string basis=data.Scope.Monthly ? "Only saved monthly counts with recorded working days are included."
            : "Saved class/date configurations apply enrollment dates and explicit calendar masks. Missing submissions are excluded.";
        ShowDetails("Calculation policy",basis+Environment.NewLine+Environment.NewLine+string.Join(Environment.NewLine,data.Notes));
    }

    private void ShowDetails(string title,string value)
    {
        using var dialog=new RadForm{Text=title,StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(640,420)};
        var notes=new TextBox{Text=value,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill};
        var close=new RadButton{Text="Close",Dock=DockStyle.Bottom,DialogResult=DialogResult.Cancel,Height=31};
        dialog.Controls.Add(notes);
        dialog.Controls.Add(close);
        dialog.CancelButton=close;
        dialog.ShowDialog(this);
    }

    private void MetricClick(object? sender,EventArgs e)
    {
        if (snapshot==null) return;
        string selection=sender==riskKpi?"attention":sender==perfectKpi?"perfect":sender==missedKpi?"missed":"eligible";
        kind.SelectedValue=selection;
        tabs.SelectedPage=studentsPage;
    }
    private void StudentFilterChanged(object? sender,EventArgs e)
    {
        if (!changing) RenderStudents();
    }

    private void ExportClick(object? sender,EventArgs e)
    {
        if (snapshot is not { } data) return;
        bool studentView=tabs.SelectedPage==studentsPage || tabs.SelectedPage==studentIntelligencePage;
        var students=(studentView ? data.Students.Where(student=>Matches(student,data.Thresholds,Take(kind)) &&
            (student.Name+" "+student.Id+" "+student.Course+" "+student.Section).IndexOf(search.Text.Trim(),StringComparison.OrdinalIgnoreCase)>=0) :
            data.Students.AsEnumerable()).ToArray();
        if (students.Length==0) return;
        bool excel=Take(output)=="xlsx";
        string suffix=excel?"xlsx":"csv";
        string tab=tabs.SelectedPage?.Name.Replace("Page","").ToLowerInvariant() ?? "overview";
        using var dialog=new SaveFileDialog{Filter=excel?"Excel workbook|*.xlsx":"CSV file|*.csv",FileName=$"attendance-{tab}.{suffix}"};
        if (dialog.ShowDialog(this)!=DialogResult.OK) return;
        string[] headers=["student","id","class","section","attendance","recorded","present","absent","risk"];
        var rows=students.Select(student=>new[]{student.Name,student.Id,student.Course,student.Section,
            student.Rate?.ToString("G29",CultureInfo.InvariantCulture) ?? "",Number(student.Working),Number(student.Present),
            Number(student.Absent),data.Thresholds.Risk(student.Rate)}).ToArray();
        try
        {
            if (excel) FeeReportExport.Excel(dialog.FileName,new FeeReportExport.Worksheet("Attendance",
                headers.Select(header=>(header,header)).ToArray(),rows.Select(row=>headers.Select((header,index)=>(header,index))
                    .ToDictionary(item=>item.header,item=>(object)row[item.index])).ToArray()));
            else File.WriteAllText(dialog.FileName,string.Join("\r\n",new[]{headers}.Concat(rows).Select(row=>
                string.Join(",",row.Select(FeeReportExport.CsvCell)))),new UTF8Encoding(true));
            status.Text="Attendance exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException){status.Text=error.Message;}
    }

    private void SaveFilters(object? sender,EventArgs e)
    {
        try
        {
            string path=FilterPath();
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path,new JavaScriptSerializer().Serialize(ReadScope()));
            status.Text="Attendance filters saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)){status.Text=error.Message;}
    }
    private async void LoadFilters(object? sender,EventArgs e)
    {
        await RunAsync(async ()=>
        {
            string path=FilterPath();
            if (!File.Exists(path)){status.Text="No saved attendance filters.";return;}
            var saved=new JavaScriptSerializer().Deserialize<SavedScope>(File.ReadAllText(path));
            changing=true;
            try
            {
                year.SelectedValue=saved.Year;
                course.SelectedValue=saved.Course;
                BindSections(saved.Section);
                month.SelectedValue=saved.Month==0?"":saved.Month.ToString(CultureInfo.InvariantCulture);
                mode.SelectedValue=saved.Monthly?"month_wise":"period_wise";
                from.NullableValue=saved.From;
                through.NullableValue=saved.Through;
            }
            finally{changing=false;}
            await ApplyAsync();
        });
    }
    private static string FilterPath()=>Path.ChangeExtension(WorkspacePreferences.CurrentScope(),".attendance-intelligence")
        ?? throw new InvalidOperationException("Database settings are required to save filters.");

    private sealed class SavedScope
    {
        public SavedScope() { }
        public string Year { get; set; } = "";
        public string Course { get; set; } = "";
        public string Section { get; set; } = "";
        public int Month { get; set; }
        public DateTime? From { get; set; }
        public DateTime? Through { get; set; }
        public bool Monthly { get; set; }
    }

    private async Task RunAsync(Func<Task> action)
    {
        if(busy)return;
        busy=true;
        filters.Enabled=advanced.Enabled=auditFilters.Enabled=apply.Enabled=refresh.Enabled=reset.Enabled=export.Enabled=false;
        status.Text="Loading local attendance...";
        try{await action();}
        catch(Exception error) when(LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {if(!IsDisposed)status.Text=error.Message;}
        finally
        {
            busy=false;
            if(!IsDisposed)
            {
                filters.Enabled=advanced.Enabled=auditFilters.Enabled=apply.Enabled=refresh.Enabled=reset.Enabled=true;
                export.Enabled=snapshot?.Students.Length>0;
            }
        }
    }

    private static string Take(RadDropDownList field)=>Convert.ToString(field.SelectedItem?.Value,CultureInfo.InvariantCulture) ?? "";
    private static void Set(RadDropDownList field,string placeholder,IEnumerable<(string Label,string Value)> rows,string value="")
    {
        field.Items.Clear();
        field.Items.Add(new RadListDataItem(placeholder,""));
        foreach(var row in rows)field.Items.Add(new RadListDataItem(row.Label,row.Value));
        field.SelectedItem=field.Items.FirstOrDefault(item=>Equals(item.Value,value)) ?? field.Items[0];
    }
    private void OpenWorkspace(object? sender,EventArgs e)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(typeof(AttendanceAnalysis));
    }
}
