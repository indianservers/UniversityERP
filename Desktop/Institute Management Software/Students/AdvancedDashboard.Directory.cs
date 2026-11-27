using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdvancedDashboard
{
    private sealed record DirectoryItem(string Caption, string Tag, string Description, Type? Destination);
    private sealed record DirectoryGroup(string Caption, DirectoryItem[] Items);

    private static readonly DirectoryGroup[] DirectoryGroups =
    [
        new("Student Management",
        [
            new("Admissions Pipeline", "Lead Funnel", "Track enquiries, parent counselling, and follow-up actions before admission.", typeof(AdmissionsPipeline)),
            new("Add Student", "Admissions", "Create new admissions and student biodata records.", typeof(AddStudent)),
            new("Edit Student", "Admissions", "Update, correct, and maintain existing student records.", typeof(EditStudent)),
            new("Search Student", "Lookup", "Locate any student instantly across the ERP database.", typeof(SearchStudent)),
            new("Students Browser", "Browser", "Browse students by class and section with quick preview and contact details.", typeof(BrowserStudents)),
            new("Classwise View", "Directory", "Open the existing classwise student grid and intelligence workspace.", typeof(ClasswiseView)),
            new("Student Detail View", "Profiles", "Open comprehensive 360° student profile and records.", typeof(StudentDetailedView)),
            new("Hostel Management", "Residence", "Manage hosteller room allocation, warden notes, guardian contacts, and hostel-specific records.", typeof(HostelManagement)),
            new("Grievance Management", "Support", "Track student and parent complaints with assignment, priority, action notes, and resolution flow.", typeof(GrievanceManagement)),
            new("Certificate Studio", "Documents", "Design, manage, and print certificate templates.", typeof(CertificateTemplates)),
        ]),
        new("Academic Control",
        [
            new("Master Exams", "Setup", "Define exam structures, papers, and timetables.", typeof(MasteringExams)),
            new("Mastering Marks", "Entry", "Manage the detailed mark-entry workflow per subject.", typeof(MasteringMarks)),
            new("Mastering Grades", "Setup", "Configure grading scales, bands, and pass criteria.", typeof(MasteringGrades)),
            new("Hall Tickets", "Exams", "Generate and print examination admission cards.", typeof(HallTickets)),
            new("Marks Analysis", "Analysis", "Deep-dive into subject-wise and class-wise marks data.", typeof(MarksAnalysis)),
            new("Classwise Analysis", "Analysis", "Compare performance metrics across classes and sections.", typeof(ClasswiseAnalysis)),
            new("Homework & Learning Goals", "Assignments", "Plan homework, review submissions and track learning goals.", typeof(AssignmentTracker)),
            new("Progress Report", "Reports", "Generate and print student academic progress reports.", typeof(ProgressReport)),
            new("Student Performance", "Performance", "Review individual student growth and performance trends.", typeof(StudentPerformance)),
        ]),
        new("Attendance",
        [
            new("ClassAttendance", "Institute", "Mark working dates and holidays and view month-wise totals.", typeof(ClassAttendance)),
            new("Student Attendance", "Daily", "Mark and review daily class-wise student attendance.", typeof(StudentAttendance)),
            new("Attendance Analysis", "Analysis", "Study attendance patterns, trends, and defaulters report.", typeof(AttendanceAnalysis)),
            new("Attendance Info Sharing", "Sharing", "Prepare class-wise absentee lists and share-ready attendance summaries.", typeof(AttendanceAbsenteesShare)),
            new("Face Attendance Viewer", "Biometric", "Inspect synced facial recognition attendance and devices.", typeof(FaceAttendanceViewer)),
            new("Face Sync Settings", "Android Sync", "Generate the branch token and copy Android sync URLs.", typeof(FaceAttendanceSyncSettings)),
            new("Timetable Builder", "Scheduling", "Build, edit, and publish institute period timetables.", typeof(TimetableBuilder)),
            new("Timetable Builder 2.0", "Scheduling 2.0", "Same timetable workflow, now DB-backed and connected to lesson planning.", typeof(TimetableBuilder2)),
        ]),
        new("Finance & Fee Management",
        [
            new("Fee Payment", "Cashier Desk", "Process fee collections, generate receipts at the cashier.", typeof(FeePayment)),
            new("Fee Reports", "Reports", "View collections, defaulters, and financial summaries.", typeof(FeeReports)),
            new("Fee Mastering", "Setup", "Configure fee structures, categories, and concessions.", typeof(FeeMastering)),
            new("Fee Intelligence", "Intelligence", "Track realization rates, outstanding balances, and trends.", typeof(FeeIntelligence)),
            new("Fee Audit Log", "Audit", "Review every edit, deletion, and receipt transaction trail.", typeof(FeeAuditLog)),
            new("Payment Gateway Setup", "Integration", "Configure online payment processor credentials and keys.", typeof(PaymentGatewaySetup)),
            new("Statistics", "Analytics", "Institution-wide student count and financial KPIs.", typeof(StudentStatistics)),
        ]),
        new("Faculty & HR",
        [
            new("Faculty Management", "Profiles", "Manage staff and faculty profiles, subjects, and classes.", typeof(FacultyManagement)),
            new("Faculty HRM", "HR Operations", "Centralized HR — attendance, leaves, payroll, and actions.", typeof(FacultyHRM)),
            new("Faculty Attendance", "Attendance", "Record and monitor daily staff attendance.", typeof(FacultyAttendance)),
            new("Faculty Leaves", "Leaves", "Submit, review, and approve staff leave requests.", typeof(FacultyLeaves)),
            new("Faculty Payroll", "Payroll", "Process monthly salary, deductions, and pay-slips.", typeof(FacultyPayroll)),
            new("Lessons Plan", "Teaching", "Create lesson plans, execute periods live, and keep faculty teaching traces.", typeof(LessonsPlan)),
            new("Faculty Profile 360", "360° View", "Comprehensive individual staff performance and history view.", typeof(FacultyProfile360)),
            new("Faculty Document Vault", "Documents", "Secure upload and access to staff certificates and documents.", typeof(FacultyDocumentVault)),
        ]),
        new("Communication",
        [
            new("Mega Communication", "Messaging", "Send targeted notices, circulars, and fee reminders.", typeof(MegaCommunication)),
            new("WhatsApp Web Communication", "Chat UI", "Chat-style sending with left-side contacts, report panels, and attachment-ready WhatsApp flows.", typeof(WhatsAppWebCommunication)),
            new("Mega Communication", "Broadcast", "Manage large-scale bulk communication campaigns.", typeof(MegaCommunication)),
            new("Message Queue", "Queue", "Inspect queued messages, fix targets, and process pending communication jobs.", typeof(MessageQueue)),
            new("Telegram Bot Connector", "AI Agent", "Start or stop Telegram bot replies for fee, attendance, marks, receipts, notices, and support notes.", typeof(TelegramBotConnector)),
            new("SMS Bridge Console", "SMS", "Queue and send single or batch SMS via connected phones.", typeof(SmsBridgeConsole)),
            new("Message Templates", "Templates", "Create and maintain reusable communication templates.", typeof(MessageTemplates)),
            new("SMS API Setup", "Integration", "Configure SMS gateway provider keys and settings.", typeof(SmsApiSetup)),
            new("WhatsApp API Setup", "Integration", "Manage WhatsApp Business API integration and webhooks.", typeof(WhatsAppApiSetup)),
        ]),
        new("Analytics & Intelligence",
        [
            new("Academic Intelligence 3D", "AI Intelligence", "3D visualizations of academic performance powered by AI analytics.", typeof(AcademicIntelligence3D)),
            new("AI Academic Intelligence", "AI Starter", "Operational AI board blending admissions, hostel, visitor, event, and ERP-wide signals.", typeof(AIAcademicIntelligence)),
            new("Statistics Dashboard", "Overview", "Key institutional metrics — enrolment, collections, and operations.", typeof(StudentStatistics)),
            new("Classwise Analysis", "Academic", "Cross-class academic performance comparison and trend reports.", typeof(ClasswiseAnalysis)),
        ]),
        new("Parent Portal",
        [
            new("Parent Dashboard", "Portal", "Parent-facing home — attendance, results, fees, and messages.", typeof(ParentDashboard)),
            new("Parent Login", "Auth", "Dedicated login portal for parent access to the ERP.", typeof(ParentLogin)),
            new("Parent Management", "Admin", "Manage parent profiles, credentials, and linked students.", typeof(ParentManagement)),
        ]),
        new("Setup & Administration",
        [
            new("Institute Details", "Institute Setup", "Update institute name, logo, address, session, and signatures.", null),
            new("User Management", "Access Control", "Manage ERP user accounts, roles, and permissions.", typeof(UserManagement)),
            new("Visitor Management", "Front Desk", "Register institute visitors, track gate entries, and manage guest movement.", typeof(VisitorManagement)),
            new("Event Calendar View", "Planner", "View institute events, readiness, task completion, venue, and coordinator details.", typeof(SchoolEventPlanner)),
            new("Event Management", "Planner", "Add, edit, and operate real event workflows with tasks and institute scenarios.", typeof(SchoolEventPlannerManage)),
            new("Transport Management", "Transport", "Routes, buses, stops, driver mapping, and GPS tracking.", typeof(TransportManagement)),
            new("Import from Excel", "Import", "Bulk-import students, fees, or marks data via Excel files.", typeof(ImportFromExcel)),
            new("Administration", "System", "System-level administrative settings and configurations.", typeof(Administration)),
            new("Data Transfer Center", "Migration", "JSON backups, signed ZIP bundles, database restore, snapshots, and Google Drive.", typeof(DataTransfer)),
            new("Application Logs", "Diagnostics", "View backend API logs and frontend diagnostics.", typeof(ApplicationLogs)),
            new("Repair Database", "Maintenance", "Verify and repair the ERP database schema safely.", null),
            new("Install Wizard", "Install", "Initial system installation and database setup wizard.", null),
            new("Project Guide", "Help", "ERP documentation, feature guides, and usage references.", typeof(ProjectGuide)),
            new("User Guidebook", "Help", "Open the complete module-wise handbook for admins, faculty, accounts, and office staff.", typeof(ProjectGuide)),
        ]),
    ];

    private void DirectoryShown(object? sender, EventArgs e)
    {
        RenderDirectory();
        RenderPins();
    }

    private void DirectorySearchChanged(object? sender, EventArgs e) => RenderDirectory();

    private void ClearDirectorySearchClicked(object? sender, EventArgs e)
    {
        directorySearch.Clear();
        directorySearch.Focus();
    }

    private void RenderDirectory()
    {
        string query = directorySearch.Text.Trim();
        directory.BeginUpdate();
        try
        {
            directory.Nodes.Clear();
            foreach (var group in DirectoryGroups)
            {
                var node = new RadTreeNode(group.Caption);
                foreach (var item in group.Items)
                {
                    if (query.Length != 0 && $"{item.Tag} {item.Caption} {item.Description}"
                        .IndexOf(query, StringComparison.OrdinalIgnoreCase) < 0) continue;
                    node.Nodes.Add(new RadTreeNode(item.Caption) { Tag = item });
                }
                if (node.Nodes.Count == 0) continue;
                directory.Nodes.Add(node);
                if (query.Length != 0) node.Expand();
            }
        }
        finally
        {
            directory.EndUpdate();
        }
        clearDirectorySearch.Enabled = query.Length != 0;
        directoryDescription.Text = directory.Nodes.Count == 0 ? "No matching modules." : "";
        openDirectory.Enabled = false;
        togglePin.Enabled = false;
    }

    private void DirectorySelectionChanged(object? sender, EventArgs e)
    {
        var item = directory.SelectedNode?.Tag as DirectoryItem;
        openDirectory.Enabled = item?.Destination != null;
        UpdatePinButtons();
        directoryDescription.Text = item == null ? "" : item.Destination == null
            ? item.Description + " • Desktop form pending."
            : item.Description;
    }

    private void OpenDirectoryClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && directory.SelectedNode?.Tag is DirectoryItem { Destination: Type destination })
            workspace.OpenPage(destination);
    }
}
