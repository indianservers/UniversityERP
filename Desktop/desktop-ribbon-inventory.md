# Desktop ribbon and web page inventory

This inventory follows the WinForms destination registrations in `Shell/ModuleNavigation.cs`; some destinations are not displayed on the ribbon. Same-name HTML matches are candidates until their navigation and behavior are reviewed. A form class or Designer file alone provides no runtime verification. Action notes, Python traces, and dependencies for Administration and Exam Seating live in [the parity checklist](desktop-parity-checklist.md).


The first pass found 145 registrations, including 137 placeholders and eight forms with native implementations at the time of capture. It found 126 candidate web mappings. Web-only and deferred scope remains under review.

## Shell

- **DashboardForm** · `index.html` · `Shell/DashboardForm.cs` · form present · action verification pending.

## Onboarding

The Admissions ribbon tab and the Admissions group under Students are removed; their destinations remain registered for existing navigation.

- **CollegeSignup** · `CollegeSignup.html` · `Onboarding/CollegeSignup.cs` · placeholder · action verification pending · source reference: CollegeSignupRouter.py · hosted public onboarding and billing, scope review pending.
- **SignupStatus** · `SignupStatus.html` · `Onboarding/SignupStatus.cs` · placeholder · action verification pending · source reference: CollegeSignupRouter.py · hosted signup and billing, scope review pending.
- **SignupTerms** · `SignupTerms.html` · `Onboarding/SignupTerms.cs` · placeholder · action verification pending · source reference: static policy.

## Students

