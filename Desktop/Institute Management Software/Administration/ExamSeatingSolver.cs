using System.Globalization;
using System.Text.RegularExpressions;

namespace Institute_Management_Software;

internal sealed class ExamSeatingCandidate(ExamSeatingStudent student, string paper, string subject, string room)
{
    internal ExamSeatingStudent Student { get; } = student;
    internal string Paper { get; } = paper;
    internal string Subject { get; } = subject;
    internal string Room { get; } = room;
    internal string RuleValue(string rule) => rule switch
    {
        "paper" => Paper, "subject" => Subject, "course" => Student.Course, "section" => Student.Section,
        _ => throw new ArgumentOutOfRangeException(nameof(rule))
    };

    internal Dictionary<string, object> ToPayload() => new()
    {
        ["id"] = Student.Id, ["name"] = Student.Name, ["course"] = Student.Course, ["section"] = Student.Section,
        ["number"] = Student.Number, ["paper"] = Paper, ["subject"] = Subject, ["room"] = Room
    };
}

internal sealed class ExamSeatingRequirement
{
    public string Room { get; set; } = "";
    public bool Exclusive { get; set; }
    public bool Accessible { get; set; }
    public bool Front { get; set; }
}

internal sealed class ExamSeatingSeat(string room, string classroom, int row, int position, int number, bool accessible, bool reserved)
{
    internal string Room { get; } = room;
    internal string Classroom { get; } = classroom;
    internal int Row { get; } = row;
    internal int Position { get; } = position;
    internal int Number { get; } = number;
    internal bool Accessible { get; } = accessible;
    internal bool Reserved { get; } = reserved;
    internal (string Room, int Row, int Position) Bench => (Room, Row, Position);

    internal Dictionary<string, object> ToPayload() => new()
    {
        ["room"] = Room, ["classroom"] = Classroom, ["row"] = Row, ["position"] = Position, ["number"] = Number,
        ["accessible"] = Accessible, ["reserved"] = Reserved
    };
}

internal sealed class ExamSeatingPlan(
    IReadOnlyDictionary<string, ExamSeatingSeat> seats, IReadOnlyDictionary<string, ExamSeatingCandidate> students, int capacity)
{
    internal Dictionary<string, string> Assignments { get; set; } = new(StringComparer.Ordinal);
    internal List<(ExamSeatingCandidate Candidate, string Reason)> Unseated { get; set; } = [];
    internal List<string> Issues { get; set; } = [];
    internal int SpareLeft { get; set; }
    internal IReadOnlyDictionary<string, ExamSeatingSeat> Seats { get; } = seats;
    internal IReadOnlyDictionary<string, ExamSeatingCandidate> Students { get; } = students;
    internal int Capacity { get; } = capacity;
    internal List<string> Warnings { get; } = [];

    internal Dictionary<string, object> ToPayload() => new()
    {
        ["assignments"] = Assignments,
        ["unseated"] = Unseated.Select(item =>
        {
            var values = item.Candidate.ToPayload();
            values["reason"] = item.Reason;
            return values;
        }).ToArray(),
        ["issues"] = Issues, ["spare_left"] = SpareLeft, ["capacity"] = Capacity, ["warnings"] = Warnings,
        ["seats"] = Seats.ToDictionary(pair => pair.Key, pair => pair.Value.ToPayload()),
        ["students"] = Students.ToDictionary(pair => pair.Key, pair => pair.Value.ToPayload())
    };
}

internal static class ExamSeatingSolver
{
    internal static ExamSeatingPlan Plan(IReadOnlyList<ExamSeatingRoom> rooms, ExamSeatingRules rules,
        IReadOnlyDictionary<string, ExamSeatingCandidate> students, IReadOnlyDictionary<string, string> previous,
        IReadOnlyCollection<string> locks, IReadOnlyDictionary<string, ExamSeatingRequirement> requirements,
        IReadOnlyList<(string Left, string Right)> pairs, bool generate)
    {
        var layout = new Layout(rooms);
        var engine = new Engine(layout, rules, students, previous, locks, requirements, pairs, generate);
        string[] order = engine.StudentOrder();
        var result = new Attempt(engine, order).Run();
        if (generate && result.Unseated.Count > 0 && result.Issues.Count == 0 && (long)order.Length * layout.Seats.Count <= 500_000)
        {
            var random = new ExamSeatingRandom();
            for (int i = 0; i < 3 && result.Unseated.Count > 0; i++)
            {
                random.Shuffle(order);
                var trial = new Attempt(engine, order, random).Run();
                if (trial.Unseated.Count < result.Unseated.Count) result = trial;
            }
        }
        if (result.SpareLeft < rules.Spare)
        {
            if (rules.SpareMode == "required") result.Issues.Add("The selected classrooms cannot meet the required spare seat reserve.");
            if (rules.SpareMode == "preferred") result.Warnings.Add("The preferred spare seat reserve is below target.");
        }
        return result;
    }

