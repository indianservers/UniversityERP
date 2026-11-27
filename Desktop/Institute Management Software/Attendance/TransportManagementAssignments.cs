using System.Data;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class TransportManagementAssignments
{
    internal sealed record Journey(string Route, string Stop);

    internal static Task SaveAsync(string student, Journey pickup, Journey drop) => RunAsync(async db =>
    {
        await RequireAssignmentTableAsync(db).ConfigureAwait(false);
        bool canCheckCapacity = await HasColumnAsync(db, "transport_vehicledetails", "Route").ConfigureAwait(false) &&
            await HasColumnAsync(db, "transport_vehicledetails", "Capacity").ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.Serializable);
        foreach (string route in new[] { pickup.Route, drop.Route }.Where(route => route.Length > 0)
            .Distinct(StringComparer.Ordinal).OrderBy(route => route, StringComparer.Ordinal))
        {
            if (await ScalarAsync(db, tx, "SELECT Route FROM transport_routeno WHERE Route=@route FOR UPDATE",
                ("@route", route)).ConfigureAwait(false) is null)
                throw new InvalidOperationException("A selected route no longer exists.");
        }
        if (await ScalarAsync(db, tx, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@student FOR UPDATE",
            ("@student", student)).ConfigureAwait(false) is null)
            throw new InvalidOperationException("Student not found.");

        await ValidateAsync(db, tx, student, pickup, canCheckCapacity, true).ConfigureAwait(false);
        await ValidateAsync(db, tx, student, drop, canCheckCapacity, false).ConfigureAwait(false);
        using var save = Command(db, """
            INSERT INTO transport_transport (Stud_ID, InRouteNo, InStop, OutRouteNo, OutStop)
            VALUES (@student, NULLIF(@pickupRoute,''), NULLIF(@pickupStop,''), NULLIF(@dropRoute,''), NULLIF(@dropStop,''))
            ON DUPLICATE KEY UPDATE InRouteNo=VALUES(InRouteNo), InStop=VALUES(InStop),
                OutRouteNo=VALUES(OutRouteNo), OutStop=VALUES(OutStop)
            """, ("@student", student), ("@pickupRoute", pickup.Route), ("@pickupStop", pickup.Stop),
            ("@dropRoute", drop.Route), ("@dropStop", drop.Stop));
        save.Transaction = tx;
        int affected = await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return affected;
    });

    internal static Task ClearAsync(string student) => RunAsync(async db =>
    {
        await RequireAssignmentTableAsync(db).ConfigureAwait(false);
        using var clear = Command(db, "DELETE FROM transport_transport WHERE Stud_ID=@student", ("@student", student));
        int affected = await clear.ExecuteNonQueryAsync().ConfigureAwait(false);
        if (affected == 0)
            throw new InvalidOperationException("This student has no transport assignment.");
        return affected;
    });

    private static async Task RequireAssignmentTableAsync(MySqlConnection db)
    {
        if (!await HasColumnAsync(db, "transport_transport", "Stud_ID").ConfigureAwait(false))
            throw new InvalidOperationException("The local transport assignment table is missing.");
    }

    private static async Task ValidateAsync(MySqlConnection db, MySqlTransaction tx, string student,
        Journey journey, bool canCheckCapacity, bool isPickup)
    {
        if (journey.Route.Length == 0)
            return;

        string direction = isPickup ? "Pickup" : "Drop";
        if (journey.Stop.Length > 0 && await ScalarAsync(db, tx, """
            SELECT ID FROM transport_stoppings WHERE RouteNo=@route AND Stop=@stop LIMIT 1
            """, ("@route", journey.Route), ("@stop", journey.Stop)).ConfigureAwait(false) is null)
            throw new InvalidOperationException($"{direction} stop does not belong to the selected route.");

        if (!canCheckCapacity)
            return;
        long capacity = Convert.ToInt64(await ScalarAsync(db, tx, """
            SELECT COALESCE(SUM(CASE WHEN Capacity>0 THEN Capacity ELSE 0 END),0)
            FROM transport_vehicledetails WHERE Route=@route
            """, ("@route", journey.Route)).ConfigureAwait(false));
        if (capacity == 0)
            return;
        string field = isPickup ? "InRouteNo" : "OutRouteNo";
        long occupied = Convert.ToInt64(await ScalarAsync(db, tx,
            $"SELECT COUNT(DISTINCT Stud_ID) FROM transport_transport WHERE {field}=@route AND Stud_ID<>@student",
            ("@route", journey.Route), ("@student", student)).ConfigureAwait(false));
        if (occupied >= capacity)
            throw new InvalidOperationException($"{direction} route capacity reached ({capacity} seats).");
    }

    private static async Task<object?> ScalarAsync(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string, object)[] parameters)
    {
        using var command = Command(db, sql, parameters);
        command.Transaction = tx;
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }
}
