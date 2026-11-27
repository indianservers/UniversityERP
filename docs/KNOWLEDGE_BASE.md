# ERP Knowledge Base

## Purpose

This document is the long-term orientation guide for both human developers and AI coding agents working in this repo.

Use it to answer:

- what each frontend page does
- which backend router powers it
- where major features live
- what to study before changing a module
- what data areas are safety-sensitive

## Environment

- Frontend local dev: `frontend/` via Vite
- Backend local API entrypoint: `backend/main.py`
- Local API base: `http://127.0.0.1:8000/api`
- Local frontend base: `http://localhost:5173`
- Main shared frontend helper: `frontend/common/common.js`
- Main DB config: `backend/db_config.json`
- Master DB config: `backend/master_db_config.json`

## Core Rules

- Version updates must not force reinstall for existing working schools.
- Schema updates should be additive: add tables, add columns, repair missing structures, do not wipe data.
- Student deletion is archive-first, not hard delete:
  `backend/EditStudent.py` now writes to `deleted_student_archive` and supports restore.
- Secure data transfer must only import ERP-created signed ZIP bundles:
  `frontend/SecureDataTransfer.html`
  `backend/AdminRouter.py`

## Study Order For New Contributors

1. Read `frontend/ProjectGuide.html` for quick orientation.
2. Read `frontend/common/common.js` to understand auth, shared API fetch, theme handling, and school branding injection.
3. Read `backend/main.py` to understand router registration and startup schema bootstrap.
4. Read the specific router and page pair you are changing.
5. Check `backend/database.py` if the change affects setup, schema, or persistent configuration.

## Frontend Page Map

### Entry and access

- `frontend/index.html`
  Main dashboard and module launcher.
  Powered by `frontend/index.js`.

- `frontend/Login.html`
  ERP login page.
  Powered by `frontend/Login.js` and `backend/AuthRouter.py`.

- `frontend/Install.html`
  First-run installer and setup flow.
  Powered by `frontend/Install.js` and `backend/SetupRouter.py`.

- `frontend/Reinstall.html`
  Repair/reinstall workflow for safe schema repair.
  Backed by `backend/SetupRouter.py` and `backend/database.py`.

### Student operations

- `frontend/addStudent.html`
  Add student admission, biodata, fee structure seeding, academic details, image save.
  JS: `frontend/addStudent.js`
  Backend: `backend/AddStudent.py`

- `frontend/editStudent.html`
  Search, edit, archive-delete, and undo restore student records.
  JS: `frontend/editStudent.js`
  Backend: `backend/EditStudent.py`

- `frontend/SearchStudent.html`
  Advanced student search with grid export and filters.
  JS: `frontend/SearchStudent.js`
  Backend: `backend/SearchStudentRouter.py`

- `frontend/ClasswiseView.html`
  Class and section directory with preview card.
  JS: `frontend/ClasswiseView.js`
  Backend: `backend/ClasswiseViewRouter.py`

- `frontend/StudentDetailedView.html`
  Deep student profile: demographics, attendance, marks, fee ledger, discipline, qualifications.
  JS: `frontend/StudentDetailedView.js`
  Backend: `backend/StudentDetailedViewRouter.py`

- `frontend/CertificateTemplates.html`
  Certificate template builder and preview.
  JS: `frontend/CertificateTemplates.js`
  Backend: `backend/TemplateRouter.py`

### Exams and academics

- `frontend/MasteringExams.html`
  Exam definition and setup.
  Backend: `backend/ExamsMarksRouter.py`

- `frontend/ExamsMarks.html`
  Marks entry and exam paper-level mark workflows.
  JS: `frontend/ExamsMarks.js`
  Backend: `backend/ExamsMarksRouter.py`

- `frontend/MasteringMarks.html`
  Mark mastery and detailed mark operations.
  Backend: `backend/ExamsMarksRouter.py`

- `frontend/MasteringGrades.html`
  Grade rules and grade distribution setup.
  Backend: `backend/ExamsMarksRouter.py`

