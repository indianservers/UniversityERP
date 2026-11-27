using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

internal sealed class ExamSeatingGroup
{
    public string Paper { get; set; } = "";
    public string Subject { get; set; } = "";
    public string Course { get; set; } = "";
    public string Section { get; set; } = "";
    public string Room { get; set; } = "";
    public string[] Excluded { get; set; } = [];
}

internal sealed class ExamSeatingSession
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string Name { get; set; } = "";
    public DateTime Start { get; set; } = DateTime.Today.AddHours(9);
    public DateTime End { get; set; } = DateTime.Today.AddHours(12);
    public ExamSeatingGroup[] Groups { get; set; } = [];
    public string[] RoomIds { get; set; } = [];
    public Dictionary<string, string> Assignments { get; set; } = new(StringComparer.Ordinal);
    public string[] Locks { get; set; } = [];
    public Dictionary<string, ExamSeatingRequirement> Requirements { get; set; } = new(StringComparer.Ordinal);
    public (string Left, string Right)[] Pairs { get; set; } = [];
}

internal static partial class ExamSeatingData
{
    internal static ExamSeatingSession? GetDraft(Workspace workspace, string sessionId) =>
        ReadSessionObject(workspace, sessionId, "draft") is { } draft ? DecodeSession(draft) : null;

    internal static Dictionary<string, object>? GetPublished(Workspace workspace, string sessionId) =>
        ReadSessionObject(workspace, sessionId, "published");

    internal static ExamSeatingPlan CheckSession(Workspace workspace, ExamSeatingSession session) =>
        EvaluateSession(workspace, session, false);

    internal static Task<(Workspace Workspace, ExamSeatingPlan Plan)> SaveSessionAsync(
        int revision, string action, ExamSeatingSession session)
    {
        if (action is not ("save" or "generate" or "move" or "publish"))
            throw new InvalidOperationException("Invalid seating action.");
        if (!ValidId(session.Id) || string.IsNullOrWhiteSpace(session.Name))
            throw new InvalidOperationException("Enter an exam session name.");

        ValidateSessionTime(session);

        // Snapshot the caller's mutable form state before awaiting database work.
        var suppliedDraft = EncodeSession(session);
        var draft = DecodeSession(suppliedDraft);
        return LocalQuery.RunAsync(async db =>
        {
            var roster = await ReadRosterAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction(IsolationLevel.ReadCommitted);
            var (currentRevision, payload) = await ReadAsync(db, transaction).ConfigureAwait(false);
            if (currentRevision != revision)
                throw new InvalidOperationException("Another administrator saved changes. Reload the workspace and try again.");

            var workspace = ToWorkspace(currentRevision, payload, roster);
            var plan = EvaluateSession(workspace, draft, action == "generate");
            if (action == "move")
                ValidateMove(workspace, draft, plan);
            if (action == "publish")
            {
                if (plan.Issues.Count > 0)
                    throw new InvalidOperationException(plan.Issues[0]);
                if (plan.Unseated.Count > 0)
                    throw new InvalidOperationException("Assign every eligible student before publishing.");
            }
            if (action == "publish" || (action == "generate" && plan.Issues.Count == 0))
                draft.Assignments = plan.Assignments.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);

            var record = Child(workspace.Sessions, draft.Id);
            var encodedDraft = EncodeSession(draft);
            record["draft"] = encodedDraft;
            if (action == "publish")
            {
                var published = plan.ToPayload();
                published["session"] = encodedDraft;
                published["used_rooms"] = draft.Assignments.Values.Select(seat => plan.Seats[seat].Room)
                    .Distinct(StringComparer.Ordinal).OrderBy(room => room, StringComparer.Ordinal).ToArray();
                record["published"] = published;
            }
            workspace.Sessions[draft.Id] = record;
            payload["sessions"] = workspace.Sessions;

            var serializer = Serializer();
            int nextRevision = checked(revision + 1);
            string serialized = serializer.Serialize(payload);
            var updated = ToWorkspace(nextRevision, Object(serializer.DeserializeObject(serialized)), roster);
            using var update = LocalQuery.Command(db,
                "UPDATE exam_seating_workspace SET revision=@next, payload=@payload WHERE id=1 AND revision=@revision",
                ("next", nextRevision), ("payload", serialized), ("revision", currentRevision));
            update.Transaction = transaction;
            if (await update.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("Another administrator saved changes. Reload the workspace and try again.");
            transaction.Commit();
            return (updated, plan);
        });
    }