- **StudentDashboard** · `Students/StudentDashboard.cs` · implemented · integrated Release ribbon verified local academic year and legacy attendance totals · Visual Studio Designer rendered the form · web mapping and remaining actions require verification.
- **AdvancedDashboard** · `AdvancedHome.html` · `Students/AdvancedDashboard.cs` · placeholder · action verification pending · source reference: StatisticsRouter.py (dashboard data path to confirm).
- **StudentOverviewDashboard** · `HomePage2.html (candidate)` · `Students/StudentOverviewDashboard.cs` · placeholder · action verification pending.
- **StudentOperationsDashboard** · `HomePage3.html (candidate)` · `Students/StudentOperationsDashboard.cs` · placeholder · action verification pending.
- **StudentStatistics** · `Statistics.html` · `Students/StudentStatistics.cs` · native Overview, Segment Explorer, Text Statistics, Age-wise Matrix and Birthday Finder verified in isolated ribbon QA · original Designer layout checked · authenticated browser comparison and CSV verified · Operations metrics, charts and recent activity verified in native ribbon and authenticated browser · Designer opened with Operations tab header visible · Academics and Admissions verified in isolated ribbon and authenticated browser · Campus & System verified in native ribbon and authenticated browser · Action Center native ribbon and authenticated browser verified, including local CSV and Print Preview · command CSV 51 keys matched and Overview class/section scope verified · host-specific metrics and remaining Designer panel inspection open · source reference: StatisticsRouter.py, SearchStudentRouter.py.
- **SearchStudent** · `SearchStudent.html` · `Students/SearchStudent.cs` · native filters and table · QA ribbon search and reset verified · source reference: SearchStudentRouter.py.
- **AddStudent** · `addStudent.html` · `Students/AddStudent.cs` · native setup readiness and core registration with fee assignment verified · optional fields and imports pending · source reference: AddStudent.py.
- **EditStudent** · `editStudent.html` · `Students/EditStudent.cs` · native editor, photos, qualifications, insurance, archive and restore · isolated ribbon and Designer checks recorded · broader browser and related-table verification remain open · source reference: EditStudent.py.
- **StudentDetailedView** · `StudentDetailedView.html` · `Students/StudentDetailedView.cs` · native profile with local MySQL identity, attendance, marks, fees and history tabs · Designer, isolated navigation and multi-exam analysis verified · remaining browser comparison pending · source reference: StudentDetailedViewRouter.py, StudentWellbeingRouter.py, ProgressReportRouter.py.
- **ClasswiseView** · `ClasswiseView.html` · `Students/ClasswiseView.cs` · native roster, lookup and seven comparison panels verified in isolated ribbon QA · main form opened in Designer · browser roster, profile and marks requests verified · remaining roster signal inputs and comparison overlay Designer inspection open · source reference: ClasswiseViewRouter.py, SearchStudentRouter.py, ProgressReportRouter.py.
- **BrowserStudents** · `BrowserStudents.html` · `Students/BrowserStudents.cs` · native class tree, student roster and identity preview · isolated ribbon verification passed · source reference: ClasswiseViewRouter.py, StudentDetailedViewRouter.py.
- **SchoolPromotion** · `SchoolPromotion.html` · `Students/SchoolPromotion.cs` · native options, roster, decision editing and history · Designer, isolated ribbon decision batch, rejection, cancel and reopen verified · live browser four-decision batch compared · source reference: SchoolPromotionRouter.py.
- **AdmissionsPipeline** · `AdmissionsPipeline.html` · `Students/AdmissionsPipeline.cs` · native leads register, follow-up history and editor, archive, restore and permanent delete · local browser filter comparison, offline Release ribbon, disposable MySQL and Designer checks recorded · lead creation and editing, Closing Desk outcomes and conversion are implemented and verified in local browser and offline Release checks · stage board, follow-up queue, analytics, closing reports and lead timeline have browser and offline Release checks recorded · contact destinations match the browser and the Designer renders the shortcuts · external handoff remains unverified · source reference: CampusOperationsRouter.py, AdminRouter.py, AddStudent.py.
- **CollegeAcademics** · `CollegeAcademics.html` · `Students/CollegeAcademics.cs` · placeholder · action verification pending · source reference: CollegeAcademicsRouter.py, CollegeExamWorkspaceRouter.py.
- **CollegeDepartmentReports** · `CollegeDepartmentReports.html` · `Students/CollegeDepartmentReports.cs` · native read-only cohort report · isolated ribbon filters, sixteen columns, placement counts and CSV verified · final Release and dangling registration regression passed · Designer opened · placement edits and HOD role scope open · source reference: CollegeOperationsRouter.py.
- **CollegeAcademicSetup** · `CollegeAcademicSetup.html` · `Students/CollegeAcademicSetup.cs` · native curriculum, subject and lab batch setup · v5 ribbon verified creation, filtering, validation and persistence · source reference: CollegeAcademicsRouter.py, CollegeExamWorkspaceRouter.py.
- **CollegeMasteringExams** · `CollegeMasteringExams.html` · `Students/CollegeMasteringExams.cs` · native offering list, creation and assessment editor · Release ribbon verified filters, validation, save, lock states, internal marks JSON and selected-sitting navigation · full Designer and remaining workflow checks are open · source reference: CollegeAcademicsRouter.py.
- **CollegeMasteringGrades** · `CollegeMasteringGrades.html` · `Students/CollegeMasteringGrades.cs` · native Grade bands entry reusing the assessment editor · Release ribbon verified initial tab, threshold save and audit · Designer verification remains open · source reference: CollegeAcademicsRouter.py.
- **CertificateTemplates** · `CertificateTemplates.html` · `Students/CertificateTemplates.cs` · native catalog with twelve built-ins and saved local templates · Release ribbon verified filters, preview, individual and bulk issue, class/section scope, paging and PDF export · full editor and issued-record reopen remain open · source reference: TemplateRouter.py, CertificateRecordsRouter.py, TransferCertificateRouter.py.
- **StudentSupport** · `StudentSupport.html` · `Students/StudentSupport.cs` · native read-only register · offline Release ribbon and authenticated filter API matched · editing, lifecycle writes, history, calendar, parent summary and Designer remain open · source reference: StudentSupportRouter.py.
- **TransferCertificate** · `TransferCertificate.html` · `Students/TransferCertificate.cs` · native issue, register, bulk review, settings and print workflows · Release ribbon and isolated MySQL checks recorded, including the Include checkbox and batch printing · main and details Designer surfaces visually verified · browser bulk issuance and roster side effects compared · popup Designer, optional print fields and remaining individual browser comparisons open · source reference: TransferCertificateRouter.py.
- **HostelManagement** · `HostelManagement.html` · `Students/HostelManagement.cs` · placeholder · action verification pending · source reference: HostelWorkspace.py, CampusOperationsRouter.py.
- **GrievanceManagement** · `GrievanceManagement.html` · `Students/GrievanceManagement.cs` · placeholder · action verification pending · source reference: StudentWellbeingRouter.py.

## Attendance

