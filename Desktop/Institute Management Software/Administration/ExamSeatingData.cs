using System.Collections;
using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed class ExamSeatingRoom
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string Name { get; set; } = "";
    public string Location { get; set; } = "";
    public int Capacity { get; set; } = 30;
    public bool Unavailable { get; set; }
    public ExamSeatingBench[] Benches { get; set; } = [];
}

internal sealed class ExamSeatingBench
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public int Row { get; set; } = 1;
    public int Position { get; set; } = 1;
    public int Count { get; set; } = 2;
    public int[] Blocked { get; set; } = [];
    public int[] Accessible { get; set; } = [];
    public int[] Reserved { get; set; } = [];
}

internal sealed class ExamSeatingSeparation
{
    public string Mode { get; set; } = "off";
    public string[] Zones { get; set; } = ["bench"];
}

internal sealed class ExamSeatingRules
{
    public int BenchLimit { get; set; } = 2;
    public int SeatGap { get; set; }
    public int EmptyBenches { get; set; }
    public int Spare { get; set; }
    public string SpareMode { get; set; } = "off";
    public string RoomUse { get; set; } = "compact";
    public bool KeepClass { get; set; }
    public bool Preserve { get; set; } = true;
    public bool Nearby { get; set; }
    public bool SpreadPapers { get; set; }
    public ExamSeatingSeparation Paper { get; set; } = new() { Mode = "required" };
    public ExamSeatingSeparation Subject { get; set; } = new();
    public ExamSeatingSeparation Course { get; set; } = new();
    public ExamSeatingSeparation Section { get; set; } = new();
}

internal sealed class ExamSeatingStudent(string id, string name, string course, string section, string number, string father)
{
    public string Id { get; } = id;
    public string Name { get; } = name;
    public string Course { get; } = course;
    public string Section { get; } = section;
    public string Number { get; } = number;
    public string Father { get; } = father;
}

internal static partial class ExamSeatingData
{
    internal sealed class Workspace(int revision, ExamSeatingRoom[] rooms, ExamSeatingRules rules,
        Dictionary<string, object> sessions, ExamSeatingStudent[] roster)
    {
        public int Revision { get; } = revision;
        public ExamSeatingRoom[] Rooms { get; } = rooms;
        public ExamSeatingRules Rules { get; } = rules;
        public Dictionary<string, object> Sessions { get; } = sessions;
        public ExamSeatingStudent[] Roster { get; } = roster;
    }

