# Student ERP Test Cases

This document is a practical QA checklist for students, interns, demo testers, and support teams who need to test the ERP module by module.

Use it for:

- Add / Create checks
- Edit / Update checks
- Delete / Archive checks
- Cross-module dependency checks
- Negative testing
- Data consistency verification

## How To Use This

For every module:

1. Create one new record.
2. Edit the same record.
3. Delete, archive, cancel, or deactivate it if supported.
4. Verify all connected modules reflect the change correctly.
5. Repeat with invalid or edge-case values.

Keep a test log with:

- Page name
- Test ID
- Input used
- Expected result
- Actual result
- Screenshot
- Pass / Fail
- Bug notes

## Core Test Rules

These checks apply to almost every page.

### Common Create Tests

- Required fields should not allow empty save.
- Text fields should handle short, long, and special-character values safely.
- Number fields should reject text and invalid ranges.
- Date fields should reject impossible dates.
- Duplicate key fields should be blocked where required.
- Save should show success message only after record is actually stored.
- Saved record should appear in grid/list/search immediately after refresh.

### Common Edit Tests

- Existing values should load correctly for editing.
- Updating one field should not erase unrelated fields.
- Edit should preserve linked child records unless intentionally changed.
- Updated values should appear in list, detail page, reports, and search results.
- Audit timestamp or updated-on field should change if supported.

### Common Delete / Archive Tests

- Delete should ask for confirmation.
- Delete should not remove unrelated linked records by mistake.
- Soft-delete/archive should hide records from active views but keep history.
- Restore should bring back original linked behavior if restore exists.
- Child/linked records should either be blocked, cascaded safely, or clearly handled.

### Common Cross-Check Tests

- Search page reflects latest create/edit/delete result.
- Dashboard counts update correctly.
- Reports do not show deleted/inactive records incorrectly.
- Print/export shows current data, not stale data.
- Filters continue to work after data changes.
- Role-based permissions still apply after changes.

### Common Negative Tests

- Double-click save should not create duplicates.
- Refresh during save should not corrupt data.
- Browser back/forward should not save stale forms incorrectly.
- Invalid IDs in URL should show safe error message.
- Session timeout should redirect safely and not lose data unexpectedly.

## Suggested Test Data Set

Use a small but realistic dataset.

- 2 academic years
- 3 classes
- 2 sections each
- 10 to 20 students
- mix of boys/girls
- fee paid, fee partial, fee unpaid
- good attendance, low attendance
- transport and non-transport
- hostel and non-hostel
- exams with pass and fail cases
- one archived student
- one parent with two children

## Module-Wise Test Cases

---

## 1. Setup / Install / Repair

### Create

- Fresh install creates required tables and setup data.
- School profile save works.
- Default admin login works after setup.

### Edit

- Updating school profile reflects in header, reports, login, and branding.

### Delete / Reset

- Reinstall does not leave half-created setup state.
- Repair should fix missing tables without deleting live data.

### Cross Checks

- If install data exists, app should not redirect back to install page repeatedly.
- If tables are damaged, repair page should open instead of install page.
- All major modules should open after repair.

### Issues To Catch

- infinite redirect to install
- repair not fixing schema
- missing branding after setup
- role/session broken after reinstall

---

## 2. Login / Session / User Roles

### Create

- Admin user login works.
- Parent login works.
- Faculty login works if configured.

### Edit

- Changing password works and old password stops working.
- Role change immediately changes accessible modules.

### Delete / Disable

- Disabled user cannot log in.
- Session invalidates after logout.

### Cross Checks

- Admin-only pages must block non-admin users.
- Parent should not see admin/student-management pages.
- Session expiry should redirect cleanly.

### Issues To Catch

- stale session after logout
- role mismatch access
- page visible but API denied
- login success but broken navigation

---

## 3. Add Student

### Create

- Add student with minimum required fields.
- Add student with full details including documents, parent info, category, identity numbers.
- Add student with photo.

### Edit

- Update name, section, phone, address, identity values.
- Replace student photo.

### Delete / Archive

- Archive student if supported.
- Verify archived student no longer appears in active search/classwise lists.

### Cross Checks

- Student appears in search.
- Student appears in classwise view.
- Student detailed view opens correctly.
- Parent mapping and fee modules can find the student.
- Photo appears in fee payment and student detail page.

### Issues To Catch

- duplicate admission number
- broken photo path
- missing student in search after save
- archive hides from one module but not others