- **CollegeSubjectAttendance** · `CollegeSubjectAttendance.html` · `Attendance/CollegeSubjectAttendance.cs` · native scheduled attendance marking · isolated ribbon, authenticated browser and exact shared Release verified · Designer opened · delegated faculty access open · source reference: CollegeAcademicsRouter.py.
- **CollegeFacultyAttendanceAccess** · `CollegeFacultyAttendanceAccess.html` · `Attendance/CollegeFacultyAttendanceAccess.cs` · native read-only subject marking permissions · Release ribbon and authenticated browser verified assignment rows and navigation · Visual Studio Designer verified · grant and revoke deferred with ERP role management · source reference: CollegeAcademicsRouter.py.
- **ClassAttendance** · `ClassAttendance.html` · `Attendance/ClassAttendance.cs` · native working-day calendar and monthly totals · v5 ribbon verified saves, reopen, month approval, CSV/XLSX import, CSV/XLSX/ICS/PDF export and print cancellation · source reference: InstituteWorkingDaysRouter.py, StudentAttendanceRouter.py.
- **StudentAttendance** · `StudentAttendance.html` · `Attendance/StudentAttendance.cs` · native Month-wise pane · isolated MySQL and ribbon load, search, and undo verified · source reference: StudentAttendanceRouter.py.
- **CollegeAttendanceAlerts** · `CollegeAttendanceAlerts.html` · `Attendance/CollegeAttendanceAlerts.cs` · native threshold warnings and case review · Release ribbon and authenticated browser verified alert thresholds, weekly summary, mentor note save and history · Visual Studio Designer opened both forms · parent campaign handoff and delegated ERP role authorization remain open · source reference: CollegeOperationsRouter.py.
- **AttendanceAbsenteesShare** · `AttendanceAbsenteesShare.html` · `Attendance/AttendanceAbsenteesShare.cs` · native summary, selection, composition, history, text outputs and local drafts verified in isolated ribbon QA · staff sharing, saved templates, scheduling, printing and browser comparison remain open · source reference: StudentAttendanceRouter.py, InstituteWorkingDaysRouter.py, AdminRouter.py, ParentRouter.py, MegaCommunicationRouter.py.
- **CollegeSubjectAttendanceReport** · `CollegeSubjectAttendanceReport.html` · `Attendance/CollegeSubjectAttendanceReport.cs` · native five-view report · corrected Designer layout verified · isolated ribbon core and authenticated browser verified · session CSV byte match · native student history and three navigation controls verified · policy/decision editing and delegated access open · source reference: CollegeAcademicsRouter.py.
- **CollegeAttendanceMappings** · `CollegeAttendanceMappings.html` · `Attendance/CollegeAttendanceMappings.cs` · native read-only mappings and Portal HOD assignments · Release ribbon verified all responsibilities, scope labels, refresh, empty schema and navigation to Subject marking permissions · grant and revoke deferred with ERP role management · source reference: CollegeAcademicsRouter.py.
- **AttendanceAnalysis** · `AttendanceAnalysis.html` · `Attendance/AttendanceAnalysis.cs` · native monthly overview and student grids · isolated ribbon verification passed · period rollup, date range, detail and export pending · source reference: StudentAttendanceRouter.py, attendance_analysis_totals.py.
- **AttendanceIntelligence** · `AttendanceIntelligence.html` · `Attendance/AttendanceIntelligence.cs` · native analytics, follow-ups, correction requests and review queue · Release ribbon verified analytics, exports, follow-up and correction writes, audit evidence and paging · native approval and rejection depend on independently authenticated ERP reviewer identity · source reference: AttendanceIntelligenceRouter.py.
- **FaceAttendanceViewer** · `FaceAttendanceViewer.html` · `Attendance/FaceAttendanceViewer.cs` · placeholder · action verification pending · source reference: FaceAttendanceRouter.py, FacultyHRMRouter.py.
- **TransportManagement** · `TransportManagement.html` · `Attendance/TransportManagement.cs` · native local route, stop, bus and student assignment maintenance · Release ribbon verified validation, capacity, dependent-record protection and persistence · four Designer tabs opened and authenticated web comparison ran · live GPS and parent portal remain deferred · source reference: TransportRouter.py.
- **FaceAttendanceSyncSettings** · `FaceAttendanceSyncSettings.html` · `Attendance/FaceAttendanceSyncSettings.cs` · placeholder · action verification pending · source reference: FaceAttendanceRouter.py · remote sync deferred.

## Fees

