# AI School ERP User Guidebook

This is the end-user operating manual for the ERP.
It explains what each page is for, when to open it, what to enter, what result to expect, and what to check before moving to the next step.

This guide is written for:
- `Admin`
- `Principal / Management`
- `Front Office`
- `Admission Team`
- `Cashier / Accounts`
- `Exam Cell`
- `Faculty / Class Teacher`
- `Parent Communication Team`

## How To Read This Guide

Each page is documented using the same pattern:
- `Purpose`: why the page exists
- `When to use`: when staff should open it
- `What to enter`: what data is expected
- `How to use`: the normal workflow
- `Expected result`: what should happen after save/search/submit
- `Checks`: what to verify before closing the page

## Before Staff Start Using The ERP

Complete these pages first:
1. `Install`
2. `Login`
3. `School Setup`
4. `User Management`
5. `Add Student`
6. `Faculty Management / Faculty HRM`
7. `Fee Mastering`
8. `Mastering Exams / Mastering Grades / Mastering Marks`
9. `Timetable Builder 2.0`
10. `Lessons Plan`

If a page shows missing data or keeps redirecting:
1. check login/session
2. check school setup exists
3. open repair/setup flow if tables are missing

## Core Daily Navigation

### Dashboard

Purpose:
- Main ERP home page
- Entry point to all modules
- Review high-level cards and shortcuts

When to use:
- At login
- Whenever you need to move to another page

How to use:
1. Login.
2. Open `Dashboard`.
3. Review grouped sections like Student, Attendance, Fees, Exams, Faculty, Communication, Setup.
4. Click the module card you need.

Expected result:
- You reach the selected module page.

Checks:
- Confirm you are logged into the correct role.
- Confirm school branding and dashboard modules load normally.

### Statistics

Purpose:
- Institutional summary and count analysis

When to use:
- Management review
- Enrollment and category count checking
- Quick operational snapshot

What to review:
- student totals
- class/section distribution
- other aggregate counts exposed by the page

How to use:
1. Open `Statistics`.
2. Apply class/course filters if available.
3. Read charts and totals.

Expected result:
- Counts should match current active ERP data.

Checks:
- If a class count looks wrong, verify student admissions, deactivation, or class transfers.

## Student Operations

### Search Student

Purpose:
- Find a student quickly without editing records directly

When to use:
- Need to find profile
- Need to open detailed view
- Need to confirm class, mobile, admission number, fee, or status

What to enter:
- student ID
- student name
- admission number
- mobile number
- optional class/section filter

How to use:
1. Open `Search Student`.
2. Enter one strong identifier if possible.
3. Click search.
4. Open the matching student from results.

Expected result:
- Matching students appear with enough information to identify the correct person.

Checks:
- Confirm the student is not confused with a sibling.
- Confirm class/section and parent mobile before opening further actions.

### Admissions Pipeline

Purpose:
- Pre-admission lead handling
- Follow-up tracking before final student creation

When to use:
- Parent inquiry comes in
- Walk-in lead arrives
- Admission counselor wants lead tracking

What to enter:
- student prospect name
- parent name and mobile
- interested class
- source of inquiry
- counselor remarks
- next follow-up date

How to use:
1. Open `Admissions Pipeline`.
2. Click `Add Lead`.
3. Enter inquiry information.
4. Save the lead.
5. Reopen the lead after calls/visits.
6. Update follow-up note and status.

Expected result:
- Lead stays visible in follow-up list until converted or closed.

Checks:
- Do not create duplicate leads for the same parent/mobile.
- Do not move to `Add Student` until admission is confirmed.

### Add Student

Purpose:
- Create the main student master record

When to use:
- Confirmed admission
- Direct student registration
- Data migration completion

What to enter:
- student identity details
- class/course and section
- admission information
- parent and contact details
- category/gender/DOB
- photo if available

How to use:
1. Open `Add Student`.
2. Fill all mandatory fields first.
3. Fill remaining profile data carefully.
4. Save.

Expected result:
- Student is created and becomes available in search, classwise, fee, and attendance flows.

Checks:
- admission number should be unique
- class and section must be correct
- parent mobile should be valid
- DOB and gender should be reviewed before save

### Edit Student

Purpose:
- Update student records after creation
- Deactivate student from active operational lists

