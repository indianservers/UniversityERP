using System.Data;
using System.Globalization;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class TransportManagementBuses
{
    internal sealed record Bus(string Id, string Plate, string Route, string Capacity, string Model,
        string Year, string Make, string Color, string Type, string Driver, string Mobile, string Notes);

    internal static Task SaveAsync(Bus bus)
    {
        if (bus.Id.Length == 0)
            throw new InvalidOperationException("Enter a bus ID or VIN.");
        int? capacity = null;
        if (bus.Capacity.Length > 0)
        {
            if (!int.TryParse(bus.Capacity, NumberStyles.None, CultureInfo.InvariantCulture, out int seats))
                throw new InvalidOperationException("Enter a non-negative whole-number capacity.");
            capacity = seats;
        }

        return RunAsync(async db =>
        {
            if (!await HasColumnAsync(db, "transport_vehicledetails", "Route").ConfigureAwait(false) ||
                !await HasColumnAsync(db, "transport_vehicledetails", "Capacity").ConfigureAwait(false) ||
                !await HasColumnAsync(db, "transport_vehicledetails", "Mobile").ConfigureAwait(false))
                throw new InvalidOperationException("Bus maintenance requires the Route, Capacity, and Mobile database columns.");

            using var tx = db.BeginTransaction(IsolationLevel.Serializable);
            using var route = Command(db, "SELECT Route FROM transport_routeno WHERE Route=@route FOR UPDATE", ("@route", bus.Route));
            route.Transaction = tx;
            if (bus.Route.Length > 0 && await route.ExecuteScalarAsync().ConfigureAwait(false) is null)
                throw new InvalidOperationException("The selected bus route no longer exists.");

            using var save = Command(db, """
                INSERT INTO transport_vehicledetails
                    (VIN, Plate_tag, Route, Capacity, Model, Model_Year, Make, Color, Type, Current_Driver, Mobile, Notes)
                VALUES (@id, @plate, @route, @capacity, @model, @year, @make, @color, @type, @driver, @mobile, @notes)
                ON DUPLICATE KEY UPDATE Plate_tag=VALUES(Plate_tag), Route=VALUES(Route), Capacity=VALUES(Capacity),
                    Model=VALUES(Model), Model_Year=VALUES(Model_Year), Make=VALUES(Make), Color=VALUES(Color),
                    Type=VALUES(Type), Current_Driver=VALUES(Current_Driver), Mobile=VALUES(Mobile), Notes=VALUES(Notes)
                """, ("@id", bus.Id), ("@plate", bus.Plate), ("@route", bus.Route), ("@capacity", (object?)capacity ?? DBNull.Value),
                ("@model", bus.Model), ("@year", bus.Year), ("@make", bus.Make), ("@color", bus.Color),
                ("@type", bus.Type), ("@driver", bus.Driver), ("@mobile", bus.Mobile), ("@notes", bus.Notes));
            save.Transaction = tx;
            int affected = await save.ExecuteNonQueryAsync().ConfigureAwait(false);
            tx.Commit();
            return affected;
        });
    }

    internal static Task DeleteAsync(string busId) => RunAsync(async db =>
    {
        using var delete = Command(db, "DELETE FROM transport_vehicledetails WHERE VIN=@id", ("@id", busId));
        int affected = await delete.ExecuteNonQueryAsync().ConfigureAwait(false);
        if (affected == 0)
            throw new InvalidOperationException("Bus not found.");
        return affected;
    });
}
