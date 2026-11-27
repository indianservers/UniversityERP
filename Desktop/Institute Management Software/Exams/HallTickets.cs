using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.HallTicketsData;

namespace Institute_Management_Software;

public sealed partial class HallTickets : RadForm
{
    private bool busy;
    private bool loading;
    private Student[] students = [];
    private readonly HashSet<string> selected = new(StringComparer.Ordinal);
    private BatchView? current;
    private School? school;
    private int position;

    public HallTickets()
    {
        InitializeComponent();
        InitializeSavedDesigns();
        foreach (var field in new[] { explicitIds, seatStart, centre, examDate, examTime, instructions })
            field.TextChanged += (_, _) => RenderTicket();
    }

    private static string Choice(RadDropDownList list) => Convert.ToString(list.SelectedItem?.Value) ?? "";
    private Criteria Scope => new(Choice(course), Choice(section), Choice(year), Choice(exam));
    private string[] ManualIds => explicitIds.Text.Split(',').Select(text=>text.Trim()).Where(text=>text.Length>0).Distinct().ToArray();

    private async void WorkspaceShown(object? sender,EventArgs e) => await RunAsync(LoadMetadataAsync);
    private async void RefreshClick(object? sender,EventArgs e) => await RunAsync(LoadMetadataAsync);
    private async Task LoadMetadataAsync()
    {
        var setup=await LoadAsync();
        school=await SchoolAsync();
        if(IsDisposed) return;
        var old=Scope;
        loading=true;
        Options(course,setup.Courses,"Select course",old.Course);
        Options(year,setup.Years,"Select academic year",old.Year.Length>0?old.Year:setup.CurrentYear);
        schoolHeading.Text=school.Name;
        loading=false;
        await LoadSavedDesignsAsync();
        await LoadScopeAsync();
    }

    private async void CourseYearChanged(object? sender,EventArgs e)
    {
        if(!loading) await RunAsync(LoadScopeAsync);
    }

    private async Task LoadScopeAsync()
    {
        var before=Scope;
        var choices=before.Course.Length==0 || before.Year.Length==0?new Choices([],[]):await ChoicesAsync(before.Course,before.Year);
        if(IsDisposed) return;
        loading=true;
        Options(section,choices.Sections,"All sections",before.Section);
        Options(exam,choices.Exams,"Select exam",before.Exam);
        loading=false;
        await LoadExamAsync();
    }

    private static void Options(RadDropDownList list,string[] choices,string placeholder,string keep="")
    {
        list.Items.Clear();
        list.Items.Add(new RadListDataItem(placeholder,""));
        foreach(string choice in choices) list.Items.Add(new RadListDataItem(choice,choice));
        list.SelectedItem=list.Items.FirstOrDefault(item=>Equals(item.Value,keep)) ?? list.Items[0];
    }

    private async void ExamChanged(object? sender,EventArgs e)
    {
        if(!loading) await RunAsync(LoadExamAsync);
    }

    private async Task LoadExamAsync()
    {
        var scope=Scope;
        var subjects=scope.Exam.Length==0?[]:await SubjectsAsync(scope);
        if(IsDisposed) return;
        BindSchedule(subjects);
        await LoadRosterAsync(clearBatch: true);
    }

    private async void SectionChanged(object? sender,EventArgs e)
    {
        if(!loading) await RunAsync(() => LoadRosterAsync(clearBatch: true));
    }

    private async void LoadStudentsClick(object? sender,EventArgs e) => await RunAsync(() => LoadRosterAsync(clearBatch: true));
    private async Task LoadRosterAsync(bool clearBatch = false)
    {
        var scope=Scope;
        students=scope.Course.Length==0?[]:await StudentsAsync(scope,Choice(selectionMode)=="ids"&&ManualIds.Length>0?ManualIds:null);
        if(IsDisposed) return;
        if (clearBatch)
        {
            current = null;
            position = 0;
            historyTickets.DataSource = null;
        }
        selected.IntersectWith(students.Select(student=>student.Id));
        RenderRoster();
    }

    private async void ModeChanged(object? sender,EventArgs e)
    {
        if(selectionMode?.SelectedItem==null) return;
        explicitIds.Enabled=Choice(selectionMode)=="ids";
        SelectionText();
        if(!loading && Scope.Course.Length>0)await RunAsync(() => LoadRosterAsync(clearBatch: true));
    }

