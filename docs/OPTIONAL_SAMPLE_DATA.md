# Optional sample data for approved signups

Company approval remains mandatory. Provisioning a new, owned school database marks that tenant eligible for the sample-data offer, creates the tracking ledger, and prepares Library, Hostel and shared health schemas. No sample records are inserted during signup, company approval, activation or login.

After activation, the school administrator sees **Import sample data?** on the dashboard. They must type **IMPORT** and submit. **Skip — start empty** persists the decision in that tenant, rather than browser storage. Import remains available in the main Administration/Settings page. Other roles and older tenants without the company-issued eligibility setting cannot import or remove samples.

## Standard pack

`school-tour-v2` has **605 records across all 14 signup modules** when all modules are approved. For subscriptions with fewer modules, only their approved modules and the shared student identity dependencies are included. The full pack needs capacity for 60 students and eight staff; existing records also count toward the approved limits. Import and restore reject a pack that exceeds those limits.

- Students: 60 canonical identities, three classes in both current and legacy master tables, six sections, 24 dated health notes, 12 health profiles, 12 vaccinations and 12 sick-room visits. Twelve students are hostellers; the rest are day scholars.
- Admissions: 15 leads with varied stages, priorities, sources and follow-up dates.
- Attendance: 60 monthly attendance records with varied attendance and six section working-day calendars.
- Exams: 60 mark records, nine exam/paper/subject configurations and 15 grade rules.
- Fees: three class fee structures and 60 explicitly fictional payment examples.
- Staff: eight synthetic faculty records.
- Parents: 20 parent details, 20 disabled parent entries with no password, and 20 links to the same student identities. Both parent and user access flags are inactive.
- Transport: three routes and 12 ordered stops with pickup/drop times.
- Library: four racks, 24 titles with publication metadata, 24 physical copies and six current loans, including overdue examples.
- Hostel: four rooms with four beds each and 12 allocations linked to the existing students.
- Inventory: four categories, 20 items and 20 opening-stock movements including low-stock examples.
- Communications: 12 inactive message templates. No delivery jobs or notifications are created.
- Campus: ten events and ten visitor examples.
- Documents: 12 entries in the current Certificate Studio history, with downloadable designs marked SAMPLE ONLY - NOT VALID. They are not official issued documents or uploaded Drive files.

The pack provides representative workflows and statuses, not every permutation of every module feature. It does not create login credentials, government identifiers, real contact numbers, payment gateway transactions, official issued documents, WhatsApp/SMS/email jobs, biometrics or cloud files. School identity, real academic-year selection and other mandatory school settings remain under the administrator's control. If a current academic year already exists, the pack uses it instead of the calendar-derived default.

## Removal and recovery

Each inserted row is tracked by its exact table, primary key and post-insert snapshot in a tenant-local ledger. The administrator can review the removal count, then type **REMOVE SAMPLE DATA** in Settings. Cleanup follows sample-only relationships to include later notes, loans, audits, marks metadata and other dependent rows. Rows are removed in dependency order inside one transaction. A later **RESTORE SAMPLE DATA** action restores the current pre-removal state, including edits and dependent rows, without overwriting existing records. Removed snapshots remain only in the internal recovery ledger, outside live module lists and reports.

Non-sample root records and mixed real/sample relationships stop removal before any deletion. Numeric keys reused after a sample was deleted are checked against ownership identity and creation metadata, so replacement real records are preserved. Uploaded document roots and independent financial headers require review rather than being adopted as samples. A final batch-marker scan detects unclassified references; text matching is never permission to delete a record. Composite keys and binary attachment restoration are supported for related data; unsupported binary primary keys fail closed.

After import, removal or restore, session caches, offline responses, student indexes and master caches are invalidated. Other tabs receive cache invalidation without losing unsaved forms. Repeating removal is a no-op. New imports cannot overwrite the removed batch's recovery manifest.

## Deployment and testing

New company-approved signups initialize the ledger automatically during provisioning. The additive migration `backend/migrations/20261107_optional_sample_data.sql` is available for explicit tenant maintenance; applying the migration alone does not grant eligibility or insert samples.

`backend/test_sample_data.py` covers module coverage, canonical student references, absence of external jobs/credentials, activation/approval checks, exact consent, role authorization and rollback. `scripts/qa-optional-sample-data.py` uses a newly created local QA database to exercise import, skip, repeat protection, cleanup, restoration, unrelated-record retention, edited-record protection and non-sample reference protection.

Browser testing verified the offer in Administration, explicit import, live class/section master refresh, removal and restore. Evidence is in `artifacts/optional-sample-data-qa.json` and `artifacts/optional-sample-data-browser.jpg`. `scripts/serve-sample-data-qa.py` runs only against that isolated QA school and a separate QA master database; it never initializes the production company master.

Final validation passed: 14 database acceptance checks with 605 records, 31 sample-data/signup/onboarding unit tests with the explicit offline QA registry and isolated initialized master, and a production frontend build. Company-store/workload middleware now requires an initialized master even in QA, so running onboarding tests against an uninitialized default `erp_master` is not a valid test configuration.

## Post-import workflow verification

After importing the pack, 107 API workflow checks and 21 browser checks passed across all 14 modules. These include saving and reloading health notes, issuing/renewing/returning an imported book, displaying fee dues and collection totals, monthly attendance, grade rules, parent links, stock counts, routes, editable certificate designs and a sample PDF download. Browser evidence is in `artifacts/sample-post-import-browser`; API results are in `artifacts/sample-post-import-qa.json`.

The test exposed and fixed a workload-lock upgrade deadlock, legacy-date fee totals, missing parent/fee/certificate schema preparation, sample status values that did not match current forms, missing working days and grades, and sample parent/document records that used incomplete or legacy structures. Runtime schema changes are now performed by explicit school migration `20261107_school_isolation_v6`, rather than tenant requests.


## Used-sample removal verification

The removal workflow was tested after using the samples. It removed 628 live records across 42 tables, preserved 608 non-sample business sentinel records byte-for-byte and retained the pre-existing student. A scan of 352 operational tables found no batch-marker leftovers. Twenty browser checks covered removal, conflict blocking, restore, re-delete, cached student search and all 14 module views. Eighteen module feeds were also checked. See `docs/SAMPLE_DATA_REMOVAL_QA.md` and `artifacts/sample-removal-qa` for evidence.