    private sealed class Layout
    {
        internal Dictionary<string, ExamSeatingSeat> Seats { get; }
        internal Dictionary<(string, int, int), List<string>> Coordinates { get; } = new();
        internal Dictionary<string, int> Capacities { get; } = new(StringComparer.Ordinal);
        internal Dictionary<string, string> Locations { get; } = new(StringComparer.Ordinal);
        internal Dictionary<string, int> Physical { get; } = new(StringComparer.Ordinal);
        internal int Capacity { get; }

        internal Layout(IEnumerable<ExamSeatingRoom> rooms)
        {
            var seats = new Dictionary<string, ExamSeatingSeat>(StringComparer.Ordinal);
            foreach (var room in rooms.Where(room => !room.Unavailable))
            {
                Capacities.Add(room.Id, room.Capacity);
                Locations.Add(room.Id, Fold(room.Location.Trim()));
                foreach (var bench in room.Benches)
                {
                    for (int number = 1; number <= bench.Count; number++)
                    {
                        if (bench.Blocked.Contains(number)) continue;
                        string seatId = FormattableString.Invariant($"{room.Id}/{bench.Id}/{number}");
                        var seat = new ExamSeatingSeat(room.Id, room.Name, bench.Row, bench.Position, number,
                            bench.Accessible.Contains(number), bench.Reserved.Contains(number));
                        seats.Add(seatId, seat);
                        if (!Coordinates.TryGetValue(seat.Bench, out var neighbors))
                            Coordinates[seat.Bench] = neighbors = [];
                        neighbors.Add(seatId);
                        if (!seat.Reserved) Increment(Physical, room.Id);
                    }
                }
            }
            Seats = seats.OrderBy(pair => Fold(pair.Value.Classroom), StringComparer.Ordinal)
                .ThenBy(pair => pair.Value.Row).ThenBy(pair => pair.Value.Position).ThenBy(pair => pair.Value.Number)
                .ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
            Capacity = Physical.Sum(pair => Math.Min(pair.Value, Capacities[pair.Key]));
        }
    }

    private sealed class Engine
    {
        internal Layout Layout { get; }
        internal ExamSeatingRules Rules { get; }
        internal IReadOnlyDictionary<string, ExamSeatingCandidate> Students { get; }
        internal IReadOnlyDictionary<string, string> Previous { get; }
        internal HashSet<string> Locks { get; }
        internal IReadOnlyDictionary<string, ExamSeatingRequirement> Requirements { get; }
        internal Dictionary<string, HashSet<string>> ExclusiveRooms { get; } = new(StringComparer.Ordinal);
        internal Dictionary<string, HashSet<string>> Pairs { get; } = new(StringComparer.Ordinal);
        internal (string Key, ExamSeatingSeparation Rule)[] Enabled { get; }
        internal bool Generate { get; }

        internal Engine(Layout layout, ExamSeatingRules rules, IReadOnlyDictionary<string, ExamSeatingCandidate> students,
            IReadOnlyDictionary<string, string> previous, IReadOnlyCollection<string> locks,
            IReadOnlyDictionary<string, ExamSeatingRequirement> requirements, IReadOnlyList<(string Left, string Right)> pairs, bool generate)
        {
            Layout = layout;
            Rules = rules;
            Students = students;
            Previous = previous;
            Locks = new HashSet<string>(locks, StringComparer.Ordinal);
            Requirements = requirements;
            Generate = generate;
            foreach (var pair in requirements)
                if (pair.Value.Exclusive && pair.Value.Room.Length > 0) AddToSet(ExclusiveRooms, pair.Value.Room, pair.Key);
            foreach (var (left, right) in pairs)
            {
                if (left == right) continue;
                AddToSet(Pairs, left, right);
                AddToSet(Pairs, right, left);
            }
            Enabled = new[] { ("paper", rules.Paper), ("subject", rules.Subject), ("course", rules.Course), ("section", rules.Section) }
                .Where(item => item.Item2.Mode is "required" or "preferred").ToArray();
        }