- `frontend/ProgressReport.html`
  Printable progress reports using marks and attendance.
  JS: `frontend/ProgressReport.js`
  Backend: `backend/ProgressReportRouter.py`

- `frontend/StudentPerformance.html`
  Student performance analytics and detailed insight generation.
  JS: `frontend/StudentPerformance.js`
  Backend uses student/marks analysis endpoints.

- `frontend/Statistics.html`
  Institutional statistics:
  overview cards, text distribution grids, segment explorer, age-wise matrix, birthday finder.
  JS: `frontend/Statistics.js`
  Backend: `backend/StatisticsRouter.py`

### Attendance

- `frontend/StudentAttendance.html`
  Daily student attendance marking, reporting, export.
  JS: `frontend/StudentAttendance.js`
  Backend: `backend/StudentAttendanceRouter.py`

- `frontend/AttendanceAnalysis.html`
  Attendance analysis and summary visualizations.
  Backend reads attendance summary APIs.

- `frontend/FaceAttendanceViewer.html`
  Face attendance sync monitoring.
  Backend: `backend/FaceAttendanceRouter.py`

### Fees and finance

- `frontend/FeePayment.html`
  Fee collection, receipt, fee structure item operations, concessions, fines, refunds.
  JS: `frontend/FeePayment.js`
  Backend: `backend/FeePaymentRouter.py`

- `frontend/FeeReports.html`
  Fee reports and reporting filters.
  JS: `frontend/FeeReports.js`
  App entrypoint is still `backend/main.py`.

- `frontend/FeeMastering.html`
  Fee structure setup and related master data.
  Backend: `backend/FeePaymentRouter.py`

- `frontend/FeeIntelligence.html`
  Fee analytics / finance intelligence.

- `frontend/FeeAuditLog.html`
  Fee operation audit visibility.
  Backend: `backend/FeePaymentRouter.py`

### Communications

- `frontend/ParentNotifications.html`
  Parent notification management.
  JS: `frontend/AdminNotificationsUI.js`
  Backend: `backend/AdminNotificationsRouter.py`

- `frontend/MegaCommunication.html`
  Large-scale messaging workflows.
  Backend: `backend/MegaCommunicationRouter.py`

- `frontend/MessageTemplates.html`
  Communication template management.
  Backend: `backend/TemplateRouter.py`

- `frontend/SmsBridgeConsole.html`
  Mobile/SMS bridge queueing and device management.
  Backend: `backend/SmsBridgeRouter.py`

- `frontend/SmsApiSetup.html`
  SMS provider settings.
  Backend: `backend/IntegrationSettingsRouter.py`

- `frontend/WhatsAppApiSetup.html`
  WhatsApp integration settings.
  Backend: `backend/IntegrationSettingsRouter.py`

### Admin and maintenance

- `frontend/Administration.html`
  Main admin settings workspace for courses, sections, categories, school profile, and data wipe actions.
  JS: `frontend/Administration.js`
  Backend: `backend/AdminRouter.py`

- `frontend/UserManagement.html`
  Admin user create/update/delete.
  Backend: `backend/UserManagementRouter.py`

- `frontend/ApplicationLogs.html`
  Diagnostic log viewer.
  Backend: `backend/SystemLogsRouter.py`

- `frontend/DataTransfer.html`
  Older JSON data transfer tool.
  JS: `frontend/DataTransfer.js`
  Backend: `backend/AdminRouter.py`

- `frontend/SecureDataTransfer.html`
  New signed ZIP export/import page.
  Presets:
  `Export Students`
  `Students + Fee`
  `Students + Marks + Attendance + Fee`
  `Export All`
  `Custom Multi Export`
  JS: `frontend/SecureDataTransfer.js`
  Backend: `backend/AdminRouter.py`

### Faculty, transport, parent

- `frontend/FacultyHRM.html`
  Faculty HRM suite.
  Backend: `backend/FacultyHRMRouter.py`

- `frontend/FacultyManagement.html`
  Faculty management and master records.

- `frontend/FacultyAttendance.html`
  Faculty attendance.

- `frontend/FacultyPayroll.html`
  Faculty payroll.

