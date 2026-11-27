using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class MegaCommunicationData
{
    internal sealed record Metadata(string Year, string School, string[] Classes);
    internal sealed record Draft(
        string StudentId, string StudentName, string Course, string Section,
        string Recipient, string ParentUsername, string Mobile, string Exam, string Subject, string Message, string Email = "");

    internal sealed record PerformanceParent(string Name, string Username, string Mobile, string Email)
    {
        internal string Address(string channel) => channel switch
        {
            "portal" => Username, "whatsapp" or "sms" => Mobile, "email" => Email, _ => ""
        };
    }

    internal static Task<int> SaveDraftsAsync(
        string campaign, string audience, string channel, string sourceDate, string template, IReadOnlyList<Draft> drafts) =>
        LocalQuery.RunAsync(async db =>
        {
            await CommunicationQueueSchema.EnsureAsync(db);
            using var transaction = db.BeginTransaction();
            await InsertDraftsAsync(db, transaction, campaign, audience, channel, "mega_communication", sourceDate, null, template, drafts);
            transaction.Commit();
            return drafts.Count;
        });

    internal static Task<PerformanceParent?> LoadPerformanceParentAsync(StudentPerformanceInterventionData.Scope scope, string exam) =>
        LocalQuery.RunAsync(async db =>
        {
            bool hasLink = await LocalQuery.HasColumnAsync(db, "Parent_Student_Map", "parent_username").ConfigureAwait(false);
            bool hasEmail = hasLink && await LocalQuery.HasColumnAsync(db, "Parent_Details", "email").ConfigureAwait(false);
            return await FindPerformanceParentAsync(db, null, scope, exam, hasLink, hasEmail).ConfigureAwait(false);
        });

    internal static Task SavePerformanceDraftAsync(StudentPerformanceInterventionData.Scope scope, string exam,
        string studentName, PerformanceParent recipient, string channel, string message) => LocalQuery.RunAsync(async db =>
    {
        message = message.Trim();
        if (message.Length is 0 or > 10000) throw new InvalidOperationException("Enter a message of up to 10,000 characters.");
        string destination = recipient.Address(channel);
        if (destination.Length == 0) throw new InvalidOperationException("This registered contact has no address for the selected channel.");
        await CommunicationQueueSchema.EnsureAsync(db).ConfigureAwait(false);
        bool hasLink = await LocalQuery.HasColumnAsync(db, "Parent_Student_Map", "parent_username").ConfigureAwait(false);
        bool hasEmail = hasLink && await LocalQuery.HasColumnAsync(db, "Parent_Details", "email").ConfigureAwait(false);
        using var transaction = db.BeginTransaction();
        var registered = await FindPerformanceParentAsync(db, transaction, scope, exam, hasLink, hasEmail).ConfigureAwait(false);
        if (registered == null || !string.Equals(registered.Address(channel), destination, StringComparison.Ordinal))
            throw new InvalidOperationException("The registered parent contact changed. Close this preview and review the current contact.");
        var draft = new Draft(scope.Student, studentName, scope.Course, scope.Section, registered.Name, registered.Username,
            registered.Mobile, exam, "Student academic performance & action plan", message, registered.Email);
        await InsertDraftsAsync(db, transaction, "exam_results", "parent", channel, "student_performance", scope.Source,
            "student_performance", message, new[] { draft }).ConfigureAwait(false);
        transaction.Commit();
        return true;
    });

    private static async Task<PerformanceParent?> FindPerformanceParentAsync(MySqlConnection db, MySqlTransaction? transaction,
        StudentPerformanceInterventionData.Scope scope, string exam, bool hasLink, bool hasEmail)
    {
        string username = hasLink
            ? "(SELECT MIN(p.parent_username) FROM Parent_Student_Map p WHERE BINARY p.stud_id=BINARY s.Stud_ID AND TRIM(p.parent_username)<>'')"
            : "NULL";
        string email = hasEmail ? $"(SELECT d.email FROM Parent_Details d WHERE d.username={username} LIMIT 1)" : "NULL";
        using var query = LocalQuery.Command(db, $"""
            SELECT s.Stud_Name,s.Father_Name,s.Mother_Name,s.MobileNumber,{username} AS ParentUsername,{email} AS Email
            FROM studfulldetails s
            WHERE BINARY s.Stud_ID=BINARY @student AND s.Course=@course AND s.Section=@section
                AND COALESCE(s.Deactive,0)=0 AND EXISTS (
                    SELECT 1 FROM Exams_Marks e WHERE BINARY e.Stud_ID=BINARY s.Stud_ID AND e.Course=@course
                        AND e.Section=@section AND e.AcademicYear=@year AND e.Exam=@exam)
            LIMIT 1
            """, ("student", scope.Student), ("course", scope.Course), ("section", scope.Section), ("year", scope.Year), ("exam", exam));
        query.Transaction = transaction;
        using var reader = await query.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        if (table.Rows.Count == 0) return null;
        var row = table.Rows[0];
        return new PerformanceParent(First(Text(row, "Father_Name"), Text(row, "Mother_Name"), (Text(row, "Stud_Name") + " Parent").Trim()),
            Text(row, "ParentUsername"), Text(row, "MobileNumber"), Text(row, "Email"));
    }

    private static async Task InsertDraftsAsync(MySqlConnection db, MySqlTransaction transaction, string campaign,
        string audience, string channel, string sourceType, string source, string? workspace, string template, IReadOnlyList<Draft> drafts)
    {
        string batch = Guid.NewGuid().ToString("N");
        foreach (Draft draft in drafts)
        {
            using var insert = LocalQuery.Command(db, """
                INSERT INTO mega_communication_queue
                (batch_id, campaign_type, audience, channel, delivery_channels_json, subject, template_message, rendered_message,
                 workspace_mode, source_type, source_ref, stud_id, stud_name, course, section, exam_name, recipient_name,
                 recipient_role, parent_username, mobile_number, email, status)
                VALUES (@batch, @campaign, @audience, @channel, @channels, @subject, @template, @rendered, @workspace,
                        @sourceType, @source, @id, @student, @course, @section, @exam, @recipient, @audience, @parent,
                        @mobile, @email, 'draft')
                """, ("@batch", batch), ("@campaign", campaign), ("@audience", audience), ("@channel", channel),
                ("@channels", "[\"" + channel + "\"]"), ("@subject", draft.Subject), ("@template", template),
                ("@rendered", draft.Message), ("@workspace", (object?)workspace ?? DBNull.Value), ("@sourceType", sourceType),
                ("@source", source), ("@id", draft.StudentId), ("@student", draft.StudentName), ("@course", draft.Course),
                ("@section", draft.Section), ("@exam", draft.Exam), ("@recipient", draft.Recipient), ("@parent", draft.ParentUsername),
                ("@mobile", draft.Mobile), ("@email", draft.Email.Length == 0 ? DBNull.Value : draft.Email));
            insert.Transaction = transaction;
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    internal static Task<Metadata> LoadMetadataAsync() => LocalQuery.RunAsync(async db =>
    {
        var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
        var classes = await LocalQuery.ReadAsync(db, "SELECT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course");
        string school = "Institute ERP";
        if (await LocalQuery.HasColumnAsync(db, "school_profile", "school_name"))
        {
            var schools = await LocalQuery.ReadAsync(db, "SELECT school_name FROM school_profile WHERE id=1");
            if (schools.Rows.Count > 0 && Text(schools.Rows[0], "school_name").Length > 0)
                school = Text(schools.Rows[0], "school_name");
        }
        return new Metadata(
            years.Rows.Count == 0 ? "" : Text(years.Rows[0], "AcademicYear"), school,
            classes.Rows.Cast<DataRow>().Select(row => Text(row, "Course")).Where(value => value.Length > 0).ToArray());
    });

    internal static Task<string[]> LoadExamNamesAsync(string year, string course, string section) =>
        LocalQuery.RunAsync(async db =>
        {
            var exams = await LocalQuery.ReadAsync(db, """
                SELECT DISTINCT Exam FROM Exams_Marks
                WHERE AcademicYear=@year AND Course=@course AND (@section='' OR Section=@section)
                ORDER BY Exam
                """, ("@year", year), ("@course", course), ("@section", section));
            return exams.Rows.Cast<DataRow>().Select(row => Text(row, "Exam")).Where(value => value.Length > 0).ToArray();
        });

    internal static Task<DataTable> LoadRecipientsAsync(string campaign, bool birthdays, bool parent, string course,
        string section, DateTime date, string year, string exam) => LocalQuery.RunAsync(async db =>
    {
        bool hasArchiveFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive");
        bool hasAdmissionNumber = await LocalQuery.HasColumnAsync(db, "studfulldetails", "AdmnNo");
        bool hasParentLink = parent && await LocalQuery.HasColumnAsync(db, "Parent_Student_Map", "parent_username");
        string admission = hasAdmissionNumber ? "s.AdmnNo" : "''";
        string username = hasParentLink
            ? "(SELECT MIN(p.parent_username) FROM Parent_Student_Map p WHERE p.stud_id=s.Stud_ID)"
            : "''";
        string active = hasArchiveFlag ? "COALESCE(s.Deactive,0)=0" : "1=1";
        bool absence = campaign == "absentees";
        bool fees = campaign == "fee_reminders";
        bool exams = campaign == "exam_results";
        string roster = exams ? "e" : "s";
        string from = "studfulldetails s";
        string scope = birthdays
            ? "AND (TRIM(CAST(s.DOB AS CHAR)) LIKE @legacyBirth OR TRIM(CAST(s.DOB AS CHAR)) LIKE @isoBirth)"
            : "";
        string orderLimit = campaign == "greetings" && !birthdays ? "LIMIT 250" : "";
        string details = absence ? "a.On_Date AS On_Date" : "'' AS On_Date";
        string ordering = $"{roster}.Course, {roster}.Section, {roster}.Stud_Name";
        if (absence)
        {
            from += """

                INNER JOIN stud_attendance_abscents a ON s.Stud_ID=a.Stud_Id
                INNER JOIN stud_attendance_course c ON c.Course=s.Course AND c.Section=s.Section AND c.On_Date=a.On_Date
                """;
            scope = """
                AND a.On_Date IN (@date, @legacyDate, @slashDate)
                AND (COALESCE(a.I,0)+COALESCE(a.II,0)+COALESCE(a.III,0)+COALESCE(a.IV,0)
                   + COALESCE(a.V,0)+COALESCE(a.VI,0)+COALESCE(a.VII,0)+COALESCE(a.VIII,0)
                   + COALESCE(a.IX,0)+COALESCE(a.X,0)+COALESCE(a.XI,0)+COALESCE(a.XII,0)) > 0
                """;
        }
        else if (fees)
        {
            string concessions = await StudentFees.ActiveConcessionPredicateAsync(db);
            from += $"""

                INNER JOIN (
                    SELECT ledger.Stud_ID, SUM(ledger.Amount) AS Balance,
                           GROUP_CONCAT(DISTINCT CASE WHEN ledger.Assigned=1 THEN ledger.Type END
                                        ORDER BY ledger.Type SEPARATOR ', ') AS FeeHeads
                    FROM (
                        SELECT Stud_ID, Course, Type, Amount, 1 AS Assigned
                        FROM fees_studentfeesstructure WHERE AcademicYear=@year
                        UNION ALL
                        SELECT t.Stud_ID, p.Course, t.Type, -t.Amount_Paid, 0
                        FROM fees_feestransactions t INNER JOIN studfulldetails p ON p.Stud_ID=t.Stud_ID
                        WHERE t.AcademicYear=@year
                        UNION ALL
                        SELECT cc.Stud_ID, p.Course, cc.Feetype, -cc.Amount, 0
                        FROM (SELECT Stud_ID, Feetype, Amount FROM fee_consessions WHERE AcademicYear=@year {concessions}) cc
                        INNER JOIN studfulldetails p ON p.Stud_ID=cc.Stud_ID
                    ) ledger
                    INNER JOIN studfulldetails d ON d.Stud_ID=ledger.Stud_ID
                    WHERE EXISTS (
                        SELECT 1 FROM fees_feestructure fs
                        WHERE fs.Course=ledger.Course AND fs.Type=ledger.Type AND fs.AcademicYear=@year
                          AND COALESCE(fs.AddToDue,0)=1
                          AND (COALESCE(NULLIF(TRIM(fs.StudSeatType),''),'ALL')='ALL'
                               OR (LOWER(TRIM(fs.StudSeatType))='hostel' AND COALESCE(d.Hostler,0)=1)
                               OR TRIM(fs.StudSeatType)=COALESCE(d.Seattype,''))
                    )
                    GROUP BY ledger.Stud_ID
                    HAVING MAX(ledger.Assigned)=1 AND SUM(ledger.Amount)>0
                ) fee ON fee.Stud_ID=s.Stud_ID
                """;
            details += ", fee.Balance, fee.FeeHeads";
            ordering = "fee.Balance DESC, " + ordering;
        }
        else if (exams)
        {
            from += " INNER JOIN Exams_Marks e ON e.Stud_ID=s.Stud_ID";
            scope = "AND e.AcademicYear=@year AND e.Exam=@exam";
            details += ", e.Exam, " + string.Join(", ", Enumerable.Range(1, 12).Select(paper => $"e.`Paper-{paper}`"));
        }
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT DISTINCT s.Stud_ID, {roster}.Stud_Name, s.Father_Name, s.Mother_Name, {admission} AS AdmnNo,
                            {roster}.Course, {roster}.Section, s.MobileNumber, {username} AS ParentUsername, {details}
            FROM {from}
            WHERE {active} AND (@course='' OR {roster}.Course=@course) AND (@section='' OR {roster}.Section=@section)
            {scope}
            ORDER BY {ordering} {orderLimit}
            """, ("@course", course), ("@section", section), ("@year", year), ("@exam", exam),
            ("@date", DateText(date)), ("@legacyDate", date.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture)),
            ("@slashDate", date.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
            ("@legacyBirth", date.ToString("dd-MM", CultureInfo.InvariantCulture) + "%"),
            ("@isoBirth", "____-" + date.ToString("MM-dd", CultureInfo.InvariantCulture) + "%"));
        rows.Columns.Add("Selected", typeof(bool));
        rows.Columns.Add("Recipient", typeof(string));
        if (exams) rows.Columns.Add("TotalMarks", typeof(decimal));
        foreach (DataRow row in rows.Rows)
        {
            row["Selected"] = true;
            row["Recipient"] = parent
                ? First(Text(row, "Father_Name"), Text(row, "Mother_Name"), (Text(row, "Stud_Name") + " Parent").Trim())
                : First(Text(row, "Stud_Name"), "Student");
            if (exams)
            {
                decimal total = 0;
                for (int paper = 1; paper <= 12; paper++)
                    if (decimal.TryParse(Text(row, $"Paper-{paper}"), NumberStyles.Float, CultureInfo.InvariantCulture, out decimal marks))
                        total += marks;
                row["TotalMarks"] = decimal.Round(total, 2);
            }
        }
        return rows;
    });

    internal static string Text(DataRow row, string field) => LocalQuery.Text(row, field).Trim();

    internal static string OptionalText(DataRow row, string field) => row.Table.Columns.Contains(field) ? Text(row, field) : "";

    private static string Amount(DataRow row, string field) =>
        (row.Table.Columns.Contains(field) ? LocalQuery.Amount(row, field) : 0m)
        .ToString("#,##0.##", CultureInfo.GetCultureInfo("en-IN"));

    internal static string DateText(DateTime date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string First(params string[] values) => values.First(value => value.Length > 0);

    internal static string Render(string template, DataRow row, DateTime date, Metadata metadata)
    {
        string student = First(Text(row, "Stud_Name"), "Student");
        string reference = First(Text(row, "On_Date"), DateText(date));
        string course = Text(row, "Course");
        string section = Text(row, "Section");
        string classLabel = string.Join("-", new[] { course, section }.Where(value => value.Length > 0));
        string balance = "Rs " + Amount(row, "Balance");
        string feeHeads = First(OptionalText(row, "FeeHeads"), "Pending fees");
        string exam = OptionalText(row, "Exam");
        string total = Amount(row, "TotalMarks");
        foreach (var (token, value) in new (string, string)[]
        {
            ("%StudName%", student), ("%StudentID%", Text(row, "Stud_ID")), ("%date%", reference),
            ("%class%", classLabel), ("%Amt%", balance), ("%Fees%", feeHeads), ("%academic_year%", metadata.Year),
            ("%EXAM%", exam), ("%total%", total), ("%per%", ""), ("%grade%", ""), ("%school%", metadata.School),
            ("{{name}}", student), ("{{issue_date}}", reference), ("{{course}}", course), ("{{section}}", section),
            ("{{academic_year}}", metadata.Year), ("{{fee_due_amount}}", balance), ("{{exam_name}}", exam),
            ("{{marks_total}}", total), ("{{grade}}", ""), ("{{school_name}}", metadata.School), ("%college_summary%", "")
        })
            template = template.Replace(token, value);
        return template;
    }
}
