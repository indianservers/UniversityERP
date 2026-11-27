from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

import database
from AuthRouter import get_current_parent, require_roles

router = APIRouter(prefix="/api/transport", tags=["Transport"])


class RoutePayload(BaseModel):
    route: str


class StopPayload(BaseModel):
    route_no: str
    stop: str
    stop_order: int | None = None
    pickup_time: str = ""
    drop_time: str = ""


class BusPayload(BaseModel):
    vin: str
    plate_tag: str = ""
    model: str = ""
    model_year: str = ""
    make: str = ""
    color: str = ""
    type: str = ""
    current_driver: str = ""
    notes: str = ""
    route: str = ""
    capacity: int | None = None
    mobile: str = ""


class AssignmentPayload(BaseModel):
    stud_id: str
    in_route_no: str = ""
    in_stop: str = ""
    out_route_no: str = ""
    out_stop: str = ""


class LiveLocationPayload(BaseModel):
    vin: str
    route_no: str = ""
    trip_direction: str = "pickup"
    latitude: float
    longitude: float
    speed_kmph: float | None = None
    heading: float | None = None
    accuracy_meters: float | None = None
    battery_percent: int | None = None
    recorded_at: str = ""


def _server_error(message: str = "Transport operation failed") -> HTTPException:
    return HTTPException(status_code=500, detail=message)


def _normalize_time_value(value: str | None) -> str | None:
    raw = (value or "").strip()
    if not raw:
        return None

    for fmt in ("%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M%p"):
        try:
            return datetime.strptime(raw, fmt).strftime("%H:%M")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid time format '{raw}'. Use HH:MM.")


def _repair_stop_ordering(conn) -> None:
    cursor = conn.cursor(dictionary=True)
    update_cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT ID, RouteNo, Stop, StopOrder
            FROM transport_stoppings
            ORDER BY RouteNo, COALESCE(StopOrder, 999999), ID
            """
        )
        rows = cursor.fetchall()
        route_positions: dict[str, int] = {}
        used_orders: dict[str, set[int]] = {}

        for row in rows:
            route = (row.get("RouteNo") or "").strip()
            if not route:
                continue

            route_positions.setdefault(route, 1)
            used_orders.setdefault(route, set())

            current_order = row.get("StopOrder")
            candidate = int(current_order) if current_order is not None else None

            if candidate is None or candidate <= 0 or candidate in used_orders[route]:
                candidate = route_positions[route]
                while candidate in used_orders[route]:
                    candidate += 1
                update_cursor.execute(
                    "UPDATE transport_stoppings SET StopOrder=%s WHERE ID=%s",
                    (candidate, row["ID"]),
                )

            used_orders[route].add(candidate)
            route_positions[route] = max(route_positions[route], candidate + 1)
    finally:
        cursor.close()
        update_cursor.close()


def ensure_transport_tables(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transport_routeno (
                Route VARCHAR(45) NOT NULL,
                PRIMARY KEY (Route)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transport_stoppings (
                ID INT NOT NULL AUTO_INCREMENT,
                RouteNo VARCHAR(45) DEFAULT NULL,
                Stop VARCHAR(100) DEFAULT NULL,
                StopOrder INT DEFAULT NULL,
                PickupTime VARCHAR(10) DEFAULT NULL,
                DropTime VARCHAR(10) DEFAULT NULL,
                PRIMARY KEY (ID)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transport_transport (
                Stud_ID VARCHAR(45) NOT NULL,
                InRouteNo VARCHAR(45) DEFAULT NULL,
                InStop VARCHAR(100) DEFAULT NULL,
                OutRouteNo VARCHAR(45) DEFAULT NULL,
                OutStop VARCHAR(100) DEFAULT NULL,
                PRIMARY KEY (Stud_ID)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transport_vehicledetails (
                VIN VARCHAR(60) NOT NULL,
                Model VARCHAR(100) DEFAULT NULL,
                Model_Year VARCHAR(20) DEFAULT NULL,
                Make VARCHAR(100) DEFAULT NULL,
                Odometer VARCHAR(45) DEFAULT NULL,
                Color VARCHAR(45) DEFAULT NULL,
                Type VARCHAR(45) DEFAULT NULL,
                Plate_tag VARCHAR(45) DEFAULT NULL,
                Renewal VARCHAR(45) DEFAULT NULL,
                Company VARCHAR(100) DEFAULT NULL,
                Account VARCHAR(100) DEFAULT NULL,
                Premium VARCHAR(45) DEFAULT NULL,
                Due VARCHAR(45) DEFAULT NULL,
                Engine VARCHAR(45) DEFAULT NULL,
                Transmission VARCHAR(45) DEFAULT NULL,
                TeirSize VARCHAR(45) DEFAULT NULL,
                Current_Driver VARCHAR(120) DEFAULT NULL,
                Notes TEXT NULL,
                PRIMARY KEY (VIN)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transport_live_locations (
                ID INT NOT NULL AUTO_INCREMENT,
                VIN VARCHAR(60) NOT NULL,
                RouteNo VARCHAR(45) DEFAULT NULL,
                TripDirection VARCHAR(20) DEFAULT NULL,
                Latitude DECIMAL(10, 7) NOT NULL,
                Longitude DECIMAL(10, 7) NOT NULL,
                SpeedKmph DECIMAL(8, 2) DEFAULT NULL,
                Heading DECIMAL(8, 2) DEFAULT NULL,
                AccuracyMeters DECIMAL(8, 2) DEFAULT NULL,
                BatteryPercent INT DEFAULT NULL,
                RecordedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (ID),
                KEY idx_transport_live_vin (VIN, RecordedAt),
                KEY idx_transport_live_route (RouteNo, RecordedAt)
            )
            """
        )
        database._ensure_columns(cursor, "transport_stoppings", {
            "StopOrder": "StopOrder INT DEFAULT NULL",
            "PickupTime": "PickupTime VARCHAR(10) DEFAULT NULL",
            "DropTime": "DropTime VARCHAR(10) DEFAULT NULL",
        })
        database._ensure_columns(cursor, "transport_vehicledetails", {
            "Route": "Route VARCHAR(45) DEFAULT NULL",
            "Capacity": "Capacity INT NULL",
            "Mobile": "Mobile VARCHAR(20) DEFAULT NULL",
        })
        database._ensure_columns(cursor, "transport_live_locations", {
            "TripDirection": "TripDirection VARCHAR(20) DEFAULT NULL",
            "BatteryPercent": "BatteryPercent INT DEFAULT NULL",
        })

        for sql in [
            "ALTER TABLE transport_stoppings MODIFY COLUMN ID INT NOT NULL AUTO_INCREMENT",
            "ALTER TABLE transport_stoppings MODIFY COLUMN Stop VARCHAR(100) DEFAULT NULL",
            "ALTER TABLE transport_transport MODIFY COLUMN InStop VARCHAR(100) DEFAULT NULL",
            "ALTER TABLE transport_transport MODIFY COLUMN OutStop VARCHAR(100) DEFAULT NULL",
        ]:
            try:
                cursor.execute(sql)
            except Exception:
                pass

        _repair_stop_ordering(conn)
        conn.commit()
    finally:
        cursor.close()


