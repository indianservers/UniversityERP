using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeAttendanceAlertsData;

namespace Institute_Management_Software;

public sealed partial class CollegeAttendanceAlerts : RadForm
{
    private CollegeDepartmentReportsData.Context[] contexts=[];
    private Case[] cases=[];
    private string loadedYear="";
    private long loadedCurriculum;
    private int loadedMargin;
    private bool busy;

    public CollegeAttendanceAlerts()=>InitializeComponent();

    private async void AlertsShown(object? sender,EventArgs args)
    {
        if(DesignMode)return;
        await RunAsync(async ()=>{
            contexts=await CollegeDepartmentReportsData.LoadContextsAsync();
            if(IsDisposed)return;
            year.Items.Add(new RadListDataItem("Select year",""));
            foreach(var value in contexts.Select(item=>item.Year).Distinct())
                year.Items.Add(new RadListDataItem(value,value));
            year.SelectedIndex=year.Items.Count>1?1:0;
            BindCurricula();
            status.Text=contexts.Length==0?"No college cohorts are configured.":"";
        });
    }

    private void YearChanged(object? sender,EventArgs e)
    {
        if(busy)return;
        BindCurricula();
        ClearList();
    }

    private void BindCurricula()
    {
        curriculum.Items.Clear();
        curriculum.Items.Add(new RadListDataItem("Select curriculum",""));
        foreach(var item in contexts.Where(item=>item.Year==Take(year)))
            curriculum.Items.Add(new RadListDataItem(item.Label,item.Id));
        curriculum.SelectedIndex=0;
    }
    private void FilterChanged(object? sender,EventArgs e)
    {
        if(!busy)ClearList();
    }
    private void ClearList()
    {
        cases=[];
        alertsGrid.DataSource=null;
        status.Text="";
        load.Enabled=!busy&&long.TryParse(Take(curriculum),out _);
    }

    private async void LoadClick(object? sender,EventArgs e)
    {
        if(!long.TryParse(Take(curriculum),out long id)||Take(year).Length==0)return;
        loadedYear=Take(year);
        loadedCurriculum=id;
        loadedMargin=(int)margin.Value;
        await RunAsync(RefreshAsync);
    }

    private async Task RefreshAsync()
    {
        var results=await LoadAlertsAsync(loadedYear,loadedCurriculum,loadedMargin);
        if(IsDisposed)return;
        cases=results;
        var table=new DataTable();
        foreach(var column in new[]{"Student","Subject","Held","Policy attendance","Threshold","Alert","Follow-up","Action"})
            table.Columns.Add(column);
        foreach(var item in results)
            table.Rows.Add($"{item.Student} ({item.Id})",$"{item.Code} · {item.Title}",item.Held,
                $"{Percent(item.Attendance)} ({(item.Aggregate?"term":"subject")})",Percent(item.Minimum),item.Alert,
                item.State.Length==0?"—":item.Followup.Length==0?item.State:$"{item.State} · {item.Followup}","Review case");
        alertsGrid.DataSource=table;
        status.Text=results.Length==0?"No attendance alerts for this selection.":$"{results.Length:N0} alert(s)";
    }

    private async void ReviewCase(object? sender,GridViewCellEventArgs e)
    {
        if(busy || e.Row?.DataBoundItem is not DataRowView row)return;
        int index=row.Row.Table.Rows.IndexOf(row.Row);
        if(index<0 || index>=cases.Length)return;
        var selected=cases[index];
        using var dialog=new CollegeAttendanceAlertsCaseDialog(selected);
        dialog.ShowDialog(this);
        if(dialog.Changed && !IsDisposed)await RunAsync(RefreshAsync);
    }

    private async Task RunAsync(Func<Task> call)
    {
        if(busy)return;
        busy=true;
        filters.Enabled=alertsGrid.Enabled=false;
        status.Text="Loading local college attendance...";
        try{await call();}
        catch(Exception error)when(LocalQuery.IsConnectionError(error)){if(!IsDisposed)status.Text=error.Message;}
        finally
        {
            busy=false;
            if(!IsDisposed)
            {
                filters.Enabled=alertsGrid.Enabled=true;
                load.Enabled=long.TryParse(Take(curriculum),out _);
            }
        }
    }
    private static string Take(RadDropDownList field)=>Convert.ToString(field.SelectedItem?.Value,CultureInfo.InvariantCulture)??"";
    private static string Percent(decimal value)=>value.ToString("0.00",CultureInfo.InvariantCulture)+"%";
    private void OpenReport(object? sender,EventArgs e)
    {
        if(MdiParent is MainWindow shell)shell.OpenPage(typeof(CollegeSubjectAttendanceReport));
    }
}
