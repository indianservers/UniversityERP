# Hostel and Library operations

## Delivered on 6 November 2026

The Library workspace is LibraryManagement.html, available from the new Library tab on the home page and the compact page menu. It has Overview, Books & Copies, Racks, Issue Book, Loans & Returns, and Reports & Policy destinations. The implementation plan is in LIBRARY_IMPLEMENTATION_PLAN.md; the original findings remain in LIBRARY_HOSTEL_GAP_REVIEW.md for traceability.

### Library daily workflow

1. **Racks:** Add a unique rack code, display name and location. Edit these values from the rack list. Move all referenced copies before deleting a rack.
2. **Books:** Add a title with authors, ISBN, publisher, category, edition and description. Use Edit to correct catalog information. A title with copy records is retained to preserve references and history.
3. **Copies:** Use Add copy beside a title. Register each physical copy with a unique accession/barcode, rack, purchase price, condition and lifecycle status. Different copies of one title have separate accessions. Available, Damaged, Lost and Archived are managed statuses; On loan is derived from the actual lending record. Copies can be edited after any active loan has been returned. Archive retains their history and can be reversed through Edit in the Archived filter.
4. **Lending:** Open Issue Book, search for an existing active student by ID or name, select an available copy, review the student/accession/due date and confirm. A successful issue produces a printable receipt. The server enforces borrowing limits and prevents two people lending the same copy at once.
5. **Renewal:** From Loans & Returns, choose Renew, review the confirmation and confirm. The loan's original duration and renewal limit apply. The due date extends from the later of today and its previous due date.
6. **Returns:** Choose Return and record Good, Worn, Damaged or Lost. Good/Worn copies become available. Damaged/Lost copies stay unavailable until explicitly repaired/recovered through copy management. Repeated returns preserve the original return event.
7. **Reports:** Filter current, overdue, returned or all loans. Reports & Policy exports all matching pages to CSV, optionally bounded by issue dates. Recent activity identifies the actor and record for catalog and lending changes. Overview totals come from the full database, not the current table page.
8. **Policy:** Administrators can set loan days, maximum current loans and renewal count. Librarians can read the policy. Each issue snapshots its duration and renewal allowance; a later policy edit does not rewrite an existing loan.

The issue date is the current server date. Due dates can be overridden from today through the next 365 days. CSV cells are protected against spreadsheet formula interpretation. No actual charge, fine, refund or receipt payment is created by a Library loan.

### Hostel changes and daily workflow

- **Configure rooms first:** Open Rooms and enter hostel, block, room, bed labels (for example `1, 2, 3, 4`) and blocked beds. Save an empty room to make it visible before its first occupant is assigned. Configure changes bed inventory for that room; enter another room number to add a room.
- **Legacy room setup:** Existing residents remain visible. An occupied room without configuration shows Setup required and contributes no invented vacancy. Resolve legacy duplicate bed allocations explicitly; the control desk flags conflicts. Do not infer room capacity from the old four-bed assumption.
- **Allocation:** Active profiles require a configured hostel/room/bed. Occupied, blocked and nonexistent beds are rejected on the server, including simultaneous requests. Existing occupied beds cannot be removed or blocked. Room/bed names are canonicalized. Allocation changes are audited. Room snapshots and active-hosteller pickers are independent of the student-browser filters.
- **Attendance:** A repeated save updates the student/date/session record rather than adding another record. Any historical duplicates for that combination are consolidated, with previous values captured in audit. Bulk roll call uses the date/session above it; Unmarked rows are skipped. A failed batch rolls back all its changes.
- **Outpass:** New requests are Pending. Allowed transitions are Pending → Approved/Rejected/Cancelled, Approved → Departed/Cancelled, and Departed → Returned. Approvals use the logged-in actor. Audit records approval/departure/return timestamps; actual return is stored on the request. Overlapping live requests and multiple outstanding departures are rejected. Departed requests past expected return appear in the control desk. A departed outpass must be returned before deleting it. Checkout requires all live outpasses to be returned/cancelled and all issued hostel items to be returned.
- **Visitors:** Check in an Expected visit, then check out an existing Inside visit to record its exit without recreating/deleting the visit. Repeating checkout preserves its first exit. The audit captures the full checkout instant for overnight visits, while the legacy register retains an HH:MM exit field.
- **Incidents and items:** Close incidents and return issued inventory on their original records. Deletions are audited. Item quantity/date and publication-date validation prevent malformed register entries.
- **Reports:** Operational totals include the full database and support date filters. Export Full Register CSV retrieves every matching page, including records older than the original 100–300-row display limits. Hostel/block/warden/mess-plan breakdowns describe current residents. Recent operation history shows actor/action/time. Students CSV continues to export the selected student-browser result.
- **Announcements:** Future notices are labeled Scheduled and expired notices are labeled Expired. This is a management board; it does not claim to send parent/student notifications.