def _get_conn():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    if not database.is_production_safe_mode():
        ensure_transport_tables(conn)
    return conn


def _get_next_stop_order(cursor, route_no: str) -> int:
    cursor.execute("SELECT COALESCE(MAX(StopOrder), 0) AS max_order FROM transport_stoppings WHERE RouteNo=%s", (route_no,))
    return int((cursor.fetchone() or {}).get("max_order") or 0) + 1


def _ensure_parent_student_mapping(cursor, parent_username: str, stud_id: str) -> None:
    cursor.execute(
        "SELECT 1 FROM Parent_Student_Map WHERE parent_username=%s AND stud_id=%s LIMIT 1",
        (parent_username, stud_id),
    )
    if not cursor.fetchone():
        raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")


def _serialize_live_location(row):
    if not row:
        return None
    return {
        "vin": row.get("VIN") or "",
        "route_no": row.get("RouteNo") or "",
        "trip_direction": row.get("TripDirection") or "",
        "latitude": float(row.get("Latitude") or 0),
        "longitude": float(row.get("Longitude") or 0),
        "speed_kmph": float(row.get("SpeedKmph") or 0),
        "heading": float(row.get("Heading") or 0),
        "accuracy_meters": float(row.get("AccuracyMeters") or 0),
        "battery_percent": row.get("BatteryPercent"),
        "recorded_at": str(row.get("RecordedAt") or ""),
        "age_minutes": round(float(row.get("AgeMinutes") or 0), 1),
    }


def _minutes_until_time(raw_time: str) -> int | None:
    value = (raw_time or "").strip()
    if not value:
        return None
    try:
        hour, minute = [int(part) for part in value[:5].split(":", 1)]
    except Exception:
        return None
    now = datetime.now()
    target = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    minutes = round((target - now).total_seconds() / 60)
    return max(0, minutes)


