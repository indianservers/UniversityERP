import { apiClient, getSchoolProfileCached, logoutAsync } from './common.js';
import { styleSchoolBrands } from './school-brand.js';
import { signedInSchoolCode } from './sms-ui.js';

const MENU_LIBRARY = {
  admin: {
    title: 'Institute ERP Admin Menu',
    subtitle: 'Compact top navigation with grouped admin modules.',
    footer: {
      text: 'Admin categories are grouped from the current page inventory and can be refined further later.',
    },
    sections: [
      {
        id: 'student',
        label: 'Student',
        icon: 'ph-student',
        description: 'Dashboard, overview, and student quick access.',
        items: [
          { label: 'Dashboard', href: 'index.html', icon: 'ph-house-line' },
          { label: 'Advanced Dashboard', href: 'AdvancedHome.html', icon: 'ph-squares-four' },
          { label: 'Home Page 2', href: 'HomePage2.html', icon: 'ph-house-simple' },
          { label: 'Home Page 3', href: 'HomePage3.html', icon: 'ph-house-line' },
          { label: 'Statistics', href: 'Statistics.html', icon: 'ph-chart-donut' },
          { label: 'Search Student', href: 'SearchStudent.html', icon: 'ph-magnifying-glass' },
          { label: 'Admissions Pipeline', href: 'AdmissionsPipeline.html', icon: 'ph-funnel-simple' },
          { label: 'College Academics', href: 'CollegeAcademics.html', icon: 'ph-graduation-cap', collegeOnly: true, adminOnly: true },
          { label: 'College Department Reports', href: 'CollegeDepartmentReports.html', icon: 'ph-chart-bar', collegeOnly: true, adminOnly: true },
          { label: 'College Academic Setup', href: 'CollegeAcademicSetup.html', icon: 'ph-sliders-horizontal', collegeOnly: true, adminOnly: true },
          { label: 'College Mastering Exams', href: 'CollegeMasteringExams.html', icon: 'ph-exam', collegeOnly: true, adminOnly: true },
          { label: 'College Mastering Grades', href: 'CollegeMasteringGrades.html', icon: 'ph-medal', collegeOnly: true, adminOnly: true },
          { label: 'Add Student', href: 'addStudent.html', icon: 'ph-user-plus' },
          { label: 'Edit Student', href: 'editStudent.html', icon: 'ph-note-pencil' },
          { label: 'Student Detail', href: 'StudentDetailedView.html', icon: 'ph-identification-card' },
          { label: 'Student Health Records', href: 'StudentDetailedView.html?tab=health', icon: 'ph-heartbeat' },
          { label: 'Parent Meetings & Student Support', href: 'StudentSupport.html', icon: 'ph-users-three' },
          { label: 'Classwise View', href: 'ClasswiseView.html', icon: 'ph-layout' },
          { label: 'Transfer Certificate', href: 'TransferCertificate.html', icon: 'ph-file-text' },
          { label: 'Certificate Templates', href: 'CertificateTemplates.html', icon: 'ph-certificate' },
          { label: 'Hostel Management', href: 'HostelManagement.html', icon: 'ph-bed' },
          { label: 'Grievance Management', href: 'GrievanceManagement.html', icon: 'ph-chat-teardrop-text' },
        ],
      },
      {
        id: 'attendance',
        label: 'Attendance',
        icon: 'ph-calendar-check',
        description: 'Student and attendance analytics.',
        items: [
          { label: 'College Subject Attendance', href: 'CollegeSubjectAttendance.html', icon: 'ph-calendar-check', collegeOnly: true, adminOnly: true },
          { label: 'Attendance Alerts & Mentor Follow-up', href: 'CollegeAttendanceAlerts.html', icon: 'ph-bell', collegeOnly: true, adminOnly: true },
          { label: 'College Attendance Report', href: 'CollegeSubjectAttendanceReport.html', icon: 'ph-chart-bar', collegeOnly: true, adminOnly: true },
          { label: 'Faculty Attendance Permissions', href: 'CollegeFacultyAttendanceAccess.html', icon: 'ph-shield-check', collegeOnly: true, adminOnly: true },
          { label: 'Attendance Role Mappings', href: 'CollegeAttendanceMappings.html', icon: 'ph-users-three', collegeOnly: true, adminOnly: true },
          { label: 'ClassAttendance', href: 'ClassAttendance.html', icon: 'ph-calendar-blank' },
          { label: 'Student Attendance', href: 'StudentAttendance.html', icon: 'ph-calendar-dots' },
          { label: 'Attendance Analysis', href: 'AttendanceAnalysis.html', icon: 'ph-chart-line' },
          { label: 'Attendance Intelligence', href: 'AttendanceIntelligence.html', icon: 'ph-sparkle' },
          { label: 'Attendance Info Sharing', href: 'AttendanceAbsenteesShare.html', icon: 'ph-list-checks' },
          { label: 'Face Attendance Viewer', href: 'FaceAttendanceViewer.html', icon: 'ph-identification-card' },
          { label: 'Transport Module', href: 'TransportManagement.html', icon: 'ph-bus' },
        ],
      },
      {
        id: 'fee',
        label: 'Fee',
        icon: 'ph-currency-circle-dollar',
        description: 'Collections, reports, and fee intelligence.',
        items: [
          { label: 'Fee Payment', href: 'FeePayment.html', icon: 'ph-credit-card' },
          { label: 'Fee Reports', href: 'FeeReports.html', icon: 'ph-receipt' },
          { label: 'Fee Intelligence', href: 'FeeIntelligence.html', icon: 'ph-chart-polar' },
          { label: 'Fee Audit Log', href: 'FeeAuditLog.html', icon: 'ph-clock-counter-clockwise' },
          { label: 'Fee Mastering', href: 'FeeMastering.html', icon: 'ph-sliders-horizontal' },
          { label: 'Payment Gateway Setup', href: 'PaymentGatewaySetup.html', icon: 'ph-bank' },
        ],
      },
      {
        id: 'exams',
        label: 'Exams',
        icon: 'ph-notepad',
        description: 'Exam setup, marks, performance, and reports.',
        items: [
          { label: '3D Academic IQ', href: 'AcademicIntelligence3D.html', icon: 'ph-cube-transparent' },
          { label: 'AI Academic Intelligence', href: 'AIAcademicIntelligence.html', icon: 'ph-brain' },
          { label: 'College Exam Analysis', href: 'CollegeExamAnalysis.html', icon: 'ph-chart-bar', collegeOnly: true, adminOnly: true },
          { label: 'College Marks Entry', href: 'CollegeMarksEntry.html', icon: 'ph-pencil-line', collegeOnly: true, adminOnly: true },
          { label: 'College Exam Applications', href: 'CollegeExamApplications.html', icon: 'ph-clipboard-text', collegeOnly: true, adminOnly: true },
          { label: 'College Result Publication', href: 'CollegeResultPublication.html', icon: 'ph-file-text', collegeOnly: true, adminOnly: true },
          { label: 'Mastering Exams', href: 'MasteringExams.html', icon: 'ph-path' },
          { label: 'Mastering Marks', href: 'MasteringMarks.html', icon: 'ph-chart-bar' },
          { label: 'Mastering Grades', href: 'MasteringGrades.html', icon: 'ph-medal' },
          { label: 'Marks Analysis', href: 'MarksAnalysis.html', icon: 'ph-chart-line-up' },
          { label: 'Student Performance', href: 'StudentPerformance.html', icon: 'ph-brain' },
          { label: 'Classwise Analysis', href: 'ClasswiseAnalysis.html', icon: 'ph-users-three' },
          { label: 'Hall Tickets', href: 'HallTickets.html', icon: 'ph-ticket' },
          { label: 'Progress Report', href: 'ProgressReport.html', icon: 'ph-file-text' },
        ],
      },
      {
        id: 'faculty',
        label: 'Faculty',
        icon: 'ph-chalkboard-teacher',
        description: 'Faculty workflows and staff operations.',
        items: [
          { label: 'Faculty Management', href: 'FacultyManagement.html', icon: 'ph-users-four' },
          { label: 'Add New Faculty', href: 'FacultyRegistration.html', icon: 'ph-user-plus' },
          { label: 'Faculty Basic Details', href: 'FacultyManagement.html?section=basic', icon: 'ph-identification-card' },
          { label: 'Faculty Contact Details', href: 'FacultyManagement.html?section=contact', icon: 'ph-address-book' },
          { label: 'Faculty Employment Details', href: 'FacultyManagement.html?section=employment', icon: 'ph-briefcase' },
          { label: 'Faculty Payroll IDs', href: 'FacultyManagement.html?section=payroll', icon: 'ph-bank' },
          { label: 'Faculty Subjects', href: 'FacultyManagement.html?section=subjects', icon: 'ph-book-open' },
          { label: 'Faculty Family & Nominee', href: 'FacultyManagement.html?section=family', icon: 'ph-users-three' },
          { label: 'Faculty Health Profile', href: 'FacultyManagement.html?section=health', icon: 'ph-heartbeat' },
          { label: 'Faculty Certificates', href: 'FacultyManagement.html?section=certificates', icon: 'ph-certificate' },
          { label: 'Faculty Education', href: 'FacultyManagement.html?section=education', icon: 'ph-graduation-cap' },
          { label: 'Faculty Publications', href: 'FacultyManagement.html?section=publications', icon: 'ph-books' },
          { label: 'Faculty HRM', href: 'FacultyHRM.html', icon: 'ph-briefcase' },
          { label: 'Faculty Attendance', href: 'FacultyAttendance.html', icon: 'ph-calendar-check' },
          { label: 'Faculty Leaves', href: 'FacultyLeaves.html', icon: 'ph-airplane-tilt' },
          { label: 'Faculty Payroll', href: 'FacultyPayroll.html', icon: 'ph-wallet' },
          { label: 'Homework & Learning Goals', href: 'AssignmentTracker.html', icon: 'ph-list-checks' },
          { label: 'My Parent Meetings', href: 'TeacherMeetings.html', icon: 'ph-users-three' },
          { label: 'Lessons Plan', href: 'LessonsPlan.html', icon: 'ph-notebook' },
        ],
      },
      {
        id: 'faculty-intelligence',
        label: 'Faculty 360',
        icon: 'ph-orbit',
        description: 'Profile intelligence and faculty records vault.',
        items: [
          { label: 'Faculty Profile 360', href: 'FacultyProfile360.html', icon: 'ph-identification-badge' },
          { label: 'Document Vault', href: 'FacultyDocumentVault.html', icon: 'ph-folder-lock' },
        ],
      },
      {
        id: 'communication',
        label: 'Communication',
        icon: 'ph-chat-circle-dots',
        description: 'Parent and notifications workflows.',
        items: [
          { label: 'SMS Bridge Console', href: 'SmsBridgeConsole.html', icon: 'ph-device-mobile-speaker' },
          { label: 'WhatsApp Web Communication', href: 'WhatsAppWebCommunication.html', icon: 'ph-whatsapp-logo' },
          { label: 'Telegram Bot Connector', href: 'TelegramBotConnector.html', icon: 'ph-telegram-logo' },
          { label: 'Message Templates', href: 'MessageTemplates.html', icon: 'ph-chat-text' },
          { label: 'Mega Communication', href: 'MegaCommunication.html', icon: 'ph-megaphone-simple' },
          { label: 'Message Queue', href: 'MessageQueue.html', icon: 'ph-stack' },
          { label: 'SMS API Setup', href: 'SmsApiSetup.html', icon: 'ph-plugs-connected' },
          { label: 'WhatsApp API Setup', href: 'WhatsAppApiSetup.html', icon: 'ph-whatsapp-logo' },
          { label: 'Parent Management', href: 'ParentManagement.html', icon: 'ph-users' },
          { label: 'Parent Notifications', href: 'MegaCommunication.html', icon: 'ph-bell-simple-ringing' },
          { label: 'Parent Dashboard', href: 'parent/ParentDashboard.html', icon: 'ph-house-simple' },
          { label: 'Parent Login', href: 'parent/ParentLogin.html', icon: 'ph-sign-in' },
        ],
      },
      {
        id: 'miscellaneous',
        label: 'Miscellaneous',
        icon: 'ph-squares-four',
        description: 'Inventory, purchases, sales, and operational reports.',
        items: [
          { label: 'Petty Cash Book', href: 'Cashbook.html', icon: 'ph-wallet' },
          { label: 'Inventory', href: 'Inventory.html', icon: 'ph-package' },
          { label: 'Inventory Items', href: 'Inventory.html#items', icon: 'ph-cube' },
          { label: 'Purchases', href: 'Inventory.html#purchases', icon: 'ph-shopping-cart-simple' },
          { label: 'Sales', href: 'Inventory.html#sales', icon: 'ph-receipt' },
          { label: 'Inventory Reports', href: 'Inventory.html#reports', icon: 'ph-chart-bar' },
        ],
      },
      {
        id: 'setup',
        label: 'Setup',
        icon: 'ph-gear-six',
        description: 'Administration and foundational configuration.',
        items: [
          { label: 'Administration', href: 'Administration.html', icon: 'ph-buildings' },
          { label: 'Exam Seating Arrangement', href: 'ExamSeating.html', icon: 'ph-chair', adminOnly: true },
          { label: 'Institute Setup', href: 'SetUpSchoolDetails.html', icon: 'ph-gear-six' },
          { label: 'User Management', href: 'UserManagement.html', icon: 'ph-user-gear', adminOnly: true },
          { label: 'Visitor Management', href: 'VisitorManagement.html', icon: 'ph-identification-badge' },
          { label: 'Event Calendar', href: 'SchoolEventPlanner.html', icon: 'ph-calendar-plus' },
          { label: 'Event Management', href: 'SchoolEventPlannerManage.html', icon: 'ph-pencil-simple-line' },
          { label: 'Application Logs', href: 'ApplicationLogs.html', icon: 'ph-file-text' },
          { label: 'Project Governance', href: 'ProjectGovernance.html', icon: 'ph-kanban' },
          { label: 'Admin Reset Center', href: 'AdminResetCenter.html', icon: 'ph-warning-octagon', adminOnly: true },
          { label: 'Data Transfer Center', href: 'DataTransfer.html', icon: 'ph-arrows-left-right' },
          { label: 'Import From Excel', href: 'ImportFromExcel.html', icon: 'ph-file-xls' },
          { label: 'Project Guide', href: 'ProjectGuide.html', icon: 'ph-map-trifold' },
          { label: 'Timetable Builder', href: 'TimetableBuilder.html', icon: 'ph-calendar-blank' },
          { label: 'College Timetable to Attendance', href: 'CollegeTimetableAttendance.html', icon: 'ph-calendar-plus', collegeOnly: true, adminOnly: true },
          { label: 'Timetable Builder 2.0', href: 'TimetableBuilder2.html', icon: 'ph-calendar-check' },
          { label: 'Login', href: 'Login.html', icon: 'ph-sign-in' },
        ],
      },
      {
        id: 'library',
        label: 'Library',
        icon: 'ph-books',
        description: 'Catalog, physical copies, racks and student lending.',
        items: [
          { label: 'Library Overview', href: 'LibraryManagement.html#overview', icon: 'ph-books' },
          { label: 'Books & Copies', href: 'LibraryManagement.html#books', icon: 'ph-book-open' },
          { label: 'Racks', href: 'LibraryManagement.html#racks', icon: 'ph-archive' },
          { label: 'Issue Book', href: 'LibraryManagement.html#issue', icon: 'ph-hand-arrow-up' },
          { label: 'Loans & Returns', href: 'LibraryManagement.html#loans', icon: 'ph-arrows-left-right' },
          { label: 'Library Reports', href: 'LibraryManagement.html#reports', icon: 'ph-chart-bar' },
        ],
      },
    ],
  },
};