    private static ExamSeatingPlan EvaluateSession(Workspace workspace, ExamSeatingSession session, bool generate)
    {
        ValidateSessionTime(session);
        if (session.Groups.Length > 100)
            throw new InvalidOperationException("A session can contain up to 100 paper groups.");

        var selectedRooms = new HashSet<string>(session.RoomIds, StringComparer.Ordinal);
        var rooms = workspace.Rooms.Where(room => selectedRooms.Contains(room.Id) && !room.Unavailable).ToArray();
        var students = new Dictionary<string, ExamSeatingCandidate>(StringComparer.Ordinal);
        var duplicates = new HashSet<string>(StringComparer.Ordinal);
        var issues = new List<string>();

        foreach (var group in session.Groups)
        {
            string paper = group.Paper.Trim();
            if (paper.Length == 0 || string.IsNullOrWhiteSpace(group.Course))
                throw new InvalidOperationException("Each paper group needs a class and paper name.");
            string subject = string.IsNullOrWhiteSpace(group.Subject) ? paper : group.Subject.Trim();
            var exclusions = new HashSet<string>(group.Excluded, StringComparer.Ordinal);
            foreach (var student in workspace.Roster)
            {
                if (student.Course != group.Course || (group.Section.Length > 0 && student.Section != group.Section) ||
                    exclusions.Contains(student.Id))
                    continue;
                if (students.ContainsKey(student.Id) && duplicates.Add(student.Id))
                    issues.Add($"Student {student.Id} is enrolled in multiple papers in this session.");
                students[student.Id] = new ExamSeatingCandidate(student, paper, subject, group.Room);
            }
        }

        if (students.Count == 0) issues.Add("There are no eligible students in this session.");
        if (rooms.Length == 0) issues.Add("Select at least one available classroom.");
        if (selectedRooms.Except(rooms.Select(room => room.Id)).Any())
            issues.Add("Deselect classrooms that were removed or marked unavailable.");
        foreach (var requirement in session.Requirements)
        {
            if (!students.ContainsKey(requirement.Key))
                issues.Add($"Accommodation student {requirement.Key} is outside the roster.");
            if (requirement.Value.Exclusive && requirement.Value.Room.Length == 0)
                issues.Add($"Choose a designated separate classroom for student {requirement.Key}.");
        }

        bool invalidPairs = false;
        foreach (var pair in session.Pairs)
        {
            if (pair.Left != pair.Right && students.ContainsKey(pair.Left) && students.ContainsKey(pair.Right))
                continue;
            issues.Add("Each student pair needs two distinct student IDs from this session.");
            invalidPairs = true;
        }
        foreach (string otherId in workspace.Sessions.Keys)
        {
            if (otherId == session.Id || GetPublished(workspace, otherId) is not { } published)
                continue;
            var other = Child(published, "session");
            DateTime otherStart = DecodeSessionTime(other, "start");
            DateTime otherEnd = DecodeSessionTime(other, "end");
            if (session.Start >= otherEnd || otherStart >= session.End)
                continue;
            string name = Text(other, "name");
            var usedRooms = new HashSet<string>(Strings(published, "used_rooms"), StringComparer.Ordinal);
            foreach (var room in rooms.Where(room => usedRooms.Contains(room.Id)))
                issues.Add($"Room booking overlaps with {name}: {room.Name}.");
            foreach (string student in students.Keys.Intersect(Child(published, "assignments").Keys, StringComparer.Ordinal)
                         .OrderBy(id => id, StringComparer.Ordinal))
                issues.Add($"Student {student} overlaps with {name}.");
        }

        long seats = rooms.Sum(room => room.Benches.Sum(bench => (long)bench.Count));
        if (students.Count * seats > 2_000_000)
            throw new InvalidOperationException("This session is too large to check at once. Split its room and paper groups into smaller sessions.");
        var plan = ExamSeatingSolver.Plan(rooms, workspace.Rules, students, session.Assignments, session.Locks,
            session.Requirements, invalidPairs ? [] : session.Pairs, generate && issues.Count == 0);
        plan.Issues.InsertRange(0, issues);
        return plan;
    }

    private static void ValidateSessionTime(ExamSeatingSession session)
    {
        if (session.Start.Kind == DateTimeKind.Utc || session.End.Kind == DateTimeKind.Utc || session.End <= session.Start)
            throw new InvalidOperationException("Enter a local start and end time, with the end after the start.");
    }