def _find_stop_schedule(stops: list[dict], stop_name: str, time_key: str) -> str:
    for stop in stops or []:
        if str(stop.get("Stop") or "").strip().lower() == str(stop_name or "").strip().lower():
            return str(stop.get(time_key) or "")
    return ""


def _build_parent_eta(student: dict, routes: dict, latest_location: dict | None, tracking_status: str) -> dict:
    direction = (latest_location or {}).get("trip_direction") or ""
    direction = direction.lower()
    if direction == "drop":
        route_no = student.get("OutRouteNo") or ""
        stop_name = student.get("OutStop") or ""
        time_key = "DropTime"
        label = "Drop ETA"
    else:
        route_no = student.get("InRouteNo") or ""
        stop_name = student.get("InStop") or ""
        time_key = "PickupTime"
        label = "Pickup ETA"
    scheduled_time = _find_stop_schedule(routes.get(route_no, []), stop_name, time_key)
    minutes = _minutes_until_time(scheduled_time)
    if minutes is None:
        return {
            "available": False,
            "label": label,
            "minutes": None,
            "text": "ETA unavailable",
            "scheduled_time": "",
            "refreshed_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "source": "schedule",
        }
    status_note = "Live route update" if str(tracking_status).lower() == "live" else "Scheduled stop time"
    text = "Arriving now" if minutes == 0 else f"Due in {minutes} min"
    return {
        "available": True,
        "label": label,
        "minutes": minutes,
        "text": text,
        "scheduled_time": scheduled_time,
        "stop": stop_name,
        "route_no": route_no,
        "refreshed_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "source": status_note,
    }


def _shift_stop_orders(cursor, route_no: str, start_order: int, exclude_id: int | None = None) -> None:
    sql = """
        UPDATE transport_stoppings
        SET StopOrder = COALESCE(StopOrder, 0) + 1
        WHERE RouteNo=%s AND COALESCE(StopOrder, 0) >= %s
    """
    params: list[object] = [route_no, start_order]
    if exclude_id is not None:
        sql += " AND ID<>%s"
        params.append(exclude_id)
    cursor.execute(sql, tuple(params))


def _resequence_route_stops(cursor, route_no: str, exclude_id: int | None = None) -> None:
    exclude_sql = " AND ID<>%s" if exclude_id is not None else ""
    params = (route_no, exclude_id) if exclude_id is not None else (route_no,)
    cursor.execute("SELECT ID FROM transport_stoppings WHERE RouteNo=%s" + exclude_sql + " ORDER BY COALESCE(StopOrder, 999999), ID", params)
    for index, row in enumerate(cursor.fetchall(), start=1):
        cursor.execute("UPDATE transport_stoppings SET StopOrder=%s WHERE ID=%s", (index, row["ID"]))


