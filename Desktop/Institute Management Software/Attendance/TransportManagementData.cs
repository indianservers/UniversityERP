using System.Data;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class TransportManagementData
{
    internal sealed record Snapshot(DataTable Routes, DataTable Stops, DataTable Buses, DataTable Assignments, DataTable ClassSections, int AssignedCount);

    internal static Task<Snapshot> LoadAsync(string search, string course, string section) => RunAsync(async db =>
    {
        // Older desktop databases may predate the scheduling and bus assignment columns.
        bool routesExist = await HasColumnAsync(db, "transport_routeno", "Route").ConfigureAwait(false);
        bool stopsExist = await HasColumnAsync(db, "transport_stoppings", "ID").ConfigureAwait(false);
        bool assignmentsExist = await HasColumnAsync(db, "transport_transport", "Stud_ID").ConfigureAwait(false);
        bool busesExist = await HasColumnAsync(db, "transport_vehicledetails", "VIN").ConfigureAwait(false);
        bool orderExists = stopsExist && await HasColumnAsync(db, "transport_stoppings", "StopOrder").ConfigureAwait(false);
        bool pickupExists = stopsExist && await HasColumnAsync(db, "transport_stoppings", "PickupTime").ConfigureAwait(false);
        bool dropExists = stopsExist && await HasColumnAsync(db, "transport_stoppings", "DropTime").ConfigureAwait(false);
        bool busRouteExists = busesExist && await HasColumnAsync(db, "transport_vehicledetails", "Route").ConfigureAwait(false);
        bool capacityExists = busesExist && await HasColumnAsync(db, "transport_vehicledetails", "Capacity").ConfigureAwait(false);
        bool busMobileExists = busesExist && await HasColumnAsync(db, "transport_vehicledetails", "Mobile").ConfigureAwait(false);
        var routes = new DataTable();
        if (routesExist)
        {
            string stopCount = stopsExist ? "(SELECT COUNT(*) FROM transport_stoppings s WHERE s.RouteNo = r.Route)" : "0";
            string studentCount = assignmentsExist ? "(SELECT COUNT(DISTINCT t.Stud_ID) FROM transport_transport t WHERE t.InRouteNo = r.Route OR t.OutRouteNo = r.Route)" : "0";
            string busCount = busRouteExists ? "(SELECT COUNT(*) FROM transport_vehicledetails v WHERE v.Route = r.Route)" : "0";
            string pickup = pickupExists ? "(SELECT MIN(NULLIF(s.PickupTime, '')) FROM transport_stoppings s WHERE s.RouteNo = r.Route)" : "NULL";
            string drop = dropExists ? "(SELECT MAX(NULLIF(s.DropTime, '')) FROM transport_stoppings s WHERE s.RouteNo = r.Route)" : "NULL";
            routes = await ReadAsync(db, $"""
                SELECT r.Route, {stopCount} AS Stops, {studentCount} AS Students, {busCount} AS Buses,
                    CONCAT_WS(' – ', {pickup}, {drop}) AS `Timing Window`
                FROM transport_routeno r
                ORDER BY r.Route
                """).ConfigureAwait(false);
        }
        var stops = new DataTable();
        if (stopsExist)
        {
            string stopOrder = orderExists ? "COALESCE(s.StopOrder, 0)" : "0";
            string pickup = pickupExists ? "s.PickupTime" : "NULL";
            string drop = dropExists ? "s.DropTime" : "NULL";
            string studentCount = assignmentsExist ? """
                (SELECT COUNT(DISTINCT t.Stud_ID) FROM transport_transport t
                 WHERE (t.InRouteNo = s.RouteNo AND t.InStop = s.Stop)
                    OR (t.OutRouteNo = s.RouteNo AND t.OutStop = s.Stop))
                """ : "0";
            string sort = orderExists ? "COALESCE(s.StopOrder, 999999), s.ID" : "s.ID";
            stops = await ReadAsync(db, $"""
                SELECT s.ID, s.RouteNo AS Route, {stopOrder} AS `Order`, s.Stop, {pickup} AS Pickup,
                    {drop} AS `Drop`, {studentCount} AS Students
                FROM transport_stoppings s
                ORDER BY s.RouteNo, {sort}
                """).ConfigureAwait(false);
        }
        var buses = new DataTable();
        if (busesExist)
        {
            string route = busRouteExists ? "Route" : "NULL";
            string capacity = capacityExists ? "Capacity" : "NULL";
            string mobile = busMobileExists ? "Mobile" : "NULL";
            buses = await ReadAsync(db, $"""
                SELECT VIN AS `Bus ID`, Plate_tag AS `Vehicle No`, {route} AS Route,
                    Current_Driver AS Driver, {capacity} AS Capacity, Model, Model_Year,
                    Make, Color, Type, {mobile} AS Mobile, Notes
                FROM transport_vehicledetails
                ORDER BY Route, Plate_tag, VIN
                """).ConfigureAwait(false);
        }
        var assignments = new DataTable();
        var classSections = new DataTable();
        if (await HasColumnAsync(db, "studfulldetails", "Stud_ID").ConfigureAwait(false))
        {
            classSections = await ReadAsync(db, "SELECT DISTINCT Course, Section FROM studfulldetails ORDER BY Course, Section")
                .ConfigureAwait(false);
            bool mobileExists = await HasColumnAsync(db, "studfulldetails", "MobileNumber").ConfigureAwait(false);
            string mobile = mobileExists ? "OR s.MobileNumber LIKE @search" : "";
            string join = assignmentsExist ? "LEFT JOIN transport_transport t ON t.Stud_ID = s.Stud_ID" : "";
            string pickupRoute = assignmentsExist ? "t.InRouteNo" : "NULL";
            string pickupStop = assignmentsExist ? "t.InStop" : "NULL";
            string dropRoute = assignmentsExist ? "t.OutRouteNo" : "NULL";
            string dropStop = assignmentsExist ? "t.OutStop" : "NULL";
            assignments = await ReadAsync(db, $"""
                SELECT s.Stud_ID AS `Student ID`, s.Stud_Name AS Name, s.Course AS Class, s.Section,
                    {pickupRoute} AS `Pickup Route`, {pickupStop} AS `Pickup Stop`,
                    {dropRoute} AS `Drop Route`, {dropStop} AS `Drop Stop`
                FROM studfulldetails s
                {join}
                WHERE (@course = '' OR s.Course = @course)
                  AND (@section = '' OR s.Section = @section)
                  AND (@query = '' OR s.Stud_ID LIKE @search OR s.Stud_Name LIKE @search {mobile})
                ORDER BY s.Course, s.Section, s.Stud_Name
                """, ("@query", search), ("@search", $"%{search}%"), ("@course", course), ("@section", section)).ConfigureAwait(false);
        }
        int assignedCount = assignmentsExist
            ? Convert.ToInt32(await ScalarAsync(db, "SELECT COUNT(*) FROM transport_transport").ConfigureAwait(false))
            : 0;
        return new Snapshot(routes, stops, buses, assignments, classSections, assignedCount);
    });

    internal static Task AddRouteAsync(string route) => RunAsync(async db =>
    {
        if (route.Length == 0 || route.Length > 45)
            throw new InvalidOperationException("Enter a route name of 1 to 45 characters.");
        using var command = Command(db, "INSERT INTO transport_routeno (Route) VALUES (@route)", ("@route", route));
        try
        {
            return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        catch (MySqlException ex) when (ex.Number == 1062)
        {
            throw new InvalidOperationException("Route already exists.", ex);
        }
    });

    internal static Task DeleteRouteAsync(string route) => RunAsync(async db =>
    {
        bool stopsExist = await HasColumnAsync(db, "transport_stoppings", "ID").ConfigureAwait(false);
        bool assignmentsExist = await HasColumnAsync(db, "transport_transport", "Stud_ID").ConfigureAwait(false);
        bool busRouteExists = await HasColumnAsync(db, "transport_vehicledetails", "Route").ConfigureAwait(false);
        using var transaction = db.BeginTransaction(IsolationLevel.Serializable);
        using var lookup = Command(db, "SELECT Route FROM transport_routeno WHERE Route=@route FOR UPDATE", ("@route", route));
        lookup.Transaction = transaction;
        if (await lookup.ExecuteScalarAsync().ConfigureAwait(false) is null)
            throw new InvalidOperationException("Route not found.");

        var dependencies = new List<string>();
        if (stopsExist)
            dependencies.Add("EXISTS(SELECT 1 FROM transport_stoppings WHERE RouteNo=@route)");
        if (assignmentsExist)
            dependencies.Add("EXISTS(SELECT 1 FROM transport_transport WHERE InRouteNo=@route OR OutRouteNo=@route)");
        if (busRouteExists)
            dependencies.Add("EXISTS(SELECT 1 FROM transport_vehicledetails WHERE Route=@route)");
        if (dependencies.Count > 0)
        {
            using var check = Command(db, "SELECT " + string.Join(" OR ", dependencies), ("@route", route));
            check.Transaction = transaction;
            if (Convert.ToBoolean(await check.ExecuteScalarAsync().ConfigureAwait(false)))
                throw new InvalidOperationException("Route is in use by stops, buses, or student assignments.");
        }
        using var delete = Command(db, "DELETE FROM transport_routeno WHERE Route=@route", ("@route", route));
        delete.Transaction = transaction;
        int affected = await delete.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return affected;
    });

    private static async Task<object?> ScalarAsync(MySqlConnection db, string sql)
    {
        using var command = Command(db, sql);
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }
}