    private static void ValidateMove(Workspace workspace, ExamSeatingSession draft, ExamSeatingPlan plan)
    {
        var original = GetDraft(workspace, draft.Id);
        if (original == null)
        {
            original = DecodeSession(EncodeSession(draft));
            original.Assignments.Clear();
            original.Locks = [];
        }

        var before = EvaluateSession(workspace, original, false);
        string? newIssue = plan.Issues.Except(before.Issues, StringComparer.Ordinal)
            .OrderBy(issue => issue, StringComparer.Ordinal).FirstOrDefault();
        if (newIssue != null)
            throw new InvalidOperationException(newIssue);

        foreach (var requested in draft.Assignments)
        {
            if (original.Assignments.TryGetValue(requested.Key, out var previous) && previous == requested.Value)
                continue;
            if (!plan.Assignments.TryGetValue(requested.Key, out var placed) || placed != requested.Value)
                throw new InvalidOperationException("The requested seat conflicts with the current seating rules.");
        }
    }

    private static Dictionary<string, object>? ReadSessionObject(Workspace workspace, string sessionId, string key)
    {
        if (!workspace.Sessions.TryGetValue(sessionId, out var item)) return null;
        return Object(item).TryGetValue(key, out var value) && value != null ? Object(value) : null;
    }

    private static Dictionary<string, object> EncodeSession(ExamSeatingSession session) => new()
    {
        ["id"] = session.Id,
        ["name"] = session.Name.Trim(),
        ["start"] = EncodeSessionTime(session.Start),
        ["end"] = EncodeSessionTime(session.End),
        ["room_ids"] = session.RoomIds,
        ["groups"] = session.Groups.Select(group => new Dictionary<string, object>
        {
            ["paper"] = group.Paper.Trim(), ["subject"] = group.Subject.Trim(), ["course"] = group.Course,
            ["section"] = group.Section, ["room"] = group.Room, ["excluded"] = group.Excluded
        }).ToArray(),
        ["pairs"] = session.Pairs.Select(pair => new[] { pair.Left, pair.Right }).ToArray(),
        ["requirements"] = session.Requirements.ToDictionary(pair => pair.Key, pair => (object)new Dictionary<string, object>
        {
            ["room"] = pair.Value.Room, ["accessible"] = pair.Value.Accessible,
            ["front"] = pair.Value.Front, ["exclusive"] = pair.Value.Exclusive
        }),
        ["locks"] = session.Locks,
        ["assignments"] = session.Assignments.ToDictionary(pair => pair.Key, pair => (object)pair.Value)
    };

    private static ExamSeatingSession DecodeSession(Dictionary<string, object> data) => new()
    {
        Id = Text(data, "id"), Name = Text(data, "name"),
        Start = DecodeSessionTime(data, "start"), End = DecodeSessionTime(data, "end"),
        RoomIds = Strings(data, "room_ids"),
        Groups = Array(data, "groups").Select(item =>
        {
            var group = Object(item);
            return new ExamSeatingGroup
            {
                Paper = Text(group, "paper"), Subject = Text(group, "subject"), Course = Text(group, "course"),
                Section = Text(group, "section"), Room = Text(group, "room"), Excluded = Strings(group, "excluded")
            };
        }).ToArray(),
        Pairs = Array(data, "pairs").Select(item =>
        {
            var pair = item as System.Collections.IList ??
                throw new InvalidOperationException("A saved student pair must be a list.");
            return (pair.Count > 0 ? Convert.ToString(pair[0]) ?? "" : "",
                pair.Count == 2 ? Convert.ToString(pair[1]) ?? "" : "");
        }).ToArray(),
        Requirements = Child(data, "requirements").ToDictionary(pair => pair.Key, pair =>
        {
            var requirement = Object(pair.Value);
            return new ExamSeatingRequirement
            {
                Room = Text(requirement, "room"), Accessible = Flag(requirement, "accessible"),
                Front = Flag(requirement, "front"), Exclusive = Flag(requirement, "exclusive")
            };
        }, StringComparer.Ordinal),
        Locks = Strings(data, "locks"),
        Assignments = Child(data, "assignments").ToDictionary(pair => pair.Key,
            pair => Convert.ToString(pair.Value, CultureInfo.InvariantCulture) ?? "", StringComparer.Ordinal)
    };

    private static string[] Strings(Dictionary<string, object> data, string key) =>
        Array(data, key).Select(item => Convert.ToString(item, CultureInfo.InvariantCulture) ?? "").ToArray();

    private static string EncodeSessionTime(DateTime value) =>
        value.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture);

    private static DateTime DecodeSessionTime(Dictionary<string, object> data, string key)
    {
        string value = Text(data, key);
        string[] formats = ["yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF",
            "yyyy-MM-dd HH:mm", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm:ss.FFFFFFF"];
        if (!DateTime.TryParseExact(value, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
            throw new InvalidOperationException("Enter a local start and end time, with the end after the start.");
        return time;
    }
}
