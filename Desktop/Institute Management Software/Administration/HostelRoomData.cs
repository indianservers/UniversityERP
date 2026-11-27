using System.Data;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class HostelRoomData
{
    internal sealed record RoomKey(string Hostel, string Block, string Number)
    {
        public string Name => string.Join(" / ", new[] { Hostel, Block, Number }.Where(value => value.Length > 0));
        public (string Name, object Value)[] Parameters => [("hostel", Hostel), ("block", Block), ("number", Number)];
    }

    internal sealed record Occupant(string Name, string Bed);
    internal sealed record Room(int Id, RoomKey Key, string[] Beds, string[] Blocked, List<Occupant> Occupants);
    internal enum BedAction { Add, Block, Unblock, Delete }

    private static readonly StringComparer BedComparer = StringComparer.OrdinalIgnoreCase;

    internal static Task<Room[]> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        var rooms = await LocalQuery.ReadAsync(db,
            "SELECT * FROM hostel_rooms ORDER BY hostel_name, block_name, room_number").ConfigureAwait(false);
        var occupants = await LocalQuery.ReadAsync(db, """
            SELECT h.hostel_name, h.block_name, h.room_number, h.bed_number, s.Stud_Name
            FROM studfulldetails s LEFT JOIN hostel_profiles h ON h.stud_id = s.Stud_ID
            WHERE COALESCE(h.hostel_status, IF(COALESCE(s.Hostler, 0) = 1, 'active', 'day_scholar')) = 'active'
            """).ConfigureAwait(false);
        var result = rooms.Rows.Cast<DataRow>().Select(ReadRoom).ToList();
        foreach (DataRow row in occupants.Rows)
        {
            var key = ReadKey(row);
            var room = result.FirstOrDefault(item => SameRoom(item.Key, key));
            if (room == null)
            {
                room = new Room(0, key, [], [], []);
                result.Add(room);
            }
            room.Occupants.Add(new Occupant(LocalQuery.Text(row, "Stud_Name"), LocalQuery.Text(row, "bed_number")));
        }
        return result.ToArray();
    });

    internal static Task SaveRoomAsync(RoomKey key, string[] beds, string[] blocked) => WriteAsync(async (db, tx) =>
    {
        key = new RoomKey(key.Hostel.Trim(), key.Block.Trim(), key.Number.Trim());
        beds = beds.Select(bed => bed.Trim()).ToArray();
        blocked = blocked.Select(bed => bed.Trim()).ToArray();
        if (key.Hostel.Length is < 1 or > 120 || key.Block.Length > 120 || key.Number.Length is < 1 or > 50)
            throw new InvalidOperationException("Enter a hostel name and room number.");
        if (beds.Length is < 1 or > 100 || beds.Any(bed => bed.Length is < 1 or > 50)
            || beds.Distinct(BedComparer).Count() != beds.Length
            || blocked.Distinct(StringComparer.Ordinal).Count() != blocked.Length
            || blocked.Except(beds, StringComparer.Ordinal).Any())
            throw new InvalidOperationException("Use unique nonempty bed labels; blocked beds must belong to the room.");

        var occupied = await OccupiedBedsAsync(db, tx, key).ConfigureAwait(false);
        if (occupied.Any(bed => !beds.Contains(bed, BedComparer) || blocked.Contains(bed, BedComparer)))
            throw new InvalidOperationException("Transfer occupants before removing or blocking their beds.");

        var json = new JavaScriptSerializer();
        await ExecuteAsync(db, tx, """
            INSERT INTO hostel_rooms (hostel_name, block_name, room_number, bed_labels, blocked_beds)
            VALUES (@hostel, @block, @number, @beds, @blocked)
            ON DUPLICATE KEY UPDATE bed_labels = VALUES(bed_labels), blocked_beds = VALUES(blocked_beds)
            """, [.. key.Parameters, ("beds", json.Serialize(beds)), ("blocked", json.Serialize(blocked))]).ConfigureAwait(false);
        await AuditAsync(db, tx, "room_saved", key.Name, new
        {
            hostel_name = key.Hostel, block_name = key.Block, room_number = key.Number, bed_labels = beds, blocked_beds = blocked
        }).ConfigureAwait(false);
    });

    internal static Task DeleteRoomAsync(int id) => WriteAsync(async (db, tx) =>
    {
        var room = await FindRoomAsync(db, tx, id).ConfigureAwait(false);
        if ((await OccupiedBedsAsync(db, tx, room.Key).ConfigureAwait(false)).Length > 0)
            throw new InvalidOperationException("Transfer occupants before deleting this room.");
        await ExecuteAsync(db, tx, "DELETE FROM hostel_rooms WHERE id = @id", ("id", id)).ConfigureAwait(false);
        await AuditAsync(db, tx, "room_deleted", id.ToString(), room).ConfigureAwait(false);
    });

    internal static Task ChangeBedAsync(int roomId, BedAction action, string label, bool initiallyBlocked = false) =>
        WriteAsync(async (db, tx) =>
        {
            label = label.Trim();
            if (label.Length is < 1 or > 50)
                throw new InvalidOperationException("Enter a bed label of up to 50 characters.");

            var room = await FindRoomAsync(db, tx, roomId).ConfigureAwait(false);
            var labels = room.Beds.ToList();
            var blocked = room.Blocked.ToList();
            string? existing = labels.FirstOrDefault(bed => BedComparer.Equals(bed, label));
            if (action == BedAction.Add)
            {
                if (existing != null)
                    throw new InvalidOperationException("This bed already exists in the room.");
                if (labels.Count >= 100)
                    throw new InvalidOperationException("A room can contain at most 100 beds.");
                labels.Add(label);
                if (initiallyBlocked) blocked.Add(label);
            }
            else
            {
                label = existing ?? throw new InvalidOperationException("Bed not found.");
                if (action is BedAction.Block or BedAction.Delete
                    && (await OccupiedBedsAsync(db, tx, room.Key).ConfigureAwait(false)).Contains(label, BedComparer))
                    throw new InvalidOperationException("Transfer the occupant before blocking or removing this bed.");
                if (action == BedAction.Delete)
                {
                    if (labels.Count == 1)
                        throw new InvalidOperationException("Keep at least one bed, or delete the empty room instead.");
                    labels.Remove(label);
                }
                if (action == BedAction.Block)
                {
                    if (!blocked.Contains(label, BedComparer)) blocked.Add(label);
                }
                else
                    blocked.RemoveAll(bed => BedComparer.Equals(bed, label));
            }

            var json = new JavaScriptSerializer();
            await ExecuteAsync(db, tx, "UPDATE hostel_rooms SET bed_labels = @beds, blocked_beds = @blocked WHERE id = @id",
                ("beds", json.Serialize(labels)), ("blocked", json.Serialize(blocked)), ("id", roomId)).ConfigureAwait(false);
            string auditAction = action switch { BedAction.Add => "bed_add", BedAction.Delete => "bed_delete", _ => "bed_status" };
            await AuditAsync(db, tx, auditAction, $"{roomId}/{label}", new
            {
                blocked = action == BedAction.Block || action == BedAction.Add && initiallyBlocked, bed_labels = labels
            }).ConfigureAwait(false);
        });

    private static Task WriteAsync(Func<MySqlConnection, MySqlTransaction, Task> action) =>
        LocalQuery.RunAsync(async db =>
        {
            using var tx = db.BeginTransaction();
            using var mutex = LocalQuery.Command(db, """
                SELECT name FROM campus_operation_locks WHERE name = 'hostel' FOR UPDATE
                """);
            mutex.Transaction = tx;
            if (await mutex.ExecuteScalarAsync().ConfigureAwait(false) == null)
                throw new InvalidOperationException("Hostel migration is required.");
            await action(db, tx).ConfigureAwait(false);
            tx.Commit();
            return true;
        });

    private static async Task<Room> FindRoomAsync(MySqlConnection db, MySqlTransaction tx, int id)
    {
        var rows = await ReadAsync(db, tx, "SELECT * FROM hostel_rooms WHERE id = @id FOR UPDATE", ("id", id)).ConfigureAwait(false);
        if (rows.Rows.Count == 0)
            throw new InvalidOperationException("Room not found. Configure a room before adding beds.");
        return ReadRoom(rows.Rows[0]);
    }

    private static async Task<string[]> OccupiedBedsAsync(MySqlConnection db, MySqlTransaction tx, RoomKey key)
    {
        var rows = await ReadAsync(db, tx, """
            SELECT bed_number FROM hostel_profiles
            WHERE hostel_status = 'active' AND hostel_name = @hostel AND block_name = @block AND room_number = @number
            """, key.Parameters).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "bed_number")).ToArray();
    }

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = LocalQuery.Command(db, sql, values);
        command.Transaction = tx;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var rows = new DataTable();
        rows.Load(reader);
        return rows;
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = LocalQuery.Command(db, sql, values);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static Task AuditAsync(MySqlConnection db, MySqlTransaction tx, string action, string key, object details) =>
        ExecuteAsync(db, tx, """
            INSERT INTO campus_operation_audit (module, record_key, action, actor, details)
            VALUES ('hostel', @key, @action, 'desktop', @details)
            """, ("key", key.Length > 180 ? key.Substring(0, 180) : key), ("action", action),
            ("details", new JavaScriptSerializer().Serialize(details)));

    private static Room ReadRoom(DataRow row)
    {
        var json = new JavaScriptSerializer();
        return new Room(Convert.ToInt32(row["id"]), ReadKey(row),
            json.Deserialize<string[]>(LocalQuery.Text(row, "bed_labels")) ?? [],
            json.Deserialize<string[]>(LocalQuery.Text(row, "blocked_beds")) ?? [], []);
    }

    private static RoomKey ReadKey(DataRow row) => new(LocalQuery.Text(row, "hostel_name"),
        LocalQuery.Text(row, "block_name"), LocalQuery.Text(row, "room_number"));

    private static bool SameRoom(RoomKey left, RoomKey right) => BedComparer.Equals(left.Hostel, right.Hostel)
        && BedComparer.Equals(left.Block, right.Block) && BedComparer.Equals(left.Number, right.Number);
}