---

## 4. Edit Student / Restore / Archive

### Create

- Archive active student.
- Restore archived student.

### Edit

- Edit student from active list.
- Edit student from detail page flow if supported.

### Delete / Archive

- Archive student with linked fee, attendance, exams.
- Verify no accidental hard delete of linked data.

### Cross Checks

- Archived student should not appear in active fee payment.
- Archived student should not be assignable in attendance/exams unless intended.
- Restored student should reappear everywhere.

### Issues To Catch

- orphan fee records
- restored student missing from classwise view
- archived student still payable

---

## 5. Search Student

### Create

- Search by student ID.
- Search by admission number.
- Search by name.
- Search by parent phone.

### Edit

- Update a searchable field and verify search reflects latest value.

### Delete / Archive

- Archived/deleted student should behave as per business rule.

### Cross Checks

- Search result opens correct detailed profile.
- Search from classwise quick lookup and standalone search should match.

### Issues To Catch

- partial search mismatch
- wrong student opening
- old value cached after edit

---

## 6. Student Detailed View

### Create

- Open detail page for existing student.
- Load profile, attendance, fees, exams, history.

### Edit

- Updated student master data should reflect here immediately.

### Delete / Archive

- Archived student access should follow expected rule.

### Cross Checks

- Fee totals match fee module.
- Attendance totals match attendance module.
- Exam summary matches progress report.
- Parent info matches student master.

### Issues To Catch

- one tab loads, another tab fails
- totals mismatch across tabs
- photo missing here but visible elsewhere

---

## 7. Classwise View

### Create

- Load students by class and section.
- Quick student lookup works on same page.
- Select student and load bottom detail panel.
- Compare 2 to 5 students.

### Edit

- Changes in student profile should reflect in grid and selected student details.

### Delete / Archive

- Archived student should disappear from active class roster.

### Cross Checks

- Grid counts match actual students.
- Risk badges align with fee/attendance/exam data.
- Smart class insights totals are correct.
- Selected student exams match progress report.
- Compare view shows consistent attendance/fee/exam signals.

### Issues To Catch

- group by breaks rows
- compare shows wrong student data
- previous/next navigation skips rows
- risk badges wrong after edits

---

## 8. Fee Mastering / Fee Setup

### Create

- Create fee structure for class/section/student.
- Add concessions, discounts, categories if supported.

### Edit

- Modify amounts and due setup.

### Delete

- Remove fee structure only where safe.
- Verify deletion is blocked if payments already exist, if expected by business logic.

### Cross Checks

- Fee structure available in fee payment.
- Outstanding amounts update in reports and student detail.

### Issues To Catch

- edited fee not updating pending amount
- delete causing incorrect paid balance

---

## 9. Fee Payment

### Create

- Pay full fee.
- Pay partial fee.
- Pay with concession.
- Generate receipt.
- Optional student photo confirmation checkbox behaves correctly.

### Edit

- Edit payment only if allowed.
- Reprint receipt.

### Delete / Cancel

- Cancel payment only with proper permission.
- Verify receipt and totals update after cancellation.

### Cross Checks

- Student detail fee tab updates.
- Classwise risk badge and insight update if fee becomes due/cleared.
- Reports summary updates.

### Issues To Catch

- duplicate receipt on double click
- wrong pending amount after partial payment
- canceled payment still counted in summary

---

## 10. Fee Reports / Fee Intelligence / Audit Log

### Create

- Generate report by class, section, student, date range.

### Edit

- Updated payment reflects in summaries and intelligence cards.

### Delete / Cancel

- Reversed or canceled payment should adjust audit and report totals.

### Cross Checks

- Report totals = sum of actual receipts.
- Intelligence trend matches base report.
- Audit log entries appear for fee actions if supported.

### Issues To Catch

- report and ledger mismatch
- stale cached totals
- exported report not matching on-screen data

---

## 11. Attendance

### Create

- Mark attendance for class/date.
- Save present/absent/period-level data if supported.
- Save monthly attendance rollup indirectly through day save.

### Edit

- Change absences to present and verify recalculation.

### Delete / Clear

- Clear attendance for a date if allowed.

### Cross Checks

- Student detailed view attendance updates.
- Progress report attendance updates.
- Classwise low-attendance signal updates.

### Issues To Catch

- duplicate day save
- monthly rollup not updating
- absent dates mismatch
- classwise risk not refreshed

---

## 12. Face Attendance

