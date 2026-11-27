# Transport Route Timing And Stop Order

This note documents the transport module upgrade that added ordered stops and route timing support.

Use this as the first reference when someone asks:

- how transport stop order works
- where pickup and drop timings are stored
- whether install and repair flows already include the transport migration
- which frontend and backend files own this feature

## Scope

The transport module now supports:

- ordered stops per route
- pickup time per stop
- drop time per stop
- route timing summary based on first pickup and last drop
- safe repair of older transport tables that were missing the new columns
- automatic resequencing when a stop is inserted, edited, moved, or deleted

This work was implemented in the existing transport module, not as a separate transport v2 module.

## Main Files

Backend:

- `backend/TransportRouter.py`

Frontend:

- `frontend/TransportManagement.html`
- `frontend/TransportManagement.css`
- `frontend/TransportManagement.js`

Install / repair integration:

- `backend/main.py`
- `backend/SetupRouter.py`

## Database Changes

The table affected is:

- `transport_stoppings`

New / repaired columns:

- `StopOrder INT DEFAULT NULL`
- `PickupTime VARCHAR(10) DEFAULT NULL`
- `DropTime VARCHAR(10) DEFAULT NULL`

Existing transport tables still in use:

- `transport_routeno`
- `transport_stoppings`
- `transport_transport`
- `transport_vehicledetails`

## Repair Behavior

The transport schema bootstrap lives inside:

- `TransportRouter.ensure_transport_tables(conn)`

That function now does all of the following:

1. Creates transport tables if they are missing.
2. Adds the new stop timing / ordering columns if they do not exist.
3. Repairs legacy stop rows by assigning valid sequential `StopOrder` values per route.
4. Commits the repaired state so future reads use ordered data consistently.

Important:

- This is additive repair logic.
- It does not wipe transport data.
- It is safe for older school databases that already have transport rows but no timing fields.

## Install And Reinstall Coverage

Yes, this transport migration is already covered by the existing backend install and repair flow.

Where it runs:

- `backend/main.py`
  Startup bootstrap calls `TransportRouter.ensure_transport_tables(tenant_conn)`.

- `backend/SetupRouter.py`
  Repair flow includes `("transport", TransportRouter.ensure_transport_tables)`.

- `backend/SetupRouter.py`
  Reinstall / setup bootstrap also calls `TransportRouter.ensure_transport_tables(conn)`.

Meaning:

- fresh school DB installation picks up the new transport columns
- setup repair picks up the new transport columns
- reinstall / schema bootstrap picks up the new transport columns

Frontend install pages were not changed because the backend migration hook was already the correct place for this work.

## Master DB Vs School DB

This transport work is for the school database schema, not the master tenant registry database.

Practical meaning:

- transport tables live in the school DB
- the transport migration runs during school schema bootstrap / repair
- nothing new was added to the master DB tenant metadata schema for this feature

If someone asks whether this was added to "master DB installation", the precise answer is:

- the install pipeline covers it
- the actual schema change belongs to the school DB transport tables

## Backend API Surface

### Existing endpoints kept

- `GET /api/transport/meta`
- `GET /api/transport/routes`
- `POST /api/transport/routes`
- `DELETE /api/transport/routes/{route_name}`
- `GET /api/transport/stops`
- `POST /api/transport/stops`
- `DELETE /api/transport/stops/{stop_id}`
- `GET /api/transport/buses`
- `POST /api/transport/buses`
- `DELETE /api/transport/buses/{vin}`
- `GET /api/transport/assignments`
- `POST /api/transport/assignments`
- `DELETE /api/transport/assignments/{stud_id}`

### New / extended stop behavior

`POST /api/transport/stops`

Now accepts:

- `route_no`
- `stop`
- `stop_order`
- `pickup_time`
- `drop_time`

If `stop_order` is omitted:

- the backend appends the stop to the end of the selected route

If `stop_order` is provided:

- the backend shifts later stops down and resequences the route

### New endpoint

`PUT /api/transport/stops/{stop_id}`

Used for:

- renaming a stop
- moving a stop to another route
- changing stop order
- changing pickup time
- changing drop time

Assignment safety behavior:

- if a stop name or route changes, matching student transport assignments are updated to the new stop / route values

### Route list summary

`GET /api/transport/routes`

Now also returns:

- `first_pickup_time`
- `last_drop_time`

These are derived from the route's stop timings.

## Frontend Behavior

The transport UI now supports:

- entering stop order manually
- entering pickup time
- entering drop time
- editing an existing stop
- resetting the stop editor
- showing timing chips in the route table
- showing ordered stop labels in the student pickup / drop selectors

Stop selectors now render with richer labels such as:

- `#1 | Main Gate | PU 07:30 | DR 16:15`

This helps admins choose the correct stop even when routes have many similar stop names.

## Ordering Rules

The backend is the source of truth for stop sequencing.

Rules:

1. Stop order is route-local, not global.
2. Orders are expected to be positive integers.
3. Missing, duplicate, or invalid orders are repaired into a clean sequence.
4. Deleting a stop resequences the remaining route stops.
5. Editing a stop can move it within the route order safely.

## Time Format Rules

Accepted inputs are normalized to `HH:MM`.

Examples the backend accepts:

- `07:30`
- `07:30:00`
- `7:30 AM`
- `07:30 AM`

Stored / returned format:

- `HH:MM`

Blank input is allowed and stored as `NULL`.

## Validation Notes

The backend validates:

- route existence before stop creation / update
- stop uniqueness within a route
- stop membership for pickup / drop assignments
- time format before saving

The frontend validates:

- route selection
- stop name presence

Detailed sequencing and cross-row correctness are enforced server-side.

## Testing Performed

The following checks were run after implementation:

- `python -m py_compile backend\\TransportRouter.py`
- `npm run build` in `frontend`

Build result:

- frontend build passed
- existing Vite large-chunk warning for the fee reports bundle remained, but it was unrelated to this transport change

## Future Enhancements

Good next transport improvements from here:

- drag and drop stop reorder UI
- route duration calculation from stop timings
- transport fee mapping per route / stop
- driver / conductor master
- vehicle compliance dates
- bulk student assignment by route
- printable route sheets and transport rosters

## Quick Answer Bank

If someone asks "Did we update repair also?"

Answer:

- Yes. The transport repair is inside `ensure_transport_tables()` and is already called by setup repair and startup bootstrap.

If someone asks "Did we change the install pages?"

Answer:

- No frontend install page changes were needed. The backend install / repair hooks already call the transport schema bootstrap.

If someone asks "Is this in master DB?"

Answer:

- The install flow covers it, but the actual schema change is in the school DB transport tables, not the master tenant metadata DB.