- **FeePayment** · `FeePayment.html` · `Fees/FeePayment.cs` · form present · see parity checklist · source reference: FeePaymentRouter.py, StudentDetailedViewRouter.py, AdminRouter.py.
- **WhatsAppFeeDesk** · `WhatsAppFeeDesk.html` · `Fees/WhatsAppFeeDesk.cs` · implemented · Release ribbon and Designer verified · source reference: FeePaymentRouter.py, StudentDetailedViewRouter.py, AdminRouter.py · browser ledger and footer navigation verified · roster thumbnails differ.
- **FeeReports** · `FeeReports.html` · `Fees/FeeReports.cs` · form present · see parity checklist · source reference: main.py (/frmFeesReport) · Designer verified, with report generation, exports and local reminder drafts checked on QA data. See the parity checklist for each report action.
- **FeeIntelligence** · `FeeIntelligence.html` · `Fees/FeeIntelligence.cs` · native ledger views and exports · isolated ribbon checks passed · source reference: FeeIntelligenceRouter.py, FeePaymentRouter.py.
- **FeeAuditLog** · `FeeAuditLog.html` · `Fees/FeeAuditLog.cs` · native audit views · populated QA ribbon checks, export and Designer verified · source reference: FeeAuditAnalytics.py, FeePaymentRouter.py.
- **FeeMastering** · `FeeMastering.html` · `Fees/FeeMastering.cs` · form present · see parity checklist · source reference: FeePaymentRouter.py.
- **PaymentGatewaySetup** · `PaymentGatewaySetup.html` · `Fees/PaymentGatewaySetup.cs` · placeholder · action verification pending · source reference: IntegrationSettingsRouter.py · gateway integration requires external service.

## Exams

- **AcademicIntelligence3D** · `AcademicIntelligence3D.html` · `Exams/AcademicIntelligence3D.cs` · authenticated browser workspace · Release ribbon launch target verified.
- **AIAcademicIntelligence** · `AIAcademicIntelligence.html` · `Exams/AIAcademicIntelligence.cs` · authenticated browser workspace · Release ribbon launch target verified.
- **CollegeExamAnalysis** · `CollegeExamAnalysis.html` · `Exams/CollegeExamAnalysis.cs` · native published-result analysis and student paging · Designer opened · isolated ribbon and authenticated browser passed including published-source regression · student academic history link and workflow remain open · source reference: CollegeExamWorkspaceRouter.py.
- **MarksAnalysis** · `MarksAnalysis.html` · `Exams/MarksAnalysis.cs` · implemented · integrated Release ribbon verified class/section, local exam and student selection, and populated comparison · Visual Studio Designer rendered the form · output and remaining actions require verification.
- **StudentPerformance** · `StudentPerformance.html` · `Exams/StudentPerformance.cs` · native year/class/section/student and multi-exam selection, detailed marks and overview totals · isolated Release ribbon and authenticated endpoint comparison passed · advanced analytics, exports, and Designer remain open.
- **ClasswiseAnalysis** · `ClasswiseAnalysis.html` · `Exams/ClasswiseAnalysis.cs` · native cohort trends, rankings and reports · integrated Release, Designer and isolated ribbon verified · full authenticated browser interaction open · source reference: ExamsMarksRouter.py.
- **CollegeMarksEntry** · `CollegeMarksEntry.html` · `Exams/CollegeMarksEntry.cs` · native sitting roster and draft marks entry · v5 ribbon verified validation, read-only states, draft persistence and concurrent batch rollback · review, approval and publication remain in the web workflow · source reference: CollegeExamWorkspaceRouter.py.
- **CollegeExamApplications** · `CollegeExamApplications.html` · `Exams/CollegeExamApplications.cs` · authenticated browser workspace · Release ribbon launch target verified.
- **CollegeResultPublication** · `CollegeResultPublication.html` · `Exams/CollegeResultPublication.cs` · native results register and row transitions · authenticated browser and Release ribbon verified Review, Return to draft, Approve and Publish · offline fee receipt and COE guards plus audit verified · native authenticated signed import and affiliated public release verified.
- **HallTickets** · `HallTickets.html` · `Exams/HallTickets.cs` · native generation, history and output · Designer opened · current integrated Release ribbon passed generation, saved batch reload, PDF, CSV and Print Preview · saved Maker designs, Parent Portal sharing and QR verified · WhatsApp, physical printing and generated Maker variants open · source reference: HallTicketsRouter.py.
- **ClassExamMarks** · `ClassExamMarks.html` · `Exams/ClassExamMarks.cs` · native class results browser · Designer and isolated ribbon passed, including filters, ranking, CSV, PDF and Print Preview · exam and subject drilldowns, five chart types, expanded view, and PNG/CSV verified · latest Designer surfaces and remaining browser parity open · source reference: ExamsMarksRouter.py.
- **ExaminationOffice** · `COE.html` · `Exams/ExaminationOffice.cs` · authenticated browser workspace · Release ribbon launch target verified.
- **ExaminationOfficeLogin** · `COELogin.html` · `Exams/ExaminationOfficeLogin.cs` · authenticated browser workspace · Release ribbon launch target verified.
- **MasteringExams** · `MasteringExams.html` · `Exams/MasteringExams.cs` · native class/year, default paper count, exam list and configuration · Designer opened · core isolated ribbon verified default, add, validation, subject save, rename and duplicate · Undo, scoped delete and selected-apply preview verified · subject templates and Excel paste verified · device draft recovery and stale-save protections verified · latest Designer surfaces open · source reference: ExamsMarksRouter.py.
- **MasteringMarks** · `MasteringMarks.html` · `Exams/MasteringMarks.cs` · native marksheet and tools · isolated ribbon verified loading, filtering, edits, bulk absence, undo/redo, save/reopen, rollback/retry, copy previous exam, Excel template/import/validation, history and submission · approved and locked read-only views verified · authenticated approval, locking and reopening verified · remaining bulk actions and Designer verification open.
- **MasteringGrades** · `MasteringGrades.html` · `Exams/MasteringGrades.cs` · native grade-rule setup, list and grade-band preview · Designer and browser save/duplicate verified · native ribbon verified scoped save/edit, duplicate, apply-all, delete, validation, reset and reload · grade distribution shown as bands · source reference: ExamsMarksRouter.py.
- **ProgressReport** · `ProgressReport.html` · `Exams/ProgressReport.cs` · native Student, Section and Class reports with attendance · Academic Classic, Subject Rows + Multi-Exam Columns and With Charts preview and PDF verified in isolated ribbon QA · chart controls verified in Designer · ten chart types, chart placement, monochrome, class-average switch and four core print sections verified through native Save As · remaining print settings and delivery open · source reference: ProgressReportRouter.py.