### Create

- Sync attendance device data.
- Mark face attendance event.

### Edit

- Verify reconciliation with attendance daily marks if correction flow exists.

### Delete / Reset

- Device disable/remove should not delete past attendance history.

### Cross Checks

- Face attendance data reflects in attendance summaries if integrated.

### Issues To Catch

- duplicate sync events
- same attendance marked twice
- device record exists but no daily mark created

---

## 13. Exams / Marks Entry

### Create

- Create exam.
- Add marks for student.
- Add marks for whole class/section.

### Edit

- Update marks, grade, subject total, absent status.

### Delete

- Delete marks entry only if safe and expected.

### Cross Checks

- Progress report reflects latest marks.
- Student detailed view exam tab reflects changes.
- Classwise exam risk signal updates if applicable.

### Issues To Catch

- total and grade mismatch
- marks saved but report not updated
- absent student treated as zero incorrectly

---

## 14. Progress Report

### Create

- Generate single student report.
- Generate whole section report.
- Generate whole class report.
- Select multiple exams.

### Edit

- Change selected exams and verify charts/table refresh.

### Delete

- If report batch history exists, verify delete/archive behavior.

### Cross Checks

- Attendance, fee, and exam data all match source modules.
- Subject-wise totals match marks entry.

### Issues To Catch

- wrong exam included
- class average mismatch
- chart and table showing different totals

---

## 15. Hall Tickets

### Create

- Generate hall tickets for eligible students.

### Edit

- Update exam center/instructions if supported.

### Delete / Cancel

- Cancel a generation batch if supported.

### Cross Checks

- Only eligible students get hall tickets.
- Student details on ticket match student master.

### Issues To Catch

- wrong student photo/name
- old exam center after edit
- ineligible student included

---

## 16. Timetable Builder

### Create

- Add classes, rooms, subjects, faculty, mappings.
- Generate timetable for selected classes.
- Save generated timetable.

### Edit

- Change mapping or constraints and regenerate.

### Delete

- Clear timetable for one class.
- Remove class/room/subject/teacher and verify mapping cleanup.

### Cross Checks

- Saved timetable reloads by class-section.
- Export/import JSON preserves saved schedules.
- Print/export reflects selected class-section timetable.
- Faculty conflict prevention works across selected classes.

### Issues To Catch

- timetable visible before save but not after reload
- wrong section timetable shown
- teacher clash across classes
- room clash across classes

---

## 17. Transport Management

### Create

- Add route.
- Add stop.
- Assign student to route/transport.
- Add vehicle details.

### Edit

- Update route order, stop time, vehicle, student mapping.

### Delete

- Delete stop/route only if not in active use, or verify safe handling.

### Cross Checks

- Transport students show correct signal in classwise view if integrated.
- Reports and route views reflect assignment changes.

### Issues To Catch

- student mapped to deleted stop
- route order not saved
- wrong pickup/drop display

---

## 18. Hostel Management

### Create

- Add hostel profile for existing student.
- Assign room/bed/hostel details.

### Edit

- Change room, status, guardian contact, warden info.

### Delete

- Remove hostel profile without deleting student master record.

### Cross Checks

- Student remains in `studfulldetails`.
- Classwise hostel badge updates.
- Fee/transport/attendance unaffected unless designed otherwise.

### Issues To Catch

- hostel delete removes student accidentally
- room reassignment duplicates active occupancy

---

## 19. Admissions Pipeline

### Create

- Add new lead.
- Add follow-up for lead.

### Edit

- Update stage, priority, counsellor, next action.

### Delete

- Delete lead and verify follow-ups handled correctly.

### Cross Checks

- Converted lead should not create duplicate student if admission completed.
- Follow-up dates appear correctly in filters.

### Issues To Catch

- duplicate lead for same phone
- lead converted but still open
- deleted lead leaving orphan follow-ups

---

## 20. Visitor Management

### Create

- Add visitor entry.
- Add scheduled visit.

### Edit

- Update purpose, host, arrival/departure, status.

### Delete

- Cancel visitor safely.

### Cross Checks

- Today visitor counts update on dashboards if integrated.

### Issues To Catch

- same visitor duplicated
- exit time missing
- canceled visit still counted as active

---

## 21. School Event Planner

### Create

- Add event.
- Add tasks/checklist.

### Edit

- Update dates, owners, task status.

### Delete

- Delete event and verify child task handling.

### Cross Checks