const MENU_COLOR_THEMES = [
  { id: 'navy-teal',    name: 'Navy + Teal',   dot: '#00C9A7' },
  { id: 'slate-indigo', name: 'Slate + Indigo', dot: '#6366F1' },
  { id: 'light-blue',   name: 'Light + Blue',   dot: '#1D4ED8' },
];
const MENU_THEME_KEY = 'erp_menu_theme';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveActiveHref(activeHref) {
  if (activeHref) return activeHref;
  const page = window.location.pathname.split('/').pop() || 'index.html';
  return `${page}${window.location.search || ''}`;
}

function getMenuDefinition(role = 'admin') {
  return MENU_LIBRARY[role] || MENU_LIBRARY.admin;
}

function normalizeAccessPage(value = '') {
  const clean = String(value || '')
    .replace(/\\/g, '/')
    .split('#')[0]
    .split('?')[0]
    .trim()
    .toLowerCase();
  return clean.split('/').filter(Boolean).pop() || clean;
}

function getVisibleSections(sections = [], role = 'admin', allowedPages = [], college = false) {
  const allowed = new Set((allowedPages || []).map(normalizeAccessPage).filter(Boolean));
  return sections
    .map((section) => ({
      ...section,
      items: (section.items || []).filter((item) => {
        if (item.collegeOnly && !college) return false;
        if (role === 'admin') return true;
        if (item.disabled || (item.collegeOnly && item.adminOnly)) return false;
        const page = normalizeAccessPage(item.href);
        return page === 'index.html' || allowed.has(page);
      }),
    }))
    .filter((section) => section.items.length > 0);
}