## College

- **CollegeApprovals** · `CollegeApprovals.html` · `College/CollegeApprovals.cs` · placeholder · action verification pending.
- **CollegePortal** · `CollegePortal.html` · `College/CollegePortal.cs` · placeholder · action verification pending.
- **CollegePromotion** · `CollegePromotion.html` · `College/CollegePromotion.cs` · placeholder · action verification pending.
- **CollegeTermRegistration** · `CollegeTermRegistration.html` · `College/CollegeTermRegistration.cs` · placeholder · action verification pending.
- **CollegeUniversitySubjectMappings** · `CollegeUniversitySubjectMappings.html` · `College/CollegeUniversitySubjectMappings.cs` · placeholder · action verification pending.

## Faculty

- **FacultyManagement** · `FacultyManagement.html` · `Faculty/FacultyManagement.cs` · native registry, filters, paging, profile preview and bulk update verified in isolated ribbon QA · Excel, PDF and CSV/XLSX/XLS import verified in isolated ribbon QA · registry and Import Designer passed · browser import preview and save compared · other Faculty Designer surfaces remain open · source reference: Faculty HRM list route.
- **FacultyRegistration** · `FacultyRegistration.html` · `Faculty/FacultyRegistration.cs` · native Basic Details, Education, Specialization & Skills, Certifications, Publications and Experience during registration · Release ribbon and authenticated browser verified validation and persistence · Designer verified · editing academic records after creation, remaining academic steps, photo, attachments, and drafts remain open · source reference: FacultyHRMRouter.py.
- **FacultyHRM** · `FacultyHRM.html` · `Faculty/FacultyHRM.cs` · placeholder · action verification pending.
- **FacultyAttendance** · `FacultyAttendance.html` · `Faculty/FacultyAttendance.cs` · placeholder · action verification pending · source reference: FacultyHRMRouter.py, FacultyAttendanceWorkflowRouter.py.
- **FacultyLeaves** · `FacultyLeaves.html` · `Faculty/FacultyLeaves.cs` · placeholder · action verification pending.
- **FacultyPayroll** · `FacultyPayroll.html` · `Faculty/FacultyPayroll.cs` · placeholder · action verification pending.
- **AssignmentTracker** · `AssignmentTracker.html` · `Faculty/AssignmentTracker.cs` · placeholder · action verification pending.
- **TeacherMeetings** · `TeacherMeetings.html` · `Faculty/TeacherMeetings.cs` · placeholder · action verification pending.
- **LessonsPlan** · `LessonsPlan.html` · `Faculty/LessonsPlan.cs` · placeholder · action verification pending.
- **FacultyHRMSetup** · `FacultyHRMSetup.html` · `Faculty/FacultyHRMSetup.cs` · placeholder · action verification pending.

## Faculty360

