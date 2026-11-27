using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class TransportManagementStops
{
    private static readonly string[] TimeFormats = ["H:mm", "H:mm:ss", "h:mm tt", "h:mmtt"];

    internal static Task SaveAsync(int? id, string route, string stop, int order, string pickup, string drop)
    {
        if (string.IsNullOrWhiteSpace(route) || string.IsNullOrWhiteSpace(stop))
            throw new InvalidOperationException("Select a route and enter a stop name.");
        string? pickupTime = ParseTime(pickup);
        string? dropTime = ParseTime(drop);

        return WriteAsync(async (db, tx, hasAssignments) =>
        {
            var previous = id.HasValue ? await FindAsync(db, tx, id.Value).ConfigureAwait(false) : null;
            var routeRows = await ReadAsync(db, tx, "SELECT Route FROM transport_routeno WHERE Route=@route", ("@route", route)).ConfigureAwait(false);
            if (routeRows.Rows.Count == 0)
                throw new InvalidOperationException("Select an existing route.");
            route = Text(routeRows.Rows[0], "Route");

            var duplicate = await ReadAsync(db, tx, """
                SELECT ID FROM transport_stoppings WHERE RouteNo=@route AND Stop=@stop AND ID<>@id LIMIT 1
                """, ("@route", route), ("@stop", stop), ("@id", id ?? 0)).ConfigureAwait(false);
            if (duplicate.Rows.Count > 0)
                throw new InvalidOperationException("This route already has a stop with that name.");

            if (previous is not null)
                await ResequenceAsync(db, tx, Text(previous, "RouteNo"), id!.Value).ConfigureAwait(false);

            if (order == 0)
            {
                var next = await ReadAsync(db, tx, """
                    SELECT COALESCE(MAX(StopOrder),0)+1 AS NextOrder
                    FROM transport_stoppings WHERE RouteNo=@route AND ID<>@id
                    """, ("@route", route), ("@id", id ?? 0)).ConfigureAwait(false);
                order = Convert.ToInt32(next.Rows[0]["NextOrder"]);
            }
            else
            {
                await ExecuteAsync(db, tx, """
                    UPDATE transport_stoppings SET StopOrder=StopOrder+1
                    WHERE RouteNo=@route AND StopOrder>=@order AND ID<>@id
                    """, ("@route", route), ("@order", order), ("@id", id ?? 0)).ConfigureAwait(false);
            }

            await ExecuteAsync(db, tx, id.HasValue
                ? """
                  UPDATE transport_stoppings SET RouteNo=@route, Stop=@stop, StopOrder=@order, PickupTime=@pickup, DropTime=@drop
                  WHERE ID=@id
                  """
                : """
                  INSERT INTO transport_stoppings (RouteNo, Stop, StopOrder, PickupTime, DropTime)
                  VALUES (@route, @stop, @order, @pickup, @drop)
                  """, ("@route", route), ("@stop", stop), ("@order", order), ("@pickup", (object?)pickupTime ?? DBNull.Value),
                ("@drop", (object?)dropTime ?? DBNull.Value), ("@id", id ?? 0)).ConfigureAwait(false);

            if (hasAssignments && previous is not null)
            {
                string previousRoute = Text(previous, "RouteNo");
                string previousStop = Text(previous, "Stop");
                if (!string.Equals(previousRoute, route, StringComparison.Ordinal) ||
                    !string.Equals(previousStop, stop, StringComparison.Ordinal))
                {
                    var parameters = new (string, object)[] { ("@route", route), ("@stop", stop), ("@oldRoute", previousRoute), ("@oldStop", previousStop) };
                    await ExecuteAsync(db, tx, """
                        UPDATE transport_transport SET InRouteNo=@route, InStop=@stop
                        WHERE InRouteNo=@oldRoute AND InStop=@oldStop
                        """, parameters).ConfigureAwait(false);
                    await ExecuteAsync(db, tx, """
                        UPDATE transport_transport SET OutRouteNo=@route, OutStop=@stop
                        WHERE OutRouteNo=@oldRoute AND OutStop=@oldStop
                        """, parameters).ConfigureAwait(false);
                }
            }
            await ResequenceAsync(db, tx, route).ConfigureAwait(false);
        });
    }

    internal static Task DeleteAsync(int id) => WriteAsync(async (db, tx, hasAssignments) =>
    {
        var row = await FindAsync(db, tx, id).ConfigureAwait(false);
        string route = Text(row, "RouteNo");
        string stop = Text(row, "Stop");
        if (hasAssignments)
        {
            var assigned = await ReadAsync(db, tx, """
                SELECT Stud_ID FROM transport_transport
                WHERE (InRouteNo=@route AND InStop=@stop) OR (OutRouteNo=@route AND OutStop=@stop)
                LIMIT 1
                """, ("@route", route), ("@stop", stop)).ConfigureAwait(false);
            if (assigned.Rows.Count > 0)
                throw new InvalidOperationException("This stop is assigned to one or more students.");
        }

        await ExecuteAsync(db, tx, "DELETE FROM transport_stoppings WHERE ID=@id", ("@id", id)).ConfigureAwait(false);
        await ResequenceAsync(db, tx, route).ConfigureAwait(false);
    });

    private static string? ParseTime(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return null;
        if (DateTime.TryParseExact(value.Trim(), TimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
            return time.ToString("HH:mm", CultureInfo.InvariantCulture);
        throw new InvalidOperationException("Enter a pickup or drop time in HH:mm format.");
    }

    private static async Task<DataRow> FindAsync(MySqlConnection db, MySqlTransaction tx, int id)
    {
        var rows = await ReadAsync(db, tx, "SELECT RouteNo, Stop FROM transport_stoppings WHERE ID=@id FOR UPDATE", ("@id", id)).ConfigureAwait(false);
        if (rows.Rows.Count == 0)
            throw new InvalidOperationException("Stop not found.");
        return rows.Rows[0];
    }

    private static async Task ResequenceAsync(MySqlConnection db, MySqlTransaction tx, string route, int excluded = 0)
    {
        var rows = await ReadAsync(db, tx, """
            SELECT ID, StopOrder FROM transport_stoppings WHERE RouteNo=@route AND ID<>@excluded
            ORDER BY COALESCE(StopOrder, 999999), ID
            """, ("@route", route), ("@excluded", excluded)).ConfigureAwait(false);
        int desired = 0;
        foreach (DataRow row in rows.Rows)
        {
            desired++;
            if (row.IsNull("StopOrder") || Convert.ToInt32(row["StopOrder"]) != desired)
                await ExecuteAsync(db, tx, "UPDATE transport_stoppings SET StopOrder=@order WHERE ID=@id",
                    ("@order", desired), ("@id", row["ID"])).ConfigureAwait(false);
        }
    }

    private static Task WriteAsync(Func<MySqlConnection, MySqlTransaction, bool, Task> action) => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "transport_stoppings", "StopOrder").ConfigureAwait(false) ||
            !await HasColumnAsync(db, "transport_stoppings", "PickupTime").ConfigureAwait(false) ||
            !await HasColumnAsync(db, "transport_stoppings", "DropTime").ConfigureAwait(false))
            throw new InvalidOperationException("Stop maintenance requires the StopOrder, PickupTime, and DropTime database columns.");
        bool hasAssignments = await HasColumnAsync(db, "transport_transport", "Stud_ID").ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.Serializable);
        // Acquire route locks in a consistent order before changing stop order or moving a stop.
        await ReadAsync(db, tx, "SELECT Route FROM transport_routeno ORDER BY Route FOR UPDATE").ConfigureAwait(false);
        await action(db, tx, hasAssignments).ConfigureAwait(false);
        tx.Commit();
        return true;
    });

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string, object)[] parameters)
    {
        using var command = Command(db, sql, parameters);
        command.Transaction = tx;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var results = new DataTable();
        results.Load(reader);
        return results;
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string, object)[] parameters)
    {
        using var command = Command(db, sql, parameters);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
