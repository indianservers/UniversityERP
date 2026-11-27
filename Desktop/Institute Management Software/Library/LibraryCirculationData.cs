using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed record LibraryCirculationPolicy(int LoanDays, int MaximumLoans, int MaximumRenewals);
internal sealed record LibraryIssueResult(int Id, DateTime DueOn);

internal sealed record LibraryOverview(int Titles, int Copies, int Available, int OnLoan, int Overdue, int Damaged, int Lost);

internal sealed record LibraryActivityDay(DateTime Date, int Issued, int Returned);
internal sealed record LibraryCategoryCount(string Label, int Count);
internal sealed record LibraryAnalytics(DateTime Today, LibraryActivityDay[] Activity,
    LibraryCategoryCount[] Categories, int ActiveMembers);

internal static class LibraryCirculationData
{
    private const string LoanSelect = """
        SELECT l.*,c.accession,t.title,s.Stud_Name,s.Course,s.Section,
          CASE WHEN l.returned_on IS NOT NULL THEN 'Returned' WHEN l.due_on<CURRENT_DATE THEN 'Overdue' ELSE 'On loan' END AS status,
          GREATEST(DATEDIFF(COALESCE(DATE(l.returned_on),CURRENT_DATE),l.due_on),0) AS overdue_days
        FROM library_v2_loans l JOIN library_v2_copies c ON c.id=l.copy_id
        JOIN library_v2_titles t ON t.id=c.title_id LEFT JOIN studfulldetails s ON s.Stud_ID=l.stud_id
        """;