    internal static Task<Workspace> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        var (revision, payload) = await ReadOrInitializeAsync(db).ConfigureAwait(false);
        var roster = await ReadRosterAsync(db).ConfigureAwait(false);
        return ToWorkspace(revision, payload, roster);
    });

    internal static Task<Workspace> SaveSetupAsync(int revision, IReadOnlyList<ExamSeatingRoom> rooms, ExamSeatingRules rules)
    {
        ValidateSetup(rooms, rules);
        var roomData = rooms.Select(EncodeRoom).ToArray();
        var ruleData = EncodeRules(rules);
        return LocalQuery.RunAsync(async db =>
        {
            var roster = await ReadRosterAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction(IsolationLevel.ReadCommitted);
            var (currentRevision, payload) = await ReadAsync(db, transaction).ConfigureAwait(false);
            if (currentRevision != revision)
                throw new InvalidOperationException("Another administrator saved changes. Reload the workspace and try again.");

            payload["rooms"] = roomData;
            payload["rules"] = ruleData;
            int nextRevision = checked(currentRevision + 1);
            using var update = LocalQuery.Command(db,
                "UPDATE exam_seating_workspace SET revision=@next, payload=@payload WHERE id=1 AND revision=@revision",
                ("next", nextRevision), ("revision", currentRevision), ("payload", Serializer().Serialize(payload)));
            update.Transaction = transaction;
            if (await update.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("Another administrator saved changes. Reload the workspace and try again.");
            var workspace = ToWorkspace(nextRevision, payload, roster);
            transaction.Commit();
            return workspace;
        });
    }

    private static async Task<(int Revision, Dictionary<string, object> Payload)> ReadOrInitializeAsync(MySqlConnection db)
    {
        try
        {
            return await ReadAsync(db).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1146)
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS exam_seating_workspace (
                    id INT PRIMARY KEY, revision INT NOT NULL, payload LONGTEXT NOT NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        catch (MissingWorkspaceRowException)
        {
            // The table was installed without its initial settings row.
        }

        const string initial = "{\"rooms\":[],\"rules\":{\"bench_limit\":2,\"paper\":{\"mode\":\"required\",\"zones\":[\"bench\"]},\"room_use\":\"compact\",\"preserve\":true},\"sessions\":{}}";
        using var insert = LocalQuery.Command(db, "INSERT IGNORE INTO exam_seating_workspace (id,revision,payload) VALUES (1,0,@payload)", ("payload", initial));
        await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        return await ReadAsync(db).ConfigureAwait(false);
    }

    private sealed class MissingWorkspaceRowException() : InvalidOperationException("The exam seating workspace settings row is missing.");

    private static async Task<(int Revision, Dictionary<string, object> Payload)> ReadAsync(MySqlConnection db, MySqlTransaction? transaction = null)
    {
        string sql = "SELECT revision,payload FROM exam_seating_workspace WHERE id=1";
        if (transaction != null) sql += " FOR UPDATE";
        using var command = LocalQuery.Command(db, sql);
        command.Transaction = transaction;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false))
            throw new MissingWorkspaceRowException();
        try
        {
            if (Serializer().DeserializeObject(reader.GetString(1)) is not Dictionary<string, object> payload)
                throw new FormatException("The seating workspace requires a JSON object.");
            return (reader.GetInt32(0), payload);
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or FormatException)
        {
            throw new InvalidOperationException("The saved exam seating workspace could not be read. No changes were saved.", error);
        }
    }

    private static JavaScriptSerializer Serializer() => new() { MaxJsonLength = int.MaxValue };

    private static async Task<ExamSeatingStudent[]> ReadRosterAsync(MySqlConnection db)
    {
        bool hasActiveFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
        const string query = """
            SELECT CAST(Stud_ID AS CHAR) AS StudentId, Stud_Name, Course, Section, AdmnNo, Father_Name
            FROM studfulldetails
            """;
        var rows = await LocalQuery.ReadAsync(db, query + (hasActiveFlag ? " WHERE COALESCE(Deactive,0)=0" : "") +
            " ORDER BY Course,Section,Stud_ID").ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new ExamSeatingStudent(LocalQuery.Text(row, "StudentId"),
            LocalQuery.Text(row, "Stud_Name"), LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"),
            LocalQuery.Text(row, "AdmnNo"), LocalQuery.Text(row, "Father_Name"))).ToArray();
    }

    private static Workspace ToWorkspace(int revision, Dictionary<string, object> payload, ExamSeatingStudent[] roster) =>
        new(revision, Array(payload, "rooms").Select(item => DecodeRoom(Object(item))).ToArray(),
            DecodeRules(Child(payload, "rules")), Child(payload, "sessions"), roster);

    private static ExamSeatingRoom DecodeRoom(Dictionary<string, object> row) => new()
    {
        Id = Text(row, "id"), Name = Text(row, "name"), Location = Text(row, "location"),
        Capacity = Number(row, "capacity", 30), Unavailable = Flag(row, "unavailable"),
        Benches = Array(row, "benches").Select(DecodeBench).ToArray()
    };

    private static ExamSeatingBench DecodeBench(object item)
    {
        var row = Object(item);
        return new()
        {
            Id = Text(row, "id"), Row = Number(row, "row", 1), Position = Number(row, "position", 1),
            Count = Number(row, "count", 2), Blocked = Seats(row, "blocked"),
            Accessible = Seats(row, "accessible"), Reserved = Seats(row, "reserved")
        };
    }

    private static ExamSeatingRules DecodeRules(Dictionary<string, object> row) => new()
    {
        BenchLimit = Number(row, "bench_limit", 2), SeatGap = Number(row, "seat_gap", 0),
        EmptyBenches = Number(row, "empty_benches", 0), Spare = Number(row, "spare", 0),
        SpareMode = Text(row, "spare_mode", "off"), RoomUse = Text(row, "room_use", "compact"),
        KeepClass = Flag(row, "keep_class"), Preserve = Flag(row, "preserve", true),
        Nearby = Flag(row, "nearby"), SpreadPapers = Flag(row, "spread_papers"),
        Paper = DecodeSeparation(row, "paper", "required"), Subject = DecodeSeparation(row, "subject", "off"),
        Course = DecodeSeparation(row, "course", "off"), Section = DecodeSeparation(row, "section", "off")
    };

    private static ExamSeatingSeparation DecodeSeparation(Dictionary<string, object> row, string key, string fallback) =>
        !row.ContainsKey(key) ? new() { Mode = fallback } : new()
        {
            Mode = Text(Child(row, key), "mode", fallback),
            Zones = Array(Child(row, key), "zones").Select(item => (string)item).ToArray()
        };

    private static Dictionary<string, object> EncodeRoom(ExamSeatingRoom room) => new()
    {
        ["id"] = room.Id, ["name"] = room.Name.Trim(), ["location"] = room.Location.Trim(),
        ["capacity"] = room.Capacity, ["unavailable"] = room.Unavailable,
        ["benches"] = room.Benches.Select(bench => new Dictionary<string, object>
        {
            ["id"] = bench.Id, ["row"] = bench.Row, ["position"] = bench.Position, ["count"] = bench.Count,
            ["blocked"] = bench.Blocked, ["accessible"] = bench.Accessible, ["reserved"] = bench.Reserved
        }).ToArray()
    };

    private static Dictionary<string, object> EncodeRules(ExamSeatingRules rules) => new()
    {
        ["bench_limit"] = rules.BenchLimit, ["seat_gap"] = rules.SeatGap, ["empty_benches"] = rules.EmptyBenches,
        ["spare"] = rules.Spare, ["spare_mode"] = rules.SpareMode, ["room_use"] = rules.RoomUse,
        ["keep_class"] = rules.KeepClass, ["preserve"] = rules.Preserve, ["nearby"] = rules.Nearby,
        ["spread_papers"] = rules.SpreadPapers,
        ["paper"] = EncodeSeparation(rules.Paper), ["subject"] = EncodeSeparation(rules.Subject),
        ["course"] = EncodeSeparation(rules.Course), ["section"] = EncodeSeparation(rules.Section)
    };

    private static Dictionary<string, object> EncodeSeparation(ExamSeatingSeparation rule) =>
        new() { ["mode"] = rule.Mode, ["zones"] = rule.Zones };

    private static Dictionary<string, object> Object(object value) =>
        value as Dictionary<string, object> ?? throw new InvalidOperationException("The saved exam seating data has an invalid object.");

    private static Dictionary<string, object> Child(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out var value) ? Object(value) : new();

    private static IEnumerable<object> Array(Dictionary<string, object> row, string key) =>
        !row.TryGetValue(key, out var value) ? [] :
        value is IList list ? list.Cast<object>() : throw new InvalidOperationException($"The saved exam seating field '{key}' must be a list.");

    private static int[] Seats(Dictionary<string, object> row, string key) =>
        Array(row, key).Select(value => Convert.ToInt32(value, CultureInfo.InvariantCulture)).ToArray();

    private static string Text(Dictionary<string, object> row, string key, string fallback = "") =>
        row.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? fallback : fallback;

    private static int Number(Dictionary<string, object> row, string key, int fallback) =>
        row.TryGetValue(key, out var value) ? Convert.ToInt32(value, CultureInfo.InvariantCulture) : fallback;

    private static bool Flag(Dictionary<string, object> row, string key, bool fallback = false) =>
        row.TryGetValue(key, out var value) ? Convert.ToBoolean(value, CultureInfo.InvariantCulture) : fallback;

    internal static void ValidateSetup(IReadOnlyList<ExamSeatingRoom> rooms, ExamSeatingRules rules)
    {
        if (rooms.Count > 100) throw new InvalidOperationException("A workspace can contain up to 100 classrooms.");
        var roomIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var room in rooms)
        {
            if (!ValidId(room.Id) || !roomIds.Add(room.Id) || string.IsNullOrWhiteSpace(room.Name))
                throw new InvalidOperationException("Each classroom needs a unique ID and a name.");
            if (room.Name.Trim().Length > 100 || room.Location.Trim().Length > 100)
                throw new InvalidOperationException("Classroom name and location must be at most 100 characters.");
            Range(room.Capacity, 1, 500, "Classroom capacity must be between 1 and 500.");
            if (room.Benches.Length > 200) throw new InvalidOperationException("A classroom can contain up to 200 benches.");

            var positions = new HashSet<(int, int)>();
            var benchIds = new HashSet<string>(StringComparer.Ordinal);
            foreach (var bench in room.Benches)
            {
                const string bounds = "Bench row and position must be between 1 and 200.";
                Range(bench.Row, 1, 200, bounds);
                Range(bench.Position, 1, 200, bounds);
                if (!ValidId(bench.Id) || !benchIds.Add(bench.Id) || !positions.Add((bench.Row, bench.Position)))
                    throw new InvalidOperationException("Each bench in a classroom needs a distinct position and ID.");
                Range(bench.Count, 1, 10, "Each bench must have between 1 and 10 seats.");
                foreach (var (label, seats) in new[] { ("Blocked", bench.Blocked), ("Accessible", bench.Accessible), ("Reserved", bench.Reserved) })
                    if (seats.Any(number => number < 1 || number > bench.Count))
                        throw new InvalidOperationException($"{label} seats must exist on their bench.");
            }
        }
        Range(rules.BenchLimit, 1, 10, "Invalid value for bench limit.");
        Range(rules.SeatGap, 0, 9, "Invalid value for seat gap.");
        Range(rules.EmptyBenches, 0, 9, "Invalid value for empty benches.");
        Range(rules.Spare, 0, 500, "Invalid value for spare.");
        if (rules.SpareMode is not ("off" or "required" or "preferred")) throw new InvalidOperationException("Invalid spare seat policy.");
        if (rules.RoomUse is not ("order" or "compact" or "balance")) throw new InvalidOperationException("Invalid classroom use.");
        foreach (var (label, rule) in new[] { ("paper", rules.Paper), ("subject", rules.Subject), ("course", rules.Course), ("section", rules.Section) })
        {
            if (rule.Mode is not ("off" or "required" or "preferred")) throw new InvalidOperationException($"Invalid {label} rule.");
            if (rule.Mode != "off" && rule.Zones.Length == 0)
                throw new InvalidOperationException($"Choose at least one adjacency for the {label} rule.");
            if (rule.Zones.Any(zone => zone is not ("bench" or "side" or "front" or "diagonal")))
                throw new InvalidOperationException($"Invalid {label} adjacency.");
        }
    }

    private static bool ValidId(string value) => !string.IsNullOrEmpty(value) && value.IndexOf('/') < 0;

    private static void Range(int value, int minimum, int maximum, string message)
    {
        if (value < minimum || value > maximum) throw new InvalidOperationException(message);
    }
}