When to use:
- correction of profile
- class/section change
- contact update
- student leaves school

What to enter:
- updated profile fields
- `Deactive Student` checkbox if needed

How to use:
1. Open `Edit Student`.
2. Search the student.
3. Load the student profile.
4. Edit only the required fields.
5. If the student must disappear from active daily work lists, enable `Deactive Student`.
6. Save.

Expected result:
- Record updates immediately.
- If deactivated, student should not appear in active search/classwise/fee lists.

Checks:
- Deactivation is not deletion.
- Confirm whether history must be retained before using deactivation.

### Student Detailed View

Purpose:
- Full single-student review page

When to use:
- Parent meeting
- academic review
- fee dispute
- attendance discussion
- final verification

What you can review:
- profile
- fee info
- exam/marks
- attendance
- complete linked student information

How to use:
1. Open the student from search or direct page navigation.
2. Review the page tab by tab.
3. Use it as a decision page, not a mass entry page.

Expected result:
- One-page consolidated understanding of the student.

Checks:
- If a section is blank, verify whether the source module has data.

### Classwise View

Purpose:
- Operational page for working with a full class-section

When to use:
- class teacher review
- office verification
- compare students
- fee-risk or attendance-risk review

What to enter:
- class/course
- section
- optional quick student lookup

How to use:
1. Open `Classwise View`.
2. Select class and section.
3. Load students.
4. Review smart cards and the grid.
5. Click one student to open the lower detail panel.
6. Use tabs to review fees, attendance, exams, comparison, and AI summary.

Expected result:
- Grid should load the selected section.
- Selecting a student should keep you on the same page and show details below.

Checks:
- group-by, filters, and badges should reflect real class data
- selected student details should match the clicked row

### Hostel Management

Purpose:
- Maintain hostel-only details for students already present in the student master

When to use:
- assigning hostel accommodation
- changing room/bed
- warden-level note keeping

What to enter:
- room/block/bed
- hostel status
- guardian/walkout/warden remarks

How to use:
1. Open `Hostel Management`.
2. Search the student.
3. Enter hostel-specific data only.
4. Save.

Expected result:
- Hostel record attaches to the existing student.

Checks:
- Do not re-enter student master biodata here.

## Attendance Operations

### Student Attendance

Purpose:
- Daily attendance marking

When to use:
- each school day
- class teacher or attendance operator workflow

What to enter:
- class/course
- section
- attendance date
- student or period-wise presence/absence

How to use:
1. Open `Student Attendance`.
2. Choose class, section, and date.
3. Mark attendance.
4. Save.

Expected result:
- Daily attendance is recorded and later appears in analysis and student views.

Checks:
- total students shown should match the active class strength
- date should be correct before save

### Attendance Analysis

Purpose:
- Trend and defaulter analysis for attendance

When to use:
- weekly review
- monthly review
- parent warning preparation

How to use:
1. Open `Attendance Analysis`.
2. Filter by class, section, or period.
3. Review low-attendance students and patterns.

Expected result:
- Analysis should reflect previously saved daily attendance.

Checks:
- If attendance is missing, check whether the original daily marking was saved.

### Faculty Attendance

Purpose:
- Daily staff attendance tracking

When to use:
- HR daily attendance
- faculty operational review
- timetable workload review

What to enter:
- date
- faculty-wise status like Present, Absent, Half Day, On Leave, On Duty

How to use:
1. Open `Faculty Attendance`.
2. Select date.
3. Mark each faculty member.
4. Save.

Expected result:
- Staff attendance is stored and reflected in faculty HRM and summaries.

Checks:
- Ensure faculty list is current.
- Attendance status should be consistent with approved leave where applicable.

## Fee Operations

### Fee Mastering

Purpose:
- Build the fee structure before collections start

When to use:
- beginning of academic year
- whenever a new fee head/structure is introduced

What to enter:
- class/course
- academic year
- fee type/head
- amount
- concession logic if supported

How to use:
1. Open `Fee Mastering`.
2. Create required fee heads and amounts.
3. Save fee structure.
4. Review with one sample student before starting large-scale fee collection.

Expected result:
- Student dues and fee payment screens should use this setup.

Checks:
- incorrect fee mastering causes wrong dues in `Fee Payment`

### Fee Payment

Purpose:
- Cashier collection desk

When to use:
- fee collection
- receipt printing
- partial or full payment entry