    internal static Task<DataTable> ListLoansAsync(string query, string status, DateTime? from, DateTime? to,
        int limit = 50, int offset = 0)
    {
        if (limit is < 1 or > 200 || offset < 0) throw new ArgumentOutOfRangeException(nameof(limit));
        if (from?.Date > to?.Date) throw new InvalidOperationException("Invalid date range.");
        string predicate = status switch
        {
            "" => "",
            "active" => " AND l.returned_on IS NULL",
            "overdue" => " AND l.returned_on IS NULL AND l.due_on<CURRENT_DATE",
            "returned" => " AND l.returned_on IS NOT NULL",
            _ => throw new InvalidOperationException("Invalid loan filter.")
        };
        const string filters = """
             WHERE (c.accession LIKE @term OR t.title LIKE @term OR l.stud_id LIKE @term OR s.Stud_Name LIKE @term)
             AND (@from IS NULL OR l.issued_on>=@from) AND (@to IS NULL OR l.issued_on<=@to)
            """;
        const string sort = " ORDER BY l.id DESC LIMIT @limit OFFSET @offset";
        return LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, LoanSelect + filters + predicate + sort,
            ("term", $"%{query.Trim()}%"), ("from", (object?)from?.Date ?? DBNull.Value),
            ("to", (object?)to?.Date ?? DBNull.Value), ("limit", limit), ("offset", offset)));
    }

    internal static Task<(DataRow Loan, string School)> ReadReceiptAsync(int id) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, LoanSelect + " WHERE l.id=@id", ("id", id)).ConfigureAwait(false);
        if (rows.Rows.Count == 0) throw new InvalidOperationException("Loan not found.");
        string school = "";
        if (await LocalQuery.HasColumnAsync(db, "school_profile", "school_name").ConfigureAwait(false))
        {
            var profile = await LocalQuery.ReadAsync(db, "SELECT school_name FROM school_profile WHERE id=1").ConfigureAwait(false);
            if (profile.Rows.Count > 0) school = LocalQuery.Text(profile.Rows[0], "school_name").Trim();
        }
        return (rows.Rows[0], school);
    });

    internal static Task<DataTable> ListStudentsAsync(string query, int limit = 20, int offset = 0)
    {
        if (limit is < 1 or > 100 || offset < 0) throw new ArgumentOutOfRangeException(nameof(limit));
        return LocalQuery.RunAsync(async db =>
        {
            bool activeFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
            const string sql = """
                SELECT Stud_ID,Stud_Name,Father_Name,AdmnNo,Course,Section,
                    (SELECT COUNT(*) FROM library_v2_loans l WHERE l.stud_id=s.Stud_ID AND l.returned_on IS NULL) AS active_loans
                FROM studfulldetails s
                WHERE (Stud_ID LIKE @term OR Stud_Name LIKE @term OR Father_Name LIKE @term OR AdmnNo LIKE @term)
                """;
            return await LocalQuery.ReadAsync(db, sql + (activeFlag ? " AND COALESCE(Deactive,0)=0" : "") +
                " ORDER BY Stud_Name,Stud_ID LIMIT @limit OFFSET @offset", ("term", $"%{query.Trim()}%"),
                ("limit", limit), ("offset", offset)).ConfigureAwait(false);
        });
    }

    internal static Task<int> CountBorrowerLoansAsync(string studentId) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db,
            "SELECT COUNT(*) AS active_loans FROM library_v2_loans WHERE stud_id=@student AND returned_on IS NULL",
            ("student", studentId)).ConfigureAwait(false);
        return Convert.ToInt32(rows.Rows[0]["active_loans"]);
    });

    internal static Task<(DataTable Rows, int Total)> ListMembersAsync(string query, int limit, int offset)
    {
        if (limit is < 1 or > 100 || offset < 0) throw new ArgumentOutOfRangeException(nameof(limit));
        return LocalQuery.RunAsync(async db =>
        {
            bool activeFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
            string filter = """
                 FROM studfulldetails s
                 WHERE (s.Stud_ID LIKE @term OR s.Stud_Name LIKE @term OR s.Course LIKE @term OR s.Section LIKE @term)
                """ + (activeFlag ? " AND COALESCE(s.Deactive,0)=0" : "");
            string term = $"%{query.Trim()}%";
            var count = await LocalQuery.ReadAsync(db, "SELECT COUNT(*) AS total" + filter, ("term", term)).ConfigureAwait(false);
            const string fields = """
                SELECT s.Stud_ID,s.Stud_Name,s.Father_Name,s.AdmnNo,s.Course,s.Section,
                    (SELECT COUNT(*) FROM library_v2_loans l WHERE l.stud_id=s.Stud_ID AND l.returned_on IS NULL) AS active_loans,
                    (SELECT max_loans FROM library_v2_policy WHERE id=1) AS loan_limit
                """;
            var rows = await LocalQuery.ReadAsync(db, fields + filter + " ORDER BY s.Stud_Name,s.Stud_ID LIMIT @size OFFSET @skip",
                ("term", term), ("size", limit), ("skip", offset)).ConfigureAwait(false);
            return (rows, Convert.ToInt32(count.Rows[0]["total"]));
        });
    }

    internal static Task<DataTable> ListAuditAsync(int limit, int offset)
    {
        if (limit is < 1 or > 200 || offset < 0) throw new ArgumentOutOfRangeException(nameof(limit));
        return LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db,
            "SELECT * FROM library_v2_audit ORDER BY id DESC LIMIT @limit OFFSET @offset", ("limit", limit), ("offset", offset)));
    }

    internal static Task<LibraryOverview> ReadOverviewAsync() => LocalQuery.RunAsync(async db =>
    {
        var result = await LocalQuery.ReadAsync(db, """
            SELECT (SELECT COUNT(*) FROM library_v2_titles) AS titles,
                (SELECT COUNT(*) FROM library_v2_copies WHERE status<>'Archived') AS copies,
                (SELECT COUNT(*) FROM library_v2_copies c LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id
                    WHERE c.status='Available' AND l.id IS NULL) AS available,
                (SELECT COUNT(*) FROM library_v2_loans WHERE returned_on IS NULL) AS on_loan,
                (SELECT COUNT(*) FROM library_v2_loans WHERE returned_on IS NULL AND due_on<CURRENT_DATE) AS overdue,
                (SELECT COUNT(*) FROM library_v2_copies WHERE status='Damaged') AS damaged,
                (SELECT COUNT(*) FROM library_v2_copies WHERE status='Lost') AS lost
            """).ConfigureAwait(false);
        var row = result.Rows[0];
        int Count(string name) => Convert.ToInt32(row[name]);
        return new LibraryOverview(Count("titles"), Count("copies"), Count("available"), Count("on_loan"),
            Count("overdue"), Count("damaged"), Count("lost"));
    });

    internal static Task<LibraryAnalytics> ReadAnalyticsAsync() => LocalQuery.RunAsync(async db =>
    {
        var activity = await LocalQuery.ReadAsync(db, """
            SELECT date_key, SUM(issued) AS issued, SUM(returned) AS returned
            FROM (
                SELECT issued_on AS date_key, COUNT(*) AS issued, 0 AS returned
                FROM library_v2_loans WHERE issued_on>=DATE_SUB(CURRENT_DATE, INTERVAL 29 DAY)
                GROUP BY issued_on
                UNION ALL
                SELECT DATE(returned_on) AS date_key, 0 AS issued, COUNT(*) AS returned
                FROM library_v2_loans WHERE returned_on>=DATE_SUB(CURRENT_DATE, INTERVAL 29 DAY)
                GROUP BY DATE(returned_on)
            ) AS events GROUP BY date_key ORDER BY date_key
            """).ConfigureAwait(false);
        var categories = await LocalQuery.ReadAsync(db, """
            SELECT COALESCE(NULLIF(category,''),'Uncategorized') AS label,COUNT(*) AS count
            FROM library_v2_titles GROUP BY label ORDER BY count DESC,label
            """).ConfigureAwait(false);
        bool activeFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
        string memberQuery = "SELECT CURRENT_DATE AS today,COUNT(*) AS total FROM studfulldetails" +
            (activeFlag ? " WHERE COALESCE(Deactive,0)=0" : "");
        var summary = (await LocalQuery.ReadAsync(db, memberQuery).ConfigureAwait(false)).Rows[0];
        var events = activity.Rows.Cast<DataRow>().Select(row => new LibraryActivityDay(Convert.ToDateTime(row["date_key"]).Date,
            Convert.ToInt32(row["issued"]), Convert.ToInt32(row["returned"]))).ToArray();
        var groups = categories.Rows.Cast<DataRow>().Select(row => new LibraryCategoryCount(LocalQuery.Text(row, "label"),
            Convert.ToInt32(row["count"]))).ToArray();
        return new LibraryAnalytics(Convert.ToDateTime(summary["today"]).Date, events, groups, Convert.ToInt32(summary["total"]));
    });

    internal static Task<LibraryCirculationPolicy> PolicyAsync() =>
        LocalQuery.RunAsync(db => ReadPolicyAsync(db, null));

    internal static Task UpdatePolicyAsync(LibraryCirculationPolicy policy)
    {
        if (policy.LoanDays is < 1 or > 365 || policy.MaximumLoans is < 1 or > 100 || policy.MaximumRenewals is < 0 or > 20)
            throw new InvalidOperationException("Use 1–365 loan days, 1–100 loans per student and 0–20 renewals.");
        return WriteAsync(async (db, tx) =>
        {
            var previous = await ReadPolicyAsync(db, tx).ConfigureAwait(false);
            using var update = Command(db, tx, """
                UPDATE library_v2_policy SET loan_days=@days,max_loans=@loans,max_renewals=@renewals WHERE id=1
                """, ("days", policy.LoanDays), ("loans", policy.MaximumLoans), ("renewals", policy.MaximumRenewals));
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AuditAsync(db, tx, "policy_updated", 1, new { previous = PolicyPayload(previous), current = PolicyPayload(policy) }).ConfigureAwait(false);
            return true;
        });
    }

    internal static Task<LibraryIssueResult> IssueAsync(int copyId, string studentId, DateTime? requestedDueOn,
        string notes, string requestKey)
    {
        studentId = studentId.Trim();
        notes = notes.Trim();
        requestKey = RequireRequestKey(requestKey);
        if (copyId <= 0) throw new InvalidOperationException("Select an available book copy.");
        if (studentId.Length is 0 or > 45) throw new InvalidOperationException("Select an active student.");
        if (notes.Length > 2000) throw new InvalidOperationException("Loan notes can contain up to 2,000 characters.");
        return LocalQuery.RunAsync(async db =>
        {
            bool hasActiveFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
            return await WriteOnConnectionAsync(db, async (connection, tx) =>
            {
                using (var replay = Command(connection, tx,
                    "SELECT id,copy_id,stud_id,due_on FROM library_v2_loans WHERE request_key=@key", ("key", requestKey)))
                using (var reader = await replay.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    if (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        if (Convert.ToInt32(reader["copy_id"]) != copyId || Convert.ToString(reader["stud_id"]) != studentId)
                            throw new InvalidOperationException("Request key already used for another loan.");
                        return new LibraryIssueResult(Convert.ToInt32(reader["id"]), Convert.ToDateTime(reader["due_on"]));
                    }
                }

                using var student = Command(connection, tx, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@student" +
                    (hasActiveFlag ? " AND COALESCE(Deactive,0)=0" : "") + " FOR UPDATE", ("student", studentId));
                if (await student.ExecuteScalarAsync().ConfigureAwait(false) == null)
                    throw new InvalidOperationException("Student is missing or inactive. Select an active student.");
                using var racks = Command(connection, tx, "SELECT COUNT(*) FROM library_v2_racks");
                if (Convert.ToInt32(await racks.ExecuteScalarAsync().ConfigureAwait(false)) == 0)
                    throw new InvalidOperationException("Complete Library setup by adding at least one rack.");
                using var copy = Command(connection, tx, "SELECT status FROM library_v2_copies WHERE id=@copy", ("copy", copyId));
                if (!Equals(await copy.ExecuteScalarAsync().ConfigureAwait(false), "Available"))
                    throw new InvalidOperationException("This copy is not available.");
                using var active = Command(connection, tx, "SELECT id FROM library_v2_loans WHERE active_copy_id=@copy", ("copy", copyId));
                if (await active.ExecuteScalarAsync().ConfigureAwait(false) != null)
                    throw new InvalidOperationException("This copy is already on loan.");
                var policy = await ReadPolicyAsync(connection, tx).ConfigureAwait(false);
                using var borrowerLoans = Command(connection, tx,
                    "SELECT COUNT(*) FROM library_v2_loans WHERE stud_id=@student AND returned_on IS NULL", ("student", studentId));
                if (Convert.ToInt32(await borrowerLoans.ExecuteScalarAsync().ConfigureAwait(false)) >= policy.MaximumLoans)
                    throw new InvalidOperationException("Student has reached the borrowing limit.");

                DateTime today = DateTime.Today;
                DateTime due = requestedDueOn?.Date ?? today.AddDays(policy.LoanDays);
                if (due < today || due > today.AddDays(365))
                    throw new InvalidOperationException("Due date must be today or within the next 365 days.");
                using var insert = Command(connection, tx, """
                    INSERT INTO library_v2_loans(copy_id,stud_id,issued_on,due_on,active_copy_id,renewal_limit,loan_days,issued_by,notes,request_key)
                    VALUES (@copy,@student,@today,@due,@copy,@renewals,@days,@actor,@notes,@key)
                    """, ("copy", copyId), ("student", studentId), ("today", today), ("due", due),
                    ("renewals", policy.MaximumRenewals), ("days", policy.LoanDays), ("actor", Environment.UserName),
                    ("notes", notes), ("key", requestKey));
                await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
                int id = checked((int)insert.LastInsertedId);
                await AuditAsync(connection, tx, "issued", id, new { copy_id = copyId, stud_id = studentId, due_on = DateText(due) }).ConfigureAwait(false);
                return new LibraryIssueResult(id, due);
            }).ConfigureAwait(false);
        });
    }

    internal static Task<bool> ReturnAsync(int id, string condition)
    {
        condition = condition.Trim();
        if (condition is not ("Good" or "Worn" or "Damaged" or "Lost"))
            throw new InvalidOperationException("Invalid return condition.");
        return WriteAsync(async (db, tx) =>
        {
            var loan = await ReadLoanStateAsync(db, tx, id).ConfigureAwait(false);
            if (loan.Returned) return false;
            using var update = Command(db, tx, """
                UPDATE library_v2_loans SET returned_on=NOW(),active_copy_id=NULL,returned_by=@actor,
                    return_condition=@condition WHERE id=@id
                """, ("actor", Environment.UserName), ("condition", condition), ("id", id));
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            using var copy = Command(db, tx, "UPDATE library_v2_copies SET status=@status,condition_name=@condition WHERE id=@id",
                ("status", condition is "Damaged" or "Lost" ? condition : "Available"), ("condition", condition), ("id", loan.CopyId));
            await copy.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AuditAsync(db, tx, "returned", id, new { condition }).ConfigureAwait(false);
            return true;
        });
    }

    internal static Task<DateTime?> RenewAsync(int id, string requestKey)
    {
        string key = RequireRequestKey(requestKey);
        return WriteAsync<DateTime?>(async (db, tx) =>
        {
            using (var replay = Command(db, tx, "SELECT action,record_key FROM library_v2_audit WHERE request_key=@key", ("key", key)))
            using (var reader = await replay.ExecuteReaderAsync().ConfigureAwait(false))
            {
                if (await reader.ReadAsync().ConfigureAwait(false))
                {
                    if (!Equals(reader["action"], "renewed") || !Equals(reader["record_key"], id.ToString(CultureInfo.InvariantCulture)))
                        throw new InvalidOperationException("Request key already used.");
                    return null;
                }
            }

            var loan = await ReadLoanStateAsync(db, tx, id).ConfigureAwait(false);
            if (loan.Returned) throw new InvalidOperationException("Returned loans cannot be renewed.");
            if (loan.Renewals >= loan.RenewalLimit) throw new InvalidOperationException("Renewal limit reached.");
            DateTime today = DateTime.Today;
            DateTime due = (loan.DueOn > today ? loan.DueOn : today).AddDays(loan.LoanDays);
            using var update = Command(db, tx, "UPDATE library_v2_loans SET due_on=@due,renewals=renewals+1 WHERE id=@id",
                ("due", due), ("id", id));
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AuditAsync(db, tx, "renewed", id, new { previous_due_on = DateText(loan.DueOn), due_on = DateText(due) }, key).ConfigureAwait(false);
            return due;
        });
    }

    private static async Task<LibraryCirculationPolicy> ReadPolicyAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        using var command = Command(db, tx, "SELECT loan_days,max_loans,max_renewals FROM library_v2_policy WHERE id=1");
        using var row = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await row.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Library migration is required.");
        return new LibraryCirculationPolicy(Convert.ToInt32(row["loan_days"]),
            Convert.ToInt32(row["max_loans"]), Convert.ToInt32(row["max_renewals"]));
    }

    private sealed record LoanState(int CopyId, DateTime DueOn, bool Returned, int Renewals, int RenewalLimit, int LoanDays);

    private static async Task<LoanState> ReadLoanStateAsync(MySqlConnection db, MySqlTransaction tx, int id)
    {
        using var command = Command(db, tx, """
            SELECT copy_id,due_on,returned_on,renewals,renewal_limit,loan_days FROM library_v2_loans WHERE id=@id
            """, ("id", id));
        using var row = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await row.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Loan not found.");
        return new LoanState(Convert.ToInt32(row["copy_id"]), Convert.ToDateTime(row["due_on"]), row["returned_on"] != DBNull.Value,
            Convert.ToInt32(row["renewals"]), Convert.ToInt32(row["renewal_limit"]), Convert.ToInt32(row["loan_days"]));
    }

    private static Task<T> WriteAsync<T>(Func<MySqlConnection, MySqlTransaction, Task<T>> operation) =>
        LocalQuery.RunAsync(db => WriteOnConnectionAsync(db, operation));

    private static async Task<T> WriteOnConnectionAsync<T>(MySqlConnection db, Func<MySqlConnection, MySqlTransaction, Task<T>> operation)
    {
        using var transaction = db.BeginTransaction(IsolationLevel.ReadCommitted);
        try
        {
            using var lockRow = Command(db, transaction, "SELECT id FROM library_v2_policy WHERE id=1 FOR UPDATE");
            if (await lockRow.ExecuteScalarAsync().ConfigureAwait(false) == null)
                throw new InvalidOperationException("Library migration is required.");
            T result = await operation(db, transaction).ConfigureAwait(false);
            transaction.Commit();
            return result;
        }
        catch (MySqlException error) when (error.Number == 1146)
        {
            throw new InvalidOperationException("Library migration is required.", error);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This copy is already on loan or the request key is already used.", error);
        }
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction? tx, string sql, params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }

    private static async Task AuditAsync(MySqlConnection db, MySqlTransaction tx, string action, int id, object detail, string? key = null)
    {
        using var command = Command(db, tx,
            "INSERT INTO library_v2_audit(action,record_key,actor,details,request_key) VALUES (@action,@id,@actor,@details,@request)",
            ("action", action), ("id", id.ToString(CultureInfo.InvariantCulture)), ("actor", Environment.UserName),
            ("details", new JavaScriptSerializer().Serialize(detail)), ("request", (object?)key ?? DBNull.Value));
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static string RequireRequestKey(string value)
    {
        string key = value.Trim();
        if (key.Length is < 8 or > 80) throw new InvalidOperationException("A valid request key is required.");
        return key;
    }

    private static string DateText(DateTime value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static object PolicyPayload(LibraryCirculationPolicy policy) =>
        new { loan_days = policy.LoanDays, max_loans = policy.MaximumLoans, max_renewals = policy.MaximumRenewals };
}
