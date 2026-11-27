using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class FeeAuditLogData
{
    internal sealed record Filters(DateTime? From = null, DateTime? Through = null,
        string Action = "", string Entity = "", string FeeType = "", string Actor = "", string Course = "",
        string Year = "", string StudentId = "", string Search = "", string Section = "", string Receipt = "",
        decimal? MinimumAmount = null, decimal? MaximumAmount = null, string Address = "", string Risk = "",
        string Category = "", string Rule = "", bool Exceptions = false,
        decimal Threshold = 5000, int? BusinessStart = null, int? BusinessEnd = null);

    internal sealed record Snapshot(DataTable Rows, int Total, DataTable Categories, DataTable Previous, DataTable Trend,
        DataTable Insights, DataTable Actors, Dictionary<string, string[]> Options, bool Unavailable, bool Comparison);
    internal sealed record Detail(DataRow Event, DataTable Related, bool More);
    internal static readonly string[] Columns = ("id action entity_type entity_id stud_id course section academic_year fee_type " +
        "amount receipt_no remarks actor_username actor_role actor_ip created_at").Split(' ');
    private static readonly string[] Options = ["action", "academic_year", "entity_type", "fee_type", "actor_username", "course", "section"];
    private static readonly string[] SearchFields = ["action", "entity_id", "stud_id", "receipt_no", "remarks",
        "actor_username", "course", "fee_type", "actor_ip", "payload_json"];
    private static readonly string[] RuleKeys = ["high_edit", "cancellation", "missing", "repeat_edit", "outside_hours"];

    private const string CategorySql = """
        CASE
        WHEN a.action='PROCESS_PAYMENT' THEN 'payments'
        WHEN a.action='PROCESS_REFUND' THEN 'refunds'
        WHEN a.action IN ('ADD_CONCESSION','UPDATE_CONCESSION','DELETE_CONCESSION','APPLY_CONCESSION') THEN 'concessions'
        WHEN a.action IN ('ADD_FEE_TYPE','UPDATE_FEE_TYPE','DELETE_FEE_TYPE','ASSIGN_STUDENT_FEE',
            'UPDATE_STUDENT_FEE','UPDATE_STUDENT_FEE_ROW','ADD_FINE_RULE','DELETE_FINE_RULE') THEN 'master'
        WHEN a.action LIKE 'UPDATE%' OR a.action LIKE 'EDIT%' THEN 'edits'
        ELSE 'other' END
        """;

    private sealed class Query(Filters filters, bool hasAddress)
    {
        public Filters Filter { get; } = filters;
        public string IpColumn => hasAddress ? "a.actor_ip" : "NULL";
        public string Field(string column) => column == "actor_ip" ? IpColumn : $"a.`{column}`";
        public string Select(params string[] fields) => string.Join(", ", fields.Select(column => $"{Field(column)} AS `{column}`"));
        public List<(string Name, object Value)> RuleParameters =>
            [("threshold", Filter.Threshold), ("businessStart", (object?)Filter.BusinessStart ?? DBNull.Value),
             ("businessEnd", (object?)Filter.BusinessEnd ?? DBNull.Value)];

        public string Rule(string rule) => rule switch
        {
            "high_edit" => "(a.action IN ('UPDATE_TRANSACTION','UPDATE_RECEIPT') AND ABS(COALESCE(a.amount,0)) >= @threshold)",
            "cancellation" => "(a.action IN ('DELETE_TRANSACTION','CANCEL_PAYMENT','REVERSE_PAYMENT','CANCEL_RECEIPT'))",
            "missing" => $"(COALESCE(a.actor_username,'')='' OR COALESCE(a.entity_id,'')='' OR COALESCE({IpColumn},'')='')",
            "repeat_edit" => """
                (a.action='UPDATE_TRANSACTION' AND COALESCE(a.entity_id,'')<>'' AND EXISTS (
                     SELECT 1 FROM fees_audit_log r WHERE r.action='UPDATE_TRANSACTION' AND r.id<>a.id
                     AND r.entity_type=a.entity_type AND r.entity_id=a.entity_id
                     AND r.academic_year <=> a.academic_year AND r.stud_id <=> a.stud_id))
                """,
            "outside_hours" => Filter.BusinessStart.HasValue
                ? "(HOUR(a.created_at) < @businessStart OR HOUR(a.created_at) >= @businessEnd)" : "0=1",
            _ => "0=1"
        };

        public string Risk => $"CASE WHEN {Rule("high_edit")} OR {Rule("cancellation")} THEN 'High' " +
            $"WHEN {Rule("repeat_edit")} OR {Rule("outside_hours")} THEN 'Medium' ELSE 'Informational' END";

        public (string Where, (string Name, object Value)[] Parameters) Compile(bool previous = false)
        {
            var parameters = RuleParameters;
            var criteria = new List<string> { "1=1" };
            DateTime? start = Filter.From?.Date, end = Filter.Through?.Date;
            if (previous)
            {
                if (!start.HasValue || !end.HasValue) return ("0=1", parameters.ToArray());
                var span = (end.Value - start.Value).Days + 1;
                if (start.Value - DateTime.MinValue.Date < TimeSpan.FromDays(span)) return ("0=1", parameters.ToArray());
                end = start.Value.AddDays(-1);
                start = start.Value.AddDays(-span);
            }
            void Apply(string condition, string key, object value)
            {
                criteria.Add(condition);
                parameters.Add((key, value));
            }
            if (start.HasValue) Apply("a.created_at >= @start", "start", start.Value);
            if (end.HasValue) Apply("a.created_at < @through", "through", end.Value.AddDays(1));

            foreach (var (key, value) in new[] { ("stud_id", Filter.StudentId), ("action", Filter.Action), ("academic_year", Filter.Year),
                ("entity_type", Filter.Entity), ("fee_type", Filter.FeeType), ("actor_username", Filter.Actor),
                ("course", Filter.Course), ("section", Filter.Section), ("receipt_no", Filter.Receipt), ("actor_ip", Filter.Address) })
                if (value.Length > 0) Apply($"{Field(key)} = @{key}", key, value);

            if (Filter.MinimumAmount.HasValue) Apply("a.amount >= @minimum", "minimum", Filter.MinimumAmount.Value);
            if (Filter.MaximumAmount.HasValue) Apply("a.amount <= @maximum", "maximum", Filter.MaximumAmount.Value);
            if (Filter.Search.Length > 0)
                Apply("(" + string.Join(" OR ", SearchFields.Select(column => $"LOWER(COALESCE({Field(column)},'')) LIKE LOWER(@search)")) + ")",
                    "search", $"%{Filter.Search}%");
            if (Filter.Category.Length > 0) Apply($"({CategorySql}) = @category", "category", Filter.Category);
            if (Filter.Risk.Length > 0) Apply($"({Risk}) = @risk", "risk", Filter.Risk);
            if (Filter.Rule.Length > 0) criteria.Add(Rule(Filter.Rule));
            if (Filter.Exceptions)
                criteria.Add($"(({CategorySql}) IN ('edits','master') OR {string.Join(" OR ", RuleKeys.Select(Rule))})");
            return (string.Join(" AND ", criteria), parameters.ToArray());
        }
    }

    internal static void Validate(Filters filter)
    {
        if (filter.From?.Date > filter.Through?.Date)
            throw new InvalidOperationException("Start date must not follow end date.");
        if (filter.Through?.Date == DateTime.MaxValue.Date)
            throw new InvalidOperationException("End date is out of range.");
        if (filter.MinimumAmount < 0 || filter.MaximumAmount < 0 || filter.MinimumAmount > filter.MaximumAmount)
            throw new InvalidOperationException("Amounts must be nonnegative and minimum must not exceed maximum.");
        if (filter.Search.Length > 150)
            throw new InvalidOperationException("Search must be at most 150 characters.");
        if (filter.Threshold < 0)
            throw new InvalidOperationException("Use a nonnegative high-value edit threshold.");
        if (filter.BusinessStart.HasValue != filter.BusinessEnd.HasValue || filter.BusinessStart is < 0 or > 23 ||
            filter.BusinessEnd is < 1 or > 24 || filter.BusinessStart >= filter.BusinessEnd)
            throw new InvalidOperationException("Business hours need a start before end; overnight shifts are not supported.");
        if (filter.Rule.Length > 0 && !RuleKeys.Contains(filter.Rule) ||
            filter.Risk is not ("" or "High" or "Medium" or "Informational") ||
            filter.Category is not ("" or "payments" or "edits" or "refunds" or "concessions" or "master" or "other"))
            throw new InvalidOperationException("Choose a supported audit filter.");
    }

    internal static Task<Snapshot> LoadAsync(Filters filter, int limit, int offset, string bucket, string sort, bool descending) =>
        LocalQuery.RunAsync(db => LoadSnapshotAsync(db, filter, limit, offset, bucket, sort, descending));

    private static async Task<Snapshot> LoadSnapshotAsync(MySqlConnection db, Filters filter, int limit, int offset,
        string bucket, string sort, bool descending)
    {
        Validate(filter);
        if (!Columns.Contains(sort)) throw new InvalidOperationException("Unsupported sort field.");
        if (limit is < 1 or > 200 || offset < 0)
            throw new InvalidOperationException("Invalid audit page.");
        string period = bucket switch
        {
            "Daily" => "DATE(a.created_at)",
            "Weekly" => "DATE_SUB(DATE(a.created_at), INTERVAL WEEKDAY(a.created_at) DAY)",
            "Monthly" => "DATE_FORMAT(a.created_at,'%Y-%m-01')",
            _ => throw new InvalidOperationException("Choose a trend grouping.")
        };
        var schema = await ReadSchemaAsync(db).ConfigureAwait(false);
        if (!schema.Ready) return new(new(), 0, new(), new(), new(), new(), new(), new(), true, false);
        var query = new Query(filter, schema.HasAddress);
        var (condition, parameters) = query.Compile();
        const string table = "fees_audit_log a";
        using var transaction = db.BeginTransaction(IsolationLevel.RepeatableRead);
        Task<DataTable> SelectAsync(string columns, string tail = "", params (string Name, object Value)[] indexed) =>
            ReadAsync(db, transaction, $"SELECT {columns} FROM {table} WHERE {condition} {tail}", [.. parameters, .. indexed]);

        async Task<DataTable> CategoriesAsync(bool previous)
        {
            var (where, values) = previous ? query.Compile(true) : (condition, parameters);
            return await ReadAsync(db, transaction, $"""
                SELECT {CategorySql} AS category, COUNT(*) AS count,
                       SUM(CASE WHEN a.action IN ('PROCESS_PAYMENT','PROCESS_REFUND','ADD_CONCESSION') THEN COALESCE(a.amount,0) ELSE 0 END) AS amount,
                       SUM(CASE WHEN a.action IN ('PROCESS_PAYMENT','PROCESS_REFUND','ADD_CONCESSION') AND a.amount IS NULL THEN 1 ELSE 0 END) AS missing_amount
                  FROM {table} WHERE {where} GROUP BY category
                """, values).ConfigureAwait(false);
        }

        var categories = await CategoriesAsync(false).ConfigureAwait(false);
        bool comparison = filter.From.HasValue && filter.Through.HasValue;
        var previous = comparison ? await CategoriesAsync(true).ConfigureAwait(false) : new DataTable();
        int total = categories.Rows.Cast<DataRow>().Sum(row => Convert.ToInt32(row["count"], CultureInfo.InvariantCulture));
        var trend = await SelectAsync($"{period} AS period, {CategorySql} AS category, COUNT(*) AS count",
            "GROUP BY period, category ORDER BY period").ConfigureAwait(false);
        var insights = new DataTable();
        insights.Columns.Add("rule", typeof(string));
        insights.Columns.Add("count", typeof(int));
        insights.Columns.Add("severity", typeof(string));
        foreach (string rule in RuleKeys)
        {
            // This query uses the same snapshot/filter as the rest of the investigation.
            var count = await ReadAsync(db, transaction, $"SELECT COUNT(*) AS count FROM {table} WHERE {condition} AND ({query.Rule(rule)})", parameters).ConfigureAwait(false);
            int hits = Convert.ToInt32(count.Rows[0]["count"], CultureInfo.InvariantCulture);
            if (hits > 0) insights.Rows.Add(rule, hits, rule is "high_edit" or "cancellation" ? "High" :
                rule is "repeat_edit" or "outside_hours" ? "Medium" : "Informational");
        }
        var actors = await SelectAsync($"""
            actor_username, actor_role, COUNT(*) AS count, MIN(created_at) AS first_at, MAX(created_at) AS last_at,
            SUM(CASE WHEN ({query.Risk})='High' THEN 1 ELSE 0 END) AS flagged
            """, "GROUP BY actor_username,actor_role ORDER BY count DESC LIMIT 100").ConfigureAwait(false);
        var options = new Dictionary<string, string[]>();
        foreach (string field in Options)
        {
            var values = await ReadAsync(db, transaction, $"""
                SELECT DISTINCT {query.Field(field)} AS value FROM {table}
                WHERE {condition} AND COALESCE({query.Field(field)},'')<>'' ORDER BY value LIMIT 200
                """, parameters).ConfigureAwait(false);
            options[field] = values.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "value")).ToArray();
        }
        string direction = descending ? "DESC" : "ASC";
        var rows = await SelectAsync($"{query.Select(Columns)}, {CategorySql} AS category, {query.Risk} AS risk",
            $"ORDER BY {query.Field(sort)} {direction}, a.id {direction} LIMIT @limit OFFSET @offset",
            ("limit", limit), ("offset", offset)).ConfigureAwait(false);
        transaction.Commit();
        return new(rows, total, categories, previous, trend, insights, actors, options, false, comparison);
    }

    internal static Task<Detail> DetailAsync(int id) => LocalQuery.RunAsync(db => LoadDetailAsync(db, id));

    private static async Task<Detail> LoadDetailAsync(MySqlConnection db, int id)
    {
        var schema = await ReadSchemaAsync(db).ConfigureAwait(false);
        if (!schema.Ready) throw new InvalidOperationException("Audit event not found.");
        var query = new Query(new Filters(), schema.HasAddress);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var rows = await ReadAsync(db, tx, $"""
            SELECT {query.Select([.. Columns, "payload_json"])}, {CategorySql} AS category
            FROM fees_audit_log a WHERE a.id=@id
            """, ("id", id)).ConfigureAwait(false);
        if (rows.Rows.Count != 1) throw new InvalidOperationException("Audit event not found.");
        DataRow row = rows.Rows[0];
        var test = new List<string>();
        var parameters = new List<(string Name, object Value)> { ("id", id) };
        if (LocalQuery.Text(row, "entity_id").Length > 0)
        {
            test.Add("(a.entity_type=@entity AND a.entity_id=@entityId AND a.academic_year <=> @year AND a.stud_id <=> @student)");
            parameters.Add(("entity", row["entity_type"]));
            parameters.Add(("entityId", row["entity_id"]));
        }
        if (LocalQuery.Text(row, "stud_id").Length > 0 && LocalQuery.Text(row, "academic_year").Length > 0)
            test.Add("(a.stud_id=@student AND a.academic_year=@year)");
        DataTable related = new();
        if (test.Count > 0)
        {
            parameters.Add(("year", row["academic_year"]));
            parameters.Add(("student", row["stud_id"]));
            related = await ReadAsync(db, tx, $"""
                SELECT {query.Select(Columns)}
                FROM fees_audit_log a WHERE a.id<>@id AND ({string.Join(" OR ", test)})
                ORDER BY a.created_at DESC, a.id DESC LIMIT 51
                """, parameters.ToArray()).ConfigureAwait(false);
        }
        bool more = related.Rows.Count > 50;
        if (more) related.Rows.RemoveAt(50);
        tx.Commit();
        return new(row, related, more);
    }

    internal static Task<DataTable> ExportAsync(Filters filters) => LocalQuery.RunAsync(db => LoadExportAsync(db, filters));

    private static async Task<DataTable> LoadExportAsync(MySqlConnection db, Filters filters)
    {
        Validate(filters);
        var schema = await ReadSchemaAsync(db).ConfigureAwait(false);
        if (!schema.Ready) throw new InvalidOperationException("No audit history is available.");
        var query = new Query(filters, schema.HasAddress);
        var (condition, parameters) = query.Compile();
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var count = await ReadAsync(db, tx, $"SELECT COUNT(*) AS count FROM fees_audit_log a WHERE {condition}", parameters).ConfigureAwait(false);
        if (Convert.ToInt64(count.Rows[0]["count"], CultureInfo.InvariantCulture) > 10000)
            throw new InvalidOperationException("Export exceeds 10,000 records. Narrow the filters and retry.");
        var rows = await ReadAsync(db, tx, $"""
            SELECT {query.Select([.. Columns, "payload_json"])} FROM fees_audit_log a WHERE {condition}
            ORDER BY a.created_at DESC,a.id DESC LIMIT 10000
            """, parameters).ConfigureAwait(false);
        tx.Commit();
        return rows;
    }

    private static async Task<(bool Ready, bool HasAddress)> ReadSchemaAsync(MySqlConnection database)
    {
        var columns = await LocalQuery.ReadAsync(database, """
            SELECT COLUMN_NAME FROM information_schema.columns
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='fees_audit_log'
            """).ConfigureAwait(false);
        bool hasAddress = columns.Rows.Cast<DataRow>().Any(row => LocalQuery.Text(row, "COLUMN_NAME") == "actor_ip");
        return (columns.Rows.Count != 0, hasAddress);
    }

    private static async Task<DataTable> ReadAsync(MySqlConnection database, MySqlTransaction transaction, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = LocalQuery.Command(database, sql, values);
        command.Transaction = transaction;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data = new DataTable();
        data.Load(reader);
        return data;
    }
}