### Permissions

User Management can create/assign Librarian and Hostel Warden roles. Administrators must also grant the corresponding page access, as with other non-admin pages: LibraryManagement.html for a librarian, HostelManagement.html for a warden. Existing users and their permissions were not changed. Librarians cannot access Hostel APIs or change Library policy. Wardens cannot access Library APIs. Hostel health information remains within admin/warden access; a gate/security-only role was not introduced.

## Deployment and migration

1. Back up each tenant database using the existing deployment process.
2. Apply backend/migrations/20261106_hostel_library.sql to each intended tenant database before enabling the new backend in production-safe mode. The script is idempotent and additive. It creates the room registry, transaction lock/audit tables, new Library tables and the initial policy row. It does not alter or import the legacy Library tables.
3. Deploy/restart the backend with the new routers and publish the rebuilt frontend. The frontend build discovers LibraryManagement.html automatically.
4. Configure real Hostel beds, assign staff roles/page access and verify a known room and a test Library issue/return before general use.

Development bootstrap creates the new tables only when the application's existing production-safe mode is disabled. Production-safe mode does not silently migrate data. The source changes have been exercised locally; no production deployment has been performed.

## Validation evidence

- scripts/qa-hostel-library.py runs against local synthetic QA tenants only and guards their test-only flags/database prefixes. It covers real persistence, CRUD, simultaneous bed allocation and book issue, borrowing/renewal limits, retry-safe returns, attendance correction and bulk roll call, full-history access past 300 rows, visitor checkout, invalid transitions, role restrictions and cross-tenant isolation. Latest result: 295 checks passed; artifacts/hostel-library-api-evidence.json.
- backend/test_hostel_library.py covers safe-mode bootstrapping, validation, canonical bed names and rollback behavior. Related existing lifecycle, production-safe-mode, transport-capacity and numeric-validation tests are included in the regression run: 30 tests passed.
- Chrome verified rack creation, title/copy creation, real student selection, issue receipt, renewal and return, the new home menu, configured Hostel capacity/blocked beds and visitor checkout. The downloaded attendance CSV was parsed and verified to contain all 611 records. Browser evidence: artifacts/hostel-library-browser-evidence.json. Screenshot: artifacts/library-browser-verified.png.
- `npm run build` includes the UTF-8 encoding check and all new frontend entrypoints. Existing vendor-script and large-chunk warnings remain informational.

## Further business workflows

The delivered safeguards and Library CRUD are complete as described above. These broader workflows remain separate extensions: automatic guardian notifications/acknowledgements; gate-only and mess-only staff experiences; hostel deposit/refund and fee-ledger integration; meal consumption/cost/wastage tracking; structured clinical-care events; future room reservations/waitlists; Library reservations, fine/waiver accounting, reminder delivery, stocktake sessions, bulk import, student/parent self-service and controlled import/reconciliation of legacy lending data. Existing fee-plan text is a reference, not evidence of payment. No placeholders in the new Library menu claim these extensions are implemented.

Further browser verification and fixes: see HOSTEL_BROWSER_QA.md. The frontend also has five controller regression tests in HostelManagement.test.mjs.

Shared Administration master setup, module checklists, dropdowns and inline creation are documented in CAMPUS_MASTER_SETUP.md. Existing students continue to use studfulldetails and its Hostler flag; hostel_profiles holds their hostel-specific fields.


### Bibliographic metadata upgrade

After the base Hostel/Library migration, apply `backend/migrations/20261106_library_metadata.sql` per tenant before deploying the new Library controller in production-safe mode. It adds optional publication year, volume, language and pages while preserving existing titles. See `docs/LIBRARY_BROWSER_QA.md` for the 106 browser checks and 169 Library API checks.
