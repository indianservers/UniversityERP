using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeAttendanceAlertsData;

namespace Institute_Management_Software;

internal sealed partial class CollegeAttendanceAlertsCaseDialog : RadForm
{
    private Case? selected;
    private bool busy;
    internal bool Changed { get; private set; }
    public CollegeAttendanceAlertsCaseDialog()=>InitializeComponent();
    internal CollegeAttendanceAlertsCaseDialog(Case selected) : this()
    {
        this.selected=selected;
        heading.Text=$"{selected.Student} · {selected.Code}";
        caseState.Items.Add(new RadListDataItem("Open","open"));
        caseState.Items.Add(new RadListDataItem("Resolved","resolved"));
        caseState.SelectedIndex=0;
    }

    private async void CaseShown(object? sender,EventArgs e)
    {
        if(!DesignMode&&selected!=null)await RunAsync(RefreshCaseAsync);
    }

    private async Task RefreshCaseAsync()
    {
        var results=await ReadCaseAsync(selected!,DateTime.Today);
        if(IsDisposed)return;
        summary.Text=results.Summary;
        var table=new DataTable();
        foreach(var column in new[]{"Recorded","Staff","Note","Status","Follow-up"})table.Columns.Add(column);
        foreach(var row in results.Notes)table.Rows.Add(row.Recorded,row.Staff,row.Text,row.Status,row.Followup);
        history.DataSource=table;
    }

    private async void SaveClick(object? sender,EventArgs e)
    {
        if(selected==null)return;
        if(note.Text.Trim().Length==0)
        {
            status.Text="Enter a mentor note.";
            return;
        }
        await RunAsync(async ()=>{
            string state=Convert.ToString(caseState.SelectedItem?.Value)??"";
            await SaveNoteAsync(selected,state,followup.NullableValue?.Date,note.Text);
            Changed=true;
            if(IsDisposed)return;
            note.Clear();
            caseState.SelectedIndex=0;
            followup.NullableValue=null;
            await RefreshCaseAsync();
            if(!IsDisposed)status.Text="Follow-up saved.";
        });
    }

    private async Task RunAsync(Func<Task> action)
    {
        if(busy)return;
        busy=true;
        close.Enabled=save.Enabled=caseState.Enabled=followup.Enabled=note.Enabled=false;
        status.Text="Loading case...";
        try
        {
            await action();
            if(!IsDisposed&&status.Text=="Loading case...")status.Text="";
        }
        catch(Exception error)when(LocalQuery.IsConnectionError(error)){if(!IsDisposed)status.Text=error.Message;}
        finally
        {
            busy=false;
            if(!IsDisposed)close.Enabled=save.Enabled=caseState.Enabled=followup.Enabled=note.Enabled=true;
        }
    }
    private void CaseClosing(object? sender,FormClosingEventArgs e)
    {
        if(busy)e.Cancel=true;
    }
}