- `frontend/FacultyProfile360.html`
  Faculty profile view.

- `frontend/TransportManagement.html`
  Routes, stops, buses, assignments.
  JS: `frontend/TransportManagement.js`
  Backend: `backend/TransportRouter.py`

- `frontend/ParentDashboard.html`
  Parent-facing dashboard.
  Backend: `backend/ParentRouter.py`

- `frontend/ParentManagement.html`
  Parent assignments and management.
  Backend: `backend/ParentRouter.py`

## Backend Router Map

- `backend/AuthRouter.py`
  Login, session verification, role-aware auth token signing, current user checks.

- `backend/SetupRouter.py`
  Install, reinstall, setup status, safe startup/repair decisions.

- `backend/AddStudent.py`
  Student admission create flow, import preview/save, image handling.

- `backend/EditStudent.py`
  Student search/get/update, archive delete, restore.

- `backend/SearchStudentRouter.py`
  Search filters and advanced student search APIs.

- `backend/ClasswiseViewRouter.py`
  Class and section student list APIs.

- `backend/StudentDetailedViewRouter.py`
  Full student profile data.

- `backend/StatisticsRouter.py`
  Dashboard stats, course-section stats, birthdays, age-wise matrix.

- `backend/ExamsMarksRouter.py`
  Exams list, papers, total papers, marks list, marks save, grade-related academic flows.

- `backend/ProgressReportRouter.py`
  Progress report generation with marks plus attendance.

- `backend/StudentAttendanceRouter.py`
  Attendance day save/load, summaries, absentees, monthly attendance updates.

- `backend/FeePaymentRouter.py`
  Fee payment, receipt, structure, fines, concessions, transactions, refund, audit.

- `backend/AdminRouter.py`
  Admin settings, school profile, old JSON transfer, secure ZIP transfer.

- `backend/TemplateRouter.py`
  Template and certificate data.

- `backend/IntegrationSettingsRouter.py`
  SMS and WhatsApp settings.

- `backend/TransportRouter.py`
  Routes, stops, buses, student transport assignments.

- `backend/MegaCommunicationRouter.py`
  Large broadcast communication workflows.

- `backend/SmsBridgeRouter.py`
  SMS device and bridge operations.

- `backend/SystemLogsRouter.py`
  Application log visibility.

- `backend/ParentRouter.py`
  Parent authentication-facing operations, mappings, parent admin actions.

- `backend/FacultyHRMRouter.py`
  Faculty attendance, leave, payroll, HR structures.

- `backend/FaceAttendanceRouter.py`
  Face attendance sync and related tracking.

## Sensitive Data Areas

- Student core data:
  `studfulldetails`
  `studacademicdetails`
  `studentimages`

- Fee data:
  `fees_studentfeesstructure`
  `fees_feestransactions`
  `fees_account2`
  `fee_consessions`

- Exam data:
  `Exams_Marks`
  `Exams_PD_Exams_List`
  `Exams_PD_PaperNamesAndMaxPassMarks`
  `Exams_PD_Total_Papers`

- Attendance data:
  `stud_attendance_course`
  `stud_attendance_abscents`
  `attendance_monthlyattendance_course`
  `attendance_monthlyattendance_student`

- Auth and admin:
  `ERP_Users`
  `ERP_Sessions`
  master DB school registry data

## Operational Notes

- Search page grid order was intentionally changed to:
  `ID`, `Student Name`, `Class`, `Section`, `Mobile No`, `Father Name`, `Mother Name`, then remaining columns.

- Search page should keep only top branding, not duplicate mid-page branding.

- Existing pages with custom top header should not also receive the injected school frame from `common.js`.

- Setup redirection should happen only for true first-run cases, not ordinary version upgrades.

- Secure import/export now uses signed ZIP manifests. Do not weaken that flow by allowing arbitrary JSON import.

## When Changing A Module

- Identify the frontend page.
- Identify the matching JS file.
- Identify the backend router.
- Check if the page uses shared helpers from `common/common.js`.
- Check whether the module touches install/setup, schema bootstrap, or role rules.
- If the module writes student or fee data, protect existing records first.
