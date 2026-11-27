# Library implementation plan

## Delivery status

The core workspace, menu, catalog/rack/copy CRUD, student issue/return/renewal, policy, reporting and audit are implemented. Hostel now includes configured beds, allocation integrity, bulk/idempotent attendance, controlled outpass movement, visitor checkout, item/incident closure and full-history exports. See HOSTEL_LIBRARY_OPERATIONS.md for actual behavior, migration steps, validation and the explicitly deferred business extensions below.

## Outcome and delivery sequence

First harden Hostel allocation, attendance, outpass, visitor checkout and reporting. Then deliver a usable Library workspace with a dedicated menu, catalog and rack CRUD, physical copies, student lending, return, renewal and overdue tracking. Reuse authentication, tenant-selected database connections, student master data and existing UI conventions. Do not modify the existing Inventory implementation.

## Library navigation

Add Library to the dashboard, compact page menu and shared menu definition. Its destinations are Overview, Books & Copies, Racks, Issue Book, Loans & Returns, and Reports. A single workspace uses URL hashes so each menu destination is bookmarkable. Keep document attachments separate from physical circulation.

## Data model

- Titles: title, authors, ISBN, publisher, category, edition and description. Unicode and practical field lengths.
- Copies: unique accession, title reference, optional rack reference, purchase price as DECIMAL, condition and availability lifecycle. One physical copy per accession.
- Racks: unique code, display name and location. Prevent removal while referenced by a copy.
- Loans: copy, existing student ID, issue/due/return dates, renewal count, condition on return, actor and immutable transaction history. A nullable unique active-copy key prevents two active loans for one copy.
- Policy: configurable default loan days, maximum concurrent student loans and maximum renewals. Policy changes affect new issues/renewals only.
- Audit: action, record reference, actor, timestamp and non-sensitive before/after details. Avoid duplicating student private data.

Use new versioned tables so legacy library_bookdetails/library_booksissued remain intact. Ship an explicit idempotent SQL migration for production-safe environments. Development bootstrap may create tables only when the application's existing safe-mode policy permits it. Legacy import is a separate, reviewed operation: inspect real data, preview invalid dates/duplicate accessions/unmatched students/open loans, reconcile, back up and migrate with a mapping ledger; do not silently import or overwrite historical records.

## API contracts and business rules

All endpoints are tenant-scoped through database.get_db_connection and restricted to admin/librarian. Read/search endpoints use bounded pagination and total counts. Mutations validate trimmed nonempty values, foreign references, enumerations and dates server-side.

1. GET/POST/PUT/DELETE titles, copies and racks. Referenced titles/racks cannot be removed. Copies with loan history are archived rather than physically deleted; an active loan prevents archival. Archived records remain visible through filters.
2. GET student search uses the existing student master with name/ID/class/section; choose a real ID rather than entering an arbitrary borrower name.
3. POST loans atomically locks borrower and copy, checks availability and borrowing limit, assigns a policy-derived due date and records the authenticated actor. Unique active-copy constraint provides final concurrency protection.
4. POST loan return is retry-safe and preserves the original return timestamp. Returned copies become available or damaged/lost as selected; no duplicate return event.
5. POST renewal validates active loan and renewal limit, extends due date and logs the change. Return/renew requests lock the loan row.
6. GET reports uses full database aggregates for available/on-loan/overdue/lost/damaged counts and date-filtered loan export, rather than summing a truncated page.

## Interface

Use clear labels, visible required fields, searchable tables, status text, edit/cancel flows and destructive-action confirmation. Show the selected accession and borrower before issue. Disable repeated submissions while saving, preserve form values on error, refresh after success and show server validation messages. Provide responsive layouts and keyboard-operable forms. Print a loan receipt and export CSV with formula-safe cells.

## Hostel changes

- Configured room master with explicit bed labels and blocked beds; empty rooms appear. Legacy occupied rooms without configuration are marked “Setup required”, with no invented vacancy.
- Transaction-safe allocation checks, room/bed validation, date checks and allocation audit. Filtering students does not change the full-school room chart.
- Idempotent attendance for student/date/session, correction audit and active-hosteller validation.
- Valid outpass transitions, approver identity, departure and actual-return events, date ordering and overlap checks; dashboard shows late returns.
- Checkout existing visitors, close incidents and return assigned items without deleting history.
- Server-derived full-history report totals; visible list limits are disclosed. Preserve admin access; introduce staff access only where role handling can enforce appropriate actions and avoid disclosing medical notes to security staff.

## Verification

Run syntax/build checks and backend regression tests. In an explicitly disposable QA tenant verify CRUD, invalid references, duplicate accession/bed conflicts, concurrent issue/allocation, borrowing limits, renewal limits, retry-safe return, rejected outpass transitions, repeated attendance, visitor checkout, occupied-room edits and full report totals. Verify another tenant cannot see fixture records. Browser-check navigation and the complete create-rack → create-title/copy → select-student → issue → renew → return flow, plus Hostel room setup and visitor checkout. Do not use production student records for test writes.

## Later extensions (not implied by core CRUD delivery)

Reservations with pickup expiry, reminder delivery integration, approved fine/waiver ledger and finance linkage, acquisitions/donations, barcode sheet printing, bulk CSV import with preview, stock verification sessions, student/parent self-service, staff borrowing, textbook sets and controlled legacy migration. These require separate end-to-end workflows; no placeholder action should claim they already work.
