using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.AttendanceIntelligenceData;
using static Institute_Management_Software.AttendanceIntelligenceWorkflowData;

namespace Institute_Management_Software;

public sealed partial class AttendanceIntelligence
{
    private Correction[] correctionQueue = [];
    private AuditEvent[] auditEvents = [];
    private int currentAuditPage=1;
    private bool auditHasNext;
    private bool refreshAfterWorkflow;

    private async void OpenStudentWorkflow(Student student,Scope scope)
    {
        var target=new Target(scope.Year,student.Course,student.Section,student.Id);
        using var dialog=new RadForm
        {
            Text=student.Name,StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(760,495)
        };
        var tabs=new RadPageView{Dock=DockStyle.Fill};
        var evidencePage=new RadPageViewPage{Text="Attendance evidence"};
        var historyPage=new RadPageViewPage{Text="Follow-up history"};
        tabs.Pages.Add(evidencePage);
        tabs.Pages.Add(historyPage);
        var evidence=new TextBox{ReadOnly=true,Multiline=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill};
        evidence.Text=student.Evidence.Length==0?"No recorded observations.":string.Join(Environment.NewLine,
            student.Evidence.Select(item=>$"{Iso(item.Date)}   ·   {Number(item.Present)} / {Number(item.Working)}   ·   {string.Join(", ",item.Missed)}"));
        evidencePage.Controls.Add(evidence);
        var history=new RadGridView{Dock=DockStyle.Fill,ReadOnly=true,ShowGroupPanel=false};
        history.MasterTemplate.AllowAddNewRow=false;
        history.MasterTemplate.AutoSizeColumnsMode=GridViewAutoSizeColumnsMode.Fill;
        historyPage.Controls.Add(history);
        var strip=new FlowLayoutPanel{Dock=DockStyle.Bottom,Height=40,WrapContents=false};
        var followup=new RadButton{Text="Add follow-up",Width=125};
        var correction=new RadButton{Text="Request correction",Width=145,Enabled=!scope.Monthly && student.Evidence.Length>0};
        var close=new RadButton{Text="Close",Width=80,DialogResult=DialogResult.Cancel};
        var feedback=new RadLabel{AutoSize=false,Width=260,Height=27};
        strip.Controls.AddRange([followup,correction,close,feedback]);
        dialog.Controls.Add(tabs);
        dialog.Controls.Add(strip);
        dialog.CancelButton=close;
        bool loading=false;
        async Task RefreshHistoryAsync()
        {
            feedback.Text="Loading history...";
            try
            {
                var rows=await FollowupsAsync(target);
                if(!dialog.IsDisposed)
                {
                    BindGrid(history,["Recorded","Status","Assignee","Due","Actor","Note"],
                        rows.Select(row=>new[]{row.Date,row.Status,row.Assignee,row.Due,row.Actor,row.Note}));
                    feedback.Text="";
                }
            }
            catch(Exception error) when(LocalQuery.IsConnectionError(error))
            {
                if(!dialog.IsDisposed)feedback.Text=error.Message;
            }
        }
        dialog.Shown+=async (_,_)=>await RefreshHistoryAsync();
        followup.Click+=async (_,_)=>{
            if(loading)return;
            loading=true;
            try
            {
                if(EditFollowup(dialog,target))
                {
                    refreshAfterWorkflow=true;
                    tabs.SelectedPage=historyPage;
                    await RefreshHistoryAsync();
                }
            }
            finally{loading=false;}
        };
        correction.Click+=(_,_)=>{
            if(EditCorrection(dialog,target,student.Evidence))
            {
                refreshAfterWorkflow=true;
                feedback.Text="Correction request recorded.";
            }
        };
        dialog.ShowDialog(this);
        if(refreshAfterWorkflow && !IsDisposed)
        {
            refreshAfterWorkflow=false;
            await RunAsync(ApplyAsync);
        }
    }

    private bool EditFollowup(IWin32Window owner,Target target)
    {
        using var dialog=new AttendanceIntelligenceFollowupDialog();
        Set(dialog.StatusField,"",FollowupStatuses.Select(value=>(value,value)),"pending");
        WorkflowSave(dialog,dialog.SubmitButton,dialog.DismissButton,dialog.Feedback,
            ()=>AddFollowupAsync(target,Take(dialog.StatusField),dialog.Note.Text,dialog.Assignee.Text,dialog.Due.NullableValue?.Date));
        return dialog.ShowDialog(owner)==DialogResult.OK;
    }

    private bool EditCorrection(IWin32Window owner,Target target,Evidence[] evidence)
    {
        using var dialog=new AttendanceIntelligenceCorrectionDialog();
        var eligible=evidence.Where(item=>item.Periods.Length>0).OrderByDescending(item=>item.Date).ToArray();
        Set(dialog.Dates,"Select saved date",eligible.Select(item=>(Iso(item.Date),Iso(item.Date))));
        if(eligible.Length>0)dialog.Dates.SelectedIndex=1;
        void UpdatePeriods()
        {
            dialog.Periods.Items.Clear();
            var day=eligible.FirstOrDefault(item=>Iso(item.Date)==Take(dialog.Dates));
            if(day==null)return;
            foreach(string period in day.Periods)dialog.Periods.Items.Add(period,day.Missed.Contains(period));
        }
        dialog.Dates.SelectedIndexChanged+=(_,_)=>UpdatePeriods();
        UpdatePeriods();
        WorkflowSave(dialog,dialog.SubmitButton,dialog.DismissButton,dialog.Feedback,()=>
        {
            var day=eligible.FirstOrDefault(item=>Iso(item.Date)==Take(dialog.Dates));
            if(day==null)throw new InvalidOperationException("Choose a saved attendance date.");
            return RequestCorrectionAsync(target,day.Date,dialog.Periods.CheckedItems.Cast<string>().ToArray(),dialog.Reason.Text);
        });
        return dialog.ShowDialog(owner)==DialogResult.OK;
    }