- **FacultyProfile360** · `FacultyProfile360.html` · `Faculty360/FacultyProfile360.cs` · placeholder · action verification pending.
- **FacultyDocumentVault** · `FacultyDocumentVault.html` · `Faculty360/FacultyDocumentVault.cs` · placeholder · action verification pending.
- **FacultyHRMProfile360** · `FacultyHRMProfile360.html` · `Faculty360/FacultyHRMProfile360.cs` · native local faculty snapshot · Release ribbon and Designer verified · populated browser fixture matched attendance, leave, payroll and document data · paid/LOP classification, full timeline and Drive remain open.

## Administration

- **Administration** · `Administration.html` · `Administration/Administration.cs` · form present · see parity checklist · source reference: AdminRouter.py, AdminNotificationsRouter.py, HostelWorkspace.py, LibraryRouter.py.
- **UserManagement** · `UserManagement.html` · `Administration/UserManagement.cs` · placeholder · action verification pending · source reference: UserManagementRouter.py · user and role management deferred.
- **VisitorManagement** · `VisitorManagement.html` · `Administration/VisitorManagement.cs` · form present · action verification pending · source reference: CampusOperationsRouter.py.
- **ProjectGovernance** · `ProjectGovernance.html` · `Administration/ProjectGovernance.cs` · placeholder · action verification pending · source reference: ProjectGovernanceRouter.py.
- **AdminResetCenter** · `AdminResetCenter.html` · `Administration/AdminResetCenter.cs` · placeholder · action verification pending · source reference: AdminResetCenterRouter.py.
- **ProjectGuide** · `ProjectGuide.html` · `Administration/ProjectGuide.cs` · placeholder · action verification pending · source reference: static reference.
- **InstituteLogin** · `Login.html` · `Administration/InstituteLogin.cs` · placeholder · action verification pending · source reference: AuthRouter.py · desktop sign-in deferred.
- **ApplicationUsage** · `Usage.html` · `Administration/ApplicationUsage.cs` · placeholder · action verification pending · source reference: UsageRouter.py · hosted usage and billing deferred.
- **ExamSeatingArrangement** · `ExamSeating.html` · `Administration/ExamSeatingArrangement.cs` · form present · see parity checklist · source reference: ExamSeatingRouter.py, exam_seating.py.
- **SchoolEventPlanner** · `SchoolEventPlanner.html` · `Administration/SchoolEventPlanner.cs` · placeholder · action verification pending · source reference: CampusOperationsRouter.py.
- **SchoolEventPlannerManage** · `SchoolEventPlannerManage.html` · `Administration/SchoolEventPlannerManage.cs` · placeholder · action verification pending · source reference: CampusOperationsRouter.py.
- **TimetableBuilder** · `TimetableBuilder.html` · `Administration/TimetableBuilder.cs` · placeholder · action verification pending · source reference: frontend solver and localStorage.
- **CollegeTimetableAttendance** · `CollegeTimetableAttendance.html` · `Administration/CollegeTimetableAttendance.cs` · placeholder · action verification pending · source reference: CollegeOperationsRouter.py, CollegeAcademicsRouter.py.
- **TimetableBuilder2** · `TimetableBuilder2.html` · `Administration/TimetableBuilder2.cs` · placeholder · action verification pending · source reference: TimetableBuilderV2Router.py.
- **InstituteSetup** · `SetUpSchoolDetails.html` · `Administration/InstituteSetup.cs` · placeholder · action verification pending · source reference: AdminRouter.py.
- **ApplicationLogs** · `ApplicationLogs.html` · `Administration/ApplicationLogs.cs` · placeholder · action verification pending · source reference: SystemLogsRouter.py, AdminRouter.py.
- **DataTransfer** · `DataTransfer.html` · `Administration/DataTransfer.cs` · placeholder · action verification pending · source reference: AdminRouter.py.
- **ImportFromExcel** · `ImportFromExcel.html` · `Administration/ImportFromExcel.cs` · native workbook template, preview and transactional import · isolated ribbon and Designer checks recorded · browser comparison remains open · source reference: AddStudent.py.
- **DocumentLibrary** · `DocumentLibrary.html` · `Administration/DocumentLibrary.cs` · placeholder · action verification pending · source reference: DriveDocumentsRouter.py · Google Drive OAuth, storage, and sharing deferred.
- **GoogleDriveDocuments** · `GoogleDriveDocuments.html` · `Administration/GoogleDriveDocuments.cs` · placeholder · action verification pending · source reference: DriveDocumentsRouter.py · remote Drive integration deferred.
- **SecureDataTransfer** · `SecureDataTransfer.html` · `Administration/SecureDataTransfer.cs` · placeholder · action verification pending · source reference: AdminRouter.py.
- **VisualAssetLibrary** · `VisualAssetLibrary.html` · `Administration/VisualAssetLibrary.cs` · placeholder · action verification pending · source reference: static asset browser.