function getSectionForHref(config, href) {
  return (config.sections || []).find((section) =>
    (section.items || []).some((item) => item.href === href)
  ) || config.sections?.[0];
}

function buildThemeSwitcher() {
  const opts = MENU_COLOR_THEMES.map(t => `
    <button type="button" class="erp-topmenu__theme-opt" data-menu-theme-opt="${escapeHtml(t.id)}">
      <span class="erp-topmenu__theme-dot" style="background:${escapeHtml(t.dot)}"></span>
      ${escapeHtml(t.name)}
    </button>
  `).join('');
  return `
    <div class="erp-topmenu__theme-sw" data-menu-theme-sw>
      <button type="button" class="erp-topmenu__theme-btn" data-menu-theme-trigger title="Switch menu theme">
        <i class="ph ph-palette"></i>
      </button>
      <div class="erp-topmenu__theme-drop" data-menu-theme-drop hidden>
        ${opts}
      </div>
    </div>
  `;
}

function buildMeta(userName = 'Admin Access') {
  return `
    <span class="erp-topmenu__chip">
      <i class="ph ph-user-circle"></i>
      <span>${escapeHtml(userName)}</span>
    </span>
  `;
}

function buildLogo({ logoText = 'AS', logoBase64 = '' } = {}) {
  const logoSource = String(logoBase64 || '').trim();
  if (logoSource) {
    const imageSrc = logoSource.startsWith('data:') || logoSource.startsWith('http') || logoSource.startsWith('/')
      ? logoSource
      : `data:image/*;base64,${logoSource}`;
    return `
      <span class="erp-topmenu__logo erp-topmenu__logo--image" aria-hidden="true">
        <img src="${escapeHtml(imageSrc)}" alt="">
      </span>
    `;
  }

  return `
    <span class="erp-topmenu__logo" aria-hidden="true">${escapeHtml(logoText)}</span>
  `;
}