    private void ExplicitIdsChanged(object? sender,EventArgs e)=>SelectionText();

    private void SearchChanged(object? sender,EventArgs e) => RenderRoster();
    private void SelectAllClick(object? sender,EventArgs e) => ChangeSelection(students,true);
    private void ClearSelectionClick(object? sender,EventArgs e) => ChangeSelection(students,false);
    private void SelectVisibleClick(object? sender,EventArgs e) => ChangeSelection(VisibleStudents(),true);
    private void ToggleSelectionClick(object? sender,EventArgs e)
    {
        var targets=VisibleStudents();
        ChangeSelection(targets,targets.Any(item=>!selected.Contains(item.Id)));
    }

    private void ChangeSelection(Student[] targets,bool select)
    {
        if(select) selected.UnionWith(targets.Select(student=>student.Id));
        else selected.ExceptWith(targets.Select(student=>student.Id));
        RenderRoster();
    }

    private Student[] VisibleStudents()
    {
        string query=search.Text.Trim();
        return students.Where(student=>new[]{student.Id,student.Name,student.Father,student.Admission}
            .Any(value=>value.IndexOf(query,StringComparison.OrdinalIgnoreCase)>=0)).ToArray();
    }

    private void RenderRoster()
    {
        if(studentsGrid==null) return;
        if(studentsGrid.DataSource is DataTable previous) previous.ColumnChanged-=RosterChanged;
        var table=new DataTable();
        table.Columns.Add("Selected",typeof(bool));
        foreach(string key in new[]{"Id","Name","Father","Admission","Section","ExistingTicket"}) table.Columns.Add(key,typeof(string));
        foreach(var student in VisibleStudents())
            table.Rows.Add(selected.Contains(student.Id),student.Id,student.Name,student.Father,student.Admission,student.Section,student.ExistingTicket);
        table.ColumnChanged+=RosterChanged;
        studentsGrid.DataSource=table;
        SelectionText();
        RenderTicket();
    }

    private void RosterChanged(object? sender,DataColumnChangeEventArgs e)
    {
        if(e.Column?.ColumnName!="Selected") return;
        string id=Convert.ToString(e.Row["Id"]) ?? "";
        if(e.ProposedValue is true) selected.Add(id);
        else selected.Remove(id);
        SelectionText();
        RenderTicket();
    }

    private void SelectionText()
    {
        if(selectionStatus==null) return;
        int count=Choice(selectionMode) switch { "ids"=>ManualIds.Length,"selected"=>selected.Count,_=>students.Length };
        selectionStatus.Text=$"{count} selected · {students.Length} loaded";
    }

    private void BindSchedule(Subject[] subjects)
    {
        if(scheduleGrid.DataSource is DataTable before) before.ColumnChanged-=ScheduleChanged;
        var table=new DataTable();
        table.Columns.Add("Index",typeof(int));
        foreach(string key in new[]{"Name","Date","From","To"}) table.Columns.Add(key,typeof(string));
        foreach(var row in subjects) table.Rows.Add(row.Index,row.Name,row.Date,row.From,row.To);
        table.ColumnChanged+=ScheduleChanged;
        scheduleGrid.DataSource=table;
        ScheduleStatus();
        RenderTicket();
    }

    private void ScheduleChanged(object? sender,DataColumnChangeEventArgs e)
    {
        ScheduleStatus();
        RenderTicket();
    }
    private void ScheduleStatus()
    {
        int count=scheduleGrid.DataSource is DataTable table?table.Rows.Count:0;
        scheduleHealth.Text=count==0?"Choose an exam to load its subjects.":$"{count} subjects · dates YYYY-MM-DD and times HH:mm";
    }

    private Subject[] ReadSchedule()
    {
        scheduleGrid.EndEdit();
        return ScheduleSnapshot();
    }

    private Subject[] ScheduleSnapshot() =>
        scheduleGrid.DataSource is DataTable table ? table.Rows.Cast<DataRow>().Select(row => new Subject(
            Convert.ToInt32(row["Index"]), Convert.ToString(row["Name"])!.Trim(), Convert.ToString(row["Date"])!.Trim(),
            Convert.ToString(row["From"])!.Trim(), Convert.ToString(row["To"])!.Trim())).Where(row => row.Name.Length > 0).ToArray() : [];

