# Library and Hostel upgrade review

Reviewed 6 November 2026 against the local QA application at inventory-qa.localhost:5173 and the current source checkout. This is a development gap assessment, not production certification. Existing QA records were read; no operational records were created, changed, or deleted. Existing inventory changes were left untouched.

## Current availability

Library: no operational lending module found. The compact browser menu search for Library returned “No page found”. frontend/common/menu.js explicitly reserves Library for future pages and disables its entry. The schema includes library_bookdetails, library_booksissued, publishers, racks and rows; AdminRouter exposes the latter three as masters. These are foundations, not an implemented circulation workflow. DocumentLibrary.html is a document attachment library and VisualAssetLibrary.html is an asset browser; neither manages physical book lending. Presence of legacy tables in the checked-in schema does not establish their contents or migration state in a deployed database.

Hostel: the browser loaded an authenticated QA workspace with Students, Allocation, Rooms, Attendance, Outpass, Mess, Health & Safety, Visitors, Incidents, Maintenance, Inventory, Announcements and Reports tabs. The dashboard showed one hosteller, one occupied room and three vacant beds. Rooms displayed 1/4 occupancy. Outpass exposes student/type/from/expected return/reason. Visitors exposes initial in/out times and status. Backend endpoints persist these registers in CampusOperationsRouter.py. Availability is broader than the operational safeguards.

## Hostel defects and operational gaps

1. **P0 — Bed conflict integrity.** saveProfile only warns about a conflicting occupant in the currently loaded student list and allows confirmation to proceed. The API checks student existence but does not reject an already occupied bed. Concurrent wardens or filtered lists can cause double allocation. Introduce room/bed masters and transaction-safe active occupancy uniqueness; reject conflicts on the server with HTTP 409.
2. **P0 — Reliable capacity.** DEFAULT_ROOM_CAPACITY is four. buildRoomMap derives rooms solely from active occupants, so completely empty rooms cannot appear. Filters replace state.students and can change dashboard/room counts. Introduce configured room capacity, bed inventory and blocked/maintenance beds; derive school totals from independent server aggregates. The three vacant beds observed are calculated, not verified physical capacity.
3. **P0 — Movement approval and safety.** The outpass status API accepts arbitrary strings without validating transitions or tying approved_by to the authenticated actor. The UI offers Approve and Returned for every row. Add requested → approved/rejected → departed → returned/cancelled transitions, permitted-role checks, approver timestamps, guardian acknowledgement where school policy requires it, gate departure confirmation and overdue escalation. Prevent overlapping leave and reversed date ranges.
4. **P1 — Attendance integrity and speed.** Saves insert a new row; the schema has a non-unique date/session/student index. Repeated submissions can create duplicates. Add one attendance record per student/date/session, safe correction history, bulk room/class roll call and reconciliation with approved leave. Unmarked students must remain distinct from absent students.
5. **P1 — Visitor checkout.** Visitor rows currently expose deletion only; the API provides create/delete but no checkout/update endpoint. Add a checkout action on the existing visit, authorized guardian verification, actual exit timestamp and an inside-now list. Preserve the visit history rather than requiring recreation.
6. **P1 — Roles and accountability.** Hostel routes require admin. Add scoped warden, gate/security, mess and maintenance permissions with restricted health-note access. Record authenticated actors and changes for allocations, approvals, corrections and closures. Existing profile upserts overwrite assignment details rather than preserving transfer history.
7. **P1 — Complete reports.** Operations fetches cap attendance/outpass at 300, mess at 120, inspections at 160, visitors/incidents/maintenance/inventory at 200 and announcements at 100. Reports aggregate these loaded subsets without a full historical query. Add date filters, pagination and server aggregates, with explicit report scope and matching exports.
8. **P1 — Admissions, transfers and checkout.** Add room transfer history, future reservation/waitlist, date-effective allocation, item return inspection, outstanding-charge review, deposit settlement and checkout clearance. A profile checkout date alone is insufficient for these workflows.
9. **P2 — Fees and mess.** fee_plan_status exists in the profile API but is not sent by the current form. No linked hostel billing workflow was found in these module files. Reuse existing fee/cashbook infrastructure for charges, receipts and deposits. Extend menus and special-diet counts into actual meal attendance, leave-based headcount, subscriptions, costs and wastage tracking.
10. **P2 — Care and issue resolution.** Health currently consists of profile notes and inspections. Add restricted care events and follow-up ownership where required. Incidents and inventory need update/closure/return workflows; maintenance needs assignees, due dates and resolution evidence. Announcement audience is text and the UI renders the returned list without publish/expiry enforcement; add targeted delivery and acknowledgement separately from authoring.