function toTitleCase(value) {
  return String(value || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getInitials(value = 'SE') {
  const words = String(value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) return 'SE';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

async function getRuntimeMenuContext() {
  const [authResult, schoolResult] = await Promise.allSettled([
    apiClient.get('/auth/verify'),
    getSchoolProfileCached(),
  ]);

  const auth = authResult.status === 'fulfilled' ? authResult.value : null;
  const school = schoolResult.status === 'fulfilled' ? schoolResult.value : null;

  return {
    userName: auth?.username || 'Admin Access',
    userType: toTitleCase(auth?.role || 'administrator'),
    role: auth?.role || 'admin',
    allowedPages: auth?.allowed_pages || [],
    college: Boolean(auth?.role === 'admin' && school?.institution_profile && school.institution_profile !== 'school'),
    schoolName: school?.school_name || school?.SchoolName || school?.name || 'Institute ERP',
    schoolCode: signedInSchoolCode(auth),
    logoText: getInitials(school?.school_name || school?.SchoolName || school?.name || auth?.username || 'SE'),
    logoBase64: school?.logo_base64 || school?.logo_url || '',
  };
}

function buildTabs(sections = [], activeSectionId = '') {
  return sections.map((section) => `
    <button type="button" class="erp-topmenu__tab${section.id === activeSectionId ? ' is-active' : ''}" data-menu-section="${escapeHtml(section.id)}">
      <i class="ph ${escapeHtml(section.icon || 'ph-square')}"></i>
      <span>${escapeHtml(section.label)}</span>
    </button>
  `).join('');
}

function buildPanel(section = {}, activeHref = '') {
  const items = section.items || [];
  return `
    <div class="erp-topmenu__panel-head">
      <div>
        <h3 class="erp-topmenu__panel-title">${escapeHtml(section.label || '')}</h3>
        <p class="erp-topmenu__panel-text">${escapeHtml(section.description || '')}</p>
      </div>
    </div>
    <div class="erp-topmenu__panel-grid">
      ${items.map((item) => {
        const active = item.href === activeHref ? ' is-active' : '';
        const disabled = item.disabled ? ' is-disabled' : '';
        const href = item.disabled ? 'javascript:void(0)' : item.href;
        return `
          <a class="erp-topmenu__link${active}${disabled}" href="${escapeHtml(href)}">
            <span class="erp-topmenu__link-icon"><i class="ph ${escapeHtml(item.icon)}"></i></span>
            <span class="erp-topmenu__link-title">${escapeHtml(item.label)}</span>
          </a>
        `;
      }).join('')}
    </div>
  `;
}

function initMenuColorTheme(headerEl) {
  if (!headerEl) return;
  const saved = localStorage.getItem(MENU_THEME_KEY);
  if (saved) headerEl.dataset.menuTheme = saved;
}

function wireMenuThemeSwitcher(headerEl) {
  if (!headerEl) return;
  const trigger = headerEl.querySelector('[data-menu-theme-trigger]');
  const drop = headerEl.querySelector('[data-menu-theme-drop]');
  if (!trigger || !drop) return;

  const saved = localStorage.getItem(MENU_THEME_KEY);
  if (saved) drop.querySelector(`[data-menu-theme-opt="${saved}"]`)?.classList.add('is-active');

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    drop.hidden = !drop.hidden;
  });

  drop.querySelectorAll('[data-menu-theme-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      const themeId = btn.dataset.menuThemeOpt;
      headerEl.dataset.menuTheme = themeId;
      localStorage.setItem(MENU_THEME_KEY, themeId);
      drop.querySelectorAll('[data-menu-theme-opt]').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      drop.hidden = true;
    });
  });

  document.addEventListener('click', () => { drop.hidden = true; }, { passive: true });
}