    private bool Confirm(string title,string text) => MessageBox.Show(this,text,title,MessageBoxButtons.YesNo,MessageBoxIcon.Question,
        MessageBoxDefaultButton.Button2)==DialogResult.Yes;

    private void ApplyTimingClick(object? sender,EventArgs e)
    {
        var subjects=ReadSchedule();
        if(subjects.Any(row=>row.Date.Length>0 || row.From.Length>0 || row.To.Length>0) &&
            !Confirm("Common schedule","Replace existing schedule values with the common values?")) return;
        BindSchedule(subjects.Select(row=>ApplyTiming(row,commonDate.Text.Trim())).ToArray());
    }

    private Subject ApplyTiming(Subject row,string date) => row with
    {
        Date=date.Length>0?date:row.Date,
        From=string.IsNullOrWhiteSpace(commonFrom.Text)?row.From:commonFrom.Text.Trim(),
        To=string.IsNullOrWhiteSpace(commonTo.Text)?row.To:commonTo.Text.Trim()
    };

    private void SequentialClick(object? sender,EventArgs e)
    {
        if(!DateTime.TryParseExact(commonDate.Text.Trim(),"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var date) ||
            !int.TryParse(dateGap.Text,out int gap) || gap is <1 or >30)
        {
            feedback.Text="Enter a valid common date and a gap of 1 to 30 days.";
            return;
        }
        var rows=ReadSchedule();
        if(rows.Any(row=>row.Date.Length>0) && !Confirm("Sequential Dates","Replace existing subject dates?")) return;
        for(int index=0;index<rows.Length;index++)
        {
            while((skipSunday.IsChecked&&date.DayOfWeek==DayOfWeek.Sunday) || (skipSaturday.IsChecked&&date.DayOfWeek==DayOfWeek.Saturday))
                date=date.AddDays(1);
            rows[index]=ApplyTiming(rows[index],date.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture));
            date=date.AddDays(gap);
        }
        BindSchedule(rows);
    }

    private void ClearScheduleClick(object? sender,EventArgs e)
    {
        if(Confirm("Clear Schedule","Clear all subject dates and times?"))
            BindSchedule(ReadSchedule().Select(row=>row with { Date="",From="",To="" }).ToArray());
    }

    private async void ReloadSubjectsClick(object? sender,EventArgs e)
    {
        if(Confirm("Reload Subjects","Reload subjects from the exam master and clear the edited schedule?"))
            await RunAsync(async () => { var rows=await SubjectsAsync(Scope); if(!IsDisposed) BindSchedule(rows); });
    }

    private async void GenerateClick(object? sender,EventArgs e) => await RunAsync(async () =>
    {
        studentsGrid.EndEdit();
        var scope=Scope;
        if(scope.Course.Length==0 || scope.Exam.Length==0 || scope.Year.Length==0)
            throw new InvalidOperationException("Course, exam and academic year are required.");
        var subjects=ReadSchedule();
        ValidateSubjects(subjects);
        int start=int.TryParse(seatStart.Text,out int value)?value:0;
        if(start is <1 or >9999) throw new InvalidOperationException("Enter a seat start between 1 and 9999.");
        string[] ids=Choice(selectionMode) switch { "ids"=>ManualIds, "selected"=>selected.ToArray(), _=>students.Select(student=>student.Id).ToArray() };
        int count=ids.Length;
        if(count==0) throw new InvalidOperationException("Select at least one eligible student.");
        if(ids.Except(students.Select(student=>student.Id)).ToArray() is { Length:>0 } unknown)
            throw new InvalidOperationException("Unknown or ineligible student IDs: "+string.Join(", ",unknown));
        bool overwrite=regenerate.IsChecked;
        if(!Confirm("Generate Hall Tickets",$"Generate {count} hall tickets for {scope.Exam}, {scope.Course} ({scope.Year})?\r\n"
            +(overwrite?"Regeneration retains historical batches.":"Existing tickets will be skipped."))) return;
        string[] notes=instructions.Lines.Select(line=>line.Trim()).Where(line=>line.Length>0).ToArray();
        var batch=await GenerateAsync(new Issue(scope,prefix.Text,start,examDate.Text.Trim(),examTime.Text.Trim(),centre.Text.Trim(),
            notes,subjects,ids,overwrite));
        if(IsDisposed) return;
        BindBatch(batch);
        await LoadRosterAsync();
        await LoadHistoryAsync();
        feedback.Text=$"Generated {batch.Tickets.Length} hall tickets · {batch.Skipped} already existing.";
    });