@router.get("/meta")
def get_transport_meta(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total_routes FROM transport_routeno")
        total_routes = cursor.fetchone()["total_routes"]
        cursor.execute("SELECT COUNT(*) AS total_stops FROM transport_stoppings")
        total_stops = cursor.fetchone()["total_stops"]
        cursor.execute("SELECT COUNT(*) AS total_buses FROM transport_vehicledetails")
        total_buses = cursor.fetchone()["total_buses"]
        cursor.execute("SELECT COUNT(*) AS total_assigned FROM transport_transport")
        total_assigned = cursor.fetchone()["total_assigned"]
        cursor.execute(
            """
            SELECT Route
            FROM transport_routeno
            ORDER BY Route
            """
        )
        routes = [row["Route"] for row in cursor.fetchall() if row.get("Route")]
        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber
            FROM studfulldetails
            ORDER BY Course, Section, Stud_Name
            """
        )
        students = cursor.fetchall()
        return {
            "status": "success",
            "data": {
                "counts": {
                    "routes": int(total_routes or 0),
                    "stops": int(total_stops or 0),
                    "buses": int(total_buses or 0),
                    "assignments": int(total_assigned or 0),
                },
                "routes": routes,
                "students": students,
            },
        }
    finally:
        conn.close()


@router.get("/parent/students/{stud_id}/summary")
def get_parent_student_transport_summary(stud_id: str, user: dict = Depends(get_current_parent)):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_student_mapping(cursor, user["username"], stud_id)
        cursor.execute(
            """
            SELECT
                s.Stud_ID,
                s.Stud_Name,
                s.Course,
                s.Section,
                t.InRouteNo,
                t.InStop,
                t.OutRouteNo,
                t.OutStop
            FROM studfulldetails s
            LEFT JOIN transport_transport t ON t.Stud_ID = s.Stud_ID
            WHERE s.Stud_ID = %s
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        route_values = [
            route for route in [
                (student.get("InRouteNo") or "").strip(),
                (student.get("OutRouteNo") or "").strip(),
            ] if route
        ]
        unique_routes = list(dict.fromkeys(route_values))
        is_assigned = bool(unique_routes)

        routes = {}
        for route_no in unique_routes:
            cursor.execute(
                """
                SELECT ID, RouteNo, Stop, COALESCE(StopOrder, 0) AS StopOrder,
                       COALESCE(PickupTime, '') AS PickupTime,
                       COALESCE(DropTime, '') AS DropTime
                FROM transport_stoppings
                WHERE RouteNo=%s
                ORDER BY COALESCE(StopOrder, 999999), ID
                """,
                (route_no,),
            )
            routes[route_no] = cursor.fetchall() or []

        cursor.execute(
            """
            SELECT VIN, Plate_tag, Model, Make, Type, Current_Driver, Route, Capacity, Mobile
            FROM transport_vehicledetails
            WHERE Route IN (%s, %s) OR VIN IN (%s, %s)
            ORDER BY Route, Plate_tag, VIN
            """
            if unique_routes else
            """
            SELECT VIN, Plate_tag, Model, Make, Type, Current_Driver, Route, Capacity, Mobile
            FROM transport_vehicledetails
            WHERE 1=0
            """,
            tuple((unique_routes + ["", ""])[:2] + ["", ""]) if unique_routes else (),
        )
        buses = cursor.fetchall() or []

        latest_location = None
        if buses:
            bus_vins = [row.get("VIN") or "" for row in buses[:2]]
            cursor.execute(
                """
                SELECT *, TIMESTAMPDIFF(MINUTE, RecordedAt, NOW()) AS AgeMinutes
                FROM transport_live_locations
                WHERE VIN IN (%s, %s)
                ORDER BY RecordedAt DESC, ID DESC
                LIMIT 1
                """,
                tuple((bus_vins + ["", ""])[:2]),
            )
            latest_location = _serialize_live_location(cursor.fetchone())
        elif unique_routes:
            cursor.execute(
                """
                SELECT *, TIMESTAMPDIFF(MINUTE, RecordedAt, NOW()) AS AgeMinutes
                FROM transport_live_locations
                WHERE RouteNo IN (%s, %s)
                ORDER BY RecordedAt DESC, ID DESC
                LIMIT 1
                """,
                tuple((unique_routes + ["", ""])[:2]),
            )
            latest_location = _serialize_live_location(cursor.fetchone())

        age_minutes = latest_location.get("age_minutes") if latest_location else None
        if not is_assigned:
            tracking_status = "Not assigned"
        elif latest_location and age_minutes is not None and age_minutes <= 2:
            tracking_status = "Live"
        elif latest_location and age_minutes is not None and age_minutes <= 15:
            tracking_status = "Recently updated"
        elif latest_location:
            tracking_status = "Offline"
        else:
            tracking_status = "Waiting for driver app"
        eta = _build_parent_eta(student, routes, latest_location, tracking_status) if is_assigned else {
            "available": False,
            "text": "Not assigned",
            "refreshed_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }

        return {
            "status": "success",
            "transport": {
                "assigned": is_assigned,
                "student": {
                    "stud_id": student.get("Stud_ID"),
                    "name": student.get("Stud_Name"),
                    "course": student.get("Course"),
                    "section": student.get("Section"),
                },
                "pickup": {
                    "route_no": student.get("InRouteNo") or "",
                    "stop": student.get("InStop") or "",
                    "stops": routes.get(student.get("InRouteNo") or "", []),
                },
                "drop": {
                    "route_no": student.get("OutRouteNo") or "",
                    "stop": student.get("OutStop") or "",
                    "stops": routes.get(student.get("OutRouteNo") or "", []),
                },
                "buses": buses,
                "latest_location": latest_location,
                "tracking_status": tracking_status,
                "eta": eta,
                "privacy_note": "Parents can view transport details only for students mapped to their own parent account.",
            },
        }
    finally:
        conn.close()


@router.post("/live-location")
def record_live_location(payload: LiveLocationPayload, user: dict = Depends(require_roles("transport", "driver", "transport_driver"))):
    vin = payload.vin.strip()
    route_no = payload.route_no.strip()
    direction = payload.trip_direction.strip().lower() or "pickup"
    if not vin:
        raise HTTPException(status_code=400, detail="Bus ID / VIN is required")
    if direction not in {"pickup", "drop", "return", "other"}:
        raise HTTPException(status_code=400, detail="Trip direction must be pickup, drop, return, or other")

    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Route FROM transport_vehicledetails WHERE VIN=%s LIMIT 1", (vin,))
        bus = cursor.fetchone()
        if not bus:
            raise HTTPException(status_code=404, detail="Bus not found")
        if not route_no:
            route_no = bus.get("Route") or ""
        if route_no:
            cursor.execute("SELECT 1 FROM transport_routeno WHERE Route=%s LIMIT 1", (route_no,))
            if not cursor.fetchone():
                raise HTTPException(status_code=400, detail="Route does not exist")

        recorded_expr = "NOW()"
        params: list[object] = [
            vin,
            route_no or None,
            direction,
            payload.latitude,
            payload.longitude,
            payload.speed_kmph,
            payload.heading,
            payload.accuracy_meters,
            payload.battery_percent,
        ]
        if payload.recorded_at.strip():
            recorded_expr = "%s"
            params.append(payload.recorded_at.strip())

        cursor.execute(
            f"""
            INSERT INTO transport_live_locations
                (VIN, RouteNo, TripDirection, Latitude, Longitude, SpeedKmph, Heading,
                 AccuracyMeters, BatteryPercent, RecordedAt)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, {recorded_expr})
            """,
            tuple(params),
        )
        conn.commit()
        return {"status": "success", "message": "Live location recorded"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to record bus location right now") from exc
    finally:
        conn.close()


@router.get("/live/latest")
def get_latest_live_location(
    vin: str = Query(""),
    route: str = Query(""),
    user: dict = Depends(require_roles("transport", "driver", "transport_driver")),
):
    if not vin and not route:
        raise HTTPException(status_code=400, detail="VIN or route is required")
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        if vin:
            cursor.execute(
                """
                SELECT *, TIMESTAMPDIFF(MINUTE, RecordedAt, NOW()) AS AgeMinutes
                FROM transport_live_locations
                WHERE VIN=%s
                ORDER BY RecordedAt DESC, ID DESC
                LIMIT 1
                """,
                (vin,),
            )
        else:
            cursor.execute(
                """
                SELECT *, TIMESTAMPDIFF(MINUTE, RecordedAt, NOW()) AS AgeMinutes
                FROM transport_live_locations
                WHERE RouteNo=%s
                ORDER BY RecordedAt DESC, ID DESC
                LIMIT 1
                """,
                (route,),
            )
        return {"status": "success", "location": _serialize_live_location(cursor.fetchone())}
    finally:
        conn.close()


@router.get("/routes")
def list_routes(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                r.Route,
                COUNT(DISTINCT s.ID) AS stop_count,
                COUNT(DISTINCT t.Stud_ID) AS student_count,
                COUNT(DISTINCT v.VIN) AS bus_count,
                MIN(NULLIF(s.PickupTime, '')) AS first_pickup_time,
                MAX(NULLIF(s.DropTime, '')) AS last_drop_time
            FROM transport_routeno r
            LEFT JOIN transport_stoppings s ON s.RouteNo = r.Route
            LEFT JOIN transport_transport t ON t.InRouteNo = r.Route OR t.OutRouteNo = r.Route
            LEFT JOIN transport_vehicledetails v ON v.Route = r.Route
            GROUP BY r.Route
            ORDER BY r.Route
            """
        )
        return {"status": "success", "routes": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/routes")
def create_route(payload: RoutePayload, user: dict = Depends(require_roles("admin"))):
    route = payload.route.strip()
    if not route:
        raise HTTPException(status_code=400, detail="Route name is required")
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO transport_routeno (Route) VALUES (%s)", (route,))
        conn.commit()
        return {"status": "success", "message": "Route added"}
    except Exception as exc:
        conn.rollback()
        if "Duplicate" in str(exc):
            raise HTTPException(status_code=400, detail="Route already exists") from exc
        raise _server_error("Unable to create route right now") from exc
    finally:
        conn.close()


@router.delete("/routes/{route_name}")
def delete_route(route_name: str, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM transport_stoppings WHERE RouteNo=%s", (route_name,))
        stop_count = int(cursor.fetchone()[0] or 0)
        cursor.execute("SELECT COUNT(*) FROM transport_transport WHERE InRouteNo=%s OR OutRouteNo=%s", (route_name, route_name))
        assign_count = int(cursor.fetchone()[0] or 0)
        cursor.execute("SELECT COUNT(*) FROM transport_vehicledetails WHERE Route=%s", (route_name,))
        bus_count = int(cursor.fetchone()[0] or 0)
        if stop_count or assign_count or bus_count:
            raise HTTPException(status_code=400, detail="Route is in use by stops, buses, or student assignments")
        cursor.execute("DELETE FROM transport_routeno WHERE Route=%s", (route_name,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Route not found")
        conn.commit()
        return {"status": "success", "message": "Route deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/stops")
def list_stops(route: str = Query(""), user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT
                s.ID,
                s.RouteNo,
                s.Stop,
                COALESCE(s.StopOrder, 0) AS StopOrder,
                COALESCE(s.PickupTime, '') AS PickupTime,
                COALESCE(s.DropTime, '') AS DropTime,
                COUNT(DISTINCT t.Stud_ID) AS student_count
            FROM transport_stoppings s
            LEFT JOIN transport_transport t ON (t.InRouteNo = s.RouteNo AND t.InStop = s.Stop)
                OR (t.OutRouteNo = s.RouteNo AND t.OutStop = s.Stop)
        """
        params: list[str] = []
        if route:
            sql += " WHERE s.RouteNo = %s"
            params.append(route)
        sql += """
            GROUP BY s.ID, s.RouteNo, s.Stop, s.StopOrder, s.PickupTime, s.DropTime
            ORDER BY s.RouteNo, COALESCE(s.StopOrder, 999999), s.ID
        """
        cursor.execute(sql, tuple(params))
        return {"status": "success", "stops": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/stops")
def create_stop(payload: StopPayload, user: dict = Depends(require_roles("admin"))):
    route_no = payload.route_no.strip()
    stop = payload.stop.strip()
    stop_order = payload.stop_order if payload.stop_order and payload.stop_order > 0 else None
    pickup_time = _normalize_time_value(payload.pickup_time)
    drop_time = _normalize_time_value(payload.drop_time)
    if not route_no or not stop:
        raise HTTPException(status_code=400, detail="Route and stop are required")
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT 1 FROM transport_routeno WHERE Route=%s", (route_no,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Select a valid route first")
        cursor.execute("SELECT 1 FROM transport_stoppings WHERE RouteNo=%s AND Stop=%s LIMIT 1", (route_no, stop))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="Stop already exists for this route")

        if stop_order is None:
            stop_order = _get_next_stop_order(cursor, route_no)
        else:
            _shift_stop_orders(cursor, route_no, stop_order)

        cursor.execute(
            """
            INSERT INTO transport_stoppings (RouteNo, Stop, StopOrder, PickupTime, DropTime)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (route_no, stop, stop_order, pickup_time, drop_time),
        )
        _resequence_route_stops(cursor, route_no)
        conn.commit()
        return {"status": "success", "message": "Stop added"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/stops/{stop_id}")
def update_stop(stop_id: int, payload: StopPayload, user: dict = Depends(require_roles("admin"))):
    route_no = payload.route_no.strip()
    stop = payload.stop.strip()
    stop_order = payload.stop_order if payload.stop_order and payload.stop_order > 0 else None
    pickup_time = _normalize_time_value(payload.pickup_time)
    drop_time = _normalize_time_value(payload.drop_time)
    if not route_no or not stop:
        raise HTTPException(status_code=400, detail="Route and stop are required")

    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT ID, RouteNo, Stop FROM transport_stoppings WHERE ID=%s", (stop_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Stop not found")

        cursor.execute("SELECT 1 FROM transport_routeno WHERE Route=%s", (route_no,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Selected route does not exist")

        cursor.execute(
            """
            SELECT 1
            FROM transport_stoppings
            WHERE RouteNo=%s AND Stop=%s AND ID<>%s
            LIMIT 1
            """,
            (route_no, stop, stop_id),
        )
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="Another stop already exists with this route and name")

        if stop_order is None:
            cursor.execute("UPDATE transport_stoppings SET StopOrder=0 WHERE ID=%s", (stop_id,))
            _resequence_route_stops(cursor, existing["RouteNo"], exclude_id=stop_id)
            stop_order = _get_next_stop_order(cursor, route_no)
        else:
            cursor.execute("UPDATE transport_stoppings SET StopOrder=0 WHERE ID=%s", (stop_id,))
            _resequence_route_stops(cursor, existing["RouteNo"], exclude_id=stop_id)
            _shift_stop_orders(cursor, route_no, stop_order, stop_id)

        cursor.execute(
            """
            UPDATE transport_stoppings
            SET RouteNo=%s, Stop=%s, StopOrder=%s, PickupTime=%s, DropTime=%s
            WHERE ID=%s
            """,
            (route_no, stop, stop_order, pickup_time, drop_time, stop_id),
        )

        if existing["RouteNo"] != route_no or existing["Stop"] != stop:
            cursor.execute(
                """
                UPDATE transport_transport
                SET InRouteNo=%s, InStop=%s
                WHERE InRouteNo=%s AND InStop=%s
                """,
                (route_no, stop, existing["RouteNo"], existing["Stop"]),
            )
            cursor.execute(
                """
                UPDATE transport_transport
                SET OutRouteNo=%s, OutStop=%s
                WHERE OutRouteNo=%s AND OutStop=%s
                """,
                (route_no, stop, existing["RouteNo"], existing["Stop"]),
            )

        _resequence_route_stops(cursor, route_no)
        if existing["RouteNo"] != route_no:
            _resequence_route_stops(cursor, existing["RouteNo"])

        conn.commit()
        return {"status": "success", "message": "Stop updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/stops/{stop_id}")
def delete_stop(stop_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT ID, RouteNo, Stop FROM transport_stoppings WHERE ID=%s", (stop_id,))
        stop_row = cursor.fetchone()
        if not stop_row:
            raise HTTPException(status_code=404, detail="Stop not found")
        cursor.execute(
            """
            SELECT COUNT(*) AS total
            FROM transport_transport
            WHERE (InRouteNo=%s AND InStop=%s) OR (OutRouteNo=%s AND OutStop=%s)
            """,
            (stop_row["RouteNo"], stop_row["Stop"], stop_row["RouteNo"], stop_row["Stop"]),
        )
        if int(cursor.fetchone()["total"] or 0):
            raise HTTPException(status_code=400, detail="Stop is assigned to one or more students")
        cursor.execute("DELETE FROM transport_stoppings WHERE ID=%s", (stop_id,))
        _resequence_route_stops(cursor, stop_row["RouteNo"])
        conn.commit()
        return {"status": "success", "message": "Stop deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/buses")
def list_buses(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                VIN,
                Plate_tag,
                Model,
                Model_Year,
                Make,
                Color,
                Type,
                Current_Driver,
                Notes,
                Route,
                Capacity,
                Mobile
            FROM transport_vehicledetails
            ORDER BY Route, Plate_tag, VIN
            """
        )
        return {"status": "success", "buses": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/buses")
def upsert_bus(payload: BusPayload, user: dict = Depends(require_roles("admin"))):
    vin = payload.vin.strip()
    if not vin:
        raise HTTPException(status_code=400, detail="Bus ID / VIN is required")
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        if payload.route.strip():
            cursor.execute("SELECT 1 FROM transport_routeno WHERE Route=%s", (payload.route.strip(),))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=400, detail="Selected route does not exist")
        cursor.execute(
            """
            INSERT INTO transport_vehicledetails
                (VIN, Plate_tag, Model, Model_Year, Make, Color, Type, Current_Driver, Notes, Route, Capacity, Mobile)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                Plate_tag = VALUES(Plate_tag),
                Model = VALUES(Model),
                Model_Year = VALUES(Model_Year),
                Make = VALUES(Make),
                Color = VALUES(Color),
                Type = VALUES(Type),
                Current_Driver = VALUES(Current_Driver),
                Notes = VALUES(Notes),
                Route = VALUES(Route),
                Capacity = VALUES(Capacity),
                Mobile = VALUES(Mobile)
            """,
            (
                vin,
                payload.plate_tag.strip(),
                payload.model.strip(),
                payload.model_year.strip(),
                payload.make.strip(),
                payload.color.strip(),
                payload.type.strip(),
                payload.current_driver.strip(),
                payload.notes.strip(),
                payload.route.strip(),
                payload.capacity,
                payload.mobile.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Bus saved"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save bus details right now") from exc
    finally:
        conn.close()


@router.delete("/buses/{vin}")
def delete_bus(vin: str, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM transport_vehicledetails WHERE VIN=%s", (vin,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Bus not found")
        conn.commit()
        return {"status": "success", "message": "Bus deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/assignments")
def list_assignments(
    course: str = Query(""),
    section: str = Query(""),
    query: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT
                s.Stud_ID,
                s.Stud_Name,
                s.Course,
                s.Section,
                s.MobileNumber,
                t.InRouteNo,
                t.InStop,
                t.OutRouteNo,
                t.OutStop
            FROM studfulldetails s
            LEFT JOIN transport_transport t ON t.Stud_ID = s.Stud_ID
            WHERE 1=1
        """
        params: list[str] = []
        if course:
            sql += " AND s.Course = %s"
            params.append(course)
        if section:
            sql += " AND s.Section = %s"
            params.append(section)
        if query:
            sql += " AND (s.Stud_ID LIKE %s OR s.Stud_Name LIKE %s OR s.MobileNumber LIKE %s)"
            like = f"%{query}%"
            params.extend([like, like, like])
        sql += " ORDER BY s.Course, s.Section, s.Stud_Name"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "assignments": cursor.fetchall()}
    except Exception as exc:
        raise _server_error("Unable to load transport assignments right now") from exc
    finally:
        conn.close()


@router.post("/assignments")
def upsert_assignment(payload: AssignmentPayload, user: dict = Depends(require_roles("admin"))):
    stud_id = payload.stud_id.strip()
    if not stud_id:
        raise HTTPException(status_code=400, detail="Student ID is required")
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM studfulldetails WHERE Stud_ID=%s LIMIT 1", (stud_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Student not found")
        # Serialize capacity checks for both journey directions in stable route order.
        for route in sorted({payload.in_route_no.strip(), payload.out_route_no.strip()} - {""}):
            cursor.execute("SELECT Route FROM transport_routeno WHERE Route=%s FOR UPDATE", (route,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=400, detail="Selected route does not exist")
        for route_value, stop_value, label in (
            (payload.in_route_no.strip(), payload.in_stop.strip(), "Pickup"),
            (payload.out_route_no.strip(), payload.out_stop.strip(), "Drop"),
        ):
            if route_value:
                cursor.execute("SELECT 1 FROM transport_routeno WHERE Route=%s", (route_value,))
                if cursor.fetchone() is None:
                    raise HTTPException(status_code=400, detail=f"{label} route does not exist")
            if route_value and stop_value:
                cursor.execute(
                    "SELECT 1 FROM transport_stoppings WHERE RouteNo=%s AND Stop=%s LIMIT 1",
                    (route_value, stop_value),
                )
                if cursor.fetchone() is None:
                    raise HTTPException(status_code=400, detail=f"{label} stop does not belong to the selected route")
        for column, route, label in (("InRouteNo", payload.in_route_no.strip(), "Pickup"), ("OutRouteNo", payload.out_route_no.strip(), "Drop")):
            if not route:
                continue
            cursor.execute("SELECT COALESCE(SUM(CASE WHEN Capacity>0 THEN Capacity ELSE 0 END),0) FROM transport_vehicledetails WHERE Route=%s", (route,))
            capacity = int((cursor.fetchone() or [0])[0] or 0)
            if capacity:
                cursor.execute(f"SELECT COUNT(DISTINCT Stud_ID) FROM transport_transport WHERE {column}=%s AND Stud_ID<>%s", (route, stud_id))
                occupied = int((cursor.fetchone() or [0])[0] or 0)
                if occupied >= capacity:
                    raise HTTPException(status_code=409, detail=f"{label} route capacity reached ({capacity} seats). Choose another route or free a seat.")
        cursor.execute(
            """
            INSERT INTO transport_transport (Stud_ID, InRouteNo, InStop, OutRouteNo, OutStop)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                InRouteNo = VALUES(InRouteNo),
                InStop = VALUES(InStop),
                OutRouteNo = VALUES(OutRouteNo),
                OutStop = VALUES(OutStop)
            """,
            (
                stud_id,
                payload.in_route_no.strip() or None,
                payload.in_stop.strip() or None,
                payload.out_route_no.strip() or None,
                payload.out_stop.strip() or None,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Student transport saved"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save transport assignment right now") from exc
    finally:
        conn.close()


@router.delete("/assignments/{stud_id}")
def delete_assignment(stud_id: str, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM transport_transport WHERE Stud_ID=%s", (stud_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Transport assignment not found")
        conn.commit()
        return {"status": "success", "message": "Student transport removed"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to clear transport assignment right now") from exc
    finally:
        conn.close()