export function renderMenu({
  role = 'admin',
  activeHref,
  activeSectionId,
  allowedPages = [],
  college = false,
  userName = 'Admin Access',
  userType = 'Administrator',
  schoolName = 'Institute ERP',
  schoolCode = '',
  logoText = 'SE',
  logoBase64 = '',
  logoutHref = 'Login.html',
} = {}) {
  const config = getMenuDefinition(role);
  const sections = getVisibleSections(config.sections || [], role, allowedPages, college);
  const currentHref = resolveActiveHref(activeHref);
  const matchedSection = activeSectionId
    ? sections.find((section) => section.id === activeSectionId)
    : getSectionForHref({ sections }, currentHref);
  const selectedSection = matchedSection || sections?.[0] || {};

  return `
    <header class="erp-topmenu-wrap" data-menu-role="${escapeHtml(role)}">
      <div class="erp-topmenu">
        <div class="erp-topmenu__bar">
          <div class="erp-topmenu__brand">
            <div class="erp-topmenu__brand-row">
              ${buildLogo({ logoText, logoBase64 })}
              <div class="erp-topmenu__identity">
                <h1 class="erp-topmenu__school-name">${escapeHtml(schoolName)}${schoolCode ? ` · ${escapeHtml(schoolCode)}` : ''}</h1>
                <div class="erp-topmenu__user-line">
                  <span class="erp-topmenu__user-name">${escapeHtml(userName)}</span>
                  <span class="erp-topmenu__user-divider">•</span>
                  <span class="erp-topmenu__user-type">${escapeHtml(userType)}</span>
                </div>
              </div>
            </div>
            <div>
              <h2 class="erp-topmenu__title">${escapeHtml(config.title)}</h2>
              <p class="erp-topmenu__subtitle">${escapeHtml(config.subtitle)}</p>
            </div>
          </div>
          <nav class="erp-topmenu__tabs" aria-label="Admin menu sections">
            ${buildTabs(sections || [], selectedSection.id || '')}
          </nav>
          <div class="erp-topmenu__meta">
            ${buildThemeSwitcher()}
            ${buildMeta(userName)}
            <a class="erp-topmenu__logout" href="${escapeHtml(logoutHref)}" data-menu-logout>
              <i class="ph ph-sign-out"></i>
              <span>Logout</span>
            </a>
          </div>
        </div>
        <section class="erp-topmenu__panel" data-menu-panel>
          ${buildPanel(selectedSection, currentHref)}
        </section>
      </div>
    </header>
  `;
}