    private async void LoadBatchesClick(object? sender,EventArgs e)=>await RunAsync(LoadHistoryAsync);
    private async Task LoadHistoryAsync()
    {
        var batches=await HistoryAsync(Scope);
        if(IsDisposed)return;
        batchesGrid.DataSource=batches;
        savedBatch.Items.Clear();
        foreach(var batch in batches)savedBatch.Items.Add(new RadListDataItem($"{batch.Code} · {batch.Count} tickets",batch.Id));
        if(savedBatch.Items.Count>0)savedBatch.SelectedIndex=0;
        historyStatus.Text=$"{batches.Length} saved batches";
    }

    private async void LoadSelectedBatchClick(object? sender,EventArgs e)
    {
        if(savedBatch.SelectedItem?.Value is int id) await RunAsync(()=>LoadBatchAsync(id));
    }

    private async void LoadLatestBatchClick(object? sender,EventArgs e)=>await RunAsync(async () =>
    {
        await LoadHistoryAsync();
        if(savedBatch.Items.Count>0 && savedBatch.Items[0].Value is int id) await LoadBatchAsync(id);
    });

    private async void HistoryCommandClick(object? sender,GridViewCellEventArgs e)
    {
        if(e.Row?.DataBoundItem is Batch batch)await RunAsync(()=>LoadBatchAsync(batch.Id));
    }

    private async Task LoadBatchAsync(int id)
    {
        var loaded=await BatchAsync(id);
        if(IsDisposed)return;
        BindBatch(loaded);
        feedback.Text="Saved batch loaded.";
    }

    private void BindBatch(BatchView batch)
    {
        current=batch;
        position=0;
        historyTickets.DataSource=batch.Tickets.Select(ticket=>new
            { ticket.Number,ticket.Seat,ticket.Student.Id,ticket.Student.Name,ticket.Student.Section }).ToArray();
        RenderTicket();
    }

    private void PreviousClick(object? sender,EventArgs e) {if(position>0)position--;RenderTicket();}
    private void NextClick(object? sender,EventArgs e) { position++; RenderTicket(); }
    private void AppearanceChanged(object? sender,EventArgs e) {if(ticketPicture!=null)RenderTicket();}
    private void PreviewClick(object? sender,EventArgs e) => WithOutput(PreviewDocument);
    private void PrintClick(object? sender,EventArgs e) => WithOutput(PrintDocumentNow);
    private void SavePdfClick(object? sender,EventArgs e) => WithOutput(SaveDocument);
    private void SaveCsvClick(object? sender,EventArgs e) => WithOutput(SaveCsv);

    private void RenderTicket()
    {
        if (school == null || ticketPicture == null) return;
        var tickets = current?.Tickets ?? DraftTickets();
        position = Math.Max(0, Math.Min(position, tickets.Length - 1));
        previewPosition.Text = tickets.Length == 0 ? "Select students to preview"
            : $"{position + 1} of {tickets.Length} · {(current == null ? "Unsaved preview" : "Generated ticket")} · {tickets[position].Student.Name}";
        previous.Enabled = position > 0;
        next.Enabled = position + 1 < tickets.Length;
        openPreview.Enabled = print.Enabled = savePdf.Enabled = saveCsv.Enabled = sharePortal.Enabled = current is { Tickets.Length: > 0 };
        var old = ticketPicture.Image;
        ticketPicture.Image = null;
        old?.Dispose();
        try
        {
            if (tickets.Length > 0) ticketPicture.Image = HallTicketsOutput.Preview(tickets[position], school, Appearance());
        }
        catch (InvalidOperationException error) { feedback.Text = error.Message; }
    }