What to enter:
- student
- fee head or pending due
- amount
- payment mode
- remarks
- optional student photo confirmation checkbox if enabled

How to use:
1. Open `Fee Payment`.
2. Search the student.
3. Verify identity and pending amount.
4. Enter payment details.
5. Generate receipt.

Expected result:
- balance updates
- receipt is generated
- payment appears in reports and audit

Checks:
- wrong student selection is the biggest risk
- check academic year and fee head before final submission

### Fee Reports

Purpose:
- View financial reports from collected fee data

When to use:
- daily closing
- monthly reconciliation
- defaulter tracking

How to use:
1. Open `Fee Reports`.
2. Apply class, section, academic year, and date filters.
3. Review report tables and summary blocks.

Expected result:
- reports should reflect fee transactions already posted

Checks:
- if totals look wrong, compare with `Fee Audit Log`

### Fee Intelligence

Purpose:
- Trend-focused fee dashboard

When to use:
- management review
- follow-up prioritization

How to use:
1. Open `Fee Intelligence`.
2. Read KPIs and trends.
3. Use outputs to decide fee reminder or parent communication actions.

### Fee Audit Log

Purpose:
- Permanent trail of fee actions

When to use:
- dispute resolution
- user accountability
- receipt verification

How to use:
1. Open `Fee Audit Log`.
2. Filter by student, receipt, user, or date.
3. Review every change.

Expected result:
- You can identify who did what and when.

## Exam and Report Operations

### Mastering Exams

Purpose:
- Create exam definitions

When to use:
- before any mark entry begins

How to use:
1. Open `Mastering Exams`.
2. Create exam names like Unit Test, Mid Term, Final.
3. Save.

Expected result:
- Exams become selectable in marks and reports pages.

### Mastering Marks

Purpose:
- Define how marks should be captured

When to use:
- before marks entry

What to enter:
- total marks
- pass marks
- component structure

How to use:
1. Open `Mastering Marks`.
2. Configure mark rules.
3. Save.

### Mastering Grades

Purpose:
- Define grade slabs

When to use:
- before report generation

How to use:
1. Open `Mastering Grades`.
2. Add grade boundaries.
3. Save.
4. Test one sample result.

### Exams & Marks

Purpose:
- Enter or edit marks

When to use:
- after exam is conducted

What to enter:
- exam
- class
- section
- subject
- student marks

How to use:
1. Open `Exams & Marks`.
2. Select exam, class, section, and subject.
3. Load students.
4. Enter marks.
5. Save.

Expected result:
- Marks become available for progress report and analysis pages.

Checks:
- save in batches if the page is large
- verify max marks logic before entry

### Marks Analysis

Purpose:
- Subject and class analysis of marks

When to use:
- result review
- weak-area detection

How to use:
1. Open `Marks Analysis`.
2. Apply filters.
3. Review toppers, averages, weak subjects, or section patterns.

### Student Performance

Purpose:
- Individual academic growth page

When to use:
- student counseling
- parent meeting

How to use:
1. Open student performance page.
2. Load the student.
3. Review trends and comparisons.

### Classwise Analysis

Purpose:
- Compare sections or classes academically

When to use:
- principal review
- academic coordinator review

How to use:
1. Open `Classwise Analysis`.
2. Select comparison filters.
3. Review classwise metrics.

### Progress Report

Purpose:
- Build student result reports

When to use:
- report card generation
- exam review

How to use:
1. Open `Progress Report`.
2. Select exam, class, section, and student.
3. Load the data.
4. Print or export.

Expected result:
- Final report should match saved marks and grades.

Checks:
- if subject totals or grade are wrong, go back to marks/grade setup

### Hall Tickets

Purpose:
- Generate exam hall tickets

When to use:
- before exams

How to use:
1. Open `Hall Tickets`.
2. Select exam and student/class.
3. Generate and print.

## Faculty and Academic Planning

### Faculty Management

Purpose:
- Basic faculty roster and profile maintenance

When to use:
- new faculty joining
- contact/department correction

How to use:
1. Open `Faculty Management`.
2. Add or review faculty records.
3. Save updates.

### Faculty HRM

Purpose:
- Full faculty profile and HR operations workspace

When to use:
- create extended faculty records
- maintain subject specialization
- review attendance, leaves, documents, salary snapshots

