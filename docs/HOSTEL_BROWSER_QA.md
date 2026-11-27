# Hostel browser end-to-end verification

Tested in Chrome on 6 November 2026 against the synthetic QA School 01 at inventory-qa.localhost:5175, using the dedicated QA backend on port 8013. No production school records were used or changed.

## Browser scenarios verified

1. Created Browser QA Hostel / E2E Wing / BQA-101 with beds A, B and C; blocked C. Empty room correctly showed two available beds.
2. Selected existing QA student C6A01 from the directory and attempted blocked bed C. Server rejected it without saving the profile.
3. Allocated C6A01 to A, saved a warden, mess plan and synthetic health note. Room chart and health list updated correctly.
4. Saved individual attendance, corrected it to Late and verified one updated row. Selected student remained selected after save.
5. Switched away from an outpass draft and back; borrower and reason remained intact.
6. Marked a bulk roll-call draft, switched tabs and returned; the mark survived. Saved the batch successfully.
7. Rejected an outpass with return before departure, preserving entered values and displaying a persistent error.
8. Created a valid outpass and completed Pending → Approved → Departed → Returned in the browser.
9. Created a parent visit and checked it out on the original row.
10. Created an Expected visitor, checked them in, then checked them out. Arrival and exit were recorded on one visit.
11. Saved a mess menu with a special-diet count.
12. Opened the health-details drawer, verified guardian information and health notes, and closed it with Escape. The drawer is exposed correctly as a dialog.
13. Added a safety inspection and verified it in the inspection list.
14. Added a student incident and closed it on the original row.
15. Created a maintenance complaint, started and resolved it, explicitly reopened it, then started and resolved it again. Rapid successive transitions completed correctly.
16. Issued a locker key to C6A01. Checkout was rejected while the key remained issued; returned the key and verified the Returned record.
17. Rejected a notice whose expiry preceded its publish date. Saved a future notice and verified its Scheduled label.
18. Applied same-day report dates and exported attendance. Parsed the downloaded CSV and verified eight matching records, all dated 2026-11-06.
19. Attempted to allocate C6A02 to occupied bed A; the UI rejected it. Allocated C6A02 to B instead. The room showed two occupied, zero available and one blocked bed.
20. Changed class filters and returned to All Classes, then selected a student after the dependent data loaded. Background refreshes did not force a tab change.
21. Viewed C6A01 health/guardian details while the student directory was filtered to Class 7. Health lookup correctly used the full resident roster.
22. Checked C6A01 out after outpass completion and item return. Room A became available again. C6A02 remained on B and C remained blocked.
23. Reset the allocation form and verified that student ID and fee-plan reference were cleared.

Final browser state: BQA-101 contains one QA occupant, one available bed and one blocked bed. The existing School01 room remains intact. Test registers and audit entries are retained as synthetic evidence.

## Issues corrected during this pass

- Operational student dropdowns were rebuilt without retaining the current selection. Attendance correction and tab switching now preserve valid choices.
- Bulk roll-call drafts were discarded during unrelated rerenders. Drafts are now retained separately by date/session and cleared only after successful save.
- Directory background refresh called the allocation navigation path. Only an explicit student selection now opens Allocation.
- A class/section change could expose new student options before student details finished loading. Dependent selectors stay disabled until the complete directory refresh finishes.
- Profile success appeared before its refresh completed, allowing a second action to be ignored or overwritten. Success now follows refresh; save buttons stay disabled while pending.
- Rapid status clicks could target buttons replaced by a pending refresh. Status actions are queued per record and their buttons stay disabled through the complete update/refresh.
- Maintenance allowed inappropriate status buttons and treated repeated updates as missing records. It now has explicit reopen/start/resolve transitions, retry-safe same-state updates and audit history.
- Expected visitors had no arrival action. Added a check-in endpoint and button, with retry-safe arrival and exit timestamps and consistent visit-time validation.
- Checkout ignored outstanding assets and pending/approved outpasses. It now rejects checkout until items are returned and live outpasses are returned or cancelled.
- Student-details accessibility state stayed hidden while displayed. Opening/closing now updates aria-hidden, manages focus and supports Escape/background dismissal. Health lookups work outside the current directory filter.
- Reset left the fee-plan reference behind. It now clears that field.
- Reload could lose the current tab, and controls could be clicked before handlers were attached. The page retains a valid tab hash and gates interaction during initialization. Removed the duplicate common-module script entry.
- Concurrent development initialization requests could deadlock while bootstrapping schema/defaults. Setup is serialized within the backend process and failed setup closes its database connection. Production-safe mode continues to skip automatic schema writes.
- Empty inspection/maintenance records and inconsistent returned-item data are rejected. Returned items require a return date; a supplied return date establishes Returned status.
- A guardian-column alias mistake introduced while enhancing health detail was caught on reload and corrected before final verification.

## Automated regression results

- 295 integration checks passed in scripts/qa-hostel-library.py, including parallel initialization fan-out, allocation/lending races, checkout clearance, visitor lifecycle, maintenance transitions, full-history reporting, role restrictions and tenant isolation.
- 30 backend tests passed across test_hostel_library, test_user_lifecycle, test_production_safe_mode, test_transport_capacity and test_api_numeric_validation.
- Five frontend regression tests passed in frontend/HostelManagement.test.mjs. They exercise the actual controller's selection preservation, background refresh behavior, status queue, duplicate-save guard and Reset behavior.
- Frontend production build, UTF-8 check, JavaScript syntax and git diff whitespace checks passed. Existing vendor-script/chunk-size build warnings remain informational.

Evidence: artifacts/hostel-e2e-browser-verified.png, artifacts/hostel-e2e-browser-evidence.json, artifacts/hostel-library-api-evidence.json and logs/hostel-library-build.log.

Physical printing and destructive browser deletion were not executed. Existing API regression checks cover empty-room deletion and rejection of occupied-room deletion. No production deployment was performed.