export async function mountMenu(target, options = {}) {
  const element = typeof target === 'string' ? document.querySelector(target) : target;
  if (!element) return null;

  const requestedRole = options.role || 'admin';
  const config = getMenuDefinition(requestedRole);
  const currentHref = resolveActiveHref(options.activeHref);
  const runtimeContext = options.useLiveContext === false
    ? {}
    : await getRuntimeMenuContext().catch(() => ({}));
  const runtimeRole = options.role || runtimeContext.role || requestedRole;
  const college = options.college ?? runtimeContext.college;
  const sections = getVisibleSections(config.sections || [], runtimeRole, options.allowedPages || runtimeContext.allowedPages || [], college);
  const initialSection = options.activeSectionId
    ? sections.find((section) => section.id === options.activeSectionId)
    : getSectionForHref({ sections }, currentHref);

  element.innerHTML = renderMenu({
    ...runtimeContext,
    ...options,
    role: runtimeRole,
    college,
    activeHref: currentHref,
    activeSectionId: initialSection?.id,
  });

  const header = element.querySelector('.erp-topmenu-wrap');
  styleSchoolBrands({ ...runtimeContext, ...options });
  initMenuColorTheme(header);
  wireMenuThemeSwitcher(header);

  const panel = element.querySelector('[data-menu-panel]');
  const tabs = [...element.querySelectorAll('[data-menu-section]')];

  tabs.forEach((tab) => {
    const activateSection = () => {
      const nextSection = sections.find((section) => section.id === tab.dataset.menuSection);
      if (!nextSection || !panel) return;

      tabs.forEach((item) => item.classList.toggle('is-active', item === tab));
      panel.innerHTML = buildPanel(nextSection, currentHref);
    };

    tab.addEventListener('mouseenter', activateSection);
    tab.addEventListener('focus', activateSection);
    tab.addEventListener('click', activateSection);
  });

  const logoutButton = element.querySelector('[data-menu-logout]');
  if (logoutButton) {
    logoutButton.addEventListener('click', async (event) => {
      event.preventDefault();
      await logoutAsync();
    });
  }

  return element.querySelector('.erp-topmenu-wrap');
}

export function getRoleMenu(role = 'admin') {
  return JSON.parse(JSON.stringify(getMenuDefinition(role)));
}

window.ERPMenu = {
  MENU_LIBRARY,
  getMenuDefinition,
  getRoleMenu,
  renderMenu,
  mountMenu,
};
