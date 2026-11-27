using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class TransferCertificate
{
    private FlowLayoutPanel filters = null!;
    private RadTextBox search = null!;
    private RadDropDownList course = null!;
    private RadDropDownList section = null!;
    private RadDropDownList recordStatus = null!;
    private RadTextBox academicYear = null!;
    private RadTextBox batchId = null!;
    private RadDateTimePicker issuedFrom = null!;
    private RadDateTimePicker issuedTo = null!;
    private RadButton load = null!;
    private RadButton exportCsv = null!;
    private RadLabel summary = null!;
    private RadLabel status = null!;
    private RadGridView records = null!;
    private RadTextBox studentQuery = null!;
    private RadButton findStudent = null!;
    private RadMultiColumnComboBox studentPicker = null!;
    private RadLabel candidateStatus = null!;
    private RadLabel candidatePlacement = null!;
    private RadLabel candidateCertificate = null!;
    private RadLabel candidateFees = null!;
    private RadLabel candidateAttendance = null!;
    private FlowLayoutPanel issueForm = null!;
    private RadTextBox issueYear = null!;
    private RadTextBox classLeft = null!;
    private RadDateTimePicker admissionDate = null!;
    private RadTextBox casteCategory = null!;
    private RadTextBox classJoined = null!;
    private RadTextBox promotion = null!;
    private RadTextBox feesPaid = null!;
    private RadTextBox subjects = null!;
    private RadTextBox attendance = null!;
    private RadTextBox abilities = null!;
    private RadTextBox certificateNote = null!;
    private RadTextBox remarks = null!;
    private RadTextBox collectedBy = null!;
    private RadTextBox collectedMobile = null!;
    private RadTextBox collectedRelation = null!;
    private RadTextBox attachmentName = null!;
    private RadTextBox attachmentNote = null!;
    private RadTextBox guardianName = null!;
    private RadTextBox parentGuardianNames = null!;
    private RadTextBox nationalityReligion = null!;
    private RadTextBox dateOfBirthWords = null!;
    private RadTextBox collegeNamePlace = null!;
    private RadTextBox motherTongue = null!;
    private RadTextBox mediumInstruction = null!;
    private RadTextBox languagesPartOne = null!;
    private RadTextBox languagesPartTwo = null!;
    private RadTextBox optionalPartThree = null!;
    private RadTextBox firstAdmittedClassYear = null!;
    private RadTextBox nextClassEligibility = null!;
    private RadTextBox universityEligibility = null!;
    private RadTextBox scholarship = null!;
    private RadTextBox scholarshipDetails = null!;
    private RadTextBox concession = null!;
    private RadTextBox concessionDetails = null!;
    private RadTextBox identificationMarkOne = null!;
    private RadTextBox identificationMarkTwo = null!;
    private RadTextBox checkedBy = null!;
    private RadTextBox principalLabel = null!;
    private RadTextBox leavingReason = null!;
    private RadTextBox conduct = null!;
    private RadDateTimePicker leavingDate = null!;
    private RadDateTimePicker applicationDate = null!;
    private RadDateTimePicker certificateDate = null!;
    private RadCheckBox allowFeeDue = null!;
    private RadLabel issueFeedback = null!;
    private RadButton saveDraft = null!;
    private RadButton issueOriginal = null!;
    private RadTextBox correctionReason = null!;
    private RadPageView workspaceTabs = null!;
    private FlowLayoutPanel bulkOptions = null!;
    private RadDropDownList bulkCourse = null!;
    private RadDropDownList bulkSection = null!;
    private RadGridView bulkStudents = null!;
    private RadGridView bulkResults = null!;
    private RadButton bulkPrint = null!;
    private RadButton bulkDownload = null!;
    private RadButton bulkPrintExisting = null!;
    private RadDropDownList bulkHeader = null!;
    private RadCheckedDropDownList bulkPrintFields = null!;
    private RadCheckedDropDownList issuePrintFields = null!;
    private RadPageView bulkTabs = null!;
    private RadPageViewPage bulkReviewPage = null!;
    private RadPageViewPage bulkResultsPage = null!;
    private RadButton bulkLoad = null!;
    private RadButton bulkViewPopup = null!;
    private RadCheckBox bulkDeactivate = null!;
    private RadButton bulkIssue = null!;
    private RadLabel bulkFeedback = null!;
    private RadLabel bulkEligibility = null!;
    private RadTextBox bulkYear = null!;
    private RadTextBox bulkReason = null!;
    private RadTextBox bulkClassJoined = null!;
    private RadTextBox bulkClassLeft = null!;
    private RadTextBox bulkPromotion = null!;
    private RadTextBox bulkFeesPaid = null!;
    private RadTextBox bulkConduct = null!;
    private RadTextBox bulkSubjects = null!;
    private RadTextBox bulkNote = null!;
    private RadDateTimePicker bulkLeaving = null!;
    private RadDateTimePicker bulkApplication = null!;
    private RadDateTimePicker bulkDate = null!;
    private RadCheckBox bulkAllowFeeDue = null!;
    private RadCheckBox bulkDuplicates = null!;
    private RadTextBox bulkDuplicateReason = null!;
    private RadPageViewPage issuePage = null!;
    private TableLayoutPanel issueLayout = null!;
    private RadPageView issueSections = null!;
    private RadPageViewPage issueCorePage = null!;
    private RadPageViewPage issueOptionalPage = null!;
    private FlowLayoutPanel issueOptionalFields = null!;
    private FlowLayoutPanel issueActions = null!;
    private RadPageViewPage settingsPage = null!;
    private FlowLayoutPanel settingsPanel = null!;
    private RadTextBox numberFormat = null!;
    private RadCheckBox blockFees = null!;
    private RadButton saveSettings = null!;
    private RadLabel settingsFeedback = null!;
    private RadTextBox defaultConduct = null!;
    private RadTextBox defaultMotherTongue = null!;
    private RadTextBox defaultMediumInstruction = null!;
    private RadTextBox defaultLanguagesPart1 = null!;
    private RadTextBox defaultLanguagesPart2 = null!;
    private RadTextBox defaultOptionalPart3 = null!;
    private RadTextBox defaultCheckedBy = null!;
    private RadTextBox defaultPrincipalLabel = null!;
    private RadTextBox defaultNoteText = null!;
    private RadTextBox defaultCollegeNamePlace = null!;

    private TableLayoutPanel layout = null!;
    private RadLabel heading = null!;
    private RadButton restoreSelected = null!;
    private RadPageViewPage registerPage = null!;
    private RadButton newCertificate = null!;
    private RadPageViewPage bulkPage = null!;
    private TableLayoutPanel bulkLayout = null!;
    private FlowLayoutPanel bulkOutput = null!;
    private RadLabel formatLabel = null!;
    private RadCheckBox markInactive = null!;
    private RadLabel defaultConductLabel = null!;
    private RadLabel defaultMotherTongueLabel = null!;
    private RadLabel defaultMediumInstructionLabel = null!;
    private RadLabel defaultLanguagesPart1Label = null!;
    private RadLabel defaultLanguagesPart2Label = null!;
    private RadLabel defaultOptionalPart3Label = null!;
    private RadLabel defaultCheckedByLabel = null!;
    private RadLabel defaultPrincipalLabelLabel = null!;
    private RadLabel defaultNoteTextLabel = null!;
    private RadLabel defaultCollegeNamePlaceLabel = null!;
    private GridViewTextBoxColumn recordsTCIDColumn = null!;
    private GridViewTextBoxColumn recordsIssuedDateColumn = null!;
    private GridViewTextBoxColumn recordsTimeColumn = null!;
    private GridViewTextBoxColumn recordsStudentIDColumn = null!;
    private GridViewTextBoxColumn recordsStudentColumn = null!;
    private GridViewTextBoxColumn recordsAdmissionNoColumn = null!;
    private GridViewTextBoxColumn recordsClassColumn = null!;
    private GridViewTextBoxColumn recordsSectionColumn = null!;
    private GridViewTextBoxColumn recordsTypeColumn = null!;
    private GridViewTextBoxColumn recordsPrintedColumn = null!;
    private GridViewTextBoxColumn recordsStatusColumn = null!;
    private GridViewCommandColumn recordsActionColumn = null!;
    private GridViewTextBoxColumn studentPickerStudentIDColumn = null!;
    private GridViewTextBoxColumn studentPickerStudentNameColumn = null!;
    private GridViewTextBoxColumn studentPickerFatherSNameColumn = null!;
    private GridViewTextBoxColumn studentPickerAdmissionNumberColumn = null!;
    private GridViewTextBoxColumn bulkStudentsStudentIDColumn = null!;
    private GridViewTextBoxColumn bulkStudentsStudentNameColumn = null!;
    private GridViewTextBoxColumn bulkStudentsAdmissionNoColumn = null!;
    private GridViewTextBoxColumn bulkStudentsSectionColumn = null!;
    private GridViewDecimalColumn bulkStudentsFeeDueColumn = null!;
    private GridViewTextBoxColumn bulkStudentsIssuedOriginalColumn = null!;
    private GridViewTextBoxColumn bulkStudentsReviewColumn = null!;
    private GridViewTextBoxColumn bulkResultsStudentIDColumn = null!;
    private GridViewTextBoxColumn bulkResultsStudentNameColumn = null!;
    private GridViewTextBoxColumn bulkResultsCertificateIDColumn = null!;
    private GridViewTextBoxColumn bulkResultsOutcomeColumn = null!;
    private GridViewTextBoxColumn bulkResultsReasonColumn = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.RadListDataItem radListDataItem1 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem2 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem3 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem4 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewCommandColumn gridViewCommandColumn1 = new Telerik.WinControls.UI.GridViewCommandColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn13 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn14 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn15 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.RadListDataItem radListDataItem5 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem6 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem7 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn1 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn16 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn17 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn18 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn19 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn1 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn20 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn21 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn22 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn23 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn24 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn25 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn26 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.summary = new Telerik.WinControls.UI.RadLabel();
            this.filters = new System.Windows.Forms.FlowLayoutPanel();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.course = new Telerik.WinControls.UI.RadDropDownList();
            this.section = new Telerik.WinControls.UI.RadDropDownList();
            this.issuedFrom = new Telerik.WinControls.UI.RadDateTimePicker();
            this.issuedTo = new Telerik.WinControls.UI.RadDateTimePicker();
            this.recordStatus = new Telerik.WinControls.UI.RadDropDownList();
            this.academicYear = new Telerik.WinControls.UI.RadTextBox();
            this.batchId = new Telerik.WinControls.UI.RadTextBox();
            this.load = new Telerik.WinControls.UI.RadButton();
            this.exportCsv = new Telerik.WinControls.UI.RadButton();
            this.restoreSelected = new Telerik.WinControls.UI.RadButton();
            this.records = new Telerik.WinControls.UI.RadGridView();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.workspaceTabs = new Telerik.WinControls.UI.RadPageView();
            this.issuePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.issueLayout = new System.Windows.Forms.TableLayoutPanel();
            this.issueSections = new Telerik.WinControls.UI.RadPageView();
            this.issueCorePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.issueForm = new System.Windows.Forms.FlowLayoutPanel();
            this.studentQuery = new Telerik.WinControls.UI.RadTextBox();
            this.findStudent = new Telerik.WinControls.UI.RadButton();
            this.studentPicker = new Telerik.WinControls.UI.RadMultiColumnComboBox();
            this.candidateStatus = new Telerik.WinControls.UI.RadLabel();
            this.candidatePlacement = new Telerik.WinControls.UI.RadLabel();
            this.candidateCertificate = new Telerik.WinControls.UI.RadLabel();
            this.candidateFees = new Telerik.WinControls.UI.RadLabel();
            this.candidateAttendance = new Telerik.WinControls.UI.RadLabel();
            this.issueYear = new Telerik.WinControls.UI.RadTextBox();
            this.classJoined = new Telerik.WinControls.UI.RadTextBox();
            this.classLeft = new Telerik.WinControls.UI.RadTextBox();
            this.leavingDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.applicationDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.certificateDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.leavingReason = new Telerik.WinControls.UI.RadTextBox();
            this.conduct = new Telerik.WinControls.UI.RadTextBox();
            this.promotion = new Telerik.WinControls.UI.RadTextBox();
            this.feesPaid = new Telerik.WinControls.UI.RadTextBox();
            this.subjects = new Telerik.WinControls.UI.RadTextBox();
            this.attendance = new Telerik.WinControls.UI.RadTextBox();
            this.abilities = new Telerik.WinControls.UI.RadTextBox();
            this.certificateNote = new Telerik.WinControls.UI.RadTextBox();
            this.remarks = new Telerik.WinControls.UI.RadTextBox();
            this.issueOptionalPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.issueOptionalFields = new System.Windows.Forms.FlowLayoutPanel();
            this.admissionDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.casteCategory = new Telerik.WinControls.UI.RadTextBox();
            this.issuePrintFields = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.guardianName = new Telerik.WinControls.UI.RadTextBox();
            this.parentGuardianNames = new Telerik.WinControls.UI.RadTextBox();
            this.nationalityReligion = new Telerik.WinControls.UI.RadTextBox();
            this.dateOfBirthWords = new Telerik.WinControls.UI.RadTextBox();
            this.collegeNamePlace = new Telerik.WinControls.UI.RadTextBox();
            this.motherTongue = new Telerik.WinControls.UI.RadTextBox();
            this.mediumInstruction = new Telerik.WinControls.UI.RadTextBox();
            this.languagesPartOne = new Telerik.WinControls.UI.RadTextBox();
            this.languagesPartTwo = new Telerik.WinControls.UI.RadTextBox();
            this.optionalPartThree = new Telerik.WinControls.UI.RadTextBox();
            this.firstAdmittedClassYear = new Telerik.WinControls.UI.RadTextBox();
            this.nextClassEligibility = new Telerik.WinControls.UI.RadTextBox();
            this.universityEligibility = new Telerik.WinControls.UI.RadTextBox();
            this.scholarship = new Telerik.WinControls.UI.RadTextBox();
            this.scholarshipDetails = new Telerik.WinControls.UI.RadTextBox();
            this.concession = new Telerik.WinControls.UI.RadTextBox();
            this.concessionDetails = new Telerik.WinControls.UI.RadTextBox();
            this.identificationMarkOne = new Telerik.WinControls.UI.RadTextBox();
            this.identificationMarkTwo = new Telerik.WinControls.UI.RadTextBox();
            this.checkedBy = new Telerik.WinControls.UI.RadTextBox();
            this.principalLabel = new Telerik.WinControls.UI.RadTextBox();
            this.collectedBy = new Telerik.WinControls.UI.RadTextBox();
            this.collectedMobile = new Telerik.WinControls.UI.RadTextBox();
            this.collectedRelation = new Telerik.WinControls.UI.RadTextBox();
            this.attachmentName = new Telerik.WinControls.UI.RadTextBox();
            this.attachmentNote = new Telerik.WinControls.UI.RadTextBox();
            this.issueActions = new System.Windows.Forms.FlowLayoutPanel();
            this.allowFeeDue = new Telerik.WinControls.UI.RadCheckBox();
            this.correctionReason = new Telerik.WinControls.UI.RadTextBox();
            this.saveDraft = new Telerik.WinControls.UI.RadButton();
            this.issueOriginal = new Telerik.WinControls.UI.RadButton();
            this.newCertificate = new Telerik.WinControls.UI.RadButton();
            this.issueFeedback = new Telerik.WinControls.UI.RadLabel();
            this.registerPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.bulkPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.bulkLayout = new System.Windows.Forms.TableLayoutPanel();
            this.bulkOptions = new System.Windows.Forms.FlowLayoutPanel();
            this.bulkCourse = new Telerik.WinControls.UI.RadDropDownList();
            this.bulkSection = new Telerik.WinControls.UI.RadDropDownList();
            this.bulkYear = new Telerik.WinControls.UI.RadTextBox();
            this.bulkClassJoined = new Telerik.WinControls.UI.RadTextBox();
            this.bulkClassLeft = new Telerik.WinControls.UI.RadTextBox();
            this.bulkDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.bulkApplication = new Telerik.WinControls.UI.RadDateTimePicker();
            this.bulkLeaving = new Telerik.WinControls.UI.RadDateTimePicker();
            this.bulkPromotion = new Telerik.WinControls.UI.RadTextBox();
            this.bulkFeesPaid = new Telerik.WinControls.UI.RadTextBox();
            this.bulkConduct = new Telerik.WinControls.UI.RadTextBox();
            this.bulkSubjects = new Telerik.WinControls.UI.RadTextBox();
            this.bulkReason = new Telerik.WinControls.UI.RadTextBox();
            this.bulkNote = new Telerik.WinControls.UI.RadTextBox();
            this.bulkDuplicateReason = new Telerik.WinControls.UI.RadTextBox();
            this.bulkDuplicates = new Telerik.WinControls.UI.RadCheckBox();
            this.bulkDeactivate = new Telerik.WinControls.UI.RadCheckBox();
            this.bulkAllowFeeDue = new Telerik.WinControls.UI.RadCheckBox();
            this.bulkLoad = new Telerik.WinControls.UI.RadButton();
            this.bulkViewPopup = new Telerik.WinControls.UI.RadButton();
            this.bulkIssue = new Telerik.WinControls.UI.RadButton();
            this.bulkPrintExisting = new Telerik.WinControls.UI.RadButton();
            this.bulkHeader = new Telerik.WinControls.UI.RadDropDownList();
            this.bulkPrintFields = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.bulkTabs = new Telerik.WinControls.UI.RadPageView();
            this.bulkReviewPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.bulkStudents = new Telerik.WinControls.UI.RadGridView();
            this.bulkEligibility = new Telerik.WinControls.UI.RadLabel();
            this.bulkResultsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.bulkResults = new Telerik.WinControls.UI.RadGridView();
            this.bulkOutput = new System.Windows.Forms.FlowLayoutPanel();
            this.bulkPrint = new Telerik.WinControls.UI.RadButton();
            this.bulkDownload = new Telerik.WinControls.UI.RadButton();
            this.bulkFeedback = new Telerik.WinControls.UI.RadLabel();
            this.settingsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.settingsPanel = new System.Windows.Forms.FlowLayoutPanel();
            this.formatLabel = new Telerik.WinControls.UI.RadLabel();
            this.numberFormat = new Telerik.WinControls.UI.RadTextBox();
            this.blockFees = new Telerik.WinControls.UI.RadCheckBox();
            this.markInactive = new Telerik.WinControls.UI.RadCheckBox();
            this.defaultConductLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultConduct = new Telerik.WinControls.UI.RadTextBox();
            this.defaultMotherTongueLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultMotherTongue = new Telerik.WinControls.UI.RadTextBox();
            this.defaultMediumInstructionLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultMediumInstruction = new Telerik.WinControls.UI.RadTextBox();
            this.defaultLanguagesPart1Label = new Telerik.WinControls.UI.RadLabel();
            this.defaultLanguagesPart1 = new Telerik.WinControls.UI.RadTextBox();
            this.defaultLanguagesPart2Label = new Telerik.WinControls.UI.RadLabel();
            this.defaultLanguagesPart2 = new Telerik.WinControls.UI.RadTextBox();
            this.defaultOptionalPart3Label = new Telerik.WinControls.UI.RadLabel();
            this.defaultOptionalPart3 = new Telerik.WinControls.UI.RadTextBox();
            this.defaultCheckedByLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultCheckedBy = new Telerik.WinControls.UI.RadTextBox();
            this.defaultPrincipalLabelLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultPrincipalLabel = new Telerik.WinControls.UI.RadTextBox();
            this.defaultNoteTextLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultNoteText = new Telerik.WinControls.UI.RadTextBox();
            this.defaultCollegeNamePlaceLabel = new Telerik.WinControls.UI.RadLabel();
            this.defaultCollegeNamePlace = new Telerik.WinControls.UI.RadTextBox();
            this.saveSettings = new Telerik.WinControls.UI.RadButton();
            this.settingsFeedback = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.summary)).BeginInit();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuedFrom)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuedTo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.recordStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.batchId)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.load)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportCsv)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.restoreSelected)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.records)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.records.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.workspaceTabs)).BeginInit();
            this.workspaceTabs.SuspendLayout();
            this.issuePage.SuspendLayout();
            this.issueLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.issueSections)).BeginInit();
            this.issueSections.SuspendLayout();
            this.issueCorePage.SuspendLayout();
            this.issueForm.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.studentQuery)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.findStudent)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker.EditorControl)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker.EditorControl.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidatePlacement)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateCertificate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateFees)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateAttendance)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.classJoined)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.classLeft)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leavingDate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applicationDate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.certificateDate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leavingReason)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.conduct)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.promotion)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesPaid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.subjects)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.abilities)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.certificateNote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.remarks)).BeginInit();
            this.issueOptionalPage.SuspendLayout();
            this.issueOptionalFields.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.admissionDate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.casteCategory)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuePrintFields)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.guardianName)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentGuardianNames)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.nationalityReligion)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateOfBirthWords)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collegeNamePlace)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.motherTongue)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.mediumInstruction)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.languagesPartOne)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.languagesPartTwo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.optionalPartThree)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.firstAdmittedClassYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.nextClassEligibility)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.universityEligibility)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.scholarship)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.scholarshipDetails)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concession)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionDetails)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.identificationMarkOne)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.identificationMarkTwo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.checkedBy)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.principalLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedBy)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedMobile)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedRelation)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachmentName)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachmentNote)).BeginInit();
            this.issueActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.allowFeeDue)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.correctionReason)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveDraft)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueOriginal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.newCertificate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueFeedback)).BeginInit();
            this.registerPage.SuspendLayout();
            this.bulkPage.SuspendLayout();
            this.bulkLayout.SuspendLayout();
            this.bulkOptions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkCourse)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSection)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkYear)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkClassJoined)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkClassLeft)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkApplication)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkLeaving)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPromotion)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkFeesPaid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkConduct)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSubjects)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkReason)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkNote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDuplicateReason)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDuplicates)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDeactivate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkAllowFeeDue)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkLoad)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkViewPopup)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkIssue)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrintExisting)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkHeader)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrintFields)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkTabs)).BeginInit();
            this.bulkTabs.SuspendLayout();
            this.bulkReviewPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkStudents)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkStudents.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkEligibility)).BeginInit();
            this.bulkResultsPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkResults)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkResults.MasterTemplate)).BeginInit();
            this.bulkOutput.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrint)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDownload)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkFeedback)).BeginInit();
            this.settingsPage.SuspendLayout();
            this.settingsPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.formatLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.numberFormat)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.blockFees)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.markInactive)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultConductLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultConduct)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMotherTongueLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMotherTongue)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMediumInstructionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMediumInstruction)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart1Label)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart1)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart2Label)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart2)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultOptionalPart3Label)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultOptionalPart3)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCheckedByLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCheckedBy)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPrincipalLabelLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPrincipalLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultNoteTextLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultNoteText)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCollegeNamePlaceLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCollegeNamePlace)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveSettings)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.settingsFeedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // layout
            // 
            this.layout.ColumnCount = 1;
            this.layout.Controls.Add(this.heading, 0, 0);
            this.layout.Controls.Add(this.summary, 0, 1);
            this.layout.Controls.Add(this.filters, 0, 2);
            this.layout.Controls.Add(this.records, 0, 3);
            this.layout.Controls.Add(this.status, 0, 4);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(12);
            this.layout.RowCount = 5;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.layout.Size = new System.Drawing.Size(1059, 562);
            this.layout.TabIndex = 0;
            // 
            // heading
            // 
            this.heading.Font = new System.Drawing.Font("Segoe UI", 13F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(15, 15);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(100, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Issued TC Certificates";
            // 
            // summary
            // 
            this.summary.Location = new System.Drawing.Point(15, 47);
            this.summary.Name = "summary";
            this.summary.Size = new System.Drawing.Size(100, 18);
            this.summary.TabIndex = 1;
            this.summary.Text = "0 issued records   ·   0 originals   ·   0 duplicates";
            // 
            // filters
            // 
            this.filters.AutoSize = true;
            this.filters.Controls.Add(this.search);
            this.filters.Controls.Add(this.course);
            this.filters.Controls.Add(this.section);
            this.filters.Controls.Add(this.issuedFrom);
            this.filters.Controls.Add(this.issuedTo);
            this.filters.Controls.Add(this.recordStatus);
            this.filters.Controls.Add(this.academicYear);
            this.filters.Controls.Add(this.batchId);
            this.filters.Controls.Add(this.load);
            this.filters.Controls.Add(this.exportCsv);
            this.filters.Controls.Add(this.restoreSelected);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(15, 73);
            this.filters.Name = "filters";
            this.filters.Size = new System.Drawing.Size(1029, 56);
            this.filters.TabIndex = 2;
            // 
            // search
            // 
            this.search.AccessibleName = "Search TC ID, admission number, student ID or name";
            this.search.Location = new System.Drawing.Point(3, 3);
            this.search.Name = "search";
            this.search.NullText = "Search TC ID, admn no, student ID, name";
            this.search.Size = new System.Drawing.Size(235, 20);
            this.search.TabIndex = 0;
            // 
            // course
            // 
            this.course.AccessibleName = "Class";
            this.course.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.course.Location = new System.Drawing.Point(244, 3);
            this.course.Name = "course";
            this.course.Size = new System.Drawing.Size(120, 20);
            this.course.TabIndex = 1;
            // 
            // section
            // 
            this.section.AccessibleName = "Section";
            this.section.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.section.Location = new System.Drawing.Point(370, 3);
            this.section.Name = "section";
            this.section.Size = new System.Drawing.Size(120, 20);
            this.section.TabIndex = 2;
            // 
            // issuedFrom
            // 
            this.issuedFrom.AccessibleName = "Issued from";
            this.issuedFrom.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.issuedFrom.Location = new System.Drawing.Point(496, 3);
            this.issuedFrom.Name = "issuedFrom";
            this.issuedFrom.NullText = "Issued from";
            this.issuedFrom.Size = new System.Drawing.Size(112, 20);
            this.issuedFrom.TabIndex = 3;
            this.issuedFrom.TabStop = false;
            this.issuedFrom.Value = new System.DateTime(((long)(0)));
            // 
            // issuedTo
            // 
            this.issuedTo.AccessibleName = "Issued to";
            this.issuedTo.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.issuedTo.Location = new System.Drawing.Point(614, 3);
            this.issuedTo.Name = "issuedTo";
            this.issuedTo.NullText = "Issued to";
            this.issuedTo.Size = new System.Drawing.Size(112, 20);
            this.issuedTo.TabIndex = 4;
            this.issuedTo.TabStop = false;
            this.issuedTo.Value = new System.DateTime(((long)(0)));
            // 
            // recordStatus
            // 
            this.recordStatus.AccessibleName = "Certificate status";
            this.recordStatus.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem1.Selected = true;
            radListDataItem1.Text = "All statuses";
            radListDataItem2.Text = "Issued";
            radListDataItem3.Text = "Draft";
            radListDataItem4.Text = "Cancelled";
            this.recordStatus.Items.Add(radListDataItem1);
            this.recordStatus.Items.Add(radListDataItem2);
            this.recordStatus.Items.Add(radListDataItem3);
            this.recordStatus.Items.Add(radListDataItem4);
            this.recordStatus.Location = new System.Drawing.Point(732, 3);
            this.recordStatus.Name = "recordStatus";
            this.recordStatus.Size = new System.Drawing.Size(115, 20);
            this.recordStatus.TabIndex = 5;
            this.recordStatus.Text = "All statuses";
            // 
            // academicYear
            // 
            this.academicYear.AccessibleName = "Academic year";
            this.academicYear.Location = new System.Drawing.Point(853, 3);
            this.academicYear.Name = "academicYear";
            this.academicYear.NullText = "Academic year";
            this.academicYear.Size = new System.Drawing.Size(105, 20);
            this.academicYear.TabIndex = 6;
            // 
            // batchId
            // 
            this.batchId.AccessibleName = "Batch ID";
            this.batchId.Location = new System.Drawing.Point(3, 29);
            this.batchId.Name = "batchId";
            this.batchId.NullText = "Batch ID";
            this.batchId.Size = new System.Drawing.Size(115, 20);
            this.batchId.TabIndex = 7;
            // 
            // load
            // 
            this.load.Location = new System.Drawing.Point(124, 29);
            this.load.Name = "load";
            this.load.Size = new System.Drawing.Size(110, 24);
            this.load.TabIndex = 8;
            this.load.Text = "Load";
            // 
            // exportCsv
            // 
            this.exportCsv.Enabled = false;
            this.exportCsv.Location = new System.Drawing.Point(240, 29);
            this.exportCsv.Name = "exportCsv";
            this.exportCsv.Size = new System.Drawing.Size(110, 24);
            this.exportCsv.TabIndex = 9;
            this.exportCsv.Text = "Export CSV";
            // 
            // restoreSelected
            // 
            this.restoreSelected.Location = new System.Drawing.Point(356, 29);
            this.restoreSelected.Name = "restoreSelected";
            this.restoreSelected.Size = new System.Drawing.Size(163, 24);
            this.restoreSelected.TabIndex = 10;
            this.restoreSelected.Text = "Restore Selected Students";
            // 
            // records
            // 
            this.records.Dock = System.Windows.Forms.DockStyle.Fill;
            this.records.Location = new System.Drawing.Point(15, 135);
            // 
            // 
            // 
            this.records.MasterTemplate.AllowAddNewRow = false;
            this.records.MasterTemplate.AutoGenerateColumns = false;
            this.records.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "certificate_id";
            gridViewTextBoxColumn1.HeaderText = "TC ID";
            gridViewTextBoxColumn1.Name = "certificate_id";
            gridViewTextBoxColumn1.Width = 85;
            gridViewTextBoxColumn2.FieldName = "issued_date";
            gridViewTextBoxColumn2.HeaderText = "Issued Date";
            gridViewTextBoxColumn2.Name = "issued_date";
            gridViewTextBoxColumn2.Width = 85;
            gridViewTextBoxColumn3.FieldName = "issued_time";
            gridViewTextBoxColumn3.HeaderText = "Time";
            gridViewTextBoxColumn3.Name = "issued_time";
            gridViewTextBoxColumn3.Width = 85;
            gridViewTextBoxColumn4.FieldName = "stud_id";
            gridViewTextBoxColumn4.HeaderText = "Student ID";
            gridViewTextBoxColumn4.Name = "stud_id";
            gridViewTextBoxColumn4.Width = 85;
            gridViewTextBoxColumn5.FieldName = "stud_name";
            gridViewTextBoxColumn5.HeaderText = "Student";
            gridViewTextBoxColumn5.Name = "stud_name";
            gridViewTextBoxColumn5.Width = 85;
            gridViewTextBoxColumn6.FieldName = "admn_no";
            gridViewTextBoxColumn6.HeaderText = "Admission No.";
            gridViewTextBoxColumn6.Name = "admn_no";
            gridViewTextBoxColumn6.Width = 85;
            gridViewTextBoxColumn7.FieldName = "course";
            gridViewTextBoxColumn7.HeaderText = "Class";
            gridViewTextBoxColumn7.Name = "course";
            gridViewTextBoxColumn7.Width = 85;
            gridViewTextBoxColumn8.FieldName = "section";
            gridViewTextBoxColumn8.HeaderText = "Section";
            gridViewTextBoxColumn8.Name = "section";
            gridViewTextBoxColumn8.Width = 85;
            gridViewTextBoxColumn9.FieldName = "copy_type";
            gridViewTextBoxColumn9.HeaderText = "Type";
            gridViewTextBoxColumn9.Name = "copy_type";
            gridViewTextBoxColumn9.Width = 85;
            gridViewTextBoxColumn10.FieldName = "print_count";
            gridViewTextBoxColumn10.HeaderText = "Printed";
            gridViewTextBoxColumn10.Name = "print_count";
            gridViewTextBoxColumn10.Width = 85;
            gridViewTextBoxColumn11.FieldName = "status";
            gridViewTextBoxColumn11.HeaderText = "Status";
            gridViewTextBoxColumn11.Name = "status";
            gridViewTextBoxColumn11.Width = 85;
            gridViewCommandColumn1.DefaultText = "Open";
            gridViewCommandColumn1.FieldName = "openCertificate";
            gridViewCommandColumn1.HeaderText = "Action";
            gridViewCommandColumn1.Name = "openCertificate";
            gridViewCommandColumn1.UseDefaultText = true;
            gridViewCommandColumn1.Width = 84;
            this.records.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7,
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewTextBoxColumn10,
            gridViewTextBoxColumn11,
            gridViewCommandColumn1});
            this.records.MasterTemplate.MultiSelect = true;
            this.records.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.records.Name = "records";
            this.records.ReadOnly = true;
            this.records.Size = new System.Drawing.Size(1029, 386);
            this.records.TabIndex = 3;
            // 
            // status
            // 
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(15, 527);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(2, 2);
            this.status.TabIndex = 4;
            // 
            // workspaceTabs
            // 
            this.workspaceTabs.Controls.Add(this.issuePage);
            this.workspaceTabs.Controls.Add(this.registerPage);
            this.workspaceTabs.Controls.Add(this.bulkPage);
            this.workspaceTabs.Controls.Add(this.settingsPage);
            this.workspaceTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.workspaceTabs.Location = new System.Drawing.Point(0, 0);
            this.workspaceTabs.Name = "workspaceTabs";
            this.workspaceTabs.SelectedPage = this.registerPage;
            this.workspaceTabs.Size = new System.Drawing.Size(1080, 610);
            this.workspaceTabs.TabIndex = 0;
            // 
            // issuePage
            // 
            this.issuePage.Controls.Add(this.issueLayout);
            this.issuePage.ItemSize = new System.Drawing.SizeF(57F, 28F);
            this.issuePage.Location = new System.Drawing.Point(0, 0);
            this.issuePage.Name = "issuePage";
            this.issuePage.Size = new System.Drawing.Size(200, 100);
            this.issuePage.Text = "Issue TC";
            // 
            // issueLayout
            // 
            this.issueLayout.ColumnCount = 1;
            this.issueLayout.Controls.Add(this.issueSections, 0, 0);
            this.issueLayout.Controls.Add(this.issueActions, 0, 1);
            this.issueLayout.Controls.Add(this.issueFeedback, 0, 2);
            this.issueLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueLayout.Location = new System.Drawing.Point(0, 0);
            this.issueLayout.Name = "issueLayout";
            this.issueLayout.RowCount = 3;
            this.issueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.issueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.issueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.issueLayout.Size = new System.Drawing.Size(200, 100);
            this.issueLayout.TabIndex = 0;
            // 
            // issueSections
            // 
            this.issueSections.Controls.Add(this.issueCorePage);
            this.issueSections.Controls.Add(this.issueOptionalPage);
            this.issueSections.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueSections.Location = new System.Drawing.Point(3, 3);
            this.issueSections.Name = "issueSections";
            this.issueSections.SelectedPage = this.issueCorePage;
            this.issueSections.Size = new System.Drawing.Size(400, 1);
            this.issueSections.TabIndex = 0;
            // 
            // issueCorePage
            // 
            this.issueCorePage.Controls.Add(this.issueForm);
            this.issueCorePage.Location = new System.Drawing.Point(10, 29);
            this.issueCorePage.Name = "issueCorePage";
            this.issueCorePage.Size = new System.Drawing.Size(379, 0);
            this.issueCorePage.Text = "Certificate details";
            // 
            // issueForm
            // 
            this.issueForm.AutoScroll = true;
            this.issueForm.Controls.Add(this.studentQuery);
            this.issueForm.Controls.Add(this.findStudent);
            this.issueForm.Controls.Add(this.studentPicker);
            this.issueForm.Controls.Add(this.candidateStatus);
            this.issueForm.Controls.Add(this.candidatePlacement);
            this.issueForm.Controls.Add(this.candidateCertificate);
            this.issueForm.Controls.Add(this.candidateFees);
            this.issueForm.Controls.Add(this.candidateAttendance);
            this.issueForm.Controls.Add(this.issueYear);
            this.issueForm.Controls.Add(this.classJoined);
            this.issueForm.Controls.Add(this.classLeft);
            this.issueForm.Controls.Add(this.leavingDate);
            this.issueForm.Controls.Add(this.applicationDate);
            this.issueForm.Controls.Add(this.certificateDate);
            this.issueForm.Controls.Add(this.leavingReason);
            this.issueForm.Controls.Add(this.conduct);
            this.issueForm.Controls.Add(this.promotion);
            this.issueForm.Controls.Add(this.feesPaid);
            this.issueForm.Controls.Add(this.subjects);
            this.issueForm.Controls.Add(this.attendance);
            this.issueForm.Controls.Add(this.abilities);
            this.issueForm.Controls.Add(this.certificateNote);
            this.issueForm.Controls.Add(this.remarks);
            this.issueForm.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueForm.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.issueForm.Location = new System.Drawing.Point(0, 0);
            this.issueForm.Name = "issueForm";
            this.issueForm.Padding = new System.Windows.Forms.Padding(12);
            this.issueForm.Size = new System.Drawing.Size(379, 0);
            this.issueForm.TabIndex = 0;
            this.issueForm.WrapContents = false;
            // 
            // studentQuery
            // 
            this.studentQuery.Location = new System.Drawing.Point(15, 15);
            this.studentQuery.Name = "studentQuery";
            this.studentQuery.NullText = "Search Student ID, name, admission no, father name";
            this.studentQuery.Size = new System.Drawing.Size(360, 20);
            this.studentQuery.TabIndex = 0;
            // 
            // findStudent
            // 
            this.findStudent.Location = new System.Drawing.Point(15, 41);
            this.findStudent.Name = "findStudent";
            this.findStudent.Size = new System.Drawing.Size(110, 24);
            this.findStudent.TabIndex = 1;
            this.findStudent.Text = "Search";
            // 
            // studentPicker
            // 
            this.studentPicker.DisplayMember = "Stud_Name";
            this.studentPicker.DropDownMinSize = new System.Drawing.Size(610, 240);
            this.studentPicker.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            // 
            // studentPicker.NestedRadGridView
            // 
            this.studentPicker.EditorControl.BackColor = System.Drawing.SystemColors.Window;
            this.studentPicker.EditorControl.Font = new System.Drawing.Font("Microsoft Sans Serif", 8.25F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point, ((byte)(0)));
            this.studentPicker.EditorControl.ForeColor = System.Drawing.SystemColors.ControlText;
            this.studentPicker.EditorControl.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.studentPicker.EditorControl.MasterTemplate.AllowAddNewRow = false;
            this.studentPicker.EditorControl.MasterTemplate.AllowCellContextMenu = false;
            this.studentPicker.EditorControl.MasterTemplate.AllowColumnChooser = false;
            this.studentPicker.EditorControl.MasterTemplate.AutoGenerateColumns = false;
            gridViewTextBoxColumn12.FieldName = "Stud_ID";
            gridViewTextBoxColumn12.HeaderText = "Student ID";
            gridViewTextBoxColumn12.Name = "Stud_ID";
            gridViewTextBoxColumn12.Width = 100;
            gridViewTextBoxColumn13.FieldName = "Stud_Name";
            gridViewTextBoxColumn13.HeaderText = "Student name";
            gridViewTextBoxColumn13.Name = "Stud_Name";
            gridViewTextBoxColumn13.Width = 190;
            gridViewTextBoxColumn14.FieldName = "Father_Name";
            gridViewTextBoxColumn14.HeaderText = "Father\'s name";
            gridViewTextBoxColumn14.Name = "Father_Name";
            gridViewTextBoxColumn14.Width = 190;
            gridViewTextBoxColumn15.FieldName = "AdmnNo";
            gridViewTextBoxColumn15.HeaderText = "Admission number";
            gridViewTextBoxColumn15.Name = "AdmnNo";
            gridViewTextBoxColumn15.Width = 120;
            this.studentPicker.EditorControl.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn12,
            gridViewTextBoxColumn13,
            gridViewTextBoxColumn14,
            gridViewTextBoxColumn15});
            this.studentPicker.EditorControl.MasterTemplate.EnableGrouping = false;
            this.studentPicker.EditorControl.MasterTemplate.ShowFilteringRow = false;
            this.studentPicker.EditorControl.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.studentPicker.EditorControl.Name = "NestedRadGridView";
            this.studentPicker.EditorControl.ReadOnly = true;
            this.studentPicker.EditorControl.ShowGroupPanel = false;
            this.studentPicker.EditorControl.Size = new System.Drawing.Size(240, 150);
            this.studentPicker.EditorControl.TabIndex = 0;
            this.studentPicker.Location = new System.Drawing.Point(15, 71);
            this.studentPicker.Name = "studentPicker";
            this.studentPicker.Size = new System.Drawing.Size(360, 20);
            this.studentPicker.TabIndex = 2;
            this.studentPicker.TabStop = false;
            this.studentPicker.ValueMember = "Stud_ID";
            // 
            // candidateStatus
            // 
            this.candidateStatus.Location = new System.Drawing.Point(15, 97);
            this.candidateStatus.Name = "candidateStatus";
            this.candidateStatus.Size = new System.Drawing.Size(100, 18);
            this.candidateStatus.TabIndex = 3;
            // 
            // candidatePlacement
            // 
            this.candidatePlacement.Location = new System.Drawing.Point(15, 121);
            this.candidatePlacement.Name = "candidatePlacement";
            this.candidatePlacement.Size = new System.Drawing.Size(100, 18);
            this.candidatePlacement.TabIndex = 4;
            // 
            // candidateCertificate
            // 
            this.candidateCertificate.Location = new System.Drawing.Point(15, 145);
            this.candidateCertificate.Name = "candidateCertificate";
            this.candidateCertificate.Size = new System.Drawing.Size(100, 18);
            this.candidateCertificate.TabIndex = 5;
            // 
            // candidateFees
            // 
            this.candidateFees.Location = new System.Drawing.Point(15, 169);
            this.candidateFees.Name = "candidateFees";
            this.candidateFees.Size = new System.Drawing.Size(100, 18);
            this.candidateFees.TabIndex = 6;
            // 
            // candidateAttendance
            // 
            this.candidateAttendance.Location = new System.Drawing.Point(15, 193);
            this.candidateAttendance.Name = "candidateAttendance";
            this.candidateAttendance.Size = new System.Drawing.Size(100, 18);
            this.candidateAttendance.TabIndex = 7;
            // 
            // issueYear
            // 
            this.issueYear.AccessibleName = "Academic year";
            this.issueYear.Location = new System.Drawing.Point(15, 217);
            this.issueYear.MaxLength = 45;
            this.issueYear.Name = "issueYear";
            this.issueYear.NullText = "Academic year";
            this.issueYear.Size = new System.Drawing.Size(220, 20);
            this.issueYear.TabIndex = 8;
            // 
            // classJoined
            // 
            this.classJoined.AccessibleName = "Class joined";
            this.classJoined.Location = new System.Drawing.Point(15, 243);
            this.classJoined.MaxLength = 80;
            this.classJoined.Name = "classJoined";
            this.classJoined.NullText = "Class joined";
            this.classJoined.Size = new System.Drawing.Size(360, 20);
            this.classJoined.TabIndex = 9;
            // 
            // classLeft
            // 
            this.classLeft.AccessibleName = "Class left";
            this.classLeft.Location = new System.Drawing.Point(15, 269);
            this.classLeft.MaxLength = 80;
            this.classLeft.Name = "classLeft";
            this.classLeft.NullText = "Class left";
            this.classLeft.Size = new System.Drawing.Size(220, 20);
            this.classLeft.TabIndex = 10;
            // 
            // leavingDate
            // 
            this.leavingDate.AccessibleName = "Leaving date";
            this.leavingDate.Location = new System.Drawing.Point(15, 295);
            this.leavingDate.Name = "leavingDate";
            this.leavingDate.NullText = "Leaving date";
            this.leavingDate.Size = new System.Drawing.Size(220, 20);
            this.leavingDate.TabIndex = 11;
            this.leavingDate.TabStop = false;
            this.leavingDate.Value = new System.DateTime(((long)(0)));
            // 
            // applicationDate
            // 
            this.applicationDate.AccessibleName = "Application date";
            this.applicationDate.Location = new System.Drawing.Point(15, 321);
            this.applicationDate.Name = "applicationDate";
            this.applicationDate.NullText = "Application date";
            this.applicationDate.Size = new System.Drawing.Size(220, 20);
            this.applicationDate.TabIndex = 12;
            this.applicationDate.TabStop = false;
            this.applicationDate.Value = new System.DateTime(((long)(0)));
            // 
            // certificateDate
            // 
            this.certificateDate.AccessibleName = "Issue date";
            this.certificateDate.Location = new System.Drawing.Point(15, 347);
            this.certificateDate.Name = "certificateDate";
            this.certificateDate.NullText = "Issue date";
            this.certificateDate.Size = new System.Drawing.Size(220, 20);
            this.certificateDate.TabIndex = 13;
            this.certificateDate.TabStop = false;
            this.certificateDate.Value = new System.DateTime(((long)(0)));
            // 
            // leavingReason
            // 
            this.leavingReason.AccessibleName = "Reason for leaving";
            this.leavingReason.Location = new System.Drawing.Point(15, 373);
            this.leavingReason.MaxLength = 255;
            this.leavingReason.Name = "leavingReason";
            this.leavingReason.NullText = "Reason for leaving";
            this.leavingReason.Size = new System.Drawing.Size(360, 20);
            this.leavingReason.TabIndex = 14;
            // 
            // conduct
            // 
            this.conduct.AccessibleName = "Conduct";
            this.conduct.Location = new System.Drawing.Point(15, 399);
            this.conduct.MaxLength = 120;
            this.conduct.Name = "conduct";
            this.conduct.NullText = "Conduct";
            this.conduct.Size = new System.Drawing.Size(220, 20);
            this.conduct.TabIndex = 15;
            // 
            // promotion
            // 
            this.promotion.AccessibleName = "Qualified for promotion";
            this.promotion.Location = new System.Drawing.Point(15, 425);
            this.promotion.MaxLength = 80;
            this.promotion.Name = "promotion";
            this.promotion.NullText = "Qualified for promotion";
            this.promotion.Size = new System.Drawing.Size(360, 20);
            this.promotion.TabIndex = 16;
            // 
            // feesPaid
            // 
            this.feesPaid.AccessibleName = "Fees paid on certificate";
            this.feesPaid.Location = new System.Drawing.Point(15, 451);
            this.feesPaid.MaxLength = 80;
            this.feesPaid.Name = "feesPaid";
            this.feesPaid.NullText = "Fees paid on certificate";
            this.feesPaid.Size = new System.Drawing.Size(360, 20);
            this.feesPaid.TabIndex = 17;
            // 
            // subjects
            // 
            this.subjects.AccessibleName = "Subjects";
            this.subjects.Location = new System.Drawing.Point(15, 477);
            this.subjects.MaxLength = 255;
            this.subjects.Name = "subjects";
            this.subjects.NullText = "Subjects";
            this.subjects.Size = new System.Drawing.Size(360, 20);
            this.subjects.TabIndex = 18;
            // 
            // attendance
            // 
            this.attendance.AccessibleName = "Attendance";
            this.attendance.Location = new System.Drawing.Point(15, 503);
            this.attendance.MaxLength = 120;
            this.attendance.Name = "attendance";
            this.attendance.NullText = "Attendance";
            this.attendance.Size = new System.Drawing.Size(360, 20);
            this.attendance.TabIndex = 19;
            // 
            // abilities
            // 
            this.abilities.AccessibleName = "Character or abilities";
            this.abilities.Location = new System.Drawing.Point(15, 529);
            this.abilities.MaxLength = 255;
            this.abilities.Name = "abilities";
            this.abilities.NullText = "Character or abilities";
            this.abilities.Size = new System.Drawing.Size(360, 20);
            this.abilities.TabIndex = 20;
            // 
            // certificateNote
            // 
            this.certificateNote.AccessibleName = "Certificate note";
            this.certificateNote.Location = new System.Drawing.Point(15, 555);
            this.certificateNote.MaxLength = 1000;
            this.certificateNote.Name = "certificateNote";
            this.certificateNote.NullText = "Certificate note";
            this.certificateNote.Size = new System.Drawing.Size(360, 20);
            this.certificateNote.TabIndex = 21;
            // 
            // remarks
            // 
            this.remarks.AccessibleName = "Remarks";
            this.remarks.Location = new System.Drawing.Point(15, 581);
            this.remarks.MaxLength = 1000;
            this.remarks.Name = "remarks";
            this.remarks.NullText = "Remarks";
            this.remarks.Size = new System.Drawing.Size(360, 20);
            this.remarks.TabIndex = 22;
            // 
            // issueOptionalPage
            // 
            this.issueOptionalPage.Controls.Add(this.issueOptionalFields);
            this.issueOptionalPage.Location = new System.Drawing.Point(0, 0);
            this.issueOptionalPage.Name = "issueOptionalPage";
            this.issueOptionalPage.Size = new System.Drawing.Size(200, 100);
            this.issueOptionalPage.Text = "Optional fields and printing";
            // 
            // issueOptionalFields
            // 
            this.issueOptionalFields.AutoScroll = true;
            this.issueOptionalFields.Controls.Add(this.admissionDate);
            this.issueOptionalFields.Controls.Add(this.casteCategory);
            this.issueOptionalFields.Controls.Add(this.issuePrintFields);
            this.issueOptionalFields.Controls.Add(this.guardianName);
            this.issueOptionalFields.Controls.Add(this.parentGuardianNames);
            this.issueOptionalFields.Controls.Add(this.nationalityReligion);
            this.issueOptionalFields.Controls.Add(this.dateOfBirthWords);
            this.issueOptionalFields.Controls.Add(this.collegeNamePlace);
            this.issueOptionalFields.Controls.Add(this.motherTongue);
            this.issueOptionalFields.Controls.Add(this.mediumInstruction);
            this.issueOptionalFields.Controls.Add(this.languagesPartOne);
            this.issueOptionalFields.Controls.Add(this.languagesPartTwo);
            this.issueOptionalFields.Controls.Add(this.optionalPartThree);
            this.issueOptionalFields.Controls.Add(this.firstAdmittedClassYear);
            this.issueOptionalFields.Controls.Add(this.nextClassEligibility);
            this.issueOptionalFields.Controls.Add(this.universityEligibility);
            this.issueOptionalFields.Controls.Add(this.scholarship);
            this.issueOptionalFields.Controls.Add(this.scholarshipDetails);
            this.issueOptionalFields.Controls.Add(this.concession);
            this.issueOptionalFields.Controls.Add(this.concessionDetails);
            this.issueOptionalFields.Controls.Add(this.identificationMarkOne);
            this.issueOptionalFields.Controls.Add(this.identificationMarkTwo);
            this.issueOptionalFields.Controls.Add(this.checkedBy);
            this.issueOptionalFields.Controls.Add(this.principalLabel);
            this.issueOptionalFields.Controls.Add(this.collectedBy);
            this.issueOptionalFields.Controls.Add(this.collectedMobile);
            this.issueOptionalFields.Controls.Add(this.collectedRelation);
            this.issueOptionalFields.Controls.Add(this.attachmentName);
            this.issueOptionalFields.Controls.Add(this.attachmentNote);
            this.issueOptionalFields.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueOptionalFields.Location = new System.Drawing.Point(0, 0);
            this.issueOptionalFields.Name = "issueOptionalFields";
            this.issueOptionalFields.Padding = new System.Windows.Forms.Padding(12);
            this.issueOptionalFields.Size = new System.Drawing.Size(200, 100);
            this.issueOptionalFields.TabIndex = 0;
            // 
            // admissionDate
            // 
            this.admissionDate.AccessibleName = "Certificate admission date";
            this.admissionDate.Location = new System.Drawing.Point(15, 15);
            this.admissionDate.Name = "admissionDate";
            this.admissionDate.NullText = "Admission date from student record";
            this.admissionDate.Size = new System.Drawing.Size(220, 20);
            this.admissionDate.TabIndex = 0;
            this.admissionDate.TabStop = false;
            this.admissionDate.Value = new System.DateTime(((long)(0)));
            // 
            // casteCategory
            // 
            this.casteCategory.AccessibleName = "Caste or category on certificate";
            this.casteCategory.Location = new System.Drawing.Point(15, 41);
            this.casteCategory.MaxLength = 120;
            this.casteCategory.Name = "casteCategory";
            this.casteCategory.NullText = "Caste or category from student record";
            this.casteCategory.Size = new System.Drawing.Size(360, 20);
            this.casteCategory.TabIndex = 1;
            // 
            // issuePrintFields
            // 
            this.issuePrintFields.AccessibleName = "Optional print fields";
            this.issuePrintFields.Location = new System.Drawing.Point(15, 67);
            this.issuePrintFields.Name = "issuePrintFields";
            this.issuePrintFields.Size = new System.Drawing.Size(360, 20);
            this.issuePrintFields.TabIndex = 2;
            // 
            // guardianName
            // 
            this.guardianName.AccessibleName = "Guardian name";
            this.guardianName.Location = new System.Drawing.Point(15, 93);
            this.guardianName.MaxLength = 180;
            this.guardianName.Name = "guardianName";
            this.guardianName.NullText = "Guardian name";
            this.guardianName.Size = new System.Drawing.Size(360, 20);
            this.guardianName.TabIndex = 3;
            // 
            // parentGuardianNames
            // 
            this.parentGuardianNames.AccessibleName = "Parent or guardian names";
            this.parentGuardianNames.Location = new System.Drawing.Point(15, 119);
            this.parentGuardianNames.MaxLength = 255;
            this.parentGuardianNames.Name = "parentGuardianNames";
            this.parentGuardianNames.NullText = "Parent or guardian names";
            this.parentGuardianNames.Size = new System.Drawing.Size(360, 20);
            this.parentGuardianNames.TabIndex = 4;
            // 
            // nationalityReligion
            // 
            this.nationalityReligion.AccessibleName = "Nationality and religion";
            this.nationalityReligion.Location = new System.Drawing.Point(15, 145);
            this.nationalityReligion.MaxLength = 255;
            this.nationalityReligion.Name = "nationalityReligion";
            this.nationalityReligion.NullText = "Nationality and religion";
            this.nationalityReligion.Size = new System.Drawing.Size(360, 20);
            this.nationalityReligion.TabIndex = 5;
            // 
            // dateOfBirthWords
            // 
            this.dateOfBirthWords.AccessibleName = "Date of birth in words";
            this.dateOfBirthWords.Location = new System.Drawing.Point(15, 171);
            this.dateOfBirthWords.MaxLength = 255;
            this.dateOfBirthWords.Name = "dateOfBirthWords";
            this.dateOfBirthWords.NullText = "Date of birth in words";
            this.dateOfBirthWords.Size = new System.Drawing.Size(360, 20);
            this.dateOfBirthWords.TabIndex = 6;
            // 
            // collegeNamePlace
            // 
            this.collegeNamePlace.AccessibleName = "College name and place";
            this.collegeNamePlace.Location = new System.Drawing.Point(15, 197);
            this.collegeNamePlace.MaxLength = 255;
            this.collegeNamePlace.Name = "collegeNamePlace";
            this.collegeNamePlace.NullText = "College name and place";
            this.collegeNamePlace.Size = new System.Drawing.Size(360, 20);
            this.collegeNamePlace.TabIndex = 7;
            // 
            // motherTongue
            // 
            this.motherTongue.AccessibleName = "Mother tongue";
            this.motherTongue.Location = new System.Drawing.Point(15, 223);
            this.motherTongue.MaxLength = 120;
            this.motherTongue.Name = "motherTongue";
            this.motherTongue.NullText = "Mother tongue";
            this.motherTongue.Size = new System.Drawing.Size(360, 20);
            this.motherTongue.TabIndex = 8;
            // 
            // mediumInstruction
            // 
            this.mediumInstruction.AccessibleName = "Medium of instruction";
            this.mediumInstruction.Location = new System.Drawing.Point(15, 249);
            this.mediumInstruction.MaxLength = 120;
            this.mediumInstruction.Name = "mediumInstruction";
            this.mediumInstruction.NullText = "Medium of instruction";
            this.mediumInstruction.Size = new System.Drawing.Size(360, 20);
            this.mediumInstruction.TabIndex = 9;
            // 
            // languagesPartOne
            // 
            this.languagesPartOne.AccessibleName = "Languages Part I";
            this.languagesPartOne.Location = new System.Drawing.Point(15, 275);
            this.languagesPartOne.MaxLength = 255;
            this.languagesPartOne.Name = "languagesPartOne";
            this.languagesPartOne.NullText = "Languages Part I";
            this.languagesPartOne.Size = new System.Drawing.Size(360, 20);
            this.languagesPartOne.TabIndex = 10;
            // 
            // languagesPartTwo
            // 
            this.languagesPartTwo.AccessibleName = "Languages Part II";
            this.languagesPartTwo.Location = new System.Drawing.Point(15, 301);
            this.languagesPartTwo.MaxLength = 255;
            this.languagesPartTwo.Name = "languagesPartTwo";
            this.languagesPartTwo.NullText = "Languages Part II";
            this.languagesPartTwo.Size = new System.Drawing.Size(360, 20);
            this.languagesPartTwo.TabIndex = 11;
            // 
            // optionalPartThree
            // 
            this.optionalPartThree.AccessibleName = "Optional Part III";
            this.optionalPartThree.Location = new System.Drawing.Point(15, 327);
            this.optionalPartThree.MaxLength = 255;
            this.optionalPartThree.Name = "optionalPartThree";
            this.optionalPartThree.NullText = "Optional Part III";
            this.optionalPartThree.Size = new System.Drawing.Size(360, 20);
            this.optionalPartThree.TabIndex = 12;
            // 
            // firstAdmittedClassYear
            // 
            this.firstAdmittedClassYear.AccessibleName = "Class and year first admitted";
            this.firstAdmittedClassYear.Location = new System.Drawing.Point(15, 353);
            this.firstAdmittedClassYear.MaxLength = 255;
            this.firstAdmittedClassYear.Name = "firstAdmittedClassYear";
            this.firstAdmittedClassYear.NullText = "Class and year first admitted";
            this.firstAdmittedClassYear.Size = new System.Drawing.Size(360, 20);
            this.firstAdmittedClassYear.TabIndex = 13;
            // 
            // nextClassEligibility
            // 
            this.nextClassEligibility.AccessibleName = "Qualified to study next class";
            this.nextClassEligibility.Location = new System.Drawing.Point(15, 379);
            this.nextClassEligibility.MaxLength = 255;
            this.nextClassEligibility.Name = "nextClassEligibility";
            this.nextClassEligibility.NullText = "Qualified to study next class";
            this.nextClassEligibility.Size = new System.Drawing.Size(360, 20);
            this.nextClassEligibility.TabIndex = 14;
            // 
            // universityEligibility
            // 
            this.universityEligibility.AccessibleName = "Eligible for university course";
            this.universityEligibility.Location = new System.Drawing.Point(15, 405);
            this.universityEligibility.MaxLength = 255;
            this.universityEligibility.Name = "universityEligibility";
            this.universityEligibility.NullText = "Eligible for university course";
            this.universityEligibility.Size = new System.Drawing.Size(360, 20);
            this.universityEligibility.TabIndex = 15;
            // 
            // scholarship
            // 
            this.scholarship.AccessibleName = "Scholarship";
            this.scholarship.Location = new System.Drawing.Point(15, 431);
            this.scholarship.MaxLength = 80;
            this.scholarship.Name = "scholarship";
            this.scholarship.NullText = "Scholarship";
            this.scholarship.Size = new System.Drawing.Size(360, 20);
            this.scholarship.TabIndex = 16;
            // 
            // scholarshipDetails
            // 
            this.scholarshipDetails.AccessibleName = "Scholarship details";
            this.scholarshipDetails.Location = new System.Drawing.Point(15, 457);
            this.scholarshipDetails.MaxLength = 255;
            this.scholarshipDetails.Name = "scholarshipDetails";
            this.scholarshipDetails.NullText = "Scholarship details";
            this.scholarshipDetails.Size = new System.Drawing.Size(360, 20);
            this.scholarshipDetails.TabIndex = 17;
            // 
            // concession
            // 
            this.concession.AccessibleName = "Concession";
            this.concession.Location = new System.Drawing.Point(15, 483);
            this.concession.MaxLength = 80;
            this.concession.Name = "concession";
            this.concession.NullText = "Concession";
            this.concession.Size = new System.Drawing.Size(360, 20);
            this.concession.TabIndex = 18;
            // 
            // concessionDetails
            // 
            this.concessionDetails.AccessibleName = "Concession details";
            this.concessionDetails.Location = new System.Drawing.Point(15, 509);
            this.concessionDetails.MaxLength = 255;
            this.concessionDetails.Name = "concessionDetails";
            this.concessionDetails.NullText = "Concession details";
            this.concessionDetails.Size = new System.Drawing.Size(360, 20);
            this.concessionDetails.TabIndex = 19;
            // 
            // identificationMarkOne
            // 
            this.identificationMarkOne.AccessibleName = "Identification mark 1";
            this.identificationMarkOne.Location = new System.Drawing.Point(15, 535);
            this.identificationMarkOne.MaxLength = 255;
            this.identificationMarkOne.Name = "identificationMarkOne";
            this.identificationMarkOne.NullText = "Identification mark 1";
            this.identificationMarkOne.Size = new System.Drawing.Size(360, 20);
            this.identificationMarkOne.TabIndex = 20;
            // 
            // identificationMarkTwo
            // 
            this.identificationMarkTwo.AccessibleName = "Identification mark 2";
            this.identificationMarkTwo.Location = new System.Drawing.Point(15, 561);
            this.identificationMarkTwo.MaxLength = 255;
            this.identificationMarkTwo.Name = "identificationMarkTwo";
            this.identificationMarkTwo.NullText = "Identification mark 2";
            this.identificationMarkTwo.Size = new System.Drawing.Size(360, 20);
            this.identificationMarkTwo.TabIndex = 21;
            // 
            // checkedBy
            // 
            this.checkedBy.AccessibleName = "Checked by";
            this.checkedBy.Location = new System.Drawing.Point(15, 587);
            this.checkedBy.MaxLength = 120;
            this.checkedBy.Name = "checkedBy";
            this.checkedBy.NullText = "Checked by";
            this.checkedBy.Size = new System.Drawing.Size(360, 20);
            this.checkedBy.TabIndex = 22;
            // 
            // principalLabel
            // 
            this.principalLabel.AccessibleName = "Principal signature label";
            this.principalLabel.Location = new System.Drawing.Point(15, 613);
            this.principalLabel.MaxLength = 180;
            this.principalLabel.Name = "principalLabel";
            this.principalLabel.NullText = "Principal signature label";
            this.principalLabel.Size = new System.Drawing.Size(360, 20);
            this.principalLabel.TabIndex = 23;
            // 
            // collectedBy
            // 
            this.collectedBy.AccessibleName = "Collected by";
            this.collectedBy.Location = new System.Drawing.Point(15, 639);
            this.collectedBy.MaxLength = 180;
            this.collectedBy.Name = "collectedBy";
            this.collectedBy.NullText = "Collected by";
            this.collectedBy.Size = new System.Drawing.Size(360, 20);
            this.collectedBy.TabIndex = 24;
            // 
            // collectedMobile
            // 
            this.collectedMobile.AccessibleName = "Collector mobile number";
            this.collectedMobile.Location = new System.Drawing.Point(15, 665);
            this.collectedMobile.MaxLength = 45;
            this.collectedMobile.Name = "collectedMobile";
            this.collectedMobile.NullText = "Collector mobile number";
            this.collectedMobile.Size = new System.Drawing.Size(360, 20);
            this.collectedMobile.TabIndex = 25;
            // 
            // collectedRelation
            // 
            this.collectedRelation.AccessibleName = "Collector relationship";
            this.collectedRelation.Location = new System.Drawing.Point(15, 691);
            this.collectedRelation.MaxLength = 80;
            this.collectedRelation.Name = "collectedRelation";
            this.collectedRelation.NullText = "Collector relationship";
            this.collectedRelation.Size = new System.Drawing.Size(360, 20);
            this.collectedRelation.TabIndex = 26;
            // 
            // attachmentName
            // 
            this.attachmentName.AccessibleName = "Attachment name";
            this.attachmentName.Location = new System.Drawing.Point(15, 717);
            this.attachmentName.MaxLength = 255;
            this.attachmentName.Name = "attachmentName";
            this.attachmentName.NullText = "Attachment name";
            this.attachmentName.Size = new System.Drawing.Size(360, 20);
            this.attachmentName.TabIndex = 27;
            // 
            // attachmentNote
            // 
            this.attachmentNote.AccessibleName = "Attachment note";
            this.attachmentNote.Location = new System.Drawing.Point(15, 743);
            this.attachmentNote.MaxLength = 1000;
            this.attachmentNote.Name = "attachmentNote";
            this.attachmentNote.NullText = "Attachment note";
            this.attachmentNote.Size = new System.Drawing.Size(360, 20);
            this.attachmentNote.TabIndex = 28;
            // 
            // issueActions
            // 
            this.issueActions.AutoSize = true;
            this.issueActions.Controls.Add(this.allowFeeDue);
            this.issueActions.Controls.Add(this.correctionReason);
            this.issueActions.Controls.Add(this.saveDraft);
            this.issueActions.Controls.Add(this.issueOriginal);
            this.issueActions.Controls.Add(this.newCertificate);
            this.issueActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueActions.Location = new System.Drawing.Point(3, -47);
            this.issueActions.Name = "issueActions";
            this.issueActions.Padding = new System.Windows.Forms.Padding(8, 4, 8, 4);
            this.issueActions.Size = new System.Drawing.Size(400, 118);
            this.issueActions.TabIndex = 1;
            // 
            // allowFeeDue
            // 
            this.allowFeeDue.Location = new System.Drawing.Point(11, 7);
            this.allowFeeDue.Name = "allowFeeDue";
            this.allowFeeDue.Size = new System.Drawing.Size(200, 18);
            this.allowFeeDue.TabIndex = 0;
            this.allowFeeDue.Text = "Allow pending fees";
            // 
            // correctionReason
            // 
            this.correctionReason.AccessibleName = "Correction reason";
            this.correctionReason.Location = new System.Drawing.Point(11, 31);
            this.correctionReason.Name = "correctionReason";
            this.correctionReason.NullText = "Correction reason";
            this.correctionReason.Size = new System.Drawing.Size(360, 20);
            this.correctionReason.TabIndex = 1;
            this.correctionReason.Visible = false;
            // 
            // saveDraft
            // 
            this.saveDraft.Location = new System.Drawing.Point(11, 57);
            this.saveDraft.Name = "saveDraft";
            this.saveDraft.Size = new System.Drawing.Size(160, 24);
            this.saveDraft.TabIndex = 2;
            this.saveDraft.Text = "Save Draft";
            // 
            // issueOriginal
            // 
            this.issueOriginal.Location = new System.Drawing.Point(177, 57);
            this.issueOriginal.Name = "issueOriginal";
            this.issueOriginal.Size = new System.Drawing.Size(160, 24);
            this.issueOriginal.TabIndex = 3;
            this.issueOriginal.Text = "Issue Original TC";
            // 
            // newCertificate
            // 
            this.newCertificate.Location = new System.Drawing.Point(11, 87);
            this.newCertificate.Name = "newCertificate";
            this.newCertificate.Size = new System.Drawing.Size(160, 24);
            this.newCertificate.TabIndex = 4;
            this.newCertificate.Text = "New Certificate";
            // 
            // issueFeedback
            // 
            this.issueFeedback.Dock = System.Windows.Forms.DockStyle.Fill;
            this.issueFeedback.Location = new System.Drawing.Point(12, 76);
            this.issueFeedback.Margin = new System.Windows.Forms.Padding(12, 2, 12, 6);
            this.issueFeedback.Name = "issueFeedback";
            this.issueFeedback.Size = new System.Drawing.Size(382, 18);
            this.issueFeedback.TabIndex = 2;
            // 
            // registerPage
            // 
            this.registerPage.Controls.Add(this.layout);
            this.registerPage.ItemSize = new System.Drawing.SizeF(106F, 28F);
            this.registerPage.Location = new System.Drawing.Point(10, 37);
            this.registerPage.Name = "registerPage";
            this.registerPage.Size = new System.Drawing.Size(1059, 562);
            this.registerPage.Text = "Issued Certificates";
            // 
            // bulkPage
            // 
            this.bulkPage.Controls.Add(this.bulkLayout);
            this.bulkPage.ItemSize = new System.Drawing.SizeF(82F, 28F);
            this.bulkPage.Location = new System.Drawing.Point(0, 0);
            this.bulkPage.Name = "bulkPage";
            this.bulkPage.Size = new System.Drawing.Size(200, 100);
            this.bulkPage.Text = "Bulk Issue TC";
            // 
            // bulkLayout
            // 
            this.bulkLayout.ColumnCount = 1;
            this.bulkLayout.Controls.Add(this.bulkOptions, 0, 0);
            this.bulkLayout.Controls.Add(this.bulkTabs, 0, 1);
            this.bulkLayout.Controls.Add(this.bulkFeedback, 0, 2);
            this.bulkLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkLayout.Location = new System.Drawing.Point(0, 0);
            this.bulkLayout.Name = "bulkLayout";
            this.bulkLayout.Padding = new System.Windows.Forms.Padding(12);
            this.bulkLayout.RowCount = 3;
            this.bulkLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 125F));
            this.bulkLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.bulkLayout.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.bulkLayout.Size = new System.Drawing.Size(200, 100);
            this.bulkLayout.TabIndex = 0;
            // 
            // bulkOptions
            // 
            this.bulkOptions.AutoScroll = true;
            this.bulkOptions.Controls.Add(this.bulkCourse);
            this.bulkOptions.Controls.Add(this.bulkSection);
            this.bulkOptions.Controls.Add(this.bulkYear);
            this.bulkOptions.Controls.Add(this.bulkClassJoined);
            this.bulkOptions.Controls.Add(this.bulkClassLeft);
            this.bulkOptions.Controls.Add(this.bulkDate);
            this.bulkOptions.Controls.Add(this.bulkApplication);
            this.bulkOptions.Controls.Add(this.bulkLeaving);
            this.bulkOptions.Controls.Add(this.bulkPromotion);
            this.bulkOptions.Controls.Add(this.bulkFeesPaid);
            this.bulkOptions.Controls.Add(this.bulkConduct);
            this.bulkOptions.Controls.Add(this.bulkSubjects);
            this.bulkOptions.Controls.Add(this.bulkReason);
            this.bulkOptions.Controls.Add(this.bulkNote);
            this.bulkOptions.Controls.Add(this.bulkDuplicateReason);
            this.bulkOptions.Controls.Add(this.bulkDuplicates);
            this.bulkOptions.Controls.Add(this.bulkDeactivate);
            this.bulkOptions.Controls.Add(this.bulkAllowFeeDue);
            this.bulkOptions.Controls.Add(this.bulkLoad);
            this.bulkOptions.Controls.Add(this.bulkViewPopup);
            this.bulkOptions.Controls.Add(this.bulkIssue);
            this.bulkOptions.Controls.Add(this.bulkPrintExisting);
            this.bulkOptions.Controls.Add(this.bulkHeader);
            this.bulkOptions.Controls.Add(this.bulkPrintFields);
            this.bulkOptions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkOptions.Location = new System.Drawing.Point(15, 15);
            this.bulkOptions.Name = "bulkOptions";
            this.bulkOptions.Size = new System.Drawing.Size(400, 119);
            this.bulkOptions.TabIndex = 0;
            // 
            // bulkCourse
            // 
            this.bulkCourse.AccessibleName = "Class or course";
            this.bulkCourse.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem5.Text = "Select class";
            this.bulkCourse.Items.Add(radListDataItem5);
            this.bulkCourse.Location = new System.Drawing.Point(3, 3);
            this.bulkCourse.Name = "bulkCourse";
            this.bulkCourse.Size = new System.Drawing.Size(140, 20);
            this.bulkCourse.TabIndex = 0;
            // 
            // bulkSection
            // 
            this.bulkSection.AccessibleName = "Section";
            this.bulkSection.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.bulkSection.Location = new System.Drawing.Point(149, 3);
            this.bulkSection.Name = "bulkSection";
            this.bulkSection.Size = new System.Drawing.Size(120, 20);
            this.bulkSection.TabIndex = 1;
            // 
            // bulkYear
            // 
            this.bulkYear.AccessibleName = "Academic year";
            this.bulkYear.Location = new System.Drawing.Point(275, 3);
            this.bulkYear.Name = "bulkYear";
            this.bulkYear.NullText = "Academic year";
            this.bulkYear.Size = new System.Drawing.Size(105, 20);
            this.bulkYear.TabIndex = 2;
            // 
            // bulkClassJoined
            // 
            this.bulkClassJoined.AccessibleName = "Class joined";
            this.bulkClassJoined.Location = new System.Drawing.Point(3, 29);
            this.bulkClassJoined.MaxLength = 80;
            this.bulkClassJoined.Name = "bulkClassJoined";
            this.bulkClassJoined.NullText = "Class joined";
            this.bulkClassJoined.Size = new System.Drawing.Size(135, 20);
            this.bulkClassJoined.TabIndex = 3;
            // 
            // bulkClassLeft
            // 
            this.bulkClassLeft.AccessibleName = "Class left";
            this.bulkClassLeft.Location = new System.Drawing.Point(144, 29);
            this.bulkClassLeft.MaxLength = 80;
            this.bulkClassLeft.Name = "bulkClassLeft";
            this.bulkClassLeft.NullText = "Class left (auto)";
            this.bulkClassLeft.Size = new System.Drawing.Size(135, 20);
            this.bulkClassLeft.TabIndex = 4;
            // 
            // bulkDate
            // 
            this.bulkDate.AccessibleName = "Certificate date";
            this.bulkDate.Location = new System.Drawing.Point(3, 55);
            this.bulkDate.Name = "bulkDate";
            this.bulkDate.NullText = "Certificate date";
            this.bulkDate.Size = new System.Drawing.Size(110, 20);
            this.bulkDate.TabIndex = 5;
            this.bulkDate.TabStop = false;
            this.bulkDate.Value = new System.DateTime(((long)(0)));
            // 
            // bulkApplication
            // 
            this.bulkApplication.AccessibleName = "Application date";
            this.bulkApplication.Location = new System.Drawing.Point(119, 55);
            this.bulkApplication.Name = "bulkApplication";
            this.bulkApplication.NullText = "Application date";
            this.bulkApplication.Size = new System.Drawing.Size(110, 20);
            this.bulkApplication.TabIndex = 6;
            this.bulkApplication.TabStop = false;
            this.bulkApplication.Value = new System.DateTime(((long)(0)));
            // 
            // bulkLeaving
            // 
            this.bulkLeaving.AccessibleName = "Leaving date";
            this.bulkLeaving.Location = new System.Drawing.Point(235, 55);
            this.bulkLeaving.Name = "bulkLeaving";
            this.bulkLeaving.NullText = "Leaving date";
            this.bulkLeaving.Size = new System.Drawing.Size(110, 20);
            this.bulkLeaving.TabIndex = 7;
            this.bulkLeaving.TabStop = false;
            this.bulkLeaving.Value = new System.DateTime(((long)(0)));
            // 
            // bulkPromotion
            // 
            this.bulkPromotion.AccessibleName = "Qualified for promotion";
            this.bulkPromotion.Location = new System.Drawing.Point(3, 81);
            this.bulkPromotion.MaxLength = 80;
            this.bulkPromotion.Name = "bulkPromotion";
            this.bulkPromotion.NullText = "Promotion (YES)";
            this.bulkPromotion.Size = new System.Drawing.Size(135, 20);
            this.bulkPromotion.TabIndex = 8;
            // 
            // bulkFeesPaid
            // 
            this.bulkFeesPaid.AccessibleName = "Fees paid on certificate";
            this.bulkFeesPaid.Location = new System.Drawing.Point(144, 81);
            this.bulkFeesPaid.MaxLength = 80;
            this.bulkFeesPaid.Name = "bulkFeesPaid";
            this.bulkFeesPaid.NullText = "Fees paid (YES)";
            this.bulkFeesPaid.Size = new System.Drawing.Size(135, 20);
            this.bulkFeesPaid.TabIndex = 9;
            // 
            // bulkConduct
            // 
            this.bulkConduct.AccessibleName = "Conduct";
            this.bulkConduct.Location = new System.Drawing.Point(3, 107);
            this.bulkConduct.MaxLength = 120;
            this.bulkConduct.Name = "bulkConduct";
            this.bulkConduct.NullText = "Conduct";
            this.bulkConduct.Size = new System.Drawing.Size(135, 20);
            this.bulkConduct.TabIndex = 10;
            // 
            // bulkSubjects
            // 
            this.bulkSubjects.AccessibleName = "Common subjects";
            this.bulkSubjects.Location = new System.Drawing.Point(144, 107);
            this.bulkSubjects.MaxLength = 255;
            this.bulkSubjects.Name = "bulkSubjects";
            this.bulkSubjects.NullText = "Common subjects";
            this.bulkSubjects.Size = new System.Drawing.Size(160, 20);
            this.bulkSubjects.TabIndex = 11;
            // 
            // bulkReason
            // 
            this.bulkReason.AccessibleName = "Reason for leaving";
            this.bulkReason.Location = new System.Drawing.Point(3, 133);
            this.bulkReason.Name = "bulkReason";
            this.bulkReason.NullText = "Reason for leaving";
            this.bulkReason.Size = new System.Drawing.Size(180, 20);
            this.bulkReason.TabIndex = 12;
            // 
            // bulkNote
            // 
            this.bulkNote.AccessibleName = "Certificate note";
            this.bulkNote.Location = new System.Drawing.Point(3, 159);
            this.bulkNote.MaxLength = 1000;
            this.bulkNote.Name = "bulkNote";
            this.bulkNote.NullText = "Certificate note";
            this.bulkNote.Size = new System.Drawing.Size(200, 20);
            this.bulkNote.TabIndex = 13;
            // 
            // bulkDuplicateReason
            // 
            this.bulkDuplicateReason.AccessibleName = "Duplicate reason";
            this.bulkDuplicateReason.Enabled = false;
            this.bulkDuplicateReason.Location = new System.Drawing.Point(3, 185);
            this.bulkDuplicateReason.MaxLength = 255;
            this.bulkDuplicateReason.Name = "bulkDuplicateReason";
            this.bulkDuplicateReason.NullText = "Duplicate reason";
            this.bulkDuplicateReason.Size = new System.Drawing.Size(180, 20);
            this.bulkDuplicateReason.TabIndex = 14;
            // 
            // bulkDuplicates
            // 
            this.bulkDuplicates.Location = new System.Drawing.Point(189, 185);
            this.bulkDuplicates.Name = "bulkDuplicates";
            this.bulkDuplicates.Size = new System.Drawing.Size(145, 18);
            this.bulkDuplicates.TabIndex = 15;
            this.bulkDuplicates.Text = "Generate duplicates";
            // 
            // bulkDeactivate
            // 
            this.bulkDeactivate.CheckState = System.Windows.Forms.CheckState.Checked;
            this.bulkDeactivate.Enabled = false;
            this.bulkDeactivate.Location = new System.Drawing.Point(3, 211);
            this.bulkDeactivate.Name = "bulkDeactivate";
            this.bulkDeactivate.Size = new System.Drawing.Size(255, 18);
            this.bulkDeactivate.TabIndex = 16;
            this.bulkDeactivate.Text = "Mark students inactive after original issue";
            this.bulkDeactivate.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // bulkAllowFeeDue
            // 
            this.bulkAllowFeeDue.Location = new System.Drawing.Point(264, 211);
            this.bulkAllowFeeDue.Name = "bulkAllowFeeDue";
            this.bulkAllowFeeDue.Size = new System.Drawing.Size(116, 18);
            this.bulkAllowFeeDue.TabIndex = 17;
            this.bulkAllowFeeDue.Text = "Allow fee dues";
            // 
            // bulkLoad
            // 
            this.bulkLoad.Location = new System.Drawing.Point(3, 235);
            this.bulkLoad.Name = "bulkLoad";
            this.bulkLoad.Size = new System.Drawing.Size(125, 24);
            this.bulkLoad.TabIndex = 18;
            this.bulkLoad.Text = "Preview Students";
            // 
            // bulkViewPopup
            // 
            this.bulkViewPopup.Location = new System.Drawing.Point(134, 235);
            this.bulkViewPopup.Name = "bulkViewPopup";
            this.bulkViewPopup.Size = new System.Drawing.Size(110, 24);
            this.bulkViewPopup.TabIndex = 19;
            this.bulkViewPopup.Text = "View Popup";
            // 
            // bulkIssue
            // 
            this.bulkIssue.Enabled = false;
            this.bulkIssue.Location = new System.Drawing.Point(250, 235);
            this.bulkIssue.Name = "bulkIssue";
            this.bulkIssue.Size = new System.Drawing.Size(110, 24);
            this.bulkIssue.TabIndex = 20;
            this.bulkIssue.Text = "Issue selected";
            // 
            // bulkPrintExisting
            // 
            this.bulkPrintExisting.Location = new System.Drawing.Point(3, 265);
            this.bulkPrintExisting.Name = "bulkPrintExisting";
            this.bulkPrintExisting.Size = new System.Drawing.Size(180, 24);
            this.bulkPrintExisting.TabIndex = 21;
            this.bulkPrintExisting.Text = "Print Existing Duplicates";
            // 
            // bulkHeader
            // 
            this.bulkHeader.AccessibleName = "Print header";
            this.bulkHeader.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem6.Selected = true;
            radListDataItem6.Text = "Header from App";
            radListDataItem7.Text = "Letterhead (content only)";
            this.bulkHeader.Items.Add(radListDataItem6);
            this.bulkHeader.Items.Add(radListDataItem7);
            this.bulkHeader.Location = new System.Drawing.Point(189, 265);
            this.bulkHeader.Name = "bulkHeader";
            this.bulkHeader.Size = new System.Drawing.Size(180, 20);
            this.bulkHeader.TabIndex = 22;
            this.bulkHeader.Text = "Header from App";
            // 
            // bulkPrintFields
            // 
            this.bulkPrintFields.AccessibleName = "Optional print fields";
            this.bulkPrintFields.Location = new System.Drawing.Point(3, 295);
            this.bulkPrintFields.Name = "bulkPrintFields";
            this.bulkPrintFields.Size = new System.Drawing.Size(215, 20);
            this.bulkPrintFields.TabIndex = 23;
            // 
            // bulkTabs
            // 
            this.bulkTabs.Controls.Add(this.bulkReviewPage);
            this.bulkTabs.Controls.Add(this.bulkResultsPage);
            this.bulkTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkTabs.Location = new System.Drawing.Point(15, 140);
            this.bulkTabs.Name = "bulkTabs";
            this.bulkTabs.SelectedPage = this.bulkReviewPage;
            this.bulkTabs.Size = new System.Drawing.Size(400, 1);
            this.bulkTabs.TabIndex = 1;
            // 
            // bulkReviewPage
            // 
            this.bulkReviewPage.Controls.Add(this.bulkStudents);
            this.bulkReviewPage.Controls.Add(this.bulkEligibility);
            this.bulkReviewPage.Location = new System.Drawing.Point(0, 0);
            this.bulkReviewPage.Name = "bulkReviewPage";
            this.bulkReviewPage.Size = new System.Drawing.Size(200, 100);
            this.bulkReviewPage.Text = "Review students";
            // 
            // bulkStudents
            // 
            this.bulkStudents.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkStudents.Location = new System.Drawing.Point(0, 24);
            // 
            // 
            // 
            this.bulkStudents.MasterTemplate.AllowAddNewRow = false;
            this.bulkStudents.MasterTemplate.AllowDeleteRow = false;
            this.bulkStudents.MasterTemplate.AutoGenerateColumns = false;
            gridViewCheckBoxColumn1.EditMode = Telerik.WinControls.UI.EditMode.OnValueChange;
            gridViewCheckBoxColumn1.FieldName = "Include";
            gridViewCheckBoxColumn1.HeaderText = "Include";
            gridViewCheckBoxColumn1.Name = "Include";
            gridViewCheckBoxColumn1.Width = 62;
            gridViewTextBoxColumn16.FieldName = "Stud_ID";
            gridViewTextBoxColumn16.HeaderText = "Student ID";
            gridViewTextBoxColumn16.Name = "Stud_ID";
            gridViewTextBoxColumn16.ReadOnly = true;
            gridViewTextBoxColumn16.Width = 115;
            gridViewTextBoxColumn17.FieldName = "Stud_Name";
            gridViewTextBoxColumn17.HeaderText = "Student name";
            gridViewTextBoxColumn17.Name = "Stud_Name";
            gridViewTextBoxColumn17.ReadOnly = true;
            gridViewTextBoxColumn17.Width = 250;
            gridViewTextBoxColumn18.FieldName = "AdmnNo";
            gridViewTextBoxColumn18.HeaderText = "Admission no.";
            gridViewTextBoxColumn18.Name = "AdmnNo";
            gridViewTextBoxColumn18.ReadOnly = true;
            gridViewTextBoxColumn18.Width = 120;
            gridViewTextBoxColumn19.FieldName = "Section";
            gridViewTextBoxColumn19.HeaderText = "Section";
            gridViewTextBoxColumn19.Name = "Section";
            gridViewTextBoxColumn19.ReadOnly = true;
            gridViewTextBoxColumn19.Width = 100;
            gridViewDecimalColumn1.FieldName = "FeeDue";
            gridViewDecimalColumn1.FormatString = "{0:N2}";
            gridViewDecimalColumn1.HeaderText = "Fee due";
            gridViewDecimalColumn1.Name = "FeeDue";
            gridViewDecimalColumn1.ReadOnly = true;
            gridViewDecimalColumn1.Width = 95;
            gridViewTextBoxColumn20.FieldName = "Original";
            gridViewTextBoxColumn20.HeaderText = "Issued original";
            gridViewTextBoxColumn20.Name = "Original";
            gridViewTextBoxColumn20.ReadOnly = true;
            gridViewTextBoxColumn20.Width = 145;
            gridViewTextBoxColumn21.FieldName = "Review";
            gridViewTextBoxColumn21.HeaderText = "Review";
            gridViewTextBoxColumn21.Name = "Review";
            gridViewTextBoxColumn21.ReadOnly = true;
            gridViewTextBoxColumn21.Width = 210;
            this.bulkStudents.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewCheckBoxColumn1,
            gridViewTextBoxColumn16,
            gridViewTextBoxColumn17,
            gridViewTextBoxColumn18,
            gridViewTextBoxColumn19,
            gridViewDecimalColumn1,
            gridViewTextBoxColumn20,
            gridViewTextBoxColumn21});
            this.bulkStudents.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.bulkStudents.Name = "bulkStudents";
            this.bulkStudents.ShowGroupPanel = false;
            this.bulkStudents.Size = new System.Drawing.Size(200, 76);
            this.bulkStudents.TabIndex = 0;
            // 
            // bulkEligibility
            // 
            this.bulkEligibility.AutoSize = false;
            this.bulkEligibility.Dock = System.Windows.Forms.DockStyle.Top;
            this.bulkEligibility.Location = new System.Drawing.Point(0, 0);
            this.bulkEligibility.Name = "bulkEligibility";
            this.bulkEligibility.Size = new System.Drawing.Size(200, 24);
            this.bulkEligibility.TabIndex = 1;
            // 
            // bulkResultsPage
            // 
            this.bulkResultsPage.Controls.Add(this.bulkResults);
            this.bulkResultsPage.Controls.Add(this.bulkOutput);
            this.bulkResultsPage.Location = new System.Drawing.Point(0, 0);
            this.bulkResultsPage.Name = "bulkResultsPage";
            this.bulkResultsPage.Size = new System.Drawing.Size(200, 100);
            this.bulkResultsPage.Text = "Batch results";
            // 
            // bulkResults
            // 
            this.bulkResults.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkResults.Location = new System.Drawing.Point(0, 36);
            // 
            // 
            // 
            this.bulkResults.MasterTemplate.AllowAddNewRow = false;
            this.bulkResults.MasterTemplate.AutoGenerateColumns = false;
            gridViewTextBoxColumn22.FieldName = "Student";
            gridViewTextBoxColumn22.HeaderText = "Student ID";
            gridViewTextBoxColumn22.Name = "Student";
            gridViewTextBoxColumn22.Width = 85;
            gridViewTextBoxColumn23.FieldName = "Name";
            gridViewTextBoxColumn23.HeaderText = "Student name";
            gridViewTextBoxColumn23.Name = "Name";
            gridViewTextBoxColumn23.Width = 165;
            gridViewTextBoxColumn24.FieldName = "Certificate";
            gridViewTextBoxColumn24.HeaderText = "Certificate ID";
            gridViewTextBoxColumn24.Name = "Certificate";
            gridViewTextBoxColumn24.Width = 155;
            gridViewTextBoxColumn25.FieldName = "Outcome";
            gridViewTextBoxColumn25.HeaderText = "Outcome";
            gridViewTextBoxColumn25.Name = "Outcome";
            gridViewTextBoxColumn25.Width = 90;
            gridViewTextBoxColumn26.FieldName = "Reason";
            gridViewTextBoxColumn26.HeaderText = "Reason";
            gridViewTextBoxColumn26.Name = "Reason";
            gridViewTextBoxColumn26.Width = 425;
            this.bulkResults.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn22,
            gridViewTextBoxColumn23,
            gridViewTextBoxColumn24,
            gridViewTextBoxColumn25,
            gridViewTextBoxColumn26});
            this.bulkResults.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.bulkResults.Name = "bulkResults";
            this.bulkResults.ReadOnly = true;
            this.bulkResults.Size = new System.Drawing.Size(200, 64);
            this.bulkResults.TabIndex = 0;
            // 
            // bulkOutput
            // 
            this.bulkOutput.Controls.Add(this.bulkPrint);
            this.bulkOutput.Controls.Add(this.bulkDownload);
            this.bulkOutput.Dock = System.Windows.Forms.DockStyle.Top;
            this.bulkOutput.Location = new System.Drawing.Point(0, 0);
            this.bulkOutput.Name = "bulkOutput";
            this.bulkOutput.Size = new System.Drawing.Size(200, 36);
            this.bulkOutput.TabIndex = 1;
            // 
            // bulkPrint
            // 
            this.bulkPrint.Enabled = false;
            this.bulkPrint.Location = new System.Drawing.Point(3, 3);
            this.bulkPrint.Name = "bulkPrint";
            this.bulkPrint.Size = new System.Drawing.Size(130, 24);
            this.bulkPrint.TabIndex = 0;
            this.bulkPrint.Text = "Print Generated";
            // 
            // bulkDownload
            // 
            this.bulkDownload.Enabled = false;
            this.bulkDownload.Location = new System.Drawing.Point(3, 33);
            this.bulkDownload.Name = "bulkDownload";
            this.bulkDownload.Size = new System.Drawing.Size(130, 24);
            this.bulkDownload.TabIndex = 1;
            this.bulkDownload.Text = "Download Batch";
            // 
            // bulkFeedback
            // 
            this.bulkFeedback.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkFeedback.Location = new System.Drawing.Point(15, 67);
            this.bulkFeedback.Name = "bulkFeedback";
            this.bulkFeedback.Size = new System.Drawing.Size(400, 18);
            this.bulkFeedback.TabIndex = 2;
            this.bulkFeedback.Text = "Select a class and load its students.";
            // 
            // settingsPage
            // 
            this.settingsPage.Controls.Add(this.settingsPanel);
            this.settingsPage.ItemSize = new System.Drawing.SizeF(72F, 28F);
            this.settingsPage.Location = new System.Drawing.Point(0, 0);
            this.settingsPage.Name = "settingsPage";
            this.settingsPage.Size = new System.Drawing.Size(200, 100);
            this.settingsPage.Text = "TC Settings";
            // 
            // settingsPanel
            // 
            this.settingsPanel.AutoScroll = true;
            this.settingsPanel.Controls.Add(this.formatLabel);
            this.settingsPanel.Controls.Add(this.numberFormat);
            this.settingsPanel.Controls.Add(this.blockFees);
            this.settingsPanel.Controls.Add(this.markInactive);
            this.settingsPanel.Controls.Add(this.defaultConductLabel);
            this.settingsPanel.Controls.Add(this.defaultConduct);
            this.settingsPanel.Controls.Add(this.defaultMotherTongueLabel);
            this.settingsPanel.Controls.Add(this.defaultMotherTongue);
            this.settingsPanel.Controls.Add(this.defaultMediumInstructionLabel);
            this.settingsPanel.Controls.Add(this.defaultMediumInstruction);
            this.settingsPanel.Controls.Add(this.defaultLanguagesPart1Label);
            this.settingsPanel.Controls.Add(this.defaultLanguagesPart1);
            this.settingsPanel.Controls.Add(this.defaultLanguagesPart2Label);
            this.settingsPanel.Controls.Add(this.defaultLanguagesPart2);
            this.settingsPanel.Controls.Add(this.defaultOptionalPart3Label);
            this.settingsPanel.Controls.Add(this.defaultOptionalPart3);
            this.settingsPanel.Controls.Add(this.defaultCheckedByLabel);
            this.settingsPanel.Controls.Add(this.defaultCheckedBy);
            this.settingsPanel.Controls.Add(this.defaultPrincipalLabelLabel);
            this.settingsPanel.Controls.Add(this.defaultPrincipalLabel);
            this.settingsPanel.Controls.Add(this.defaultNoteTextLabel);
            this.settingsPanel.Controls.Add(this.defaultNoteText);
            this.settingsPanel.Controls.Add(this.defaultCollegeNamePlaceLabel);
            this.settingsPanel.Controls.Add(this.defaultCollegeNamePlace);
            this.settingsPanel.Controls.Add(this.saveSettings);
            this.settingsPanel.Controls.Add(this.settingsFeedback);
            this.settingsPanel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.settingsPanel.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.settingsPanel.Location = new System.Drawing.Point(0, 0);
            this.settingsPanel.Name = "settingsPanel";
            this.settingsPanel.Padding = new System.Windows.Forms.Padding(12);
            this.settingsPanel.Size = new System.Drawing.Size(200, 100);
            this.settingsPanel.TabIndex = 0;
            this.settingsPanel.WrapContents = false;
            // 
            // formatLabel
            // 
            this.formatLabel.Location = new System.Drawing.Point(15, 15);
            this.formatLabel.Name = "formatLabel";
            this.formatLabel.Size = new System.Drawing.Size(100, 18);
            this.formatLabel.TabIndex = 0;
            this.formatLabel.Text = "Certificate ID Format";
            // 
            // numberFormat
            // 
            this.numberFormat.AccessibleName = "Certificate ID Format";
            this.numberFormat.Location = new System.Drawing.Point(15, 39);
            this.numberFormat.MaxLength = 120;
            this.numberFormat.Name = "numberFormat";
            this.numberFormat.NullText = "TC-{year}-{seq:05d}";
            this.numberFormat.Size = new System.Drawing.Size(360, 20);
            this.numberFormat.TabIndex = 1;
            // 
            // blockFees
            // 
            this.blockFees.Location = new System.Drawing.Point(15, 65);
            this.blockFees.Name = "blockFees";
            this.blockFees.Size = new System.Drawing.Size(235, 18);
            this.blockFees.TabIndex = 2;
            this.blockFees.Text = "Block TC if fee dues exist";
            // 
            // markInactive
            // 
            this.markInactive.CheckState = System.Windows.Forms.CheckState.Checked;
            this.markInactive.Enabled = false;
            this.markInactive.Location = new System.Drawing.Point(15, 89);
            this.markInactive.Name = "markInactive";
            this.markInactive.Size = new System.Drawing.Size(235, 18);
            this.markInactive.TabIndex = 3;
            this.markInactive.Text = "Auto mark student inactive";
            this.markInactive.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // defaultConductLabel
            // 
            this.defaultConductLabel.Location = new System.Drawing.Point(15, 113);
            this.defaultConductLabel.Name = "defaultConductLabel";
            this.defaultConductLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultConductLabel.TabIndex = 4;
            this.defaultConductLabel.Text = "Conduct";
            // 
            // defaultConduct
            // 
            this.defaultConduct.AccessibleName = "Conduct";
            this.defaultConduct.Location = new System.Drawing.Point(15, 137);
            this.defaultConduct.MaxLength = 120;
            this.defaultConduct.Name = "defaultConduct";
            this.defaultConduct.Size = new System.Drawing.Size(360, 20);
            this.defaultConduct.TabIndex = 5;
            // 
            // defaultMotherTongueLabel
            // 
            this.defaultMotherTongueLabel.Location = new System.Drawing.Point(15, 163);
            this.defaultMotherTongueLabel.Name = "defaultMotherTongueLabel";
            this.defaultMotherTongueLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultMotherTongueLabel.TabIndex = 6;
            this.defaultMotherTongueLabel.Text = "Mother tongue";
            // 
            // defaultMotherTongue
            // 
            this.defaultMotherTongue.AccessibleName = "Mother tongue";
            this.defaultMotherTongue.Location = new System.Drawing.Point(15, 187);
            this.defaultMotherTongue.MaxLength = 120;
            this.defaultMotherTongue.Name = "defaultMotherTongue";
            this.defaultMotherTongue.Size = new System.Drawing.Size(360, 20);
            this.defaultMotherTongue.TabIndex = 7;
            // 
            // defaultMediumInstructionLabel
            // 
            this.defaultMediumInstructionLabel.Location = new System.Drawing.Point(15, 213);
            this.defaultMediumInstructionLabel.Name = "defaultMediumInstructionLabel";
            this.defaultMediumInstructionLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultMediumInstructionLabel.TabIndex = 8;
            this.defaultMediumInstructionLabel.Text = "Medium of instruction";
            // 
            // defaultMediumInstruction
            // 
            this.defaultMediumInstruction.AccessibleName = "Medium of instruction";
            this.defaultMediumInstruction.Location = new System.Drawing.Point(15, 237);
            this.defaultMediumInstruction.MaxLength = 120;
            this.defaultMediumInstruction.Name = "defaultMediumInstruction";
            this.defaultMediumInstruction.Size = new System.Drawing.Size(360, 20);
            this.defaultMediumInstruction.TabIndex = 9;
            // 
            // defaultLanguagesPart1Label
            // 
            this.defaultLanguagesPart1Label.Location = new System.Drawing.Point(15, 263);
            this.defaultLanguagesPart1Label.Name = "defaultLanguagesPart1Label";
            this.defaultLanguagesPart1Label.Size = new System.Drawing.Size(100, 18);
            this.defaultLanguagesPart1Label.TabIndex = 10;
            this.defaultLanguagesPart1Label.Text = "Languages Part I";
            // 
            // defaultLanguagesPart1
            // 
            this.defaultLanguagesPart1.AccessibleName = "Languages Part I";
            this.defaultLanguagesPart1.Location = new System.Drawing.Point(15, 287);
            this.defaultLanguagesPart1.MaxLength = 255;
            this.defaultLanguagesPart1.Name = "defaultLanguagesPart1";
            this.defaultLanguagesPart1.Size = new System.Drawing.Size(360, 20);
            this.defaultLanguagesPart1.TabIndex = 11;
            // 
            // defaultLanguagesPart2Label
            // 
            this.defaultLanguagesPart2Label.Location = new System.Drawing.Point(15, 313);
            this.defaultLanguagesPart2Label.Name = "defaultLanguagesPart2Label";
            this.defaultLanguagesPart2Label.Size = new System.Drawing.Size(100, 18);
            this.defaultLanguagesPart2Label.TabIndex = 12;
            this.defaultLanguagesPart2Label.Text = "Languages Part II";
            // 
            // defaultLanguagesPart2
            // 
            this.defaultLanguagesPart2.AccessibleName = "Languages Part II";
            this.defaultLanguagesPart2.Location = new System.Drawing.Point(15, 337);
            this.defaultLanguagesPart2.MaxLength = 255;
            this.defaultLanguagesPart2.Name = "defaultLanguagesPart2";
            this.defaultLanguagesPart2.Size = new System.Drawing.Size(360, 20);
            this.defaultLanguagesPart2.TabIndex = 13;
            // 
            // defaultOptionalPart3Label
            // 
            this.defaultOptionalPart3Label.Location = new System.Drawing.Point(15, 363);
            this.defaultOptionalPart3Label.Name = "defaultOptionalPart3Label";
            this.defaultOptionalPart3Label.Size = new System.Drawing.Size(100, 18);
            this.defaultOptionalPart3Label.TabIndex = 14;
            this.defaultOptionalPart3Label.Text = "Optional subjects Part III";
            // 
            // defaultOptionalPart3
            // 
            this.defaultOptionalPart3.AccessibleName = "Optional subjects Part III";
            this.defaultOptionalPart3.Location = new System.Drawing.Point(15, 387);
            this.defaultOptionalPart3.MaxLength = 255;
            this.defaultOptionalPart3.Name = "defaultOptionalPart3";
            this.defaultOptionalPart3.Size = new System.Drawing.Size(360, 20);
            this.defaultOptionalPart3.TabIndex = 15;
            // 
            // defaultCheckedByLabel
            // 
            this.defaultCheckedByLabel.Location = new System.Drawing.Point(15, 413);
            this.defaultCheckedByLabel.Name = "defaultCheckedByLabel";
            this.defaultCheckedByLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultCheckedByLabel.TabIndex = 16;
            this.defaultCheckedByLabel.Text = "Checked by";
            // 
            // defaultCheckedBy
            // 
            this.defaultCheckedBy.AccessibleName = "Checked by";
            this.defaultCheckedBy.Location = new System.Drawing.Point(15, 437);
            this.defaultCheckedBy.MaxLength = 120;
            this.defaultCheckedBy.Name = "defaultCheckedBy";
            this.defaultCheckedBy.Size = new System.Drawing.Size(360, 20);
            this.defaultCheckedBy.TabIndex = 17;
            // 
            // defaultPrincipalLabelLabel
            // 
            this.defaultPrincipalLabelLabel.Location = new System.Drawing.Point(15, 463);
            this.defaultPrincipalLabelLabel.Name = "defaultPrincipalLabelLabel";
            this.defaultPrincipalLabelLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultPrincipalLabelLabel.TabIndex = 18;
            this.defaultPrincipalLabelLabel.Text = "Principal label";
            // 
            // defaultPrincipalLabel
            // 
            this.defaultPrincipalLabel.AccessibleName = "Principal label";
            this.defaultPrincipalLabel.Location = new System.Drawing.Point(15, 487);
            this.defaultPrincipalLabel.MaxLength = 180;
            this.defaultPrincipalLabel.Name = "defaultPrincipalLabel";
            this.defaultPrincipalLabel.Size = new System.Drawing.Size(360, 20);
            this.defaultPrincipalLabel.TabIndex = 19;
            // 
            // defaultNoteTextLabel
            // 
            this.defaultNoteTextLabel.Location = new System.Drawing.Point(15, 513);
            this.defaultNoteTextLabel.Name = "defaultNoteTextLabel";
            this.defaultNoteTextLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultNoteTextLabel.TabIndex = 20;
            this.defaultNoteTextLabel.Text = "Certificate note";
            // 
            // defaultNoteText
            // 
            this.defaultNoteText.AccessibleName = "Certificate note";
            this.defaultNoteText.Location = new System.Drawing.Point(15, 537);
            this.defaultNoteText.MaxLength = 1000;
            this.defaultNoteText.Name = "defaultNoteText";
            this.defaultNoteText.Size = new System.Drawing.Size(360, 20);
            this.defaultNoteText.TabIndex = 21;
            // 
            // defaultCollegeNamePlaceLabel
            // 
            this.defaultCollegeNamePlaceLabel.Location = new System.Drawing.Point(15, 563);
            this.defaultCollegeNamePlaceLabel.Name = "defaultCollegeNamePlaceLabel";
            this.defaultCollegeNamePlaceLabel.Size = new System.Drawing.Size(100, 18);
            this.defaultCollegeNamePlaceLabel.TabIndex = 22;
            this.defaultCollegeNamePlaceLabel.Text = "College name and place";
            // 
            // defaultCollegeNamePlace
            // 
            this.defaultCollegeNamePlace.AccessibleName = "College name and place";
            this.defaultCollegeNamePlace.Location = new System.Drawing.Point(15, 587);
            this.defaultCollegeNamePlace.MaxLength = 255;
            this.defaultCollegeNamePlace.Name = "defaultCollegeNamePlace";
            this.defaultCollegeNamePlace.Size = new System.Drawing.Size(360, 20);
            this.defaultCollegeNamePlace.TabIndex = 23;
            // 
            // saveSettings
            // 
            this.saveSettings.Enabled = false;
            this.saveSettings.Location = new System.Drawing.Point(15, 613);
            this.saveSettings.Name = "saveSettings";
            this.saveSettings.Size = new System.Drawing.Size(140, 24);
            this.saveSettings.TabIndex = 24;
            this.saveSettings.Text = "Save Settings";
            // 
            // settingsFeedback
            // 
            this.settingsFeedback.Location = new System.Drawing.Point(15, 643);
            this.settingsFeedback.Name = "settingsFeedback";
            this.settingsFeedback.Size = new System.Drawing.Size(100, 18);
            this.settingsFeedback.TabIndex = 25;
            // 
            // TransferCertificate
            // 
            this.ClientSize = new System.Drawing.Size(1080, 610);
            this.Controls.Add(this.workspaceTabs);
            this.MinimumSize = new System.Drawing.Size(680, 380);
            this.Name = "TransferCertificate";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Transfer Certificate";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.summary)).EndInit();
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuedFrom)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuedTo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.recordStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.batchId)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.load)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportCsv)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.restoreSelected)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.records.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.records)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.workspaceTabs)).EndInit();
            this.workspaceTabs.ResumeLayout(false);
            this.issuePage.ResumeLayout(false);
            this.issueLayout.ResumeLayout(false);
            this.issueLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.issueSections)).EndInit();
            this.issueSections.ResumeLayout(false);
            this.issueCorePage.ResumeLayout(false);
            this.issueForm.ResumeLayout(false);
            this.issueForm.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.studentQuery)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.findStudent)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker.EditorControl.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker.EditorControl)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPicker)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidatePlacement)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateCertificate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateFees)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.candidateAttendance)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.classJoined)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.classLeft)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leavingDate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applicationDate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.certificateDate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leavingReason)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.conduct)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.promotion)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesPaid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.subjects)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.abilities)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.certificateNote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.remarks)).EndInit();
            this.issueOptionalPage.ResumeLayout(false);
            this.issueOptionalFields.ResumeLayout(false);
            this.issueOptionalFields.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.admissionDate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.casteCategory)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issuePrintFields)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.guardianName)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentGuardianNames)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.nationalityReligion)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateOfBirthWords)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collegeNamePlace)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.motherTongue)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.mediumInstruction)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.languagesPartOne)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.languagesPartTwo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.optionalPartThree)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.firstAdmittedClassYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.nextClassEligibility)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.universityEligibility)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.scholarship)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.scholarshipDetails)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concession)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionDetails)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.identificationMarkOne)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.identificationMarkTwo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.checkedBy)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.principalLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedBy)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedMobile)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectedRelation)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachmentName)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attachmentNote)).EndInit();
            this.issueActions.ResumeLayout(false);
            this.issueActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.allowFeeDue)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.correctionReason)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveDraft)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueOriginal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.newCertificate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.issueFeedback)).EndInit();
            this.registerPage.ResumeLayout(false);
            this.bulkPage.ResumeLayout(false);
            this.bulkLayout.ResumeLayout(false);
            this.bulkLayout.PerformLayout();
            this.bulkOptions.ResumeLayout(false);
            this.bulkOptions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkCourse)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSection)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkYear)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkClassJoined)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkClassLeft)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkApplication)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkLeaving)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPromotion)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkFeesPaid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkConduct)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSubjects)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkReason)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkNote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDuplicateReason)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDuplicates)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDeactivate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkAllowFeeDue)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkLoad)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkViewPopup)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkIssue)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrintExisting)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkHeader)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrintFields)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkTabs)).EndInit();
            this.bulkTabs.ResumeLayout(false);
            this.bulkReviewPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.bulkStudents.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkStudents)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkEligibility)).EndInit();
            this.bulkResultsPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.bulkResults.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkResults)).EndInit();
            this.bulkOutput.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.bulkPrint)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkDownload)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkFeedback)).EndInit();
            this.settingsPage.ResumeLayout(false);
            this.settingsPanel.ResumeLayout(false);
            this.settingsPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.formatLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.numberFormat)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.blockFees)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.markInactive)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultConductLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultConduct)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMotherTongueLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMotherTongue)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMediumInstructionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultMediumInstruction)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart1Label)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart1)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart2Label)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultLanguagesPart2)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultOptionalPart3Label)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultOptionalPart3)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCheckedByLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCheckedBy)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPrincipalLabelLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultPrincipalLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultNoteTextLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultNoteText)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCollegeNamePlaceLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.defaultCollegeNamePlace)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveSettings)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.settingsFeedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            search.KeyDown += SearchKey;
            course.SelectedIndexChanged += CourseChanged;
            academicYear.KeyDown += SearchKey;
            batchId.KeyDown += SearchKey;
            load.Click += LoadClicked;
            exportCsv.Click += ExportCsvClicked;
            restoreSelected.Click += RestoreSelectedClicked;
            records.CommandCellClick += OpenCertificateClicked;
            findStudent.Click += SearchStudentsClicked;
            studentPicker.SelectedIndexChanged += CandidateChanged;
            issueOriginal.Click += IssueOriginalClicked;
            saveDraft.Click += IssueOriginalClicked;
            newCertificate.Click += ResetIssueEditor;
            bulkPrint.Click += PrintBulkClicked;
            bulkDownload.Click += DownloadBulkClicked;
            bulkCourse.SelectedIndexChanged += BulkCourseChanged;
            bulkSection.SelectedIndexChanged += ClearBulkReview;
            bulkLoad.Click += LoadBulkClicked;
            bulkViewPopup.Click += ViewBulkPopupClicked;
            bulkIssue.Click += IssueBulkClicked;
            bulkPrintExisting.Click += PrintExistingBulkClicked;
            bulkDuplicates.ToggleStateChanged += BulkDuplicatesChanged;
            bulkStudents.CellValueChanged += BulkInclusionChanged;
            bulkYear.TextChanged += BulkYearChanged;
            bulkReason.TextChanged += RefreshBulkEligibility;
            bulkLeaving.ValueChanged += RefreshBulkEligibility;
            bulkApplication.ValueChanged += RefreshBulkEligibility;
            bulkDate.ValueChanged += RefreshBulkEligibility;
            bulkDuplicateReason.TextChanged += RefreshBulkEligibility;
            bulkAllowFeeDue.ToggleStateChanged += RefreshBulkEligibility;
            saveSettings.Click += SaveSettingsClicked;
            workspaceTabs.SelectedPageChanged += SettingsPageChanged;
            Shown += Opened;
            this.ResumeLayout(false);

    }
}
