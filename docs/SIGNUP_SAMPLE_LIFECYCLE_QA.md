# New company signup and sample lifecycle QA

Verified on 7 November 2026 against an isolated loopback MySQL company master, `qa_clients_7bd916ae`. The browser submitted the synthetic school application `Browser Lifecycle QA 7bd916ae`; company approval provisioned its own database and restricted runtime account. No existing school or production company registry was used. Notifications remained development previews, with no external delivery.

## Browser flow

1. Submitted a new application requesting all 14 modules. The signup remained pending with no active school access.
2. Opened Company Admin, reviewed the application, confirmed limits and modules, approved it, and opened its one-use invitation from the development outbox.
3. Activated the synthetic school administrator and signed in at its dedicated localhost hostname.
4. Verified the empty-school setup guide and explicit sample offer. Typed `IMPORT`; 605 records were imported only on request.
5. Added and selected academic year 2026-27 in Administration. Exercised module pages, student selection, attendance loading, grade rules, fee dues, Library availability search, routes, staff, parent links, Hostel beds and shared health, Inventory stock, inactive templates, events, visitors and Certificate Studio history.
6. Prepared 605 independently owned, non-sample business fixtures across all modules. Saved one additional non-sample health note through the Students page reached from Hostel. These synthetic records represent real/non-sample ownership; no actual people's records were needed.
7. Introduced a real-to-sample class reference. Browser removal stopped with a conflict. Verified that all 613 sample keys and 606 non-sample snapshots remained intact.
8. Resolved the synthetic conflict, reviewed removal, and deleted the batch in the browser. The 613 removed rows include eight sample-only activity records created after import.
9. Restored and deleted again, verifying exact snapshot recovery and preservation. Warmed the backend class cache before deletion to reproduce and retest cache invalidation.
10. Revisited all modules after deletion. Non-sample data, built-in certificate designs, the current academic year and the browser-created health note remained accessible. The final state is **sample data removed**.

## Defects fixed

- Routed school readiness previously entered the legacy default-school setup path and queried `erp_schools`. A fresh company master does not need that legacy table, so sign-in returned HTTP 500. Routed readiness now checks only the resolved school's database; the standalone installation flow is retained.
- Sample operations cleared frontend caches but left backend setup caches warm. Student class lists could still show deleted classes. Successful sample transactions now invalidate the tenant's local setup cache after commit. Workers also compare the tenant-local sample ledger state, batch and timestamp before reusing cached setup, so another worker observes import/removal/restore changes.

## Results

- 39 browser checks passed, including all 14 modules and separate visitor/event checks.
- 109 live API workflow checks passed before removal, including issue/renew/return and shared health-note persistence.
- 613 sample and dependent keys absent after removal.
- 606 non-sample business snapshots preserved byte-for-byte.
- 352 operational tables scanned for the exact sample batch marker; no leftovers.
- 19 post-removal module feeds returned successfully with no removed batch identifiers.
- Repeated removal returned zero; current academic year and non-sample health note remained.
- 53 targeted unit tests passed, including routed readiness, rollback-safe invalidation and another-worker cache refresh.

Recovery snapshots remain in the internal ledger for the normal Restore action, excluded from live module lists and reports. These are QA results, not an audit of production records.

Evidence: `artifacts/signup-lifecycle-7bd916ae/{browser-checks.json,workflows.json,blocked.json,restored.json,results.json,api-after.json,removed.jpg,preserved-health.jpg}`. `scripts/qa-signup-lifecycle.py` verifies this exact synthetic application and provisioning ownership before accessing its school database.