## Settings

- **DatabaseSettingsForm** · web mapping pending · `Settings/DatabaseSettingsForm.cs` · form present · action verification pending · source reference: local DatabaseSettings.
- **DatabaseInstallation** · `Install.html` · `Settings/DatabaseInstallation.cs` · placeholder · action verification pending · source reference: SetupRouter.py.
- **DatabaseReinstallation** · `Reinstall.html` · `Settings/DatabaseReinstallation.cs` · placeholder · action verification pending · source reference: SetupRouter.py.

## Communication

- **SmsBridgeConsole** · `SmsBridgeConsole.html` · `Communication/SmsBridgeConsole.cs` · placeholder · action verification pending · source reference: SmsBridgeRouter.py · requires external Android bridge.
- **WhatsAppWebCommunication** · `WhatsAppWebCommunication.html` · `Communication/WhatsAppWebCommunication.cs` · native local inbox · Release ribbon, Designer and live browser verified search, unread filtering and paging · native cached attachment Save As verified · linking mutations and campaign tools remain open, live provider delivery deferred · source reference: WhatsAppInboxRouter.py.
- **MegaCommunication** · `MegaCommunication.html` · `Communication/MegaCommunication.cs` · native Absentees, Greetings, Fee Reminders and Exam Results verified in isolated ribbon QA · local drafts and initial Designer passed · latest campaign Designer, college campaigns and delivery remain open · source reference: MegaCommunicationRouter.py, TemplateRouter.py, AdminNotificationsRouter.py, ParentRouter.py.
- **MessageQueue** · `MessageQueue.html` · `Communication/MessageQueue.cs` · native list, filters, mobile edits, selected deletion and Waiting Queue Health · Release ribbon, Designer and browser verified queue metrics · provider delivery remains deferred · source reference: MegaCommunicationRouter.py.
- **TelegramBotConnector** · `TelegramBotConnector.html` · `Communication/TelegramBotConnector.cs` · placeholder · action verification pending · source reference: TelegramBotRouter.py · live Telegram network integration is external.
- **WhatsAppConnect** · `WhatsAppConnect.html` · `Communication/WhatsAppConnect.cs` · placeholder · action verification pending · source reference: WhatsAppOnboardingRouter.py · Meta onboarding and webhooks are external.
- **MessageTemplates** · `MessageTemplates.html` · `Communication/MessageTemplates.cs` · native editor · isolated ribbon create, update, delete, preview, four channels and reopen verified · Designer recheck passed · source reference: TemplateRouter.py.
- **SmsApiSetup** · `SmsApiSetup.html` · `Communication/SmsApiSetup.cs` · placeholder · action verification pending · source reference: IntegrationSettingsRouter.py · external delivery and gateway verification deferred.
- **WhatsAppApiSetup** · `WhatsAppApiSetup.html` · `Communication/WhatsAppApiSetup.cs` · placeholder · action verification pending · source reference: WhatsAppOnboardingRouter.py · Meta API onboarding and webhooks are external.
- **ParentManagement** · `ParentManagement.html` · `Communication/ParentManagement.cs` · placeholder · action verification pending · source reference: ParentRouter.py · account management and outbound credential delivery deferred.
- **ParentLogin** · `ParentLogin.html` · `Communication/ParentLogin.cs` · placeholder · action verification pending · source reference: AuthRouter.py, ParentRouter.py.
- **ParentLoginEntry** · `ParentLogin.html` · `Communication/ParentLoginEntry.cs` · placeholder · action verification pending · source reference: AuthRouter.py, ParentRouter.py.
- **ParentDashboard** · `ParentDashboard.html` · `Communication/ParentDashboard.cs` · placeholder · action verification pending · source reference: ParentRouter.py.
- **ParentDashboardEntry** · `ParentDashboard.html` · `Communication/ParentDashboardEntry.cs` · placeholder · action verification pending · source reference: ParentRouter.py.

## Inventory

