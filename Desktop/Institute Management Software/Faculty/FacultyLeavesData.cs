using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class FacultyLeavesData
{
    private const string Actor = "Desktop operator";
    internal sealed record Filters(string Search, string Status, string Department, string Designation, string Type,
        string Year, DateTime? From, DateTime? To, string Sort, int Page, int Size, bool Queue);
    internal sealed record Options(string[] Departments, string[] Designations, string[] Types, string[] Years, string Current);
    internal sealed record Page(DataTable Rows, int Total, int Pending, int Approved, int Rejected);
    internal sealed record Review(DataTable History, DataTable DepartmentOverlaps);
    internal sealed record Holiday(DateTime Date, string Title, string Type, string AppliesTo, string Remarks);

    internal static Task<Options> OptionsAsync() => LocalQuery.RunAsync(async db =>
    {
        async Task<string[]> Column(string sql, string column)
        {
            var table = await LocalQuery.ReadAsync(db, sql).ConfigureAwait(false);
            return table.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, column)).Where(text => text.Length > 0).Distinct().ToArray();
        }

        var departments = await Column("SELECT DISTINCT department FROM faculty ORDER BY department", "department").ConfigureAwait(false);
        var designations = await Column("SELECT DISTINCT Designation FROM faculty ORDER BY Designation", "Designation").ConfigureAwait(false);
        var types = await LocalQuery.HasColumnAsync(db, "faculty_leave_types", "LeaveType").ConfigureAwait(false)
            ? await Column("SELECT LeaveType FROM faculty_leave_types ORDER BY Active DESC,LeaveType", "LeaveType").ConfigureAwait(false)
            : Array.Empty<string>();
        if (types.Length == 0 && await LocalQuery.HasColumnAsync(db, "faculty_leave_applications", "LeaveType").ConfigureAwait(false))
            types = await Column("SELECT DISTINCT LeaveType FROM faculty_leave_applications ORDER BY LeaveType", "LeaveType").ConfigureAwait(false);
        var current = await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false)
            ? (await Column("SELECT AcademicYear FROM academicyear LIMIT 1", "AcademicYear").ConfigureAwait(false)).FirstOrDefault() ?? ""
            : "";
        var years = await LocalQuery.HasColumnAsync(db, "academicyears", "AcademicYears").ConfigureAwait(false)
            ? await Column("SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC", "AcademicYears").ConfigureAwait(false)
            : Array.Empty<string>();
        return new Options(departments, designations, types, years.Prepend(current).Where(value => value.Length > 0).Distinct().ToArray(), current);
    });

    internal static Task<Page> ApplicationsAsync(Filters filter) => LocalQuery.RunAsync(async db =>
    {
        if (filter.From > filter.To) throw new InvalidOperationException("Date range is reversed.");
        if (!await LocalQuery.HasColumnAsync(db, "faculty_leave_applications", "id").ConfigureAwait(false))
            return new Page(new DataTable(), 0, 0, 0, 0);

        bool state = await LocalQuery.HasColumnAsync(db, "faculty_leave_request_state", "ApplicationID").ConfigureAwait(false);
        bool audit = state && await LocalQuery.HasColumnAsync(db, "faculty_leave_audit", "ApplicationID").ConfigureAwait(false);
        bool delegations = state && await LocalQuery.HasColumnAsync(db, "faculty_leave_delegations", "Delegate").ConfigureAwait(false);
        string joins = " FROM faculty_leave_applications a LEFT JOIN faculty f ON f.Facultyid=a.FacultyID" +
            (state ? " LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id" : "");
        var where = new List<string> { "1=1" };
        var args = new List<(string Name, object Value)>();
        void Equal(string column, string parameter, string value)
        {
            if (value.Length == 0) return;
            where.Add($"{column}=@{parameter}");
            args.Add((parameter, value));
        }
        Equal("a.Status", "status", filter.Status);
        Equal("f.department", "department", filter.Department);
        Equal("f.Designation", "designation", filter.Designation);
        Equal("a.LeaveType", "type", filter.Type);
        if (filter.Search.Length > 0)
        {
            where.Add("CONCAT_WS(' ',f.Faculty_Name,f.Last_Name,a.FacultyID,a.Reason) LIKE @search");
            args.Add(("search", $"%{filter.Search}%"));
        }
        if (filter.Year.Length > 0)
        {
            var (first, last) = Bounds(filter.Year);
            args.Add(("first", Iso(first)));
            args.Add(("last", Iso(last)));
            if (state)
            {
                where.Add("(s.AcademicYear IN (@year,@fullYear) OR ((s.ApplicationID IS NULL OR s.AcademicYear='') AND a.FromDate<=@last AND a.ToDate>=@first))");
                args.Add(("year", $"{first.Year}-{(first.Year + 1) % 100:00}"));
                args.Add(("fullYear", $"{first.Year}-{first.Year + 1}"));
            }
            else where.Add("(a.FromDate<=@last AND a.ToDate>=@first)");
        }
        if (filter.From is DateTime from)
        {
            where.Add("a.ToDate>=@from");
            args.Add(("from", Iso(from)));
        }
        if (filter.To is DateTime to)
        {
            where.Add("a.FromDate<=@to");
            args.Add(("to", Iso(to)));
        }
        if (filter.Queue && state)
        {
            const string level = "JSON_EXTRACT(s.PolicyJSON,CONCAT('$.levels[',COALESCE(s.CurrentLevel,0),']'))";
            var visible = new List<string>
            {
                "s.ApplicationID IS NULL",
                $"JSON_EXTRACT({level},'$.admin')=true",
                $"JSON_CONTAINS(JSON_EXTRACT({level},'$.approvers'),JSON_QUOTE(@actor))",
                $"(TIMESTAMPDIFF(HOUR,s.LevelStarted,UTC_TIMESTAMP())>=JSON_EXTRACT({level},'$.escalate_after_hours') AND JSON_CONTAINS(JSON_EXTRACT({level},'$.escalate_to'),JSON_QUOTE(@actor)))"
            };
            if (delegations)
                visible.Add($"""
                    EXISTS(SELECT 1 FROM faculty_leave_delegations d WHERE d.Delegate=@actor AND d.Active=1
                        AND d.ValidFrom<=CURRENT_DATE AND d.ValidTo>=CURRENT_DATE AND d.Department IN ('',f.department)
                        AND JSON_CONTAINS(JSON_EXTRACT({level},'$.approvers'),JSON_QUOTE(d.Approver)))
                    """);
            if (audit) visible.Add("(a.Status<>'Pending' AND EXISTS(SELECT 1 FROM faculty_leave_audit ev WHERE ev.ApplicationID=a.id AND ev.Actor=@actor))");
            where.Add("(" + string.Join(" OR ", visible) + ")");
            args.Add(("actor", Actor));
        }
        string scope = joins + " WHERE " + string.Join(" AND ", where);
        var stats = await LocalQuery.ReadAsync(db, """
            SELECT COUNT(*) AS Total,SUM(a.Status='Pending') AS Pending,SUM(a.Status='Approved') AS Approved,SUM(a.Status='Rejected') AS Rejected
            """ + scope, args.ToArray()).ConfigureAwait(false);
        string order = filter.Sort switch
        {
            "Leave start date" => "a.FromDate,a.id",
            "Faculty name" => "f.Faculty_Name,f.Last_Name,a.id",
            _ => "a.AppliedOn DESC,a.id DESC"
        };
        string revision = state ? "COALESCE(s.Revision,0) AS Revision,COALESCE(s.NeedsClarification,0) AS Clarification" :
            "0 AS Revision,0 AS Clarification";
        args.Add(("size", filter.Size));
        args.Add(("offset", (filter.Page - 1) * filter.Size));
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT a.id,a.FacultyID,TRIM(CONCAT_WS(' ',f.Faculty_Name,f.Last_Name)) AS FacultyName,
              f.department AS Department,f.Designation,a.LeaveType,a.FromDate,a.ToDate,
              a.TotalDays,a.SessionMode,a.Status,a.Reason,a.AppliedOn,{revision}
            {scope} ORDER BY {order} LIMIT @size OFFSET @offset
            """, args.ToArray()).ConfigureAwait(false);
        return new Page(rows, Number(stats, "Total"), Number(stats, "Pending"), Number(stats, "Approved"), Number(stats, "Rejected"));
    });

    internal static Task<Review> ReviewAsync(int id, string department, string from, string to) => LocalQuery.RunAsync(async db =>
    {
        var history = await LocalQuery.HasColumnAsync(db, "faculty_leave_audit", "ApplicationID").ConfigureAwait(false)
            ? await LocalQuery.ReadAsync(db, """
                SELECT CreatedOn,Actor,Action,Reason,PreviousJSON,UpdatedJSON
                FROM faculty_leave_audit WHERE ApplicationID=@id ORDER BY id
                """, ("id", id)).ConfigureAwait(false)
            : new DataTable();
        var overlaps = await LocalQuery.ReadAsync(db, """
            SELECT a.FacultyID,TRIM(CONCAT_WS(' ',f.Faculty_Name,f.Last_Name)) AS FacultyName,a.FromDate,a.ToDate,a.Status
            FROM faculty_leave_applications a JOIN faculty f ON f.Facultyid=a.FacultyID
            WHERE f.department=@department AND a.id<>@id AND a.Status IN ('Pending','Approved')
              AND a.FromDate<=@to AND a.ToDate>=@from ORDER BY a.FromDate,a.id LIMIT 100
            """, ("id", id), ("department", department), ("from", from), ("to", to)).ConfigureAwait(false);
        return new Review(history, overlaps);
    });

    internal static Task<DataTable> HolidaysAsync() => LocalQuery.RunAsync(async db =>
        await LocalQuery.HasColumnAsync(db, "faculty_holidays", "HolidayDate").ConfigureAwait(false)
            ? await LocalQuery.ReadAsync(db, """
                SELECT HolidayDate,Title,HolidayType,AppliesTo,Remarks FROM faculty_holidays ORDER BY HolidayDate DESC,id DESC
                """).ConfigureAwait(false) : new DataTable());

    internal static Task<long> SaveHolidayAsync(Holiday holiday) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(holiday.Title)) throw new InvalidOperationException("Holiday title is required.");
        if (holiday.Title.Length > 120 || holiday.Type.Length > 45 || holiday.AppliesTo.Length > 80 || holiday.Remarks.Length > 250)
            throw new InvalidOperationException("The holiday contains text longer than the field limit.");
        if (!await LocalQuery.HasColumnAsync(db, "faculty_holidays", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS faculty_holidays (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, HolidayDate VARCHAR(20) NOT NULL,
                    Title VARCHAR(120) NOT NULL, HolidayType VARCHAR(45) NOT NULL DEFAULT 'Holiday',
                    AppliesTo VARCHAR(80) NOT NULL DEFAULT 'All Faculty', Remarks VARCHAR(250) NULL,
                    CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_faculty_holidays_date(HolidayDate)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        if (!await LocalQuery.HasColumnAsync(db, "faculty_leave_audit", "ApplicationID").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS faculty_leave_audit (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY, ApplicationID INT NULL, FacultyID VARCHAR(45) NULL,
                    Actor VARCHAR(50) NOT NULL, Action VARCHAR(50) NOT NULL, Reason VARCHAR(500) NOT NULL,
                    PreviousJSON JSON NULL, UpdatedJSON JSON NULL, CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                    INDEX leave_audit_application(ApplicationID,id), INDEX leave_audit_faculty(FacultyID,id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        using var transaction = db.BeginTransaction();
        string date = Iso(holiday.Date);
        using var insert = LocalQuery.Command(db, """
            INSERT INTO faculty_holidays(HolidayDate,Title,HolidayType,AppliesTo,Remarks)
            VALUES(@date,@title,@type,@applies,@remarks)
            """, ("date", date), ("title", holiday.Title), ("type", holiday.Type), ("applies", holiday.AppliesTo), ("remarks", holiday.Remarks));
        insert.Transaction = transaction;
        await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        long id = insert.LastInsertedId;
        string snapshot = new JavaScriptSerializer().Serialize(new
        {
            id, holiday_date = date, title = holiday.Title, holiday_type = holiday.Type,
            applies_to = holiday.AppliesTo, remarks = holiday.Remarks
        });
        using var audit = LocalQuery.Command(db, """
            INSERT INTO faculty_leave_audit(ApplicationID,FacultyID,Actor,Action,Reason,PreviousJSON,UpdatedJSON)
            VALUES(NULL,NULL,@actor,'holiday_created',@title,'null',@snapshot)
            """, ("actor", Actor), ("title", holiday.Title), ("snapshot", snapshot));
        audit.Transaction = transaction;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return id;
    });

    internal static string Iso(DateTime value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static int Number(DataTable table, string column) => (int)LocalQuery.Amount(table.Rows[0], column);

    private static (DateTime First, DateTime Last) Bounds(string value)
    {
        var match = Regex.Match(value, @"^(\d{4})-(\d{2}|\d{4})$");
        if (!match.Success) throw new InvalidOperationException("Academic year must be YYYY-YY or YYYY-YYYY.");
        int start = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        string endText = match.Groups[2].Value;
        int end = int.Parse(endText, CultureInfo.InvariantCulture);
        if (start is < 1 or > 9998 || end != (endText.Length == 2 ? (start + 1) % 100 : start + 1))
            throw new InvalidOperationException("Academic year must contain consecutive years.");
        var first = new DateTime(start, 6, 1);
        return (first, first.AddYears(1).AddDays(-1));
    }
}