        internal string[] StudentOrder()
        {
            var paperCounts = Students.Values.GroupBy(student => Fold(student.Paper), StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal);
            return Students.Keys.OrderBy(id => !Requirements.ContainsKey(id) && Students[id].Room.Length == 0 && !Pairs.ContainsKey(id))
                .ThenByDescending(id => paperCounts[Fold(Students[id].Paper)])
                .ThenBy(id => Students[id].Student.Number.Length == 0 ? id : Students[id].Student.Number, NaturalComparer.Instance)
                .ToArray();
        }
    }

    private sealed class Attempt(Engine engine, string[] order, ExamSeatingRandom? random = null)
    {
        private readonly Dictionary<string, string> assignments = new(StringComparer.Ordinal);
        private readonly Dictionary<string, string> occupied = new(StringComparer.Ordinal);
        private readonly Dictionary<string, int> roomCounts = new(StringComparer.Ordinal);
        private readonly Dictionary<(string, int, int), int> benchCounts = new();
        private readonly Dictionary<(string, string, string), int> groupRooms = new();
        private readonly Dictionary<(string, string), int> paperRooms = new();
        private readonly Dictionary<(string, string, int), int> paperRows = new();
        private readonly HashSet<string> usedLocations = new(StringComparer.Ordinal);
        private readonly Dictionary<string, int> regularCounts = new(StringComparer.Ordinal);
        private readonly Dictionary<string, string> failures = new(StringComparer.Ordinal);
        private readonly List<string> issues = [];
        private int remainingSpare = engine.Layout.Capacity;

        internal ExamSeatingPlan Run()
        {
            foreach (string id in engine.Locks.Where(id => !engine.Students.ContainsKey(id)).OrderBy(id => id, StringComparer.Ordinal))
                issues.Add($"Locked student {id} is outside the current roster.");
            if (!engine.Generate)
                foreach (string id in engine.Previous.Keys.Where(id => !engine.Students.ContainsKey(id) && !engine.Locks.Contains(id)))
                    issues.Add($"Assigned student {id} is outside the current roster.");

            foreach (string id in order.OrderBy(id => !engine.Locks.Contains(id)))
            {
                bool locked = engine.Locks.Contains(id);
                if (engine.Generate && !locked) continue;
                bool assigned = engine.Previous.TryGetValue(id, out string? previousSeat);
                if (!assigned && !locked) continue;
                string reason = Assess(id, previousSeat ?? "", true).Reason;
                if (reason.Length == 0)
                {
                    Assign(id, previousSeat!);
                    continue;
                }
                failures[id] = reason;
                issues.Add($"{engine.Students[id].Student.Name} ({id}): {reason}.");
            }

            if (engine.Generate && issues.Count == 0)
                foreach (string id in order.Where(id => !engine.Locks.Contains(id))) Generate(id);
            if (!engine.Generate)
                foreach (string id in engine.Students.Keys.Where(id => !assignments.ContainsKey(id) && !failures.ContainsKey(id)))
                    CheckUnassigned(id);

            var unseated = engine.Students.Where(pair => !assignments.ContainsKey(pair.Key)).Select(pair =>
                (pair.Value, failures.TryGetValue(pair.Key, out string? reason) ? reason : "Awaiting assignment")).ToList();
            return new ExamSeatingPlan(engine.Layout.Seats, engine.Students, engine.Layout.Capacity)
            {
                Assignments = assignments, Unseated = unseated, Issues = issues, SpareLeft = remainingSpare
            };
        }