What to enter:
- designation
- department
- mobile/email
- employment type
- primary subject
- secondary subject
- subject specialization

How to use:
1. Open `Faculty HRM`.
2. Create or edit the faculty profile.
3. Save.

Expected result:
- Faculty becomes usable in timetable, lesson plan, and faculty attendance workflows.

Checks:
- subject fields are important for academic modules

### Faculty Leaves

Purpose:
- Leave application and approval

When to use:
- whenever faculty leave must be recorded formally

How to use:
1. Open `Faculty Leaves`.
2. Create or review leave requests.
3. Approve/reject as authorized.

### Faculty Payroll

Purpose:
- Salary and payroll handling

When to use:
- payroll cycle

How to use:
1. Open `Faculty Payroll`.
2. Select faculty.
3. Review adjustments, additions, deductions, and slips.
4. Generate slip.

### Faculty Profile 360

Purpose:
- Consolidated decision page for one faculty member

When to use:
- appraisal
- review meeting
- profile verification

How to use:
1. Open the faculty 360 page.
2. Load the faculty member.
3. Review linked history and profile summary.

### Document Vault

Purpose:
- Store and review faculty documents

When to use:
- onboarding
- renewals
- audits

How to use:
1. Open `Document Vault`.
2. Upload faculty document.
3. Tag document type and dates.
4. Save.

## Classroom Execution Pages

### Assignment Tracker

Purpose:
- Manage homework/classwork/assignment delivery

When to use:
- after classwork is assigned

How to use:
1. Open `Assignment Tracker`.
2. Select class, subject, and date.
3. Create assignment.
4. Track classwise and studentwise progress.

### Lessons Plan

Purpose:
- Daily faculty lesson planning and live execution logging

When to use:
- before class
- during class
- after class completion

What to enter:
- faculty
- date
- class
- section
- subject
- topic
- objective
- activity
- teaching aids
- homework
- next action

How to use:
1. Open `Lessons Plan`.
2. Create the lesson plan.
3. Save it.
4. Use the live register to:
   - start lesson
   - add note
   - mark partial
   - mark completed
   - skip

Expected result:
- Execution log is stored with timestamps and notes.

Checks:
- faculty, subject, class, and section should match the timetable where possible

### Timetable Builder

Purpose:
- Original timetable builder

When to use:
- only if you need the older workflow

Note:
- Prefer `Timetable Builder 2.0` for production use.

### Timetable Builder 2.0

Purpose:
- DB-backed timetable planning and publishing

When to use:
- timetable setup
- class/faculty/subject/room mapping
- generation and publishing

What to enter:
- classes
- rooms
- day cycle
- subjects
- constraints
- faculty
- class-subject-faculty mapping

How to use:
1. Open `Timetable Builder 2.0`.
2. Complete steps in order:
   - classes
   - classrooms
   - day cycle
   - subjects
   - constraints
   - faculty
   - mapping and generation
3. Generate timetable.
4. Save the timetable for each class-section.

Special tools:
- `Seed Demo Data`
- `Cleanup Demo`
- `Export JSON`
- `Import JSON`

Expected result:
- Saved timetable remains available after refresh.
- Lessons Plan can use published timetable references.

Checks:
- faculty expertise should match mapped subjects
- room type should match lab/theory needs
- section and class mapping should be correct before generate

## Parent and Communication

### Parent Management

Purpose:
- Manage parent records and student links

When to use:
- parent onboarding
- contact correction

How to use:
1. Open `Parent Management`.
2. Create or update parent record.
3. Link to the correct student(s).

### Parent Notifications

Purpose:
- Send targeted parent notices

When to use:
- fee reminder
- attendance alert
- circular
- meeting notice

How to use:
1. Open `Parent Notifications`.
2. Select audience.
3. Enter or choose message.
4. Send.

### Mega Communication

Purpose:
- Large-scale communication campaign page

When to use:
- bulk institutional communication

### SMS Bridge Console

Purpose:
- SMS dispatch and bridge monitoring

When to use:
- phone-linked SMS sending or queue troubleshooting

### Parent Dashboard

Purpose:
- Parent-facing home page

What parents should see:
- attendance
- fees
- marks
- notices

### Parent Login

Purpose:
- Parent authentication page

Use:
- parents login here before accessing their dashboard

