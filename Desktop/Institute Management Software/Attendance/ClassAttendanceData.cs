using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class ClassAttendanceData
{
    internal readonly record struct Scope(string Course, string Section)
    {
        public string Title => Course.Length == 0 ? "All Classes (Institute)" : Section.Length == 0 ? Course : $"{Course} · {Section}";
        public Scope Class => new(Course, "");
        public override string ToString() => Title;
    }
    internal sealed record DateValue(string Status, decimal? Hours = null, int? Periods = null, string Note = "",
        string HolidayType = "Institute", string? Start = null, string? End = null);
    internal sealed record MonthValue(decimal Working, decimal? Holidays, decimal? Hours, string Source = "manual", string Review = "");
    internal sealed record DateChange(Scope Scope, DateTime Date, DateValue Value, bool Restore = false);
    internal sealed record MonthChange(Scope Scope, DateTime Month, MonthValue Value, bool Restore = false);
    internal sealed record Metadata(string CurrentYear, string[] Years, Scope[] Scopes);
    internal sealed record HistoryEntry(string Kind, string Scope, string Period, string At, string Actor,
        string Reason, string Before, string After, string SearchText);
    internal sealed record MonthApproval(Scope Scope, DateTime Month);
    internal sealed class RevisionConflictException() : InvalidOperationException(
        "The calendar changed after you loaded it. Review the latest records before saving your draft.");
    internal sealed record Workspace(string Year, Dictionary<(Scope, DateTime), DateValue> Dates,
        Dictionary<(Scope, DateTime), MonthValue> Monthly, string Revision, HistoryEntry[] History, MonthApproval[] Approvals);
    internal static readonly Scope Institute = new("", "");
    internal static readonly DateValue Unmarked = new("unmarked");
    internal static readonly string[] HolidayTypes = ["Institute", "National", "State", "Class-specific", "Other"];

    internal static DateTime[] SchoolMonths(string year)
    {
        if (!Regex.IsMatch(year, @"^[0-9]{4}(?:[-/][0-9]{2,4})?$") ||
            !int.TryParse(year.Substring(0, 4), out int firstYear) || firstYear is < 1900 or > 2200)
            throw new InvalidOperationException("Choose a valid academic year.");
        DateTime first = new(firstYear, 6, 1);
        return Enumerable.Range(0, 12).Select(first.AddMonths).ToArray();
    }

    internal static string PreviousYear(string year)
    {
        int first = SchoolMonths(year)[0].Year - 1;
        return year.Length == 7 ? $"{first}-{(first + 1) % 100:00}" : $"{first}-{first + 1}";
    }

    internal static DateTime[] MonthDates(DateTime month) =>
        Enumerable.Range(0, DateTime.DaysInMonth(month.Year, month.Month)).Select(index => month.AddDays(index)).ToArray();

    internal static DateValue EffectiveDate(IReadOnlyDictionary<(Scope, DateTime), DateValue> dates, Scope scope, DateTime date, out Scope source)
    {
        foreach (Scope level in Levels(scope))
            if (dates.TryGetValue((level, date.Date), out var found)) { source = level; return found; }
        source = Institute;
        return Unmarked;
    }

    internal static MonthValue CalendarTotals(IReadOnlyDictionary<(Scope, DateTime), DateValue> dates, Scope scope, DateTime month)
    {
        var days = MonthDates(month).Select(date => EffectiveDate(dates, scope, date, out _)).ToArray();
        var working = days.Where(day => day.Status == "working").ToArray();
        return new(working.Length, days.Count(day => day.Status == "holiday"),
            working.Any(day => day.Hours == null) ? null : working.Sum(day => day.Hours ?? 0), "calendar");
    }

    internal static MonthValue EffectiveMonth(IReadOnlyDictionary<(Scope, DateTime), MonthValue> months,
        IReadOnlyDictionary<(Scope, DateTime), DateValue> dates, Scope scope, DateTime month)
    {
        if (scope.Course.Length > 0 && scope.Section.Length == 0)
        {
            var sections = months.Where(item => item.Key.Item1.Course == scope.Course
                && item.Key.Item1.Section.Length > 0 && item.Key.Item2 == month).ToArray();
            if (sections.Length > 0)
            {
                var candidates = sections.AsEnumerable();
                if (months.TryGetValue((scope, month), out var classValue) && classValue.Source != "draft-class")
                    candidates = candidates.Concat(new[] { new KeyValuePair<(Scope, DateTime), MonthValue>((scope, month), classValue) });
                var winner = candidates.OrderByDescending(item => item.Value.Working).First();
                return winner.Value with
                {
                    Holidays = winner.Value.Holidays ?? CalendarTotals(dates, winner.Key.Item1, month).Holidays,
                    Source = winner.Key.Item1.Section.Length > 0 ? "Section maximum" : winner.Value.Source
                };
            }
        }
        MonthValue actual = CalendarTotals(dates, scope, month);
        foreach (Scope level in Levels(scope))
            if (months.TryGetValue((level, month), out var value))
                return value with { Holidays = value.Holidays ?? actual.Holidays, Source = level != scope ? "Inherited monthly override" : value.Source };
        return actual;
    }

    internal static void ValidateMonth(DateTime month, MonthValue value)
    {
        int length = DateTime.DaysInMonth(month.Year, month.Month);
        if (value.Working < 0 || value.Working > length || value.Working * 2m % 1m != 0)
            throw new InvalidOperationException("Working days must use whole or half days within the month.");
        if (value.Holidays is decimal holidays && (holidays < 0 || holidays * 2m % 1m != 0 || value.Working + holidays > length))
            throw new InvalidOperationException("Working days and holidays must fit the month and use whole or half days.");
        if (value.Hours is decimal hours && (hours < 0 || hours > value.Working * 24m))
            throw new InvalidOperationException("Hours must be between zero and 24 per working day.");
    }

    internal static void ValidateDate(DateValue value)
    {
        if (value.Status is not ("working" or "holiday" or "unmarked") || !HolidayTypes.Contains(value.HolidayType) ||
            value.Note.Length > 250 || value.Hours is < 0 or > 24 || value.Periods is < 0 or > 24)
            throw new InvalidOperationException("Choose a valid status, with hours and periods between 0 and 24.");
        TimeSpan? start = ReadTime(value.Start), end = ReadTime(value.End);
        if (start.HasValue && end.HasValue && end <= start)
            throw new InvalidOperationException("End time must be after start time.");
    }

    private static TimeSpan? ReadTime(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (TimeSpan.TryParseExact(value, new[] { @"hh\:mm", @"hh\:mm\:ss" }, CultureInfo.InvariantCulture, out var time) &&
            time >= TimeSpan.Zero && time < TimeSpan.FromDays(1))
            return time;
        throw new InvalidOperationException("Enter optional times in HH:mm format.");
    }

    private static IEnumerable<Scope> Levels(Scope scope)
    {
        yield return scope;
        if (scope.Section.Length > 0) yield return scope.Class;
        if (scope.Course.Length > 0) yield return Institute;
    }

    internal static Task<Metadata> LoadMetadataAsync() => LocalQuery.RunAsync(async db =>
    {
        var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false);
        var current = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
        string defaultYear = current.Rows.Count == 1 ? LocalQuery.Text(current.Rows[0], "AcademicYear").Trim() : "";
        if (defaultYear.Length == 0) defaultYear = $"{DateTime.Today.Year}-{(DateTime.Today.Year + 1) % 100:00}";
        var choices = years.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "AcademicYears").Trim())
            .Concat(new[] { defaultYear, PreviousYear(defaultYear) }).Where(year => year.Length > 0).Distinct().ToArray();
        return new Metadata(defaultYear, choices, await LoadScopesAsync(db, null).ConfigureAwait(false));
    });

    private static async Task<Scope[]> LoadScopesAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        var data = await ReadAsync(db, tx, """
            SELECT DISTINCT c.Course, COALESCE(s.Section, '') AS Section
            FROM primarydata_courses c LEFT JOIN primarydata_sections s ON s.Course = c.Course
            WHERE c.`Show` = 1 AND c.Course IS NOT NULL AND c.Course <> ''
            ORDER BY c.Course, Section
            """).ConfigureAwait(false);
        return data.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Course"))
            .SelectMany(group => new[] { new Scope(group.Key, "") }.Concat(
                group.Select(row => LocalQuery.Text(row, "Section")).Where(section => section.Length > 0)
                    .Distinct().Select(section => new Scope(group.Key, section)))).ToArray();
    }

    internal static Task<Workspace> LoadAsync(string year) => LocalQuery.RunAsync(async db =>
    {
        await EnsureSchemaAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var raw = await ReadRawAsync(db, tx, year).ConfigureAwait(false);
        tx.Commit();
        return DecodeWorkspace(year, raw.Days, raw.Monthly);
    });

    internal static Task<Workspace> ChangeApprovalsAsync(Workspace baseline, Scope[] scopes, DateTime month, bool locked, string reason) =>
        SaveAsync(baseline, [], [], reason, scopes.Select(scope => new MonthApproval(scope, month)).ToArray(), locked);

    internal static Task<Workspace> SaveAsync(Workspace baseline, DateChange[] dateChanges, MonthChange[] changes, string reason) =>
        SaveAsync(baseline, dateChanges, changes, reason, [], false);

    private static Task<Workspace> SaveAsync(Workspace baseline, DateChange[] dateChanges, MonthChange[] changes,
        string reason, MonthApproval[] approvals, bool locked) =>
        LocalQuery.RunAsync(async db =>
        {
            if (dateChanges.Length + changes.Length > 10000 || reason.Length > 250)
                throw new InvalidOperationException("Save up to 10,000 changes with a reason no longer than 250 characters.");
            if (approvals.Length > 200 || (approvals.Length > 0 && reason.Length < 3))
                throw new InvalidOperationException("Select up to 200 scopes and enter a reason of 3 to 250 characters.");
            string lockName = "calendar-months:" + db.Database;
            await AcquireAsync(db, lockName).ConfigureAwait(false);
            try
            {
                using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
                var raw = await ReadRawAsync(db, tx, baseline.Year).ConfigureAwait(false);
                if (CreateRevision(raw.Days, raw.Monthly) != baseline.Revision)
                    throw new RevisionConflictException();
                var allowed = await LoadScopesAsync(db, tx).ConfigureAwait(false);
                var schoolMonths = SchoolMonths(baseline.Year);
                var rows = raw.Monthly.Rows.Cast<DataRow>().Select(row => new MonthlyRow(row)).ToList();
                var governance = Object(rows.FirstOrDefault(row => row.Scope == Institute)?.Meta, "_workspace");
                foreach (var approval in approvals)
                    CheckScopeAndPeriod(allowed, schoolMonths, approval.Scope, approval.Month);
                foreach (var change in dateChanges)
                {
                    CheckChange(governance, allowed, schoolMonths, change.Scope, change.Date);
                    ValidateDate(change.Value);
                }
                foreach (var change in changes)
                {
                    CheckChange(governance, allowed, schoolMonths, change.Scope, change.Month);
                    if (!change.Restore) ValidateMonth(change.Month, change.Value);
                }
                var before = DecodeWorkspace(baseline.Year, raw.Days, raw.Monthly);
                foreach (var change in dateChanges)
                    await WriteDateAsync(db, tx, change).ConfigureAwait(false);

                int id = Convert.ToInt32(await ScalarAsync(db, tx,
                    "SELECT COALESCE(MAX(id),0)+1 FROM attendance_monthlyattendance_course").ConfigureAwait(false));
                string now = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                foreach (var change in changes)
                {
                    var targets = rows.Where(row => row.Scope == change.Scope ||
                        (IsClass(change.Scope) && row.Scope.Course == change.Scope.Course)).ToList();
                    Scope[] required = IsClass(change.Scope)
                        ? allowed.Where(scope => scope.Course == change.Scope.Course && scope.Section.Length > 0).ToArray()
                        : [change.Scope];
                    if (required.Length == 0) required = [change.Scope];
                    foreach (Scope missing in required.Where(scope => targets.All(row => row.Scope != scope)))
                    {
                        var added = await InsertMonthlyAsync(db, tx, baseline.Year, id++, missing).ConfigureAwait(false);
                        rows.Add(added);
                        targets.Add(added);
                    }
                    foreach (var row in targets)
                    {
                        string column = Column(change.Month);
                        var prior = Object(row.Meta, column);
                        var history = List(prior, "history");
                        history.Add(new Dictionary<string, object?>
                        {
                            ["working"] = row.Values[change.Month.Month], ["holidays"] = Get(prior, "holidays"),
                            ["hours"] = Get(prior, "hours"), ["actor"] = "desktop", ["at"] = now
                        });
                        decimal value = change.Value.Working;
                        if (change.Restore)
                        {
                            row.Meta[column] = new Dictionary<string, object?> { ["inherit"] = true, ["history"] = history };
                            value = await InheritedWorkingAsync(db, tx, rows, row.Scope, change.Month).ConfigureAwait(false);
                        }
                        else row.Meta[column] = new Dictionary<string, object?>
                        {
                            ["holidays"] = change.Value.Holidays, ["hours"] = change.Value.Hours,
                            ["review_note"] = change.Value.Review, ["history"] = history
                        };
                        await WriteMonthAsync(db, tx, row, change.Month, value).ConfigureAwait(false);
                    }
                    if (change.Scope == Institute && !change.Restore)
                    {
                        foreach (var row in rows.Where(row => row.Scope != Institute))
                        {
                            string column = Column(change.Month);
                            if (Bool(Object(row.Meta, column), "inherit") || (Bool(row.Meta, "managed") && !row.Meta.ContainsKey(column)))
                                await WriteMonthAsync(db, tx, row, change.Month, change.Value.Working).ConfigureAwait(false);
                        }
                    }
                }

                if (dateChanges.Length + changes.Length + approvals.Length > 0)
                {
                    var saved = await ReadRawAsync(db, tx, baseline.Year).ConfigureAwait(false);
                    var entries = List(governance, "history");
                    RecordChanges(entries, before, DecodeWorkspace(baseline.Year, saved.Days, saved.Monthly), now, reason.Length == 0 ? "Working-day master update" : reason);
                    var locks = List(governance, "locks");
                    foreach (var approval in approvals)
                    {
                        var prior = locks.OfType<Dictionary<string, object?>>().FirstOrDefault(entry => ReadApproval(entry) == approval);
                        locks.RemoveAll(entry => entry is Dictionary<string, object?> item && ReadApproval(item) == approval);
                        var current = new Dictionary<string, object?>
                        {
                            ["course"] = approval.Scope.Course, ["section"] = approval.Scope.Section,
                            ["year"] = approval.Month.Year, ["month"] = approval.Month.Month,
                            ["actor"] = "desktop", ["at"] = now, ["reason"] = reason
                        };
                        if (locked) locks.Add(current);
                        entries.Add(new Dictionary<string, object?>(current)
                        {
                            ["kind"] = locked ? "approval" : "reopen",
                            ["value"] = approval.Month.ToString("yyyy-MM", CultureInfo.InvariantCulture),
                            ["before"] = prior, ["after"] = locked ? current : null
                        });
                    }
                    if (approvals.Length > 0) governance["locks"] = locks;
                    governance["history"] = entries;
                    governance["last_saved"] = new Dictionary<string, object?>
                    {
                        ["actor"] = "desktop", ["at"] = now, ["changes"] = dateChanges.Length + changes.Length
                    };
                    var governors = rows.Where(row => row.Scope == Institute).ToArray();
                    if (governors.Length == 0)
                        governors = [await InsertMonthlyAsync(db, tx, baseline.Year, id, Institute).ConfigureAwait(false)];
                    foreach (var row in governors)
                    {
                        row.Meta["_workspace"] = governance;
                        await ExecuteAsync(db, tx, "UPDATE attendance_monthlyattendance_course SET calendar_meta=@meta WHERE id=@id",
                            ("meta", Json().Serialize(row.Meta)), ("id", row.Id)).ConfigureAwait(false);
                    }
                }
                var final = await ReadRawAsync(db, tx, baseline.Year).ConfigureAwait(false);
                var result = DecodeWorkspace(baseline.Year, final.Days, final.Monthly);
                tx.Commit();
                return result;
            }
            finally
            {
                await ScalarAsync(db, null, "SELECT RELEASE_LOCK(@lock)", ("lock", lockName)).ConfigureAwait(false);
            }
        });

    private sealed class MonthlyRow
    {
        internal readonly int Id;
        internal readonly Scope Scope;
        internal readonly Dictionary<string, object?> Meta;
        internal readonly Dictionary<int, decimal?> Values = new();

        internal MonthlyRow(int id, Scope scope)
        {
            Id = id;
            Scope = scope;
            Meta = new() { ["managed"] = true };
            for (int month = 1; month <= 12; month++) Values[month] = 0;
        }

        internal MonthlyRow(DataRow row)
        {
            Id = Convert.ToInt32(row["id"], CultureInfo.InvariantCulture);
            string course = LocalQuery.Text(row, "Course");
            Scope = new(course == "__INSTITUTE__" ? "" : course, LocalQuery.Text(row, "Section"));
            Meta = Decode(LocalQuery.Text(row, "calendar_meta"));
            for (int month = 1; month <= 12; month++)
            {
                object cell = row[CultureInfo.InvariantCulture.DateTimeFormat.GetMonthName(month)];
                Values[month] = cell is DBNull ? null : Convert.ToDecimal(cell, CultureInfo.InvariantCulture);
            }
        }
    }

    private static async Task EnsureSchemaAsync(MySqlConnection db)
    {
        var columns = await CalendarColumnsAsync(db).ConfigureAwait(false);
        if (columns.Contains("course") && columns.Contains("section") && columns.Contains("details_json") &&
            await LocalQuery.HasColumnAsync(db, "attendance_monthlyattendance_course", "calendar_meta").ConfigureAwait(false)) return;

        string lockName = "calendar-months:" + db.Database;
        await AcquireAsync(db, lockName).ConfigureAwait(false);
        try
        {
            columns = await CalendarColumnsAsync(db).ConfigureAwait(false);
            if (columns.Count == 0)
                await ExecuteAsync(db, null, """
                    CREATE TABLE IF NOT EXISTS institute_working_days (
                        on_date DATE NOT NULL, course VARCHAR(45) NOT NULL DEFAULT '',
                        section VARCHAR(45) NOT NULL DEFAULT '', details_json JSON NULL,
                        status VARCHAR(12) NOT NULL, note VARCHAR(250) NOT NULL DEFAULT '',
                        updated_by VARCHAR(120) NOT NULL DEFAULT '',
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        PRIMARY KEY (on_date, course, section)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                    """).ConfigureAwait(false);
            else
            {
                var clauses = new List<string>();
                if (!columns.Contains("course")) clauses.Add("ADD COLUMN course VARCHAR(45) NOT NULL DEFAULT ''");
                if (!columns.Contains("section")) clauses.Add("ADD COLUMN section VARCHAR(45) NOT NULL DEFAULT ''");
                if (!columns.Contains("details_json")) clauses.Add("ADD COLUMN details_json JSON NULL");
                if (!columns.Contains("course"))
                {
                    clauses.Add("DROP PRIMARY KEY");
                    clauses.Add("ADD PRIMARY KEY (on_date, course, section)");
                }
                if (clauses.Count > 0)
                    await ExecuteAsync(db, null, "ALTER TABLE institute_working_days " + string.Join(", ", clauses)).ConfigureAwait(false);
            }
            if (!await LocalQuery.HasColumnAsync(db, "attendance_monthlyattendance_course", "calendar_meta").ConfigureAwait(false))
                await ExecuteAsync(db, null, "ALTER TABLE attendance_monthlyattendance_course ADD COLUMN calendar_meta JSON NULL").ConfigureAwait(false);
        }
        finally
        {
            await ScalarAsync(db, null, "SELECT RELEASE_LOCK(@lock)", ("lock", lockName)).ConfigureAwait(false);
        }
    }

    private static async Task<HashSet<string>> CalendarColumnsAsync(MySqlConnection db)
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT COLUMN_NAME FROM information_schema.columns
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='institute_working_days'
            """).ConfigureAwait(false);
        return new(rows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "COLUMN_NAME")), StringComparer.OrdinalIgnoreCase);
    }

    private static async Task AcquireAsync(MySqlConnection db, string lockName)
    {
        object? result = await ScalarAsync(db, null, "SELECT GET_LOCK(@lock,10)", ("lock", lockName)).ConfigureAwait(false);
        if (result is null or DBNull || Convert.ToInt32(result, CultureInfo.InvariantCulture) != 1)
            throw new InvalidOperationException("Another calendar save is in progress. Retry shortly.");
    }

    private static async Task<(DataTable Days, DataTable Monthly)> ReadRawAsync(MySqlConnection db, MySqlTransaction tx, string year)
    {
        DateTime first = SchoolMonths(year)[0];
        var days = await ReadAsync(db, tx, """
            SELECT * FROM institute_working_days WHERE on_date>=@first AND on_date<@last ORDER BY on_date,course,section
            """, ("first", first), ("last", first.AddYears(1))).ConfigureAwait(false);
        var months = await ReadAsync(db, tx, """
            SELECT * FROM attendance_monthlyattendance_course WHERE AcademicYear=@year ORDER BY id
            """, ("year", year)).ConfigureAwait(false);
        return (days, months);
    }

    private static Workspace DecodeWorkspace(string year, DataTable days, DataTable rows)
    {
        var dates = new Dictionary<(Scope, DateTime), DateValue>();
        foreach (DataRow row in days.Rows)
        {
            var scope = new Scope(LocalQuery.Text(row, "course"), LocalQuery.Text(row, "section"));
            var details = Decode(LocalQuery.Text(row, "details_json"));
            dates[(scope, Convert.ToDateTime(row["on_date"], CultureInfo.InvariantCulture).Date)] = new(
                LocalQuery.Text(row, "status"), Decimal(details, "hours"), (int?)Decimal(details, "periods"),
                LocalQuery.Text(row, "note"), Text(details, "holiday_type") ?? "Institute", Text(details, "start_time"), Text(details, "end_time"));
        }
        var months = new Dictionary<(Scope, DateTime), MonthValue>();
        Dictionary<string, object?>? governance = null;
        foreach (DataRow dataRow in rows.Rows)
        {
            var row = new MonthlyRow(dataRow);
            if (row.Scope == Institute && governance == null)
                governance = Object(row.Meta, "_workspace");
            foreach (DateTime month in SchoolMonths(year))
            {
                var entry = Object(row.Meta, Column(month));
                if (Bool(entry, "inherit") || (entry.Count == 0 && Bool(row.Meta, "managed"))) continue;
                months[(row.Scope, month)] = new(row.Values[month.Month] ?? 0, Decimal(entry, "holidays"), Decimal(entry, "hours"),
                    entry.Count == 0 ? "legacy" : "manual", Text(entry, "review_note") ?? "");
            }
        }
        var serializer = Json();
        HistoryEntry[] history = List(governance ?? new(), "history").OfType<Dictionary<string, object?>>()
            .Reverse().Select(entry =>
            {
                var scope = new Scope(Text(entry, "course") ?? "", Text(entry, "section") ?? "");
                string timestamp = Text(entry, "at") ?? "";
                return new HistoryEntry(Text(entry, "kind") ?? "", scope.Title, Text(entry, "value") ?? "",
                    DateTimeOffset.TryParse(timestamp, CultureInfo.InvariantCulture, DateTimeStyles.None, out var at)
                        ? at.ToLocalTime().ToString("g", CultureInfo.CurrentCulture) : timestamp,
                    Text(entry, "actor") ?? "", Text(entry, "reason") ?? "",
                    serializer.Serialize(Get(entry, "before")), serializer.Serialize(Get(entry, "after")),
                    serializer.Serialize(entry));
            }).ToArray();
        var approvals = List(governance ?? new(), "locks").OfType<Dictionary<string, object?>>()
            .Select(ReadApproval).OfType<MonthApproval>().ToArray();
        return new(year, dates, months, CreateRevision(days, rows), history, approvals);
    }

    private static string CreateRevision(DataTable days, DataTable months)
    {
        var rows = new[] { days, months }.Select(table => table.Rows.Cast<DataRow>().Select(row =>
            row.ItemArray.Select(value => value is DateTime time ? time.ToString("o", CultureInfo.InvariantCulture)
                : value is DBNull ? null : Convert.ToString(value, CultureInfo.InvariantCulture)).ToArray()).ToArray()).ToArray();
        using var sha = SHA256.Create();
        return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(Json().Serialize(rows))));
    }

    private static void CheckChange(Dictionary<string, object?> metadata, Scope[] allowed, DateTime[] year, Scope scope, DateTime period)
    {
        CheckScopeAndPeriod(allowed, year, scope, period);
        var approvals = List(metadata, "locks").OfType<Dictionary<string, object?>>().Select(ReadApproval).OfType<MonthApproval>();
        if (FindApproval(approvals, scope, period) is { } approval)
            throw new InvalidOperationException($"{period:yyyy-MM} is approved and locked for {approval.Scope.Title}. Reopen it with a reason before editing.");
    }

    private static void CheckScopeAndPeriod(Scope[] allowed, DateTime[] year, Scope scope, DateTime period)
    {
        if (scope != Institute && !allowed.Contains(scope))
            throw new InvalidOperationException("Choose a class and section from this institute.");
        if (!year.Contains(MonthOf(period)))
            throw new InvalidOperationException("Choose a date in the selected academic year.");
    }

    private static MonthApproval? ReadApproval(Dictionary<string, object?> entry)
    {
        int year = (int)(Decimal(entry, "year") ?? 0), month = (int)(Decimal(entry, "month") ?? 0);
        return year is >= 1 and <= 9999 && month is >= 1 and <= 12
            ? new(new Scope(Text(entry, "course") ?? "", Text(entry, "section") ?? ""), new DateTime(year, month, 1))
            : null;
    }

    internal static MonthApproval? FindApproval(IEnumerable<MonthApproval> approvals, Scope scope, DateTime period) =>
        approvals.FirstOrDefault(item => item.Month == MonthOf(period) &&
            (scope.Course.Length == 0 || item.Scope.Course.Length == 0 ||
             (scope.Course == item.Scope.Course &&
              (scope.Section.Length == 0 || item.Scope.Section.Length == 0 || scope.Section == item.Scope.Section))));

    private static async Task WriteDateAsync(MySqlConnection db, MySqlTransaction tx, DateChange change)
    {
        var (scope, date, value, restore) = change;
        if (restore || (scope == Institute && value.Status == "unmarked"))
        {
            await ExecuteAsync(db, tx, "DELETE FROM institute_working_days WHERE on_date=@date AND course=@course AND section=@section",
                ("date", date), ("course", scope.Course), ("section", scope.Section)).ConfigureAwait(false);
            return;
        }
        await ExecuteAsync(db, tx, """
            INSERT INTO institute_working_days (on_date,course,section,status,note,details_json,updated_by)
            VALUES (@date,@course,@section,@status,@note,@details,'desktop')
            ON DUPLICATE KEY UPDATE status=VALUES(status),note=VALUES(note),details_json=VALUES(details_json),updated_by=VALUES(updated_by)
            """, ("date", date), ("course", scope.Course), ("section", scope.Section), ("status", value.Status),
            ("note", value.Note.Trim()), ("details", Json().Serialize(DateDetails(value)))).ConfigureAwait(false);
    }

    private static Dictionary<string, object?> DateDetails(DateValue value) => new()
    {
        ["hours"] = value.Status == "working" ? value.Hours : 0, ["periods"] = value.Status == "working" ? value.Periods : 0,
        ["holiday_type"] = value.HolidayType, ["start_time"] = value.Status == "working" ? value.Start : null,
        ["end_time"] = value.Status == "working" ? value.End : null
    };

    private static async Task<MonthlyRow> InsertMonthlyAsync(MySqlConnection db, MySqlTransaction tx, string year, int id, Scope scope)
    {
        var row = new MonthlyRow(id, scope);
        await ExecuteAsync(db, tx, """
            INSERT INTO attendance_monthlyattendance_course (id,Course,Section,AcademicYear,calendar_meta)
            VALUES (@id,@course,@section,@year,@meta)
            """, ("id", id), ("course", scope == Institute ? "__INSTITUTE__" : scope.Course),
            ("section", scope.Section), ("year", year), ("meta", Json().Serialize(row.Meta))).ConfigureAwait(false);
        return row;
    }

    private static async Task WriteMonthAsync(MySqlConnection db, MySqlTransaction tx, MonthlyRow row, DateTime month, decimal value)
    {
        row.Values[month.Month] = value;
        await ExecuteAsync(db, tx, $"UPDATE attendance_monthlyattendance_course SET `{Column(month)}`=@value,calendar_meta=@meta WHERE id=@id",
            ("value", value), ("meta", Json().Serialize(row.Meta)), ("id", row.Id)).ConfigureAwait(false);
    }

    private static async Task<decimal> InheritedWorkingAsync(MySqlConnection db, MySqlTransaction tx, List<MonthlyRow> rows, Scope scope, DateTime month)
    {
        string column = Column(month);
        var basis = rows.FirstOrDefault(row => row.Scope == Institute);
        if (scope != Institute && basis != null && !Bool(Object(basis.Meta, column), "inherit") &&
            (!Bool(basis.Meta, "managed") || basis.Meta.ContainsKey(column)))
            return basis.Values[month.Month] ?? 0;

        var records = await ReadAsync(db, tx, """
            SELECT course,section,on_date,status FROM institute_working_days
            WHERE on_date>=@month AND on_date<@next AND (course='' OR course=@course)
            """, ("month", month), ("next", month.AddMonths(1)), ("course", scope.Course)).ConfigureAwait(false);
        var days = records.Rows.Cast<DataRow>().ToDictionary(row => (new Scope(LocalQuery.Text(row, "course"), LocalQuery.Text(row, "section")),
            Convert.ToDateTime(row["on_date"], CultureInfo.InvariantCulture).Date), row => new DateValue(LocalQuery.Text(row, "status")));
        return CalendarTotals(days, scope, month).Working;
    }

    private static void RecordChanges(List<object?> history, Workspace before, Workspace after, string now, string reason)
    {
        foreach (var key in before.Dates.Keys.Union(after.Dates.Keys))
        {
            before.Dates.TryGetValue(key, out var prior);
            after.Dates.TryGetValue(key, out var current);
            if (prior == current) continue;
            Dictionary<string, object?>? ConvertDate(DateValue? value)
            {
                if (value == null) return null;
                var result = DateDetails(value);
                result["status"] = value.Status;
                result["note"] = value.Note;
                return result;
            }
            AddHistory(history, "date", key.Item1, key.Item2.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                ConvertDate(prior), ConvertDate(current), now, reason);
        }
        foreach (var key in before.Monthly.Keys.Union(after.Monthly.Keys))
        {
            before.Monthly.TryGetValue(key, out var prior);
            after.Monthly.TryGetValue(key, out var current);
            if (prior == current) continue;
            Dictionary<string, object?>? ConvertMonth(MonthValue? value) => value == null ? null : new()
            {
                ["working"] = value.Working, ["holidays"] = value.Holidays, ["hours"] = value.Hours,
                ["inherit"] = false, ["review_note"] = value.Review
            };
            AddHistory(history, "month", key.Item1, Column(key.Item2), ConvertMonth(prior), ConvertMonth(current), now, reason);
        }
    }

    private static void AddHistory(List<object?> history, string kind, Scope scope, string value,
        object? before, object? after, string now, string reason) => history.Add(new Dictionary<string, object?>
        {
            ["kind"] = kind, ["course"] = scope.Course, ["section"] = scope.Section, ["value"] = value,
            ["before"] = before, ["after"] = after, ["actor"] = "desktop", ["at"] = now, ["reason"] = reason
        });

    internal static bool IsClass(Scope scope) => scope.Course.Length > 0 && scope.Section.Length == 0;
    internal static DateTime MonthOf(DateTime date) => new(date.Year, date.Month, 1);
    private static string Column(DateTime month) => CultureInfo.InvariantCulture.DateTimeFormat.GetMonthName(month.Month);
    private static JavaScriptSerializer Json() => new() { MaxJsonLength = int.MaxValue };
    private static Dictionary<string, object?> Decode(string json) => string.IsNullOrWhiteSpace(json) ? new() :
        Json().DeserializeObject(json) as Dictionary<string, object?> ?? throw new FormatException("Invalid calendar metadata.");
    private static object? Get(IReadOnlyDictionary<string, object?>? row, string key) =>
        row != null && row.TryGetValue(key, out var result) ? result : null;
    private static Dictionary<string, object?> Object(IReadOnlyDictionary<string, object?>? row, string key) =>
        Get(row, key) as Dictionary<string, object?> ?? new();
    private static List<object?> List(IReadOnlyDictionary<string, object?> row, string key) =>
        Get(row, key) is System.Collections.IList array ? array.Cast<object?>().ToList() : [];
    private static decimal? Decimal(IReadOnlyDictionary<string, object?> row, string key) =>
        Get(row, key) is object value ? Convert.ToDecimal(value, CultureInfo.InvariantCulture) : null;
    private static bool Bool(IReadOnlyDictionary<string, object?> row, string key) =>
        Get(row, key) is object value && Convert.ToBoolean(value, CultureInfo.InvariantCulture);
    private static string? Text(IReadOnlyDictionary<string, object?> row, string key) =>
        Get(row, key) is object value ? Convert.ToString(value, CultureInfo.InvariantCulture) : null;

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] parameters)
    {
        using var command = LocalQuery.Command(db, sql, parameters);
        command.Transaction = tx;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var rows = new DataTable();
        rows.Load(reader);
        return rows;
    }

    private static async Task<object?> ScalarAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] parameters)
    {
        using var command = LocalQuery.Command(db, sql, parameters);
        command.Transaction = tx;
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] parameters)
    {
        using var command = LocalQuery.Command(db, sql, parameters);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