        private (string Reason, int Score) Assess(string id, string seatId, bool manual)
        {
            if (!engine.Layout.Seats.TryGetValue(seatId, out var seat))
                return ("seat is blocked, removed, or in an unavailable classroom", 0);
            var student = engine.Students[id];
            var rules = engine.Rules;
            string room = seat.Room;
            engine.Requirements.TryGetValue(id, out var requirement);
            if ((student.Room.Length > 0 && student.Room != room) ||
                (requirement != null && requirement.Room.Length > 0 && requirement.Room != room))
                return ("requires a designated classroom", 0);
            if (engine.ExclusiveRooms.TryGetValue(room, out var reservedFor) && (reservedFor.Count != 1 || !reservedFor.Contains(id)))
                return ("classroom reserved for a separate-room accommodation", 0);
            if (requirement?.Accessible == true && !seat.Accessible) return ("requires an accessible seat", 0);
            if (requirement?.Front == true && seat.Row != 1) return ("requires a front-row seat", 0);
            if (seat.Reserved && !manual) return ("seat is reserved for manual assignment", 0);
            if (occupied.ContainsKey(seatId)) return ("seat is already occupied", 0);
            if (Count(roomCounts, room) >= engine.Layout.Capacities[room]) return ("classroom exam capacity", 0);
            if (Count(benchCounts, seat.Bench) >= rules.BenchLimit) return ("maximum students per bench", 0);
            if (rules.SpareMode == "required" && remainingSpare - Free(room) + Free(room, 1, seat.Reserved ? 0 : 1) < rules.Spare)
                return ("required spare seat reserve", 0);
            if (engine.Pairs.TryGetValue(id, out var pairs) &&
                pairs.Any(other => assignments.TryGetValue(other, out var assigned) && engine.Layout.Seats[assigned].Room == room))
                return ("student pair requires separate classrooms", 0);

            int score = 0;
            for (int rowOffset = -1; rowOffset <= 1; rowOffset++)
            {
                int extent = rowOffset == 0 ? Math.Max(1, rules.EmptyBenches) : 1;
                for (int colOffset = -extent; colOffset <= extent; colOffset++)
                {
                    if (!engine.Layout.Coordinates.TryGetValue((room, seat.Row + rowOffset, seat.Position + colOffset), out var neighbors)) continue;
                    string zone = rowOffset == 0 ? (colOffset == 0 ? "bench" : "side") : (colOffset == 0 ? "front" : "diagonal");
                    foreach (string neighbor in neighbors)
                    {
                        if (!occupied.TryGetValue(neighbor, out string? otherId)) continue;
                        if (zone == "bench" && Math.Abs(seat.Number - engine.Layout.Seats[neighbor].Number) <= rules.SeatGap)
                            return ("required empty seats between students", 0);
                        if (zone == "side" && Math.Abs(colOffset) <= rules.EmptyBenches)
                            return ("required empty benches between occupied benches", 0);
                        var other = engine.Students[otherId];
                        foreach (var (key, rule) in engine.Enabled)
                        {
                            string value = student.RuleValue(key);
                            if (value.Length == 0 || !rule.Zones.Contains(zone) || Fold(value) != Fold(other.RuleValue(key))) continue;
                            if (key == "section" && student.Student.Course != other.Student.Course) continue;
                            if (rule.Mode == "required") return ($"same {(key == "course" ? "class" : key)} separation ({zone})", 0);
                            score += 5;
                        }
                    }
                }
            }
            return ("", score);
        }

        private void Assign(string id, string seatId)
        {
            var seat = engine.Layout.Seats[seatId];
            var student = engine.Students[id];
            string room = seat.Room;
            remainingSpare -= Free(room);
            occupied[seatId] = id;
            assignments[id] = seatId;
            Increment(roomCounts, room);
            if (!seat.Reserved) Increment(regularCounts, room);
            remainingSpare += Free(room);
            Increment(benchCounts, seat.Bench);
            Increment(groupRooms, (student.Student.Course, student.Student.Section, room));
            string paper = Fold(student.Paper);
            Increment(paperRooms, (paper, room));
            Increment(paperRows, (paper, room, seat.Row));
            if (engine.Layout.Locations[room].Length > 0) usedLocations.Add(engine.Layout.Locations[room]);
        }

        private int Free(string room, int added = 0, int regularAdded = 0) =>
            Math.Min(Count(engine.Layout.Physical, room) - Count(regularCounts, room) - regularAdded,
                engine.Layout.Capacities[room] - Count(roomCounts, room) - added);

