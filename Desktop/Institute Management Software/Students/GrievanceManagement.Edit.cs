using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

public sealed partial class GrievanceManagement
{
    private async void SupportRecordClicked(object? sender, EventArgs e)
    {
        if (!supportRecord.Enabled || tickets.CurrentRow is not Telerik.WinControls.UI.GridViewDataRowInfo row) return;
        string studentId = Convert.ToString(row.Cells["Student"].Value) ?? "";
        int ticketId = Convert.ToInt32(row.Cells["ID"].Value);
        refresh.Enabled = false;
        UpdateActions();
        try
        {
            var students = await StudentSupport.LoadStudentChoices();
            if (IsDisposed) return;
            var initial = new Dictionary<string, object> { ["stud_id"] = studentId, ["grievance_id"] = ticketId };
            using var editor = new StudentSupportEditor(students, initial,
                fields => StudentSupportSaveData.SaveAsync(null, null, fields));
            if (editor.ShowDialog(this) == DialogResult.OK)
                feedback.Text = "Meeting or feedback saved and linked to this grievance.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                UpdateActions();
            }
        }
    }

    private async void NewTicketClicked(object? sender, EventArgs e) => await OpenTicketEditor(null);

    private async void EditTicketClicked(object? sender, EventArgs e)
    {
        if (editTicket.Enabled && tickets.CurrentRow is Telerik.WinControls.UI.GridViewDataRowInfo row)
            await OpenTicketEditor(Convert.ToInt32(row.Cells["ID"].Value));
    }

    private async Task OpenTicketEditor(int? id)
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        UpdateActions();
        bool saved = false;
        try
        {
            var (students, initial) = await LocalQuery.RunAsync(async db =>
            {
                var choices = await LocalQuery.ReadAsync(db, """
                    SELECT Stud_ID AS 'Student ID', Stud_Name AS 'Name', Father_Name AS 'Father''s name',
                           AdmnNo AS 'Admission number', Course, Section
                    FROM studfulldetails ORDER BY Stud_Name,Stud_ID
                    """).ConfigureAwait(false);
                if (!id.HasValue) return (choices, (Dictionary<string, string>?)null);

                var matches = await LocalQuery.ReadAsync(db, """
                    SELECT id,stud_id,parent_username,complainant_name,complainant_type,category,sub_category,department,
                           priority,title,description,assigned_to,status,source_channel,resolution_notes,internal_notes,
                           DATE_FORMAT(follow_up_date,'%Y-%m-%d') AS follow_up_date,
                           DATE_FORMAT(due_date,'%Y-%m-%d') AS due_date,
                           DATE_FORMAT(date_filed,'%Y-%m-%d') AS date_filed,escalation_level,closure_reason
                    FROM grievance_tickets WHERE id=@id
                    """, ("id", id.Value)).ConfigureAwait(false);
                if (matches.Rows.Count == 0) throw new InvalidOperationException("Ticket not found.");
                var row = matches.Rows[0];
                if (LocalQuery.Text(row, "status") == "archived")
                    throw new InvalidOperationException("Restore this ticket before editing.");
                return (choices, matches.Columns.Cast<DataColumn>().ToDictionary(column => column.ColumnName,
                    column => Convert.ToString(row[column], CultureInfo.InvariantCulture) ?? ""));
            });
            if (IsDisposed) return;
            using var editor = new GrievanceTicketEditor(students, initial, values => GrievanceTicketSaveData.SaveAsync(id, values));
            saved = editor.ShowDialog(this) == DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                UpdateActions();
            }
        }
        if (saved && !IsDisposed) await LoadTickets(id.HasValue ? "Ticket updated" : "Ticket created");
    }
}