- **PettyCashbook** · `Cashbook.html` · `Inventory/PettyCashbook.cs` · placeholder · action verification pending.
- **InventoryCollections** · `InventoryCollections.html` · `Inventory/InventoryCollections.cs` · implemented · posting or settlement workflow and ribbon register verified against local MySQL · source reference: inventory_cash.py.
- **InventoryInvoices** · `InventoryInvoices.html` · `Inventory/InventoryInvoices.cs` · implemented · posting or settlement workflow and ribbon register verified against local MySQL · source reference: inventory_cash.py.
- **InventoryPayments** · `InventoryPayments.html` · `Inventory/InventoryPayments.cs` · implemented · posting or settlement workflow and ribbon register verified against local MySQL · source reference: inventory_cash.py.
- **InventorySales** · `InventorySales.html` · `Inventory/InventorySales.cs` · implemented · posting or settlement workflow and ribbon register verified against local MySQL · source reference: inventory_cash.py.
- **InventoryOverview** · `Inventory.html` · `Inventory/InventoryOverview.cs` · implemented · catalog creation and item management verified in the Release ribbon against local MySQL · source reference: InventoryRouter.py.
- **InventoryAudit** · `InventoryAudit.html` · `Inventory/InventoryAudit.cs` · implemented · Release ribbon, MySQL scope, search, paging, refresh and Excel export verified · source reference: InventoryWorkspace.py.
- **InventoryCategories** · `InventoryCategories.html` · `Inventory/InventoryCategories.cs` · implemented · catalog creation and item management verified in the Release ribbon against local MySQL · source reference: InventoryRouter.py.
- **InventoryDrafts** · `InventoryDrafts.html` · `Inventory/InventoryDrafts.cs` · placeholder · action verification pending.
- **InventoryIssues** · `InventoryIssues.html` · `Inventory/InventoryIssues.cs` · implemented · Release ribbon and local MySQL workflow verified against the web API handler · source reference: inventory_cash.py.
- **InventoryMovements** · `InventoryMovements.html` · `Inventory/InventoryMovements.cs` · implemented · Release ribbon and local MySQL workflow verified against the web API handler · source reference: inventory_cash.py.
- **InventoryReturns** · `InventoryReturns.html` · `Inventory/InventoryReturns.cs` · placeholder · action verification pending.
- **InventoryStockCount** · `InventoryStockCount.html` · `Inventory/InventoryStockCount.cs` · implemented · Release ribbon and local MySQL workflow verified against the web API handler · source reference: inventory_cash.py.
- **InventoryGoodsReceived** · `InventoryGoodsReceived.html` · `Inventory/InventoryGoodsReceived.cs` · placeholder · action verification pending.
- **InventoryOrders** · `InventoryOrders.html` · `Inventory/InventoryOrders.cs` · placeholder · action verification pending.
- **InventoryPurchases** · `InventoryPurchases.html` · `Inventory/InventoryPurchases.cs` · implemented · posting or settlement workflow and ribbon register verified against local MySQL · source reference: inventory_cash.py.
- **InventorySuppliers** · `InventorySuppliers.html` · `Inventory/InventorySuppliers.cs` · implemented · Release ribbon add, edit, search and delete verified; audit matched web · source reference: InventoryWorkspace.py.
- **InventoryReports** · `InventoryReports.html` · `Inventory/InventoryReports.cs` · placeholder · action verification pending.

## Library

- **LibraryManagement** · `LibraryManagement.html` · `Library/LibraryManagement.cs` · native catalog, circulation, receipts, reports and settings · isolated ribbon and Designer checks recorded · remaining actions tracked in the parity checklist · source reference: LibraryRouter.py.

## Platform

- **CompanyAdmin** · `CompanyAdmin.html` · `Platform/CompanyAdmin.cs` · placeholder · action verification pending.
- **GowthamaBranches** · `GowthamaBranches.html` · `Platform/GowthamaBranches.cs` · placeholder · action verification pending.
- **MadinaBranches** · `MadinaBranches.html` · `Platform/MadinaBranches.cs` · placeholder · action verification pending.
- **PlatformLogin** · web mapping pending · `Platform/PlatformLogin.cs` · placeholder · action verification pending.
- **PlatformDashboard** · web mapping pending · `Platform/PlatformDashboard.cs` · placeholder · action verification pending.

## Navigation findings

- Hostel Management remains a placeholder. Library Management has native circulation and settings. Administration implements shared setup records.
- Admissions Pipeline conversion starts from a won lead and uses the Add Student screen before posting to the conversion route. Implement student persistence first so both flows share its validation.
- Fee Reports initializes from MySQL. The Designer now connects its existing navigation, filters, generate, receipt search, and export handlers. Full control and result verification is pending.
- Multi-page forms and links outside the top menu still need a web-side completeness audit.