- Event counts and dashboards update.

### Issues To Catch

- orphan event tasks
- wrong date sorting
- completed event still shown as upcoming

---

## 22. AI Academic Intelligence

### Create

- Open overview and verify widgets load.
- Generate student AI summary where supported.

### Edit

- Change underlying fee/attendance/exam data and re-open AI view.

### Delete

- Verify deleted/archive data does not appear in AI insights incorrectly.

### Cross Checks

- AI summary must match actual student data.
- Risk recommendations should align with attendance, fee due, and marks.

### Issues To Catch

- AI summary factually wrong
- stale risk after source module update
- counts differ from source reports

---

## 23. Parent Portal

### Create

- Parent can log in and see mapped child.
- Parent with two children can switch between students.

### Edit

- Parent profile/contact update reflects correctly.

### Delete

- Unmapped parent should lose child access.

### Cross Checks

- Marks, fee, attendance, notifications match admin-side data.

### Issues To Catch

- parent sees wrong child
- one child data shown in another child tab
- admin updates not visible to parent

---

## 24. Notifications / Communication / SMS

### Create

- Send notification to class, section, student, category.

### Edit

- Edit template or resend where supported.

### Delete

- Delete draft/scheduled notification if supported.

### Cross Checks

- Target audience receives only intended message.
- Read/unread status updates correctly.

### Issues To Catch

- wrong audience targeting
- duplicate delivery
- notification shown but not logged

---

## 25. Faculty / HRM / Faculty Profile 360

### Create

- Add faculty.
- Save attendance/payroll/timetable relationships if applicable.

### Edit

- Update faculty details, subjects, class-teacher mapping.

### Delete

- Disable faculty without breaking past timetable/payroll history.

### Cross Checks

- Faculty timetable aligns with class timetable.
- Payroll and attendance reports stay consistent.

### Issues To Catch

- deleted faculty still assigned in timetable
- faculty timetable missing mapped classes

---

## 26. Assignment Tracker

### Create

- Create assignment for class/section/student.

### Edit

- Update due date, title, attached content.

### Delete

- Delete assignment and verify student view behavior.

### Cross Checks

- Notifications and dashboards update if integrated.

### Issues To Catch

- assignment visible to wrong class
- due date not respected in filters

---

## High-Risk Cross-Module Scenarios

These should always be tested end to end.

### Scenario A: New Student Full Lifecycle

1. Add student.
2. Search student.
3. Open detailed profile.
4. Add fee structure.
5. Pay fee.
6. Mark attendance.
7. Enter exam marks.
8. View progress report.
9. View classwise panel.
10. Parent portal view if mapped.

Expected:

- same student identity everywhere
- no duplicate records
- totals and profile data consistent

### Scenario B: Archive / Restore Student

1. Archive student.
2. Check search, classwise, fee payment, attendance, exam pages.
3. Restore student.
4. Recheck all pages.

Expected:

- student hidden/restored consistently
- linked history preserved

### Scenario C: Fee Due to Fee Cleared

1. Create unpaid fee balance.
2. Verify due status in classwise and student detail.
3. Pay outstanding amount.
4. Re-open all related pages.

Expected:

- pending becomes zero
- fee due signal disappears
- reports and detail totals match

### Scenario D: Attendance Risk

1. Mark repeated absences.
2. Check attendance page.
3. Check classwise risk badge.
4. Check AI summary.

Expected:

- below-75% signal appears everywhere relevant

### Scenario E: Exam Risk

1. Enter low marks for one or more exams.
2. Generate progress report.
3. Open classwise exam insights.
4. Open AI summary.

Expected:

- exam-risk signal appears consistently

## Suggested Bug Categories

When logging issues, classify them clearly:

- `Data Loss`
- `Wrong Calculation`
- `Wrong Record Linked`
- `Permission Issue`
- `UI Display Issue`
- `Search / Filter Issue`
- `Save / Update Failure`
- `Delete / Archive Failure`
- `Cross-Module Mismatch`
- `Performance / Timeout`

## Exit Criteria For Student QA

A module can be treated as student-QA complete when:

- all create/edit/delete tests pass
- major negative tests pass
- cross-module dependency checks pass
- print/export matches on-screen data
- no blocker or critical bug remains

## Recommended Next Additions

For stronger QA later, add:

- test case IDs per module
- severity and priority columns
- expected API/database table references
- regression checklist per release
- role-wise test packs for admin, cashier, parent, faculty