## Library implementation backlog

**P0 — Catalog and circulation foundation**

- Separate bibliographic titles/editions from physical copies. Give each copy a unique accession/barcode, condition, location and lifecycle status.
- Provide searchable catalog, copy availability, publisher/category/rack masters and validated CSV import with duplicate previews.
- Reuse student and staff identities. Add borrower eligibility, school/year scope and librarian permissions.
- Implement atomic issue, return and renewal. A copy may have only one active loan; issue/return retries must not duplicate transactions.
- Configure borrower-type limits, loan durations, holiday-aware due dates and renewal rules. Preserve the rule applied to each loan.
- Before migrating, inspect actual legacy records. Existing schema uses string dates, floating-point prices/fines, short title/author fields and latin1. Validate conversion to typed dates, decimal money and Unicode, and reconcile open loans before cutover.

**P1 — Daily operating workflows**

- Holds/waitlist, pickup expiry and renewal blocking when a reserved copy is needed.
- Due/overdue queues, reminders with delivery outcomes and printable issue/return acknowledgements.
- Lost/damaged/repaired/withdrawn copies, replacement charges, fine waiver approval and receipt linkage.
- Borrower history and school-leaving/transfer clearance.
- Barcode label printing and scan-first circulation; stock verification with expected/scanned/missing reconciliation.
- Complete circulation, overdue, fine and stock reports with date filters and exports.

**P2 — Expansion**

- Student/parent catalog and own-loan visibility, staff borrowing, acquisitions/vendor linkage, donations, textbook-set issue, inter-campus transfers and demand reports.
- Digital resource links can reuse the document library with appropriate access; keep their availability distinct from physical copies.

Reference for circulation expectations: [Koha circulation documentation](https://koha-community.org/manual/22.11/en/html/circulation.html) and [circulation/fine rules](https://koha-community.org/manual/23.05/en/html/administration.html). These establish useful workflow examples, not a requirement to reproduce Koha wholesale. Hostel priorities above derive from this application's source and practical operating scenarios, not a legal compliance assessment.

## Acceptance scenarios before rollout

- Two wardens allocate the same bed simultaneously: exactly one succeeds; the other sees a conflict. Filtering students does not change overall vacancy.
- A fully empty room is visible; an out-of-service bed cannot be assigned; changing configured capacity changes vacancy correctly.
- Repeated attendance submission yields one record per session and student; corrections retain the actor and previous value.
- Pending outpass cannot be marked returned without an authorized departure flow. Late return appears in the control desk; return closes that alert.
- A visitor is checked out on the original visit, with an exit timestamp and audit record.
- Historical reports include records beyond the current API caps and match exports for the chosen dates.
- Two librarians issue the same accession simultaneously: only one active loan exists. Repeated return requests do not duplicate receipts or charges.
- Renewing a reserved book obeys the configured rule. A lost copy is unavailable; an approved replacement payment is linked once.
- A borrower leaving school sees outstanding loans/hostel items and charges in clearance; authorized settlement records who cleared them.
- Cross-school access is rejected; wardens/librarians/security see only the data and actions assigned to their roles.

## Suggested delivery order

1. Correct Hostel allocation, capacity, movement and attendance integrity with regression tests.
2. Deliver Library catalog/copies/borrowers and issue-return-renew as a complete vertical slice, including legacy-data reconciliation.
3. Add roles/audit, visitor checkout, full reporting, clearance and existing finance integration.
4. Add holds/reminders, mess operations, self-service and advanced reports.

Browser checks establish navigation and visible read flows only. Write persistence, concurrency, denied-role behavior, tenant isolation, large-data performance and migration correctness still require targeted automated and isolated QA tests.