## Campus Operations

### Visitor Management

Purpose:
- Register and track school visitors

When to use:
- front office visitor entry

What to enter:
- visitor name
- mobile
- purpose
- whom to meet
- visit time
- remarks

How to use:
1. Open `Visitor Management`.
2. Add visitor record.
3. Save.

### School Event Planner

Purpose:
- Plan school events and tasks

When to use:
- annual day
- independence day
- farewell
- exam event
- celebration or coordination event

How to use:
1. Open `Event Calendar View` to monitor events, readiness, and tasks.
2. Open `Event Management` to add new events, edit them, and assign tasks.
2. Create event.
3. Add date, owner, description, and tasks.
4. Track completion.

### Transport Management

Purpose:
- Vehicle, route, stop, and student transport management

When to use:
- route planning
- student transport assignment

How to use:
1. Create routes.
2. Add stops.
3. Add vehicles.
4. Assign transport to students.

Expected result:
- Student transport records can be reviewed route-wise.

## Setup and Maintenance

### School Setup

Purpose:
- Maintain school identity and master profile

When to use:
- first-time installation
- logo/address/contact updates

How to use:
1. Open `School Setup`.
2. Enter school name, address, contact, and logo.
3. Save.

### User Management

Purpose:
- Create ERP users and assign roles

When to use:
- new staff access
- password or role correction

How to use:
1. Open `User Management`.
2. Create user.
3. Assign role.
4. Save.
5. Test login.

Checks:
- user role must match actual responsibility

### Administration

Purpose:
- Administrative utilities and control area

When to use:
- system-level supervision

### Application Logs

Purpose:
- Inspect frontend/backend logs

When to use:
- error investigation
- support diagnosis

How to use:
1. Open `Application Logs`.
2. Review recent errors or request traces.

### Install

Purpose:
- Initial system installation

When to use:
- first setup only

### Reinstall / Repair Database

Purpose:
- Verify and repair schema safely

When to use:
- missing tables
- broken redirects caused by missing setup/schema
- post-upgrade repair

How to use:
1. Open repair/reinstall page carefully.
2. Use verification or repair options.
3. Do not use destructive actions without backup.

## AI and Insight Pages

### Academic Intelligence 3D

Purpose:
- Visual academic insight page

When to use:
- presentation
- management review
- advanced analysis

### AI Academic Intelligence

Purpose:
- Cross-module intelligence page

When to use:
- identify risk students
- combine signals from attendance, fees, admissions, operations, academics

## Recommended Real-Life Workflows

### New Admission Workflow

1. Create lead in `Admissions Pipeline`
2. Follow up and confirm
3. Add student in `Add Student`
4. Update/search in `Edit Student` if needed
5. Create fee structure and collect in `Fee Payment`
6. Add hostel/transport if required
7. Student appears in classwise and attendance pages

### Daily Faculty Workflow

1. Mark `Faculty Attendance`
2. Open `Timetable Builder 2.0` reference if needed
3. Open `Lessons Plan`
4. Start and complete lesson execution
5. Use `Assignment Tracker` if work is assigned

### Exam Result Workflow

1. Setup exam in `Mastering Exams`
2. Verify grade logic in `Mastering Grades`
3. Enter marks in `Exams & Marks`
4. Review in `Marks Analysis`
5. Publish through `Progress Report`

### Daily Office Workflow

1. Dashboard
2. Search student
3. Edit student if needed
4. Fee Payment
5. Visitor entry
6. Notifications

## Common Mistakes To Avoid

- adding duplicate students instead of editing existing records
- collecting fees before fee structure is checked
- entering marks before exam master and grade slabs are set
- assigning faculty without subject specialization
- generating timetable before complete mapping
- using deletion where deactivation or audit-safe correction is better

## Quick Troubleshooting

If a page loads but no data appears:
- check filters
- check academic year
- check class/section mapping
- check deactivated records

If a module behaves as if setup is missing:
- verify school profile exists
- verify user session
- run repair/setup verification

If timetable, lesson plan, or faculty pages do not align:
- verify faculty IDs
- verify subject mapping
- verify timetable was saved

## Related Documents

- `README.md`
- `docs/KNOWLEDGE_BASE.md`
- `docs/API_REFERENCE.md`
- `docs/STUDENT_ERP_TEST_CASES.md`
