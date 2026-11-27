# University module coverage audit

This audit records the repository's existing canonical module owners before any new university feature is added. It is intentionally a mapping, not a second implementation.

| Requirement | Existing owner | Current evidence / boundary |
|---|---|---|
| Admissions and applicant lifecycle | `AdmissionsWorkflow.py`, `CollegeOperationsRouter.py` | Admission/application workflow APIs and college exam applications already exist. |
| Student lifecycle and academic records | `CollegeAcademicsRouter.py`, `AddStudent.py`, `StudentDetailedViewRouter.py` | Canonical enrolment, curriculum, registration, promotion and student records are reused. |
| Course registration and subjects | `CollegeAcademicsRouter.py` | `college_curricula`, `college_subjects`, `college_enrolments` and registrations are canonical. |
| Examination setup, valuation and results | `COERouter.py`, `COEScansRouter.py`, `COEEvaluationRouter.py`, `COEMarksRouter.py` | Setup, answer sheets, manual/AI-assisted evaluation, moderation, revaluation and publication share the COE APIs. |
| Timetable and working days | `TimetableBuilderV2Router.py`, `InstituteWorkingDaysRouter.py` | Existing timetable builder and institutional working-day APIs. |
| Faculty workload and HR | `FacultyHRMRouter.py`, `FacultyAttendanceWorkflowRouter.py`, `FacultyLeaveWorkflowRouter.py` | Existing HR, attendance, leave, delegation and audit workflows. |
| Fees and scholarships | `FeePaymentRouter.py`, `FeeIntelligenceRouter.py` | Existing fee ledger, payment, concession and reporting paths. |
| Hostel and transport | `TransportRouter.py`, `CampusOperationsRouter.py` | Existing transport, visitor and campus operations owners. Hostel operations are covered by the existing operations module. |
| Library | `LibraryRouter.py` | Existing circulation, inventory and reporting owner. |
| Placements and companies | `CompanyOperationsRouter.py` | Existing company and placement operations owner. |
| Research, faculty papers and book publications | `FacultyHRMRouter.py`, `ProjectGovernanceRouter.py` | Faculty Profile 360 persists papers, books, chapters, patents, projects, DOI/ISBN/indexing and supporting metadata; project governance remains the institutional project lifecycle owner. |
| Certificates and verification | `CertificateRecordsRouter.py`, `TransferCertificateRouter.py` | Existing certificate records, templates, issue and transfer certificate paths. |
| Grievances and student support | `StudentSupportRouter.py`, `StudentWellbeingRouter.py` | Existing support, grievance and wellbeing owners. |
| Alumni and institution communication | `AlumniRouter.py`, `UniversityCommunicationRouter.py`, `MegaCommunicationRouter.py` | Tenant-scoped alumni profiles reference existing student IDs without duplicating the student register; communication remains the canonical threaded and multi-channel workflow. |
| Dashboards and mobile-ready access | `StatisticsRouter.py`, `UsageRouter.py`, existing `/api/*` routers | Existing API-first modules and dashboards; all canonical Mobile SMS bootstrap, roster, recipient, dashboard, channel, contact and ETag sync routes now have OpenAPI contract coverage. A complete mobile client/device audit remains deployment work. |

## Rules for future work

1. Extend the listed owner when the requirement belongs to an existing domain.
2. Reuse `AuthRouter.py`, tenant context, existing audit helpers, notification tables and `MegaCommunicationRouter.py`.
3. Additive migrations only; do not create parallel student, marks, communication, notification or document tables.
4. A new module is justified only when the table above has no owner and the new owner is documented here before implementation.

## Remaining verification

The mapping proves ownership and prevents duplication; it does not by itself prove every workflow is production-complete. Mobile contract tests, institution-specific authorization tests, operational monitoring, disaster-recovery drills, managed document storage and full module browser verification remain required before declaring the university-platform goal complete.
