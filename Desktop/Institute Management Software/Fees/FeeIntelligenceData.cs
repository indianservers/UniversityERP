using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class FeeIntelligenceData
{
    private const long Limit = 9007199254740991;
    internal sealed record Student(string Name, string Course, string Section, string Seat, bool Hostel,
        string Mobile, string Category, bool Active);
    internal sealed record Account(string Id, string Head, string Name, string Course, string Section,
        string Seat, string Category, string Mobile, bool Active, bool Orphan)
    {
        internal long Gross, Concession, Received, Refunds;
        internal List<string> Flags { get; } = new();
        internal long Net => Exact(Gross - Concession);
        internal long Paid => Exact(Received - Refunds);
        internal long Balance => Exact(Net - Paid);
        internal long Outstanding => Math.Max(0, Balance);
        internal long Advance => Math.Max(0, -Balance);
        internal string Status => Advance > 0 ? "Advance" : Outstanding == 0 ? "Settled" : Paid > 0 ? "Partial" : "Unpaid";
        internal bool Priority => Outstanding > 0 && (Flags.Count > 0 || Net > 0 && (decimal)Paid / Net < .25m);
        internal (string, string) Key => (Id, Head);
    }

    internal sealed record Entry(string Id, Account Account, bool Refund, long Amount, DateTime? Date, string RawDate,
        string Time, string Receipt, string Mode, string Reference, string Payer, string Details)
    {
        internal List<string> Flags { get; } = new();
        internal string Kind => Refund ? "Refund" : "Payment";
        internal long Cash => Refund ? -Amount : Amount;
        internal IEnumerable<string> Review => Flags.Concat(Account.Flags).Distinct();
    }

    internal sealed record Ledger(Account[] Accounts, Entry[] Entries);
    internal sealed record Snapshot(string Year, string[] Years, string PreviousYear, Ledger Current, Ledger? Previous, string Institution);
    internal sealed record Scope(string[] Courses, string[] Sections, string[] Heads, string[] Categories, string[] Seats, string Status,
        string Population, string[] Modes, DateTime? From, DateTime? Through, string Search, bool Exceptions);

    internal static Task<Snapshot> LoadAsync(string year) => LocalQuery.RunAsync(db => ReadAsync(db, year));

    internal static async Task<Snapshot> ReadAsync(MySqlConnection db, string selected)
    {
        using var transaction = db.BeginTransaction(IsolationLevel.RepeatableRead);
        async Task<DataRow[]> Read(string sql, params (string Name, object Value)[] args)
        {
            using var cmd = LocalQuery.Command(db, sql, args);
            cmd.Transaction = transaction;
            using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
            var data = new DataTable();
            data.Load(reader);
            return data.Rows.Cast<DataRow>().ToArray();
        }

        string current = (await Read("SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false))
            .Select(row => Value(row, "AcademicYear").Trim()).FirstOrDefault() ?? "";
        string year = First(selected, current);
        if (year.Length == 0)
            throw new InvalidOperationException("Configure an academic year before loading fee intelligence.");
        if (year.Length > 45)
            throw new InvalidOperationException("The academic year must be 45 characters or fewer.");
        string[] years = (await Read("""
            SELECT AcademicYear AS SessionYear FROM fees_studentfeesstructure
            UNION SELECT AcademicYear FROM fees_feestransactions
            UNION SELECT AcademicYear FROM fees_feestructure
            """).ConfigureAwait(false)).Select(row => Value(row, "SessionYear")).Concat([current, year])
            .Where(value => value.Length > 0).Distinct().OrderByDescending(value => value, StringComparer.Ordinal).ToArray();
        string previous = PreviousYear(years, year);
        var columns = new HashSet<string>((await Read("SHOW COLUMNS FROM studfulldetails").ConfigureAwait(false))
            .Select(row => Value(row, "Field")), StringComparer.OrdinalIgnoreCase);
        string[] fields = ["Stud_ID", "Stud_Name", "Course", "Section", "Seattype", "Hostler", "MobileNumber", "Category", "Deactive"];
        string studentSelect = string.Join(",", fields.Select(field => columns.Contains(field) ? $"`{field}`" : $"NULL AS `{field}`"));
        var students = (await Read($"SELECT {studentSelect} FROM studfulldetails").ConfigureAwait(false))
            .GroupBy(row => Value(row, "Stud_ID")).ToDictionary(group => group.Key, group =>
            {
                var row = group.Last();
                return new Student(Value(row, "Stud_Name"), Value(row, "Course"), Value(row, "Section"),
                    Value(row, "Seattype"), True(Value(row, "Hostler")), Value(row, "MobileNumber"),
                    Value(row, "Category"), !True(Value(row, "Deactive")));
            });
        Task<DataRow[]> Source(string table, string field = "AcademicYear") =>
            Read($"SELECT * FROM {table} WHERE {field} IN (@selected, @previous)", ("@selected", year),
                ("@previous", previous.Length == 0 ? year : previous));
        var structures = await Source("fees_studentfeesstructure").ConfigureAwait(false);
        var masters = await Source("fees_feestructure").ConfigureAwait(false);
        var payments = await Source("fees_feestransactions").ConfigureAwait(false);
        var concessions = await Source("fee_consessions").ConfigureAwait(false);
        var refunds = await Source("fees_refunds", "Academic_Year").ConfigureAwait(false);
        string institution = "Institution";
        try
        {
            var profile = (await Read("SELECT school_name FROM school_profile WHERE id=1 LIMIT 1").ConfigureAwait(false)).FirstOrDefault();
            if (profile != null) institution = First(Value(profile, "school_name").Trim(), institution);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            // Older installations can export without school-profile configuration.
        }
        transaction.Rollback();
        return new Snapshot(year, years, previous, Build(year, current, students, structures, masters, payments, concessions, refunds),
            previous.Length == 0 ? null : Build(previous, current, students, structures, masters, payments, concessions, refunds), institution);
    }

    private static string PreviousYear(string[] years, string selected)
    {
        int Start(string value) => int.TryParse(Regex.Match(value, "(?:19|20)[0-9]{2}").Value, out int year) ? year : 0;
        int current = Start(selected);
        var nearest = years.GroupBy(Start).Where(group => group.Key > 0 && group.Key < current)
            .OrderByDescending(group => group.Key).FirstOrDefault();
        return nearest?.Count() == 1 ? nearest.First() : "";
    }

    private static Ledger Build(string year, string current, Dictionary<string, Student> students, DataRow[] structures,
        DataRow[] masters, DataRow[] payments, DataRow[] concessions, DataRow[] refunds)
    {
        var accounts = new Dictionary<(string, string), Account>();
        Account Get(string id, string head, DataRow source)
        {
            var key = (id, First(head, "Unspecified"));
            if (accounts.TryGetValue(key, out var account)) return account;
            students.TryGetValue(id, out var student);
            account = new Account(id, key.Item2, First(student?.Name, Value(source, "ST_Name"), Value(source, "STName"), id, "Missing student"),
                First(Value(source, "Course"), student?.Course, "Unassigned"), First(Value(source, "Section"), student?.Section),
                First(student?.Seat, "Not recorded"), First(student?.Category, "Not recorded"), student?.Mobile ?? "",
                student?.Active ?? true, student == null);
            accounts.Add(key, account);
            return account;
        }

        bool Applicable(DataRow master, Student? student)
        {
            string seat = First(Value(master, "StudSeatType"), "ALL").Trim();
            return seat.Equals("ALL", StringComparison.OrdinalIgnoreCase) || seat == (student?.Seat ?? "") ||
                seat.Equals("Hostel", StringComparison.OrdinalIgnoreCase) && student?.Hostel == true;
        }
        IEnumerable<DataRow> ForYear(DataRow[] rows, string field = "AcademicYear") => rows.Where(row => Value(row, field) == year);
        var masterMap = ForYear(masters).Where(row => True(Value(row, "AddToDue"))).OrderBy(Id)
            .ToLookup(row => (Value(row, "Course"), Value(row, "Type")));
        var assigned = new HashSet<(string, string)>();
        foreach (var row in ForYear(structures).OrderBy(Id))
        {
            string sid = Value(row, "Stud_ID");
            string head = Value(row, "Type");
            students.TryGetValue(sid, out var student);
            if (!masterMap[(Value(row, "Course"), head)].Any(master => Applicable(master, student))) continue;
            var account = Get(sid, head, row);
            account.Gross = Paise(row, "Amount");
            const string duplicate = "Duplicate structure: latest ID used";
            if (!assigned.Add(account.Key) && !account.Flags.Contains(duplicate)) account.Flags.Add(duplicate);
        }

        var historicalCourses = accounts.Values.GroupBy(account => account.Id)
            .ToDictionary(group => group.Key, group => group.Last().Course);
        foreach (var row in ForYear(payments).Concat(ForYear(concessions)))
        {
            string id = Value(row, "Stud_ID");
            string course = Value(row, "Course");
            if (course.Length > 0 && !historicalCourses.ContainsKey(id)) historicalCourses.Add(id, course);
        }
        var mastersByCourse = masterMap.ToLookup(group => group.Key.Item1);
        foreach (var pair in students)
        {
            string? course = pair.Value.Course;
            if (year != current && !historicalCourses.TryGetValue(pair.Key, out course)) continue;
            foreach (var options in mastersByCourse[course ?? ""])
            {
                var source = options.FirstOrDefault(row => Applicable(row, pair.Value));
                string head = options.Key.Item2;
                if (source == null || accounts.ContainsKey((pair.Key, First(head, "Unspecified")))) continue;
                Get(pair.Key, head, source).Gross = Paise(source, "Amount");
            }
        }

        var entries = new List<Entry>();
        DateTime reportingDay = ReportingDay;
        void AddEntry(DataRow row, bool refund)
        {
            var account = Get(Value(row, "Stud_ID"), Value(row, "Type"), row);
            long amount = Paise(row, refund ? "Amount" : "Amount_Paid");
            if (refund) account.Refunds = checked(account.Refunds + amount);
            else account.Received = checked(account.Received + amount);
            DateTime? date = LedgerDate(row);
            string receipt = refund ? "" : Value(row, "Fee_Reciept_No");
            var entry = new Entry($"{(refund ? "R" : "P")}-{Value(row, "ID")}", account, refund, amount,
                date, Value(row, "On_Date"), First(Value(row, "Time"), Value(row, "On_Time")), receipt,
                refund ? "Refund" : First(Value(row, "Payment_Mode"), "Not recorded"),
                Value(row, "Ack_Number"), Value(row, "PaidBy"), First(Value(row, "Details"), Value(row, "Purpose"), Value(row, "Remarks")));
            if (!date.HasValue) entry.Flags.Add("Invalid / missing date");
            if (date > reportingDay) entry.Flags.Add("Future-dated record");
            if (!refund && amount > 0 && receipt is "" or "0") entry.Flags.Add("Missing receipt");
            if (amount <= 0) entry.Flags.Add("Non-positive amount");
            if (account.Orphan) entry.Flags.Add("Student record missing");
            entries.Add(entry);
        }
        foreach (var row in ForYear(payments)) AddEntry(row, false);
        foreach (var row in ForYear(refunds, "Academic_Year")) AddEntry(row, true);
        foreach (var row in ForYear(concessions))
        {
            var account = Get(Value(row, "Stud_ID"), Value(row, "Feetype"), row);
            account.Concession = checked(account.Concession + Paise(row, "Amount"));
        }
        foreach (var group in entries.Where(entry => entry.Date.HasValue).GroupBy(entry =>
            (entry.Account.Key, entry.Kind, entry.Amount, entry.Date, entry.Time, entry.Mode, entry.Reference)).Where(group => group.Count() > 1))
            foreach (var entry in group) entry.Flags.Add("Potential duplicate: review source records");
        foreach (var group in entries.Where(entry => entry.Receipt.Length > 0).GroupBy(entry => entry.Receipt)
            .Where(group => group.Select(entry => entry.Account.Id).Distinct().Skip(1).Any()))
            foreach (var entry in group) entry.Flags.Add("Receipt shared across students");
        foreach (var account in accounts.Values)
        {
            Exact(account.Received);
            Exact(account.Refunds);
            Exact(account.Concession);
            _ = account.Balance;
            if (account.Refunds > Math.Max(0, account.Received)) account.Flags.Add("Refund exceeds recorded collections");
            if (account.Net < 0) account.Flags.Add("Concession exceeds demand");
        }
        return new Ledger(accounts.Values.ToArray(), entries.ToArray());
    }

    internal static Ledger Filter(Ledger ledger, Scope scope)
    {
        bool Match(string value, string[] selection) => selection.Length == 0 || selection.Contains(value);
        bool Search(params string[] fields) => string.Join(" ", fields).IndexOf(scope.Search, StringComparison.OrdinalIgnoreCase) >= 0;
        bool SearchEntry(Entry e) => Search(e.Id, e.Receipt, e.Reference, e.Mode, e.Details, e.Payer, e.Kind);
        var accountSearch = new HashSet<Account>(ledger.Accounts.Where(a =>
            Search(a.Id, a.Name, a.Mobile, a.Head, a.Course, a.Section, a.Category, a.Seat, a.Status)));
        var entrySearch = new HashSet<Account>(ledger.Entries.Where(SearchEntry).Select(e => e.Account));
        var flagged = new HashSet<Account>(ledger.Entries.Where(e => e.Flags.Count > 0).Select(e => e.Account));
        var period = ledger.Entries.Where(e => (scope.Modes.Length == 0 || scope.Modes.Contains(e.Mode)) &&
            (!scope.From.HasValue || e.Date >= scope.From) && (!scope.Through.HasValue || e.Date <= scope.Through)).ToArray();
        var periodAccounts = new HashSet<Account>(period.Select(e => e.Account));
        bool periodSelected = scope.From.HasValue || scope.Through.HasValue || scope.Modes.Length > 0;
        var accounts = ledger.Accounts.Where(a => (scope.Population == "All" || a.Active == (scope.Population != "Inactive only")) &&
            Match(a.Course, scope.Courses) && Match(a.Section, scope.Sections) &&
            Match(a.Head, scope.Heads) && Match(a.Category, scope.Categories) && Match(a.Seat, scope.Seats) && (scope.Status.Length == 0 || a.Status == scope.Status) &&
            (accountSearch.Contains(a) || entrySearch.Contains(a)) && (!periodSelected || periodAccounts.Contains(a)) &&
            (!scope.Exceptions || a.Flags.Count > 0 || flagged.Contains(a))).ToArray();
        var matched = new HashSet<Account>(accounts);
        return new Ledger(accounts, period.Where(e => matched.Contains(e.Account) && (accountSearch.Contains(e.Account) || SearchEntry(e))).ToArray());
    }

    internal static long Sum(IEnumerable<long> values) => Exact((long)values.Aggregate(0m, (sum, value) => sum + value));

    private static long Exact(long value) => value >= -Limit && value <= Limit ? value :
        throw new InvalidOperationException("Amounts exceed exact reporting precision. Narrow the scope or correct the source ledger.");

    private static long Paise(DataRow row, string field)
    {
        string value = Value(row, field);
        if (value.Length == 0) return 0;
        if (!decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal amount))
            throw new InvalidOperationException("Invalid ledger amount. Correct the source record before reporting.");
        if (Math.Abs(amount) > Limit)
            throw new InvalidOperationException("A ledger amount exceeds exact reporting precision.");
        return Exact((long)Math.Round(amount * 100, 0, MidpointRounding.AwayFromZero));
    }

    private static DateTime? LedgerDate(DataRow row)
    {
        if (row.Table.Columns.Contains("On_Date") && row["On_Date"] is DateTime date) return date.Date;
        string value = Value(row, "On_Date");
        if (value.Length > 10) value = value.Substring(0, 10);
        return DateTime.TryParseExact(value, ["yyyy-M-d", "d-M-yyyy", "d/M/yyyy", "yyyy/M/d"],
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed) ? parsed.Date : null;
    }

    private static string First(params string?[] values) => values.FirstOrDefault(value => !string.IsNullOrEmpty(value)) ?? "";
    private static bool True(string value) => value.ToLowerInvariant() is "1" or "true" or "yes";
    private static long Id(DataRow row) => long.TryParse(Value(row, "ID"), out long id) ? id : 0;
    private static string Value(DataRow row, string field) => row.Table.Columns.Contains(field) ? LocalQuery.Text(row, field) : "";
}