    private static void WorkflowSave(RadForm dialog,RadButton submit,RadButton cancel,RadLabel feedback,Func<Task> save)
    {
        bool saving=false;
        dialog.FormClosing+=(_,args)=>{if(saving)args.Cancel=true;};
        submit.Click+=async (_,_)=>{
            if(saving)return;
            saving=true;
            submit.Enabled=cancel.Enabled=false;
            try
            {
                await save();
                saving=false;
                if(!dialog.IsDisposed)dialog.DialogResult=DialogResult.OK;
            }
            catch(Exception error) when(LocalQuery.IsConnectionError(error))
            {
                if(!dialog.IsDisposed)feedback.Text=error.Message;
            }
            finally
            {
                saving=false;
                if(!dialog.IsDisposed)submit.Enabled=cancel.Enabled=true;
            }
        };
    }

    private async void AuditModeChanged(object? sender,EventArgs e)
    {
        if(changing || busy || snapshot==null)return;
        if(sender==auditState && Take(auditMode)!="corrections")
        {
            changing=true;
            auditMode.SelectedValue="corrections";
            changing=false;
        }
        currentAuditPage=1;
        await RunAsync(LoadAuditPageAsync);
    }

    private async void AuditPageChanged(object? sender,EventArgs e)
    {
        if(busy || snapshot==null)return;
        if(sender==auditNext && auditHasNext)currentAuditPage++;
        else if(sender==auditPrevious && currentAuditPage>1)currentAuditPage--;
        else return;
        await RunAsync(LoadAuditPageAsync);
    }

    private async Task LoadAuditPageAsync()
    {
        if(snapshot==null)return;
        if(Take(auditMode)=="corrections")
        {
            var page=await CorrectionsAsync(snapshot.Scope,Take(auditState),currentAuditPage);
            correctionQueue=page.Rows;
            auditHasNext=page.HasNext;
            auditEvents=[];
        }
        else
        {
            var page=await AuditEventsAsync(snapshot.Scope,currentAuditPage);
            auditEvents=page.Rows;
            auditHasNext=page.HasNext;
            correctionQueue=[];
        }
        if(IsDisposed)return;
        auditSearch.Text="";
        RenderAuditGrid();
    }

    private void AuditSearchChanged(object? sender,EventArgs e)
    {
        if(!changing)RenderAuditGrid();
    }

    private void RenderAuditGrid()
    {
        bool corrections=Take(auditMode)=="corrections";
        string query=auditSearch.Text.Trim();
        var rows=corrections
            ? correctionQueue.Select(item=>new[]{item.Id.ToString(),item.Day,item.Student,item.Course,item.Section,item.Status,item.Requester,item.Reason})
            : auditEvents.Select(item=>new[]{item.Id.ToString(),item.Date,item.Day,item.Student,item.Course,item.Section,item.Action,item.Actor,item.Reason});
        rows=rows.Where(row=>row.Any(value=>value.IndexOf(query,StringComparison.OrdinalIgnoreCase)>=0));
        BindGrid(auditGrid,corrections?["ID","Date","Student","Class","Section","Status","Requested by","Reason"]:
            ["ID","Recorded","Attendance date","Student","Class","Section","Action","Actor","Reason"],rows);
        auditPrevious.Enabled=currentAuditPage>1;
        auditNext.Enabled=auditHasNext;
        auditRange.Text=$"Page {currentAuditPage}  ·  {auditGrid.Rows.Count:N0} shown";
    }
    private void AuditEvidenceClick(object? sender,GridViewCellEventArgs e)
    {
        if(e.Row?.DataBoundItem is not DataRowView row ||
            !long.TryParse(Convert.ToString(row["ID"]),out long id))return;
        if(Take(auditMode)!="corrections")
        {
            var entry=auditEvents.FirstOrDefault(item=>item.Id==id);
            if(entry!=null)ShowDetails($"Audit event #{id}",$"{entry.Action} · {entry.Date}\r\n" +
                $"{entry.Student} · {entry.Course} / {entry.Section} · {entry.Day}\r\nActor   {entry.Actor}\r\n" +
                $"Previous record   {entry.Before}\r\nUpdated record   {entry.After}\r\nReason   {entry.Reason}");
            return;
        }
        var correction=correctionQueue.FirstOrDefault(item=>item.Id==id);
        if(correction==null)return;
        ShowDetails($"Correction #{id}",$"{correction.Student} · {correction.Course} / {correction.Section} · {correction.Day}\r\n" +
            $"Previously absent   {correction.Before}\r\nRequested absent   {correction.After}\r\n" +
            $"Requested by   {correction.Requester}\r\nStatus   {correction.Status}\r\nReason   {correction.Reason}\r\n" +
            $"Reviewed by   {correction.Reviewer}\r\nReview note   {correction.ReviewNote}");
    }
}
