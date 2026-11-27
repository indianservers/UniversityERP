"""Seating rules shared by generation, live checks, manual moves and publication."""
from collections import Counter, defaultdict
from random import Random
import re


def plan(rooms, rules, session, students, generate):
    seats = {}
    coordinates = defaultdict(list)
    capacities = {}
    locations = {}
    for room in rooms:
        if room.get("unavailable"):
            continue
        room_id = room["id"]
        capacities[room_id] = room["capacity"]
        locations[room_id] = room.get("location", "").strip().casefold()
        for bench in room["benches"]:
            for number in range(1, bench["count"] + 1):
                if number in bench["blocked"]:
                    continue
                seat_id = f'{room_id}/{bench["id"]}/{number}'
                seats[seat_id] = {
                    "room": room_id, "classroom": room["name"], "row": bench["row"],
                    "position": bench["position"], "number": number,
                    "accessible": number in bench["accessible"], "reserved": number in bench["reserved"],
                }
                coordinates[room_id, bench["row"], bench["position"]].append(seat_id)

    previous = session.get("assignments", {})
    locks = set(session.get("locks", []))
    requirements = session.get("requirements", {})
    exclusive_rooms = defaultdict(set)
    for student_id, needs in requirements.items():
        if needs.get("exclusive") and needs.get("room"):
            exclusive_rooms[needs["room"]].add(student_id)
    pairs = defaultdict(set)
    for left, right in session.get("pairs", []):
        if left != right:
            pairs[left].add(right)
            pairs[right].add(left)
    gap = rules.get("empty_benches", 0)
    bench_limit = rules.get("bench_limit", 2)
    seat_gap = rules.get("seat_gap", 0)
    enabled = [
        (key, rule["mode"], set(rule["zones"]))
        for key in ("paper", "subject", "course", "section")
        if (rule := rules.get(key, {})).get("mode") in {"required", "preferred"}
    ]
    spare = rules.get("spare", 0)
    spare_mode = rules.get("spare_mode", "off")
    physical = Counter(seat["room"] for seat in seats.values() if not seat["reserved"])
    physical_capacity = sum(min(count, capacities[room]) for room, count in physical.items())

    def run(order, fixed_only, random):
        assignments = {}
        occupied = {}
        room_counts = Counter()
        bench_counts = Counter()
        group_rooms = defaultdict(Counter)
        paper_rooms = defaultdict(Counter)
        paper_rows = defaultdict(Counter)
        used_locations = set()
        regular_counts = Counter()
        failures = {}
        remaining_spare = physical_capacity

        def assess(student_id, seat_id, manual):
            if seat_id not in seats:
                return "seat is blocked, removed, or in an unavailable classroom", 0
            student = students[student_id]
            seat = seats[seat_id]
            room, row, position = seat["room"], seat["row"], seat["position"]
            bench = (room, row, position)
            needs = requirements.get(student_id, {})
            if any(required and required != room for required in (needs.get("room"), student["room"])):
                return "requires a designated classroom", 0
            if room in exclusive_rooms and exclusive_rooms[room] != {student_id}:
                return "classroom reserved for a separate-room accommodation", 0
            if needs.get("accessible") and not seat["accessible"]:
                return "requires an accessible seat", 0
            if needs.get("front") and row != 1:
                return "requires a front-row seat", 0
            if seat["reserved"] and not manual:
                return "seat is reserved for manual assignment", 0
            if seat_id in occupied:
                return "seat is already occupied", 0
            if room_counts[room] >= capacities[room]:
                return "classroom exam capacity", 0
            if bench_counts[bench] >= bench_limit:
                return "maximum students per bench", 0
            if spare_mode == "required":
                current_free = min(physical[room] - regular_counts[room], capacities[room] - room_counts[room])
                next_free = min(physical[room] - regular_counts[room] - (not seat["reserved"]),
                                capacities[room] - room_counts[room] - 1)
                if remaining_spare - current_free + next_free < spare:
                    return "required spare seat reserve", 0

            score = 0
            for nearby in pairs[student_id] & assignments.keys():
                if seats[assignments[nearby]]["room"] == room:
                    return "student pair requires separate classrooms", 0
            for row_offset in (-1, 0, 1):
                extent = max(1, gap) if row_offset == 0 else 1
                for column_offset in range(-extent, extent + 1):
                    zone = (
                        "bench" if row_offset == column_offset == 0 else
                        "side" if row_offset == 0 else
                        "front" if column_offset == 0 else "diagonal"
                    )
                    for neighbor in coordinates.get((room, row + row_offset, position + column_offset), ()):
                        if neighbor not in occupied:
                            continue
                        if zone == "bench" and abs(seat["number"] - seats[neighbor]["number"]) <= seat_gap:
                            return "required empty seats between students", 0
                        if zone == "side" and abs(column_offset) <= gap:
                            return "required empty benches between occupied benches", 0
                        other = students[occupied[neighbor]]
                        for key, mode, zones in enabled:
                            if zone not in zones or not student[key]:
                                continue
                            same = student[key].casefold() == other[key].casefold()
                            if key == "section":
                                same = same and student["course"] == other["course"]
                            if same and mode == "required":
                                return f"same {key.replace('course', 'class')} separation ({zone})", 0
                            if same:
                                score += 5
            return "", score

        def assign(student_id, seat_id):
            nonlocal remaining_spare
            seat = seats[seat_id]
            room = seat["room"]
            remaining_spare -= min(physical[room] - regular_counts[room], capacities[room] - room_counts[room])
            occupied[seat_id] = student_id
            assignments[student_id] = seat_id
            room_counts[room] += 1
            regular_counts[room] += not seat["reserved"]
            remaining_spare += min(physical[room] - regular_counts[room], capacities[room] - room_counts[room])
            bench_counts[room, seat["row"], seat["position"]] += 1
            student = students[student_id]
            group_rooms[student["course"], student["section"]][room] += 1
            paper = student["paper"].casefold()
            paper_rooms[paper][room] += 1
            paper_rows[paper][room, seat["row"]] += 1
            if locations[room]:
                used_locations.add(locations[room])

        issues = []
        for student_id in sorted(locks - students.keys()):
            issues.append(f"Locked student {student_id} is outside the current roster.")
        for student_id in set(previous) - students.keys() - locks:
            if not generate:
                issues.append(f"Assigned student {student_id} is outside the current roster.")
        pending = []
        for student_id in sorted(students, key=lambda item: (item not in locks, order.get(item, 0))):
            if fixed_only and student_id not in locks:
                pending.append(student_id)
                continue
            if student_id not in previous and student_id not in locks:
                continue
            seat_id = previous.get(student_id)
            reason, _ = assess(student_id, seat_id, True)
            if reason:
                failures[student_id] = reason
                issues.append(f'{students[student_id]["name"]} ({student_id}): {reason}.')
            else:
                assign(student_id, seat_id)

        if generate and not issues:
            for student_id in pending:
                student = students[student_id]
                group = (student["course"], student["section"])
                paper = student["paper"].casefold()
                best = None
                reasons = Counter()
                for seat_id, seat in seats.items():
                    reason, score = assess(student_id, seat_id, False)
                    if reason:
                        reasons[reason] += 1
                        continue
                    room = seat["room"]
                    if previous.get(student_id) == seat_id and rules.get("preserve", True):
                        score -= 12
                    if rules.get("keep_class") and group_rooms[group][room]:
                        score -= 3
                    if rules.get("spread_papers"):
                        score += min(paper_rooms[paper][room], 5) + min(paper_rows[paper][room, seat["row"]], 5)
                    if rules.get("nearby") and used_locations and locations[room] not in used_locations:
                        score += 4
                    if rules.get("room_use") == "compact" and not room_counts[room]:
                        score += 4
                    if rules.get("room_use") == "balance":
                        score += 5 * room_counts[room] / capacities[room]
                    score += random.random() if random else 0
                    if best is None or score < best[0]:
                        best = (score, seat_id)
                if best:
                    assign(student_id, best[1])
                else:
                    failures[student_id] = ", ".join(reason for reason, _ in reasons.most_common(3)) or "no usable seats"

        if not generate:
            for student_id in students.keys() - assignments.keys() - failures.keys():
                reasons = Counter()
                for seat_id in seats:
                    reason, _ = assess(student_id, seat_id, False)
                    if not reason:
                        break
                    reasons[reason] += 1
                else:
                    failures[student_id] = ", ".join(reason for reason, _ in reasons.most_common(3)) or "no usable seats"

        public_unseated = [
            {**student, "reason": failures.get(student_id, "Awaiting assignment")}
            for student_id, student in students.items() if student_id not in assignments
        ]
        return {"assignments": assignments, "unseated": public_unseated, "issues": issues,
                "spare_left": remaining_spare}

    def natural(value):
        return [(0, int(part)) if part.isdigit() else (1, part.casefold())
                for part in re.split(r"(\d+)", str(value))]

    paper_counts = Counter(student["paper"].casefold() for student in students.values())
    order = sorted(students, key=lambda item: (
        not bool(requirements.get(item) or students[item]["room"] or pairs[item]),
        -paper_counts[students[item]["paper"].casefold()],
        natural(students[item]["number"] or item),
    ))
    seats = dict(sorted(seats.items(), key=lambda item: (
        item[1]["classroom"].casefold(), item[1]["row"], item[1]["position"], item[1]["number"],
    )))
    result = run({item: index for index, item in enumerate(order)}, generate, None)
    if generate and result["unseated"] and not result["issues"] and len(order) * len(seats) <= 500_000:
        random = Random(0)
        for _ in range(3):
            random.shuffle(order)
            trial = run({item: index for index, item in enumerate(order)}, True, random)
            if len(trial["unseated"]) < len(result["unseated"]):
                result = trial
            if not result["unseated"]:
                break
    spare_left = result["spare_left"]
    if spare_mode == "required" and spare_left < spare:
        result["issues"].append("The selected classrooms cannot meet the required spare seat reserve.")
    return {
        **result, "seats": seats, "students": students, "capacity": physical_capacity,
        "warnings": ["The preferred spare seat reserve is below target."]
        if spare_mode == "preferred" and spare_left < spare else [],
    }