        private void Generate(string id)
        {
            var student = engine.Students[id];
            var rules = engine.Rules;
            string paper = Fold(student.Paper);
            string? best = null;
            double bestScore = double.PositiveInfinity;
            var reasons = new Dictionary<string, int>(StringComparer.Ordinal);
            engine.Previous.TryGetValue(id, out string? previousSeat);
            foreach (var (seatId, seat) in engine.Layout.Seats.Select(pair => (pair.Key, pair.Value)))
            {
                var (reason, penalty) = Assess(id, seatId, false);
                if (reason.Length > 0)
                {
                    Increment(reasons, reason);
                    continue;
                }
                string room = seat.Room;
                double score = penalty;
                if (rules.Preserve && previousSeat == seatId) score -= 12;
                if (rules.KeepClass && Count(groupRooms, (student.Student.Course, student.Student.Section, room)) > 0) score -= 3;
                if (rules.SpreadPapers) score += Math.Min(Count(paperRooms, (paper, room)), 5) + Math.Min(Count(paperRows, (paper, room, seat.Row)), 5);
                if (rules.Nearby && usedLocations.Count > 0 && !usedLocations.Contains(engine.Layout.Locations[room])) score += 4;
                if (rules.RoomUse == "compact" && Count(roomCounts, room) == 0) score += 4;
                if (rules.RoomUse == "balance") score += 5.0 * Count(roomCounts, room) / engine.Layout.Capacities[room];
                if (random != null) score += random.NextDouble();
                if (score >= bestScore) continue;
                bestScore = score;
                best = seatId;
            }
            if (best == null) failures[id] = CommonReasons(reasons);
            else Assign(id, best);
        }

        private void CheckUnassigned(string id)
        {
            var reasons = new Dictionary<string, int>(StringComparer.Ordinal);
            foreach (string seat in engine.Layout.Seats.Keys)
            {
                string reason = Assess(id, seat, false).Reason;
                if (reason.Length == 0) return;
                Increment(reasons, reason);
            }
            failures[id] = CommonReasons(reasons);
        }

        private static string CommonReasons(Dictionary<string, int> reasons) => reasons.Count == 0 ? "no usable seats" :
            string.Join(", ", reasons.OrderByDescending(pair => pair.Value).Take(3).Select(pair => pair.Key));
    }

    private static int Count<T>(Dictionary<T, int> counts, T key) where T : notnull => counts.TryGetValue(key, out int count) ? count : 0;

    private static void Increment<T>(Dictionary<T, int> counts, T key) where T : notnull => counts[key] = Count(counts, key) + 1;

    private static void AddToSet(Dictionary<string, HashSet<string>> map, string key, string value)
    {
        if (!map.TryGetValue(key, out var items)) map[key] = items = new HashSet<string>(StringComparer.Ordinal);
        items.Add(value);
    }

    private static string Fold(string value) => value.ToLowerInvariant().Replace("ß", "ss").Replace("ς", "σ").Replace("İ", "i\u0307");

    private sealed class NaturalComparer : IComparer<string>
    {
        internal static NaturalComparer Instance { get; } = new();
        private static readonly Regex Parts = new(@"(\d+)", RegexOptions.CultureInvariant);

        public int Compare(string? left, string? right)
        {
            string[] a = Parts.Split(left ?? "");
            string[] b = Parts.Split(right ?? "");
            for (int index = 0; index < Math.Min(a.Length, b.Length); index++)
            {
                int compare = index % 2 == 0
                    ? StringComparer.Ordinal.Compare(Fold(a[index]), Fold(b[index]))
                    : CompareDigits(a[index], b[index]);
                if (compare != 0) return compare;
            }
            return a.Length.CompareTo(b.Length);
        }

        private static int CompareDigits(string left, string right)
        {
            string a = AsciiDigits(left);
            string b = AsciiDigits(right);
            return a.Length != b.Length ? a.Length.CompareTo(b.Length) : StringComparer.Ordinal.Compare(a, b);
        }

        private static string AsciiDigits(string value) =>
            new string(value.Select(character => (char)('0' + CharUnicodeInfo.GetDecimalDigitValue(character))).ToArray()).TrimStart('0');
    }
}
