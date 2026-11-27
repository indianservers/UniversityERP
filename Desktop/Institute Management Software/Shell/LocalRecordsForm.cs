using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed class DashboardLink
{
    public string Kind { get; set; } = "";
    public string Value { get; set; } = "";
    public string Year { get; set; } = "";
    public string Caption { get; set; } = "";
    internal string Key => $"{Kind}:{Year}:{Value}";
}

internal sealed class LocalRecordsForm : RadForm
{
    private readonly DashboardLink link;
    private readonly RadGridView grid = new() { Dock = DockStyle.Fill, ReadOnly = true, EnableFiltering = true };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, AutoSize = true };
    private readonly RadButton reload = new() { Text = "Refresh", Dock = DockStyle.Top };

    public LocalRecordsForm(DashboardLink link)
    {
        this.link = link;
        Text = link.Caption;
        ClientSize = new Size(930, 500);
        grid.MasterTemplate.AllowAddNewRow = false;
        grid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        Controls.Add(grid);
        Controls.Add(status);
        Controls.Add(reload);
        Shown += async (_, _) => await LoadRecordsAsync();
        reload.Click += async (_, _) => await LoadRecordsAsync();
    }

    private async Task LoadRecordsAsync()
    {
        reload.Enabled = false;
        status.Text = "Reading local records…";
        try
        {
            var rows = await ReadAsync();
            if (!IsDisposed)
            {
                grid.DataSource = rows;
                status.Text = rows.Rows.Count == 0 ? "No records found." : $"{rows.Rows.Count:N0} records";
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = $"Could not read records. {error.Message}";
        }
        finally
        {
            if (!IsDisposed) reload.Enabled = true;
        }
    }

    private Task<DataTable> ReadAsync() => LocalQuery.RunAsync(async connection =>
    {
        string today = DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        switch (link.Kind)
        {
            case "student":
            case "students":
                bool active = await LocalQuery.HasColumnAsync(connection, "studfulldetails", "Deactive").ConfigureAwait(false);
                return await LocalQuery.ReadAsync(connection, $"""
                    SELECT Stud_ID AS 'Student ID', AdmnNo AS 'Admission number', Stud_Name AS Student,
                           Course, Section, Father_Name AS 'Parent name', MobileNumber AS Mobile
                    FROM studfulldetails WHERE (@id='' OR Stud_ID=@id)
                      {(active ? "AND (@id<>'' OR COALESCE(Deactive,0)=0)" : "")}
                    ORDER BY Course,Section,Stud_Name LIMIT 500
                    """, ("id", link.Value)).ConfigureAwait(false);
            case "faculty":
                return await LocalQuery.ReadAsync(connection, """
                    SELECT Facultyid AS 'Faculty ID', Faculty_Name AS Name, Designation, department AS Department
                    FROM faculty ORDER BY Faculty_Name LIMIT 500
                    """).ConfigureAwait(false);
            case "receipt":
            case "receipts":
            case "fee-month":
                var rows = await LocalQuery.ReadAsync(connection, """
                    SELECT Fee_Reciept_No AS Receipt, Stud_ID AS 'Student ID', ST_Name AS Student, Course, Section,
                           Type AS 'Fee type', Amount_Paid AS Paid, On_Date AS Date, AcademicYear AS 'Academic year'
                    FROM fees_feestransactions
                    WHERE ((@year='' AND @receipt='') OR COALESCE(AcademicYear,'')=@year)
                      AND (@receipt='' OR CAST(Fee_Reciept_No AS CHAR)=@receipt)
                    ORDER BY ID DESC
                    """, ("year", link.Year), ("receipt", link.Kind == "receipt" ? link.Value : "")).ConfigureAwait(false);
                if (link.Kind == "fee-month")
                {
                    foreach (DataRow row in rows.Rows.Cast<DataRow>().ToArray())
                    {
                        if (DashboardData.ParseDate(LocalQuery.Text(row, "Date"))?.ToString("yyyy-MM", CultureInfo.InvariantCulture) != link.Value)
                            rows.Rows.Remove(row);
                    }
                }
                return rows;
            case "attendance":
                if (link.Value.Length != 0)
                    return await DashboardData.ReadAttendanceRecordsAsync(connection, link.Year, today, link.Value).ConfigureAwait(false);
                goto case "attendance-pending";
            case "attendance-pending":
                var attendance = await DashboardData.ReadAttendanceAsync(connection, link.Year, today).ConfigureAwait(false);
                foreach (DataRow row in attendance.Rows.Cast<DataRow>().ToArray())
                {
                    if ((link.Value.Length != 0 && LocalQuery.Text(row, "Course") != link.Value)
                        || (link.Kind == "attendance-pending" && LocalQuery.Text(row, "Status") != "Pending"))
                        attendance.Rows.Remove(row);
                }
                return attendance;
            case "exams":
                return await DashboardData.ReadExamsAsync(connection, link.Year, today).ConfigureAwait(false);
            case "events":
                return await DashboardData.ReadEventsAsync(connection, today).ConfigureAwait(false);
            default:
                throw new InvalidOperationException("Unsupported record view.");
        }
    });
}