    private Ticket[] DraftTickets()
    {
        var scope = Scope;
        if (scope.Course.Length == 0 || scope.Exam.Length == 0 || scope.Year.Length == 0) return [];
        var ids = Choice(selectionMode) switch
        {
            "ids" => new HashSet<string>(ManualIds, StringComparer.Ordinal),
            "selected" => selected,
            _ => null
        };
        int start = int.TryParse(seatStart.Text, out int value) && value > 0 ? value : 1;
        var subjects = ScheduleSnapshot();
        string[] notes = instructions.Lines.Select(line => line.Trim()).Where(line => line.Length > 0).ToArray();
        return students.Where(student => ids == null || ids.Contains(student.Id)).Select((student, index) =>
            new Ticket("Assigned on generation", (start + index).ToString(CultureInfo.InvariantCulture), student,
                scope.Course, scope.Year, scope.Exam, examDate.Text.Trim(), examTime.Text.Trim(), centre.Text.Trim(), notes, subjects)).ToArray();
    }

    private HallTicketsOutput.Options Appearance() => new(Choice(template),showPhoto.IsChecked,showInstructions.IsChecked,showSignatures.IsChecked,
        Choice(density)=="2"?2:1, SelectedDesign, showQr.IsChecked);

    private void WithOutput(Action<Ticket[],School,HallTicketsOutput.Options> action)
    {
        try
        {
            if(current==null || school==null) throw new InvalidOperationException("Generate or load a saved batch first.");
            var tickets=Choice(exportScope) switch
            {
                "current"=>current.Tickets.Skip(position).Take(1).ToArray(),
                "selected"=>current.Tickets.Where(ticket=>selected.Contains(ticket.Student.Id)).ToArray(),
                _=>current.Tickets
            };
            if(tickets.Length==0) throw new InvalidOperationException("No tickets match this export selection.");
            action(tickets,school,Appearance());
        }
        catch(Exception error) when(LocalQuery.IsConnectionError(error) || error is System.Drawing.Printing.InvalidPrinterException)
        {feedback.Text=error.Message;}
    }

    private void PreviewDocument(Ticket[] tickets,School institution,HallTicketsOutput.Options settings)
    {
        using var document=HallTicketsOutput.CreateDocument(tickets,institution,settings);
        using var preview=new PrintPreviewDialog{Document=document,Width=940,Height=740,Text="Hall Ticket Print Preview"};
        preview.ShowDialog(this);
    }

    private void PrintDocumentNow(Ticket[] tickets,School institution,HallTicketsOutput.Options settings)
    {
        using var document=HallTicketsOutput.CreateDocument(tickets,institution,settings);
        using var dialog=new PrintDialog{Document=document,UseEXDialog=true};
        if(dialog.ShowDialog(this)==DialogResult.OK)document.Print();
    }

    private void SaveDocument(Ticket[] tickets,School institution,HallTicketsOutput.Options settings)
    {
        using var dialog=new SaveFileDialog{Title="Save Hall Tickets PDF",Filter="PDF document (*.pdf)|*.pdf",FileName="Hall-Tickets.pdf",DefaultExt="pdf",AddExtension=true};
        if(dialog.ShowDialog(this)!=DialogResult.OK)return;
        HallTicketsOutput.SavePdf(dialog.FileName,tickets,institution,settings);
        feedback.Text="Hall ticket PDF saved.";
    }

    private void SaveCsv(Ticket[] tickets,School institution,HallTicketsOutput.Options settings)
    {
        using var dialog=new SaveFileDialog{Title="Save Hall Tickets CSV",Filter="CSV file (*.csv)|*.csv",FileName="Hall-Tickets.csv",DefaultExt="csv",AddExtension=true};
        if(dialog.ShowDialog(this)!=DialogResult.OK)return;
        HallTicketsOutput.SaveCsv(dialog.FileName,tickets);
        feedback.Text="Hall ticket CSV saved.";
    }

    private void BackClick(object? sender,EventArgs e)
    {
        if(MdiParent is MainWindow shell)shell.OpenPage(typeof(DashboardForm));
        else Close();
    }

    private void DisposePreview(object? sender,EventArgs e)=>ticketPicture.Image?.Dispose();

    private async Task RunAsync(Func<Task> work)
    {
        if(busy || IsDisposed)return;
        busy=true;
        workspace.Enabled=false;
        feedback.Text="";
        try {await work();}
        catch(Exception error) when(LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {if(!IsDisposed)feedback.Text=error.Message;}
        finally {busy=false;if(!IsDisposed)workspace.Enabled=true;}
    }
}
