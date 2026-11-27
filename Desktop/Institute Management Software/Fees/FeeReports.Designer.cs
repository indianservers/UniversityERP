using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeReports
{
    private RadPanel canvas = null!;
    private TableLayoutPanel layout = null!;
    private TableLayoutPanel brand = null!;
    private RadLabel school = null!;
    private RadButton back = null!;
    private RadPanel hero = null!;
    private TableLayoutPanel heroRows = null!;
    private PictureBox reportIcon = null!;
    private PictureBox reportArt = null!;
    private RadLabel title = null!;
    private RadLabel subtitle = null!;
    private TableLayoutPanel cards = null!;
    private RadPanel studentTotalCard = null!;
    private TableLayoutPanel studentTotalRows = null!;
    private RadLabel studentTotalCaption = null!;
    private RadLabel studentTotal = null!;
    private RadPanel paidTotalCard = null!;
    private TableLayoutPanel paidTotalRows = null!;
    private RadLabel paidTotalCaption = null!;
    private RadLabel paidTotal = null!;
    private RadPanel dueTotalCard = null!;
    private TableLayoutPanel dueTotalRows = null!;
    private RadLabel dueTotalCaption = null!;
    private RadLabel dueTotal = null!;
    private RadPanel collectionRateCard = null!;
    private TableLayoutPanel collectionRateRows = null!;
    private RadLabel collectionRateCaption = null!;
    private RadLabel collectionRate = null!;
    private RadPageView filterTabs = null!;
    private RadGridView receiptReport = null!;
    private RadGridView collectionReport = null!;
    private RadPageViewPage filterPage = null!;
    private RadPageViewPage receiptPage = null!;
    private RadPageViewPage datePage = null!;
    private TableLayoutPanel filterPanels = null!;
    private RadPanel filterBox = null!;
    private TableLayoutPanel filters = null!;
    private RadLabel configuration = null!;
    private RadButton reset = null!;
    private RadLabel yearLabel = null!;
    private RadDropDownList year = null!;
    private RadLabel courseLabel = null!;
    private RadDropDownList course = null!;
    private RadLabel sectionLabel = null!;
    private RadDropDownList section = null!;
    private RadLabel feeTypeLabel = null!;
    private RadDropDownList feeType = null!;
    private RadLabel modeLabel = null!;
    private RadDropDownList mode = null!;
    private RadLabel concessionLabel = null!;
    private RadDropDownList concession = null!;
    private RadLabel basisLabel = null!;
    private RadDropDownList basis = null!;
    private RadLabel conditionLabel = null!;
    private RadDropDownList condition = null!;
    private RadLabel amountLabel = null!;
    private RadSpinEditor amount = null!;
    private RadCheckBox transport = null!;
    private RadCheckBox queryCourse = null!;
    private RadButton advanced = null!;
    private RadLabel advancedCaption = null!;
    private RadPanel scopeBox = null!;
    private TableLayoutPanel scopeRows = null!;
    private RadLabel scopeTitle = null!;
    private RadRadioButton byCourse = null!;
    private RadRadioButton bySection = null!;
    private RadRadioButton whole = null!;
    private RadPanel typeBox = null!;
    private TableLayoutPanel typeRows = null!;
    private RadLabel typeTitle = null!;
    private RadRadioButton standard = null!;
    private RadRadioButton allFees = null!;
    private RadRadioButton allTotal = null!;
    private RadRadioButton allOne = null!;
    private TableLayoutPanel receiptInputs = null!;
    private RadLabel receiptLabel = null!;
    private RadTextBox receipt = null!;
    private RadButton findReceipt = null!;
    private TableLayoutPanel dateInputs = null!;
    private RadLabel dateFromLabel = null!;
    private RadDateTimePicker dateFrom = null!;
    private RadLabel dateToLabel = null!;
    private RadDateTimePicker dateTo = null!;
    private RadButton applyDates = null!;
    private RadPanel reportPane = null!;
    private TableLayoutPanel reportRows = null!;
    private RadLabel reportTitle = null!;
    private RadDropDownButton exportButton = null!;
    private RadMenuItem exportExcel = null!;
    private RadMenuItem exportPdf = null!;
    private RadMenuItem exportPrint = null!;
    private RadDropDownButton reminders = null!;
    private RadMenuItem reminderSms = null!;
    private RadMenuItem reminderWhatsApp = null!;
    private RadMenuItem reminderEmail = null!;
    private RadButton expand = null!;
    private RadButton generate = null!;
    private RadLabel applied = null!;
    private RadLabel cashierClosing = null!;
    private RadLabel dataQuality = null!;
    private RadGridView report = null!;
    private GridViewTextBoxColumn reportReceiptNumber = null!;
    private GridViewTextBoxColumn reportPaymentMode = null!;
    private GridViewTextBoxColumn reportAcknowledgement = null!;
    private GridViewTextBoxColumn reportId = null!;
    private GridViewTextBoxColumn reportStudent = null!;
    private GridViewTextBoxColumn reportCourse = null!;
    private GridViewTextBoxColumn reportSection = null!;
    private GridViewTextBoxColumn reportHead = null!;
    private GridViewDecimalColumn reportPaid = null!;
    private GridViewDecimalColumn reportUnpaid = null!;
    private GridViewDecimalColumn reportConcession = null!;
    private GridViewDecimalColumn reportRequired = null!;
    private GridViewTextBoxColumn reportDate = null!;
    private GridViewTextBoxColumn reportTime = null!;
    private GridViewTextBoxColumn reportSeat = null!;
    private TableLayoutPanel actions = null!;
    private RadLabel quick = null!;
    private RadButton print = null!;
    private RadButton excel = null!;
    private RadButton pdf = null!;
    private RadButton dues = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
            System.ComponentModel.ComponentResourceManager resources = new System.ComponentModel.ComponentResourceManager(typeof(FeeReports));
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn30 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn31 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn32 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn33 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn34 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn9 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn10 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn11 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn12 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn35 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn36 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn37 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn38 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn39 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn40 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn41 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn42 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewSummaryItem gridViewSummaryItem6 = new Telerik.WinControls.UI.GridViewSummaryItem();
            Telerik.WinControls.UI.GridViewSummaryItem gridViewSummaryItem7 = new Telerik.WinControls.UI.GridViewSummaryItem();
            Telerik.WinControls.UI.GridViewSummaryItem gridViewSummaryItem8 = new Telerik.WinControls.UI.GridViewSummaryItem();
            Telerik.WinControls.UI.GridViewSummaryItem gridViewSummaryItem9 = new Telerik.WinControls.UI.GridViewSummaryItem();
            Telerik.WinControls.UI.GridViewSummaryItem gridViewSummaryItem10 = new Telerik.WinControls.UI.GridViewSummaryItem();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn43 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn44 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn45 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn46 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn13 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn14 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn47 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn48 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn49 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn50 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition5 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn51 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn52 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn53 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn54 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn55 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn56 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn15 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn16 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn57 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn58 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition6 = new Telerik.WinControls.UI.TableViewDefinition();
            this.canvas = new Telerik.WinControls.UI.RadPanel();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.brand = new System.Windows.Forms.TableLayoutPanel();
            this.school = new Telerik.WinControls.UI.RadLabel();
            this.back = new Telerik.WinControls.UI.RadButton();
            this.hero = new Telerik.WinControls.UI.RadPanel();
            this.heroRows = new System.Windows.Forms.TableLayoutPanel();
            this.reportIcon = new System.Windows.Forms.PictureBox();
            this.reportArt = new System.Windows.Forms.PictureBox();
            this.title = new Telerik.WinControls.UI.RadLabel();
            this.subtitle = new Telerik.WinControls.UI.RadLabel();
            this.cards = new System.Windows.Forms.TableLayoutPanel();
            this.studentTotalCard = new Telerik.WinControls.UI.RadPanel();
            this.studentTotalRows = new System.Windows.Forms.TableLayoutPanel();
            this.studentTotalCaption = new Telerik.WinControls.UI.RadLabel();
            this.studentTotal = new Telerik.WinControls.UI.RadLabel();
            this.paidTotalCard = new Telerik.WinControls.UI.RadPanel();
            this.paidTotalRows = new System.Windows.Forms.TableLayoutPanel();
            this.paidTotalCaption = new Telerik.WinControls.UI.RadLabel();
            this.paidTotal = new Telerik.WinControls.UI.RadLabel();
            this.dueTotalCard = new Telerik.WinControls.UI.RadPanel();
            this.dueTotalRows = new System.Windows.Forms.TableLayoutPanel();
            this.dueTotalCaption = new Telerik.WinControls.UI.RadLabel();
            this.dueTotal = new Telerik.WinControls.UI.RadLabel();
            this.collectionRateCard = new Telerik.WinControls.UI.RadPanel();
            this.collectionRateRows = new System.Windows.Forms.TableLayoutPanel();
            this.collectionRateCaption = new Telerik.WinControls.UI.RadLabel();
            this.collectionRate = new Telerik.WinControls.UI.RadLabel();
            this.filterTabs = new Telerik.WinControls.UI.RadPageView();
            this.filterPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.report = new Telerik.WinControls.UI.RadGridView();
            this.filterPanels = new System.Windows.Forms.TableLayoutPanel();
            this.filterBox = new Telerik.WinControls.UI.RadPanel();
            this.filters = new System.Windows.Forms.TableLayoutPanel();
            this.configuration = new Telerik.WinControls.UI.RadLabel();
            this.reset = new Telerik.WinControls.UI.RadButton();
            this.yearLabel = new Telerik.WinControls.UI.RadLabel();
            this.year = new Telerik.WinControls.UI.RadDropDownList();
            this.courseLabel = new Telerik.WinControls.UI.RadLabel();
            this.course = new Telerik.WinControls.UI.RadDropDownList();
            this.sectionLabel = new Telerik.WinControls.UI.RadLabel();
            this.section = new Telerik.WinControls.UI.RadDropDownList();
            this.feeTypeLabel = new Telerik.WinControls.UI.RadLabel();
            this.feeType = new Telerik.WinControls.UI.RadDropDownList();
            this.modeLabel = new Telerik.WinControls.UI.RadLabel();
            this.mode = new Telerik.WinControls.UI.RadDropDownList();
            this.concessionLabel = new Telerik.WinControls.UI.RadLabel();
            this.concession = new Telerik.WinControls.UI.RadDropDownList();
            this.basisLabel = new Telerik.WinControls.UI.RadLabel();
            this.basis = new Telerik.WinControls.UI.RadDropDownList();
            this.conditionLabel = new Telerik.WinControls.UI.RadLabel();
            this.condition = new Telerik.WinControls.UI.RadDropDownList();
            this.amountLabel = new Telerik.WinControls.UI.RadLabel();
            this.amount = new Telerik.WinControls.UI.RadSpinEditor();
            this.transport = new Telerik.WinControls.UI.RadCheckBox();
            this.queryCourse = new Telerik.WinControls.UI.RadCheckBox();
            this.advanced = new Telerik.WinControls.UI.RadButton();
            this.advancedCaption = new Telerik.WinControls.UI.RadLabel();
            this.scopeBox = new Telerik.WinControls.UI.RadPanel();
            this.scopeRows = new System.Windows.Forms.TableLayoutPanel();
            this.scopeTitle = new Telerik.WinControls.UI.RadLabel();
            this.byCourse = new Telerik.WinControls.UI.RadRadioButton();
            this.bySection = new Telerik.WinControls.UI.RadRadioButton();
            this.whole = new Telerik.WinControls.UI.RadRadioButton();
            this.typeBox = new Telerik.WinControls.UI.RadPanel();
            this.typeRows = new System.Windows.Forms.TableLayoutPanel();
            this.typeTitle = new Telerik.WinControls.UI.RadLabel();
            this.standard = new Telerik.WinControls.UI.RadRadioButton();
            this.allFees = new Telerik.WinControls.UI.RadRadioButton();
            this.allTotal = new Telerik.WinControls.UI.RadRadioButton();
            this.allOne = new Telerik.WinControls.UI.RadRadioButton();
            this.receiptPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.receiptReport = new Telerik.WinControls.UI.RadGridView();
            this.receiptInputs = new System.Windows.Forms.TableLayoutPanel();
            this.receiptLabel = new Telerik.WinControls.UI.RadLabel();
            this.receipt = new Telerik.WinControls.UI.RadTextBox();
            this.findReceipt = new Telerik.WinControls.UI.RadButton();
            this.datePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.collectionReport = new Telerik.WinControls.UI.RadGridView();
            this.dateInputs = new System.Windows.Forms.TableLayoutPanel();
            this.dateFromLabel = new Telerik.WinControls.UI.RadLabel();
            this.dateFrom = new Telerik.WinControls.UI.RadDateTimePicker();
            this.dateToLabel = new Telerik.WinControls.UI.RadLabel();
            this.dateTo = new Telerik.WinControls.UI.RadDateTimePicker();
            this.applyDates = new Telerik.WinControls.UI.RadButton();
            this.reportPane = new Telerik.WinControls.UI.RadPanel();
            this.reportRows = new System.Windows.Forms.TableLayoutPanel();
            this.reportTitle = new Telerik.WinControls.UI.RadLabel();
            this.exportButton = new Telerik.WinControls.UI.RadDropDownButton();
            this.exportExcel = new Telerik.WinControls.UI.RadMenuItem();
            this.exportPdf = new Telerik.WinControls.UI.RadMenuItem();
            this.exportPrint = new Telerik.WinControls.UI.RadMenuItem();
            this.expand = new Telerik.WinControls.UI.RadButton();
            this.generate = new Telerik.WinControls.UI.RadButton();
            this.applied = new Telerik.WinControls.UI.RadLabel();
            this.cashierClosing = new Telerik.WinControls.UI.RadLabel();
            this.dataQuality = new Telerik.WinControls.UI.RadLabel();
            this.actions = new System.Windows.Forms.TableLayoutPanel();
            this.quick = new Telerik.WinControls.UI.RadLabel();
            this.print = new Telerik.WinControls.UI.RadButton();
            this.excel = new Telerik.WinControls.UI.RadButton();
            this.pdf = new Telerik.WinControls.UI.RadButton();
            this.dues = new Telerik.WinControls.UI.RadButton();
            this.reminders = new Telerik.WinControls.UI.RadDropDownButton();
            this.reminderSms = new Telerik.WinControls.UI.RadMenuItem();
            this.reminderWhatsApp = new Telerik.WinControls.UI.RadMenuItem();
            this.reminderEmail = new Telerik.WinControls.UI.RadMenuItem();
            this.status = new Telerik.WinControls.UI.RadLabel();
            ((System.ComponentModel.ISupportInitialize)(this.canvas)).BeginInit();
            this.canvas.SuspendLayout();
            this.layout.SuspendLayout();
            this.brand.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.school)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.back)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.hero)).BeginInit();
            this.hero.SuspendLayout();
            this.heroRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.reportIcon)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reportArt)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.title)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.subtitle)).BeginInit();
            this.cards.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.studentTotalCard)).BeginInit();
            this.studentTotalCard.SuspendLayout();
            this.studentTotalRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.studentTotalCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentTotal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.paidTotalCard)).BeginInit();
            this.paidTotalCard.SuspendLayout();
            this.paidTotalRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.paidTotalCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.paidTotal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueTotalCard)).BeginInit();
            this.dueTotalCard.SuspendLayout();
            this.dueTotalRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.dueTotalCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueTotal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionRateCard)).BeginInit();
            this.collectionRateCard.SuspendLayout();
            this.collectionRateRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.collectionRateCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionRate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.filterTabs)).BeginInit();
            this.filterTabs.SuspendLayout();
            this.filterPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.report)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.report.MasterTemplate)).BeginInit();
            this.filterPanels.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.filterBox)).BeginInit();
            this.filterBox.SuspendLayout();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.configuration)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feeTypeLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feeType)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.modeLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.mode)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concession)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.basisLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.basis)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.conditionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.condition)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.amountLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.amount)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.transport)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.queryCourse)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.advanced)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.advancedCaption)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.scopeBox)).BeginInit();
            this.scopeBox.SuspendLayout();
            this.scopeRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.scopeTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.byCourse)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bySection)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.whole)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.typeBox)).BeginInit();
            this.typeBox.SuspendLayout();
            this.typeRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.typeTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.standard)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.allFees)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.allTotal)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.allOne)).BeginInit();
            this.receiptPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.receiptReport)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.receiptReport.MasterTemplate)).BeginInit();
            this.receiptInputs.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.receiptLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.receipt)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.findReceipt)).BeginInit();
            this.datePage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.collectionReport)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionReport.MasterTemplate)).BeginInit();
            this.dateInputs.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.dateFromLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateFrom)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateToLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateTo)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDates)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reportPane)).BeginInit();
            this.reportPane.SuspendLayout();
            this.reportRows.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.reportTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.expand)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.generate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applied)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.cashierClosing)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dataQuality)).BeginInit();
            this.actions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.quick)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.print)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.excel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.pdf)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dues)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reminders)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // canvas
            // 
            this.canvas.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(238)))), ((int)(((byte)(235)))), ((int)(((byte)(252)))));
            this.canvas.Controls.Add(this.layout);
            this.canvas.Location = new System.Drawing.Point(0, 0);
            this.canvas.Name = "canvas";
            this.canvas.Padding = new System.Windows.Forms.Padding(12, 6, 12, 6);
            this.canvas.Size = new System.Drawing.Size(1100, 740);
            this.canvas.TabIndex = 0;
            // 
            // layout
            // 
            this.layout.ColumnCount = 1;
            this.layout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.Controls.Add(this.brand, 0, 0);
            this.layout.Controls.Add(this.hero, 0, 1);
            this.layout.Controls.Add(this.cards, 0, 3);
            this.layout.Controls.Add(this.filterTabs, 0, 5);
            this.layout.Controls.Add(this.reportPane, 0, 4);
            this.layout.Controls.Add(this.actions, 0, 6);
            this.layout.Controls.Add(this.status, 0, 7);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(12, 6);
            this.layout.Margin = new System.Windows.Forms.Padding(0);
            this.layout.Name = "layout";
            this.layout.RowCount = 8;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 37F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 69F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 0F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 74F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 66F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 46F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.layout.Size = new System.Drawing.Size(1076, 728);
            this.layout.TabIndex = 0;
            // 
            // brand
            // 
            this.brand.ColumnCount = 2;
            this.brand.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.brand.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 160F));
            this.brand.Controls.Add(this.school, 0, 0);
            this.brand.Controls.Add(this.back, 1, 0);
            this.brand.Dock = System.Windows.Forms.DockStyle.Fill;
            this.brand.Location = new System.Drawing.Point(0, 0);
            this.brand.Margin = new System.Windows.Forms.Padding(0);
            this.brand.Name = "brand";
            this.brand.RowCount = 1;
            this.brand.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.brand.Size = new System.Drawing.Size(1076, 37);
            this.brand.TabIndex = 0;
            // 
            // school
            // 
            this.school.AutoSize = false;
            this.school.Dock = System.Windows.Forms.DockStyle.Fill;
            this.school.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.school.Location = new System.Drawing.Point(3, 1);
            this.school.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.school.Name = "school";
            this.school.Size = new System.Drawing.Size(910, 35);
            this.school.TabIndex = 0;
            this.school.Text = "Fee Reports";
            // 
            // back
            //
            this.back.Dock = System.Windows.Forms.DockStyle.Fill;
            this.back.Location = new System.Drawing.Point(919, 2);
            this.back.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.back.Name = "back";
            this.back.Size = new System.Drawing.Size(154, 33);
            this.back.TabIndex = 1;
            this.back.Text = "‹  Back to Dashboard";
            //
            // hero
            // 
            this.hero.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(226)))), ((int)(((byte)(218)))), ((int)(((byte)(251)))));
            this.hero.Controls.Add(this.heroRows);
            this.hero.Dock = System.Windows.Forms.DockStyle.Fill;
            this.hero.Location = new System.Drawing.Point(5, 42);
            this.hero.Margin = new System.Windows.Forms.Padding(5);
            this.hero.Name = "hero";
            this.hero.Size = new System.Drawing.Size(1066, 59);
            this.hero.TabIndex = 1;
            // 
            // heroRows
            // 
            this.heroRows.ColumnCount = 3;
            this.heroRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 65F));
            this.heroRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.heroRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 90F));
            this.heroRows.Controls.Add(this.reportIcon, 0, 0);
            this.heroRows.Controls.Add(this.reportArt, 2, 0);
            this.heroRows.Controls.Add(this.title, 1, 0);
            this.heroRows.Controls.Add(this.subtitle, 1, 1);
            this.heroRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.heroRows.Location = new System.Drawing.Point(0, 0);
            this.heroRows.Margin = new System.Windows.Forms.Padding(0);
            this.heroRows.Name = "heroRows";
            this.heroRows.Padding = new System.Windows.Forms.Padding(10, 0, 8, 0);
            this.heroRows.RowCount = 2;
            this.heroRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.heroRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 21F));
            this.heroRows.Size = new System.Drawing.Size(1066, 59);
            this.heroRows.TabIndex = 0;
            // 
            // reportIcon
            // 
            this.reportIcon.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reportIcon.Image = ((System.Drawing.Image)(resources.GetObject("reportIcon.Image")));
            this.reportIcon.Location = new System.Drawing.Point(13, 3);
            this.reportIcon.Name = "reportIcon";
            this.heroRows.SetRowSpan(this.reportIcon, 2);
            this.reportIcon.Size = new System.Drawing.Size(59, 53);
            this.reportIcon.SizeMode = System.Windows.Forms.PictureBoxSizeMode.Zoom;
            this.reportIcon.TabIndex = 0;
            this.reportIcon.TabStop = false;
            // 
            // reportArt
            // 
            this.reportArt.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reportArt.Image = ((System.Drawing.Image)(resources.GetObject("reportArt.Image")));
            this.reportArt.Location = new System.Drawing.Point(971, 3);
            this.reportArt.Name = "reportArt";
            this.heroRows.SetRowSpan(this.reportArt, 2);
            this.reportArt.Size = new System.Drawing.Size(84, 53);
            this.reportArt.SizeMode = System.Windows.Forms.PictureBoxSizeMode.Zoom;
            this.reportArt.TabIndex = 1;
            this.reportArt.TabStop = false;
            // 
            // title
            // 
            this.title.AutoSize = false;
            this.title.Dock = System.Windows.Forms.DockStyle.Fill;
            this.title.Font = new System.Drawing.Font("Segoe UI", 20F, System.Drawing.FontStyle.Bold);
            this.title.ForeColor = System.Drawing.Color.FromArgb(((int)(((byte)(41)))), ((int)(((byte)(23)))), ((int)(((byte)(96)))));
            this.title.Location = new System.Drawing.Point(78, 1);
            this.title.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.title.Name = "title";
            this.title.Size = new System.Drawing.Size(887, 34);
            this.title.TabIndex = 2;
            this.title.Text = "Fee Reports";
            // 
            // subtitle
            // 
            this.subtitle.AutoSize = false;
            this.subtitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.subtitle.Location = new System.Drawing.Point(78, 37);
            this.subtitle.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.subtitle.Name = "subtitle";
            this.subtitle.Size = new System.Drawing.Size(887, 21);
            this.subtitle.TabIndex = 3;
            this.subtitle.Text = "Fee collection, pending dues, and concessions";
            // 
            // cards
            // 
            this.cards.ColumnCount = 4;
            this.cards.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 25F));
            this.cards.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 25F));
            this.cards.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 25F));
            this.cards.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 25F));
            this.cards.Controls.Add(this.studentTotalCard, 0, 0);
            this.cards.Controls.Add(this.paidTotalCard, 1, 0);
            this.cards.Controls.Add(this.dueTotalCard, 2, 0);
            this.cards.Controls.Add(this.collectionRateCard, 3, 0);
            this.cards.Dock = System.Windows.Forms.DockStyle.Fill;
            this.cards.Location = new System.Drawing.Point(0, 106);
            this.cards.Margin = new System.Windows.Forms.Padding(0);
            this.cards.Name = "cards";
            this.cards.RowCount = 1;
            this.cards.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.cards.Size = new System.Drawing.Size(1076, 74);
            this.cards.TabIndex = 3;
            // 
            // studentTotalCard
            // 
            this.studentTotalCard.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(244)))), ((int)(((byte)(240)))), ((int)(((byte)(255)))));
            this.studentTotalCard.Controls.Add(this.studentTotalRows);
            this.studentTotalCard.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentTotalCard.Location = new System.Drawing.Point(5, 5);
            this.studentTotalCard.Margin = new System.Windows.Forms.Padding(5);
            this.studentTotalCard.Name = "studentTotalCard";
            this.studentTotalCard.Size = new System.Drawing.Size(259, 64);
            this.studentTotalCard.TabIndex = 0;
            // 
            // studentTotalRows
            // 
            this.studentTotalRows.ColumnCount = 1;
            this.studentTotalRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.studentTotalRows.Controls.Add(this.studentTotalCaption, 0, 0);
            this.studentTotalRows.Controls.Add(this.studentTotal, 0, 1);
            this.studentTotalRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentTotalRows.Location = new System.Drawing.Point(0, 0);
            this.studentTotalRows.Margin = new System.Windows.Forms.Padding(0);
            this.studentTotalRows.Name = "studentTotalRows";
            this.studentTotalRows.Padding = new System.Windows.Forms.Padding(10, 5, 8, 4);
            this.studentTotalRows.RowCount = 2;
            this.studentTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.studentTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.studentTotalRows.Size = new System.Drawing.Size(259, 64);
            this.studentTotalRows.TabIndex = 0;
            // 
            // studentTotalCaption
            // 
            this.studentTotalCaption.AutoSize = false;
            this.studentTotalCaption.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentTotalCaption.Location = new System.Drawing.Point(13, 6);
            this.studentTotalCaption.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.studentTotalCaption.Name = "studentTotalCaption";
            this.studentTotalCaption.Size = new System.Drawing.Size(235, 20);
            this.studentTotalCaption.TabIndex = 0;
            this.studentTotalCaption.Text = "Total Students";
            // 
            // studentTotal
            // 
            this.studentTotal.AutoSize = false;
            this.studentTotal.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentTotal.Font = new System.Drawing.Font("Segoe UI", 15F, System.Drawing.FontStyle.Bold);
            this.studentTotal.Location = new System.Drawing.Point(13, 28);
            this.studentTotal.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.studentTotal.Name = "studentTotal";
            this.studentTotal.Size = new System.Drawing.Size(235, 31);
            this.studentTotal.TabIndex = 1;
            this.studentTotal.Text = "—";
            // 
            // paidTotalCard
            // 
            this.paidTotalCard.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(234)))), ((int)(((byte)(250)))), ((int)(((byte)(241)))));
            this.paidTotalCard.Controls.Add(this.paidTotalRows);
            this.paidTotalCard.Dock = System.Windows.Forms.DockStyle.Fill;
            this.paidTotalCard.Location = new System.Drawing.Point(274, 5);
            this.paidTotalCard.Margin = new System.Windows.Forms.Padding(5);
            this.paidTotalCard.Name = "paidTotalCard";
            this.paidTotalCard.Size = new System.Drawing.Size(259, 64);
            this.paidTotalCard.TabIndex = 1;
            // 
            // paidTotalRows
            // 
            this.paidTotalRows.ColumnCount = 1;
            this.paidTotalRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.paidTotalRows.Controls.Add(this.paidTotalCaption, 0, 0);
            this.paidTotalRows.Controls.Add(this.paidTotal, 0, 1);
            this.paidTotalRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.paidTotalRows.Location = new System.Drawing.Point(0, 0);
            this.paidTotalRows.Margin = new System.Windows.Forms.Padding(0);
            this.paidTotalRows.Name = "paidTotalRows";
            this.paidTotalRows.Padding = new System.Windows.Forms.Padding(10, 5, 8, 4);
            this.paidTotalRows.RowCount = 2;
            this.paidTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.paidTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.paidTotalRows.Size = new System.Drawing.Size(259, 64);
            this.paidTotalRows.TabIndex = 0;
            // 
            // paidTotalCaption
            // 
            this.paidTotalCaption.AutoSize = false;
            this.paidTotalCaption.Dock = System.Windows.Forms.DockStyle.Fill;
            this.paidTotalCaption.Location = new System.Drawing.Point(13, 6);
            this.paidTotalCaption.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.paidTotalCaption.Name = "paidTotalCaption";
            this.paidTotalCaption.Size = new System.Drawing.Size(235, 20);
            this.paidTotalCaption.TabIndex = 0;
            this.paidTotalCaption.Text = "Total Paid";
            // 
            // paidTotal
            // 
            this.paidTotal.AutoSize = false;
            this.paidTotal.Dock = System.Windows.Forms.DockStyle.Fill;
            this.paidTotal.Font = new System.Drawing.Font("Segoe UI", 15F, System.Drawing.FontStyle.Bold);
            this.paidTotal.Location = new System.Drawing.Point(13, 28);
            this.paidTotal.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.paidTotal.Name = "paidTotal";
            this.paidTotal.Size = new System.Drawing.Size(235, 31);
            this.paidTotal.TabIndex = 1;
            this.paidTotal.Text = "—";
            // 
            // dueTotalCard
            // 
            this.dueTotalCard.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(255)))), ((int)(((byte)(236)))), ((int)(((byte)(244)))));
            this.dueTotalCard.Controls.Add(this.dueTotalRows);
            this.dueTotalCard.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dueTotalCard.Location = new System.Drawing.Point(543, 5);
            this.dueTotalCard.Margin = new System.Windows.Forms.Padding(5);
            this.dueTotalCard.Name = "dueTotalCard";
            this.dueTotalCard.Size = new System.Drawing.Size(259, 64);
            this.dueTotalCard.TabIndex = 2;
            // 
            // dueTotalRows
            // 
            this.dueTotalRows.ColumnCount = 1;
            this.dueTotalRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.dueTotalRows.Controls.Add(this.dueTotalCaption, 0, 0);
            this.dueTotalRows.Controls.Add(this.dueTotal, 0, 1);
            this.dueTotalRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dueTotalRows.Location = new System.Drawing.Point(0, 0);
            this.dueTotalRows.Margin = new System.Windows.Forms.Padding(0);
            this.dueTotalRows.Name = "dueTotalRows";
            this.dueTotalRows.Padding = new System.Windows.Forms.Padding(10, 5, 8, 4);
            this.dueTotalRows.RowCount = 2;
            this.dueTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.dueTotalRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.dueTotalRows.Size = new System.Drawing.Size(259, 64);
            this.dueTotalRows.TabIndex = 0;
            // 
            // dueTotalCaption
            // 
            this.dueTotalCaption.AutoSize = false;
            this.dueTotalCaption.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dueTotalCaption.Location = new System.Drawing.Point(13, 6);
            this.dueTotalCaption.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.dueTotalCaption.Name = "dueTotalCaption";
            this.dueTotalCaption.Size = new System.Drawing.Size(235, 20);
            this.dueTotalCaption.TabIndex = 0;
            this.dueTotalCaption.Text = "Outstanding";
            // 
            // dueTotal
            // 
            this.dueTotal.AutoSize = false;
            this.dueTotal.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dueTotal.Font = new System.Drawing.Font("Segoe UI", 15F, System.Drawing.FontStyle.Bold);
            this.dueTotal.Location = new System.Drawing.Point(13, 28);
            this.dueTotal.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.dueTotal.Name = "dueTotal";
            this.dueTotal.Size = new System.Drawing.Size(235, 31);
            this.dueTotal.TabIndex = 1;
            this.dueTotal.Text = "—";
            // 
            // collectionRateCard
            // 
            this.collectionRateCard.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(244)))), ((int)(((byte)(240)))), ((int)(((byte)(255)))));
            this.collectionRateCard.Controls.Add(this.collectionRateRows);
            this.collectionRateCard.Dock = System.Windows.Forms.DockStyle.Fill;
            this.collectionRateCard.Location = new System.Drawing.Point(812, 5);
            this.collectionRateCard.Margin = new System.Windows.Forms.Padding(5);
            this.collectionRateCard.Name = "collectionRateCard";
            this.collectionRateCard.Size = new System.Drawing.Size(259, 64);
            this.collectionRateCard.TabIndex = 3;
            // 
            // collectionRateRows
            // 
            this.collectionRateRows.ColumnCount = 1;
            this.collectionRateRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.collectionRateRows.Controls.Add(this.collectionRateCaption, 0, 0);
            this.collectionRateRows.Controls.Add(this.collectionRate, 0, 1);
            this.collectionRateRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.collectionRateRows.Location = new System.Drawing.Point(0, 0);
            this.collectionRateRows.Margin = new System.Windows.Forms.Padding(0);
            this.collectionRateRows.Name = "collectionRateRows";
            this.collectionRateRows.Padding = new System.Windows.Forms.Padding(10, 5, 8, 4);
            this.collectionRateRows.RowCount = 2;
            this.collectionRateRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.collectionRateRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.collectionRateRows.Size = new System.Drawing.Size(259, 64);
            this.collectionRateRows.TabIndex = 0;
            // 
            // collectionRateCaption
            // 
            this.collectionRateCaption.AutoSize = false;
            this.collectionRateCaption.Dock = System.Windows.Forms.DockStyle.Fill;
            this.collectionRateCaption.Location = new System.Drawing.Point(13, 6);
            this.collectionRateCaption.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.collectionRateCaption.Name = "collectionRateCaption";
            this.collectionRateCaption.Size = new System.Drawing.Size(235, 20);
            this.collectionRateCaption.TabIndex = 0;
            this.collectionRateCaption.Text = "Collection Rate";
            // 
            // collectionRate
            // 
            this.collectionRate.AutoSize = false;
            this.collectionRate.Dock = System.Windows.Forms.DockStyle.Fill;
            this.collectionRate.Font = new System.Drawing.Font("Segoe UI", 15F, System.Drawing.FontStyle.Bold);
            this.collectionRate.Location = new System.Drawing.Point(13, 28);
            this.collectionRate.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.collectionRate.Name = "collectionRate";
            this.collectionRate.Size = new System.Drawing.Size(235, 31);
            this.collectionRate.TabIndex = 1;
            this.collectionRate.Text = "—";
            // 
            // filterTabs
            // 
            this.filterTabs.Controls.Add(this.filterPage);
            this.filterTabs.Controls.Add(this.receiptPage);
            this.filterTabs.Controls.Add(this.datePage);
            this.filterTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filterTabs.Location = new System.Drawing.Point(3, 247);
            this.filterTabs.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.filterTabs.Name = "filterTabs";
            this.filterTabs.SelectedPage = this.filterPage;
            this.filterTabs.Size = new System.Drawing.Size(1070, 410);
            this.filterTabs.TabIndex = 4;
            ((Telerik.WinControls.UI.RadPageViewStripElement)(this.filterTabs.GetChildAt(0))).StripButtons = Telerik.WinControls.UI.StripViewButtons.None;
            ((Telerik.WinControls.UI.RadPageViewStripElement)(this.filterTabs.GetChildAt(0))).ItemFitMode = Telerik.WinControls.UI.StripViewItemFitMode.Fill;
            // 
            // filterPage
            // 
            this.filterPage.Controls.Add(this.report);
            this.filterPage.Controls.Add(this.filterPanels);
            this.filterPage.ItemSize = new System.Drawing.SizeF(340F, 28F);
            this.filterPage.Location = new System.Drawing.Point(10, 37);
            this.filterPage.Name = "filterPage";
            this.filterPage.Size = new System.Drawing.Size(1049, 362);
            this.filterPage.Text = "Fee Reports";
            //
            // report
            //
            this.report.Dock = System.Windows.Forms.DockStyle.Fill;
            this.report.Location = new System.Drawing.Point(0, 197);
            this.report.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            //
            //
            //
            this.report.MasterTemplate.AllowAddNewRow = false;
            this.report.MasterTemplate.AllowDeleteRow = false;
            this.report.MasterTemplate.AutoGenerateColumns = false;
            this.report.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn30.FieldName = "Id";
            gridViewTextBoxColumn30.HeaderText = "ID";
            gridViewTextBoxColumn30.MinWidth = 58;
            gridViewTextBoxColumn30.Name = "Id";
            gridViewTextBoxColumn30.ReadOnly = true;
            gridViewTextBoxColumn30.Width = 58;
            gridViewTextBoxColumn31.FieldName = "Student";
            gridViewTextBoxColumn31.HeaderText = "Student";
            gridViewTextBoxColumn31.MinWidth = 58;
            gridViewTextBoxColumn31.Name = "Student";
            gridViewTextBoxColumn31.ReadOnly = true;
            gridViewTextBoxColumn31.Width = 100;
            gridViewTextBoxColumn32.FieldName = "Course";
            gridViewTextBoxColumn32.HeaderText = "Class / Course";
            gridViewTextBoxColumn32.MinWidth = 58;
            gridViewTextBoxColumn32.Name = "Course";
            gridViewTextBoxColumn32.ReadOnly = true;
            gridViewTextBoxColumn32.Width = 69;
            gridViewTextBoxColumn33.FieldName = "Section";
            gridViewTextBoxColumn33.HeaderText = "Section";
            gridViewTextBoxColumn33.MinWidth = 58;
            gridViewTextBoxColumn33.Name = "Section";
            gridViewTextBoxColumn33.ReadOnly = true;
            gridViewTextBoxColumn33.Width = 58;
            gridViewTextBoxColumn34.FieldName = "Head";
            gridViewTextBoxColumn34.HeaderText = "Fee Header";
            gridViewTextBoxColumn34.MinWidth = 58;
            gridViewTextBoxColumn34.Name = "Head";
            gridViewTextBoxColumn34.ReadOnly = true;
            gridViewTextBoxColumn34.Width = 63;
            gridViewDecimalColumn9.FieldName = "Paid";
            gridViewDecimalColumn9.FormatString = "{0:N2}";
            gridViewDecimalColumn9.HeaderText = "Paid (₹)";
            gridViewDecimalColumn9.Maximum = new decimal(new int[] {
            1000000000,
            0,
            0,
            0});
            gridViewDecimalColumn9.Minimum = new decimal(new int[] {
            1000000000,
            0,
            0,
            -2147483648});
            gridViewDecimalColumn9.MinWidth = 58;
            gridViewDecimalColumn9.Name = "Paid";
            gridViewDecimalColumn9.ReadOnly = true;
            gridViewDecimalColumn9.Width = 68;
            gridViewDecimalColumn10.FieldName = "Unpaid";
            gridViewDecimalColumn10.FormatString = "{0:N2}";
            gridViewDecimalColumn10.HeaderText = "Unpaid (₹)";
            gridViewDecimalColumn10.Maximum = new decimal(new int[] {
            1000000000,
            0,
            0,
            0});
            gridViewDecimalColumn10.Minimum = new decimal(new int[] {
            1000000000,
            0,
            0,
            -2147483648});
            gridViewDecimalColumn10.MinWidth = 58;
            gridViewDecimalColumn10.Name = "Unpaid";
            gridViewDecimalColumn10.ReadOnly = true;
            gridViewDecimalColumn10.Width = 69;
            gridViewDecimalColumn11.FieldName = "Concession";
            gridViewDecimalColumn11.FormatString = "{0:N2}";
            gridViewDecimalColumn11.HeaderText = "Concession (₹)";
            gridViewDecimalColumn11.Maximum = new decimal(new int[] {
            1000000000,
            0,
            0,
            0});
            gridViewDecimalColumn11.Minimum = new decimal(new int[] {
            1000000000,
            0,
            0,
            -2147483648});
            gridViewDecimalColumn11.MinWidth = 58;
            gridViewDecimalColumn11.Name = "Concession";
            gridViewDecimalColumn11.ReadOnly = true;
            gridViewDecimalColumn11.Width = 69;
            gridViewDecimalColumn12.FieldName = "Required";
            gridViewDecimalColumn12.FormatString = "{0:N2}";
            gridViewDecimalColumn12.HeaderText = "Required Total (₹)";
            gridViewDecimalColumn12.Maximum = new decimal(new int[] {
            1000000000,
            0,
            0,
            0});
            gridViewDecimalColumn12.Minimum = new decimal(new int[] {
            1000000000,
            0,
            0,
            -2147483648});
            gridViewDecimalColumn12.MinWidth = 58;
            gridViewDecimalColumn12.Name = "Required";
            gridViewDecimalColumn12.ReadOnly = true;
            gridViewDecimalColumn12.Width = 82;
            gridViewTextBoxColumn35.FieldName = "Date";
            gridViewTextBoxColumn35.HeaderText = "Fee Date";
            gridViewTextBoxColumn35.MinWidth = 58;
            gridViewTextBoxColumn35.Name = "Date";
            gridViewTextBoxColumn35.ReadOnly = true;
            gridViewTextBoxColumn35.Width = 59;
            gridViewTextBoxColumn36.FieldName = "Time";
            gridViewTextBoxColumn36.HeaderText = "Fee Time";
            gridViewTextBoxColumn36.MinWidth = 58;
            gridViewTextBoxColumn36.Name = "Time";
            gridViewTextBoxColumn36.ReadOnly = true;
            gridViewTextBoxColumn36.Width = 58;
            gridViewTextBoxColumn37.FieldName = "Seat";
            gridViewTextBoxColumn37.HeaderText = "Seat";
            gridViewTextBoxColumn37.MinWidth = 58;
            gridViewTextBoxColumn37.Name = "Seat";
            gridViewTextBoxColumn37.ReadOnly = true;
            gridViewTextBoxColumn37.Width = 60;
            gridViewTextBoxColumn38.FieldName = "Mobile";
            gridViewTextBoxColumn38.HeaderText = "Mobile";
            gridViewTextBoxColumn38.MinWidth = 100;
            gridViewTextBoxColumn38.Name = "Mobile";
            gridViewTextBoxColumn38.ReadOnly = true;
            gridViewTextBoxColumn38.Width = 100;
            gridViewTextBoxColumn39.FieldName = "Email";
            gridViewTextBoxColumn39.HeaderText = "Email";
            gridViewTextBoxColumn39.MinWidth = 125;
            gridViewTextBoxColumn39.Name = "Email";
            gridViewTextBoxColumn39.ReadOnly = true;
            gridViewTextBoxColumn39.Width = 148;
            gridViewTextBoxColumn40.FieldName = "ReceiptNumber";
            gridViewTextBoxColumn40.HeaderText = "Receipt no.";
            gridViewTextBoxColumn40.IsVisible = false;
            gridViewTextBoxColumn40.MinWidth = 74;
            gridViewTextBoxColumn40.Name = "ReceiptNumber";
            gridViewTextBoxColumn40.Width = 100;
            gridViewTextBoxColumn41.FieldName = "PaymentMode";
            gridViewTextBoxColumn41.HeaderText = "Payment mode";
            gridViewTextBoxColumn41.IsVisible = false;
            gridViewTextBoxColumn41.MinWidth = 74;
            gridViewTextBoxColumn41.Name = "PaymentMode";
            gridViewTextBoxColumn41.Width = 100;
            gridViewTextBoxColumn42.FieldName = "Acknowledgement";
            gridViewTextBoxColumn42.HeaderText = "Ack / UTR";
            gridViewTextBoxColumn42.IsVisible = false;
            gridViewTextBoxColumn42.MinWidth = 74;
            gridViewTextBoxColumn42.Name = "Acknowledgement";
            gridViewTextBoxColumn42.Width = 100;
            this.report.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn30,
            gridViewTextBoxColumn31,
            gridViewTextBoxColumn32,
            gridViewTextBoxColumn33,
            gridViewTextBoxColumn34,
            gridViewDecimalColumn9,
            gridViewDecimalColumn10,
            gridViewDecimalColumn11,
            gridViewDecimalColumn12,
            gridViewTextBoxColumn35,
            gridViewTextBoxColumn36,
            gridViewTextBoxColumn37,
            gridViewTextBoxColumn38,
            gridViewTextBoxColumn39,
            gridViewTextBoxColumn40,
            gridViewTextBoxColumn41,
            gridViewTextBoxColumn42});
            this.report.MasterTemplate.EnableAlternatingRowColor = true;
            this.report.MasterTemplate.EnableFiltering = true;
            this.report.MasterTemplate.MultiSelect = true;
            this.report.MasterTemplate.ShowFilteringRow = false;
            this.report.MasterTemplate.ShowRowHeaderColumn = false;
            gridViewSummaryItem6.Aggregate = Telerik.WinControls.UI.GridAggregateFunction.Count;
            gridViewSummaryItem6.AggregateExpression = null;
            gridViewSummaryItem6.FormatString = "Total";
            gridViewSummaryItem6.Name = "Student";
            gridViewSummaryItem7.Aggregate = Telerik.WinControls.UI.GridAggregateFunction.Sum;
            gridViewSummaryItem7.AggregateExpression = null;
            gridViewSummaryItem7.FormatString = "{0:N2}";
            gridViewSummaryItem7.Name = "Paid";
            gridViewSummaryItem8.Aggregate = Telerik.WinControls.UI.GridAggregateFunction.Sum;
            gridViewSummaryItem8.AggregateExpression = null;
            gridViewSummaryItem8.FormatString = "{0:N2}";
            gridViewSummaryItem8.Name = "Unpaid";
            gridViewSummaryItem9.Aggregate = Telerik.WinControls.UI.GridAggregateFunction.Sum;
            gridViewSummaryItem9.AggregateExpression = null;
            gridViewSummaryItem9.FormatString = "{0:N2}";
            gridViewSummaryItem9.Name = "Concession";
            gridViewSummaryItem10.Aggregate = Telerik.WinControls.UI.GridAggregateFunction.Sum;
            gridViewSummaryItem10.AggregateExpression = null;
            gridViewSummaryItem10.FormatString = "{0:N2}";
            gridViewSummaryItem10.Name = "Required";
            this.report.MasterTemplate.SummaryRowsBottom.Add(new Telerik.WinControls.UI.GridViewSummaryRowItem(new Telerik.WinControls.UI.GridViewSummaryItem[] {
                gridViewSummaryItem6,
                gridViewSummaryItem7,
                gridViewSummaryItem8,
                gridViewSummaryItem9,
                gridViewSummaryItem10}));
            this.report.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.report.Name = "report";
            this.report.ReadOnly = true;
            this.report.ShowGroupPanel = false;
            this.report.Size = new System.Drawing.Size(1049, 165);
            this.report.TabIndex = 5;
            // 
            // filterPanels
            // 
            this.filterPanels.ColumnCount = 3;
            this.filterPanels.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 54F));
            this.filterPanels.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 23F));
            this.filterPanels.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 23F));
            this.filterPanels.Controls.Add(this.filterBox, 0, 0);
            this.filterPanels.Controls.Add(this.scopeBox, 1, 0);
            this.filterPanels.Controls.Add(this.typeBox, 2, 0);
            this.filterPanels.Dock = System.Windows.Forms.DockStyle.Top;
            this.filterPanels.Location = new System.Drawing.Point(0, 0);
            this.filterPanels.Margin = new System.Windows.Forms.Padding(0);
            this.filterPanels.Name = "filterPanels";
            this.filterPanels.RowCount = 1;
            this.filterPanels.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.filterPanels.Size = new System.Drawing.Size(1049, 197);
            this.filterPanels.TabIndex = 0;
            // 
            // filterBox
            // 
            this.filterBox.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(248)))), ((int)(((byte)(248)))), ((int)(((byte)(255)))));
            this.filterBox.Controls.Add(this.filters);
            this.filterBox.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filterBox.Location = new System.Drawing.Point(5, 5);
            this.filterBox.Margin = new System.Windows.Forms.Padding(5);
            this.filterBox.Name = "filterBox";
            this.filterBox.Size = new System.Drawing.Size(556, 187);
            this.filterBox.TabIndex = 0;
            // 
            // filters
            // 
            this.filters.ColumnCount = 3;
            this.filters.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.33F));
            this.filters.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.33F));
            this.filters.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.34F));
            this.filters.Controls.Add(this.configuration, 0, 0);
            this.filters.Controls.Add(this.reset, 2, 0);
            this.filters.Controls.Add(this.yearLabel, 0, 1);
            this.filters.Controls.Add(this.year, 0, 2);
            this.filters.Controls.Add(this.courseLabel, 1, 1);
            this.filters.Controls.Add(this.course, 1, 2);
            this.filters.Controls.Add(this.sectionLabel, 2, 1);
            this.filters.Controls.Add(this.section, 2, 2);
            this.filters.Controls.Add(this.feeTypeLabel, 0, 3);
            this.filters.Controls.Add(this.feeType, 0, 4);
            this.filters.Controls.Add(this.modeLabel, 1, 3);
            this.filters.Controls.Add(this.mode, 1, 4);
            this.filters.Controls.Add(this.concessionLabel, 2, 3);
            this.filters.Controls.Add(this.concession, 2, 4);
            this.filters.Controls.Add(this.basisLabel, 0, 5);
            this.filters.Controls.Add(this.basis, 0, 6);
            this.filters.Controls.Add(this.conditionLabel, 1, 5);
            this.filters.Controls.Add(this.condition, 1, 6);
            this.filters.Controls.Add(this.amountLabel, 2, 5);
            this.filters.Controls.Add(this.amount, 2, 6);
            this.filters.Controls.Add(this.transport, 0, 7);
            this.filters.Controls.Add(this.queryCourse, 1, 7);
            this.filters.Controls.Add(this.advanced, 2, 7);
            this.filters.Controls.Add(this.advancedCaption, 0, 8);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(0, 0);
            this.filters.Margin = new System.Windows.Forms.Padding(0);
            this.filters.Name = "filters";
            this.filters.Padding = new System.Windows.Forms.Padding(6, 2, 6, 2);
            this.filters.RowCount = 9;
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 16F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 16F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 16F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.filters.Size = new System.Drawing.Size(556, 187);
            this.filters.TabIndex = 0;
            // 
            // configuration
            // 
            this.configuration.AutoSize = false;
            this.filters.SetColumnSpan(this.configuration, 2);
            this.configuration.Dock = System.Windows.Forms.DockStyle.Fill;
            this.configuration.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.configuration.Location = new System.Drawing.Point(9, 3);
            this.configuration.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.configuration.Name = "configuration";
            this.configuration.Size = new System.Drawing.Size(356, 26);
            this.configuration.TabIndex = 0;
            this.configuration.Text = "Filter Configuration";
            // 
            // reset
            // 
            this.reset.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reset.Location = new System.Drawing.Point(371, 4);
            this.reset.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.reset.Name = "reset";
            this.reset.Size = new System.Drawing.Size(176, 24);
            this.reset.TabIndex = 1;
            this.reset.Text = "Reset";
            // 
            // yearLabel
            // 
            this.yearLabel.AutoSize = false;
            this.yearLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.yearLabel.Location = new System.Drawing.Point(9, 31);
            this.yearLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.yearLabel.Name = "yearLabel";
            this.yearLabel.Size = new System.Drawing.Size(175, 14);
            this.yearLabel.TabIndex = 2;
            this.yearLabel.Text = "Academic Year";
            // 
            // year
            // 
            this.year.AccessibleName = "Academic Year";
            this.year.Dock = System.Windows.Forms.DockStyle.Fill;
            this.year.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.year.Location = new System.Drawing.Point(9, 47);
            this.year.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.year.Name = "year";
            this.year.Size = new System.Drawing.Size(175, 22);
            this.year.TabIndex = 3;
            // 
            // courseLabel
            // 
            this.courseLabel.AutoSize = false;
            this.courseLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.courseLabel.Location = new System.Drawing.Point(190, 31);
            this.courseLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.courseLabel.Name = "courseLabel";
            this.courseLabel.Size = new System.Drawing.Size(175, 14);
            this.courseLabel.TabIndex = 4;
            this.courseLabel.Text = "Class / Course";
            // 
            // course
            // 
            this.course.AccessibleName = "Class / Course";
            this.course.Dock = System.Windows.Forms.DockStyle.Fill;
            this.course.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.course.Location = new System.Drawing.Point(190, 47);
            this.course.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.course.Name = "course";
            this.course.Size = new System.Drawing.Size(175, 22);
            this.course.TabIndex = 5;
            // 
            // sectionLabel
            // 
            this.sectionLabel.AutoSize = false;
            this.sectionLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sectionLabel.Location = new System.Drawing.Point(371, 31);
            this.sectionLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.sectionLabel.Name = "sectionLabel";
            this.sectionLabel.Size = new System.Drawing.Size(176, 14);
            this.sectionLabel.TabIndex = 6;
            this.sectionLabel.Text = "Section";
            // 
            // section
            // 
            this.section.AccessibleName = "Section";
            this.section.Dock = System.Windows.Forms.DockStyle.Fill;
            this.section.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.section.Location = new System.Drawing.Point(371, 47);
            this.section.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.section.Name = "section";
            this.section.Size = new System.Drawing.Size(176, 22);
            this.section.TabIndex = 7;
            // 
            // feeTypeLabel
            // 
            this.feeTypeLabel.AutoSize = false;
            this.feeTypeLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feeTypeLabel.Location = new System.Drawing.Point(9, 72);
            this.feeTypeLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.feeTypeLabel.Name = "feeTypeLabel";
            this.feeTypeLabel.Size = new System.Drawing.Size(175, 14);
            this.feeTypeLabel.TabIndex = 8;
            this.feeTypeLabel.Text = "Fee Type";
            // 
            // feeType
            // 
            this.feeType.AccessibleName = "Fee Type";
            this.feeType.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feeType.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.feeType.Location = new System.Drawing.Point(9, 88);
            this.feeType.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.feeType.Name = "feeType";
            this.feeType.Size = new System.Drawing.Size(175, 22);
            this.feeType.TabIndex = 9;
            // 
            // modeLabel
            // 
            this.modeLabel.AutoSize = false;
            this.modeLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.modeLabel.Location = new System.Drawing.Point(190, 72);
            this.modeLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.modeLabel.Name = "modeLabel";
            this.modeLabel.Size = new System.Drawing.Size(175, 14);
            this.modeLabel.TabIndex = 10;
            this.modeLabel.Text = "Payment Mode";
            // 
            // mode
            // 
            this.mode.AccessibleName = "Payment Mode";
            this.mode.Dock = System.Windows.Forms.DockStyle.Fill;
            this.mode.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.mode.Location = new System.Drawing.Point(190, 88);
            this.mode.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.mode.Name = "mode";
            this.mode.Size = new System.Drawing.Size(175, 22);
            this.mode.TabIndex = 11;
            // 
            // concessionLabel
            // 
            this.concessionLabel.AutoSize = false;
            this.concessionLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.concessionLabel.Location = new System.Drawing.Point(371, 72);
            this.concessionLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.concessionLabel.Name = "concessionLabel";
            this.concessionLabel.Size = new System.Drawing.Size(176, 14);
            this.concessionLabel.TabIndex = 12;
            this.concessionLabel.Text = "Concession";
            // 
            // concession
            // 
            this.concession.AccessibleName = "Concession";
            this.concession.Dock = System.Windows.Forms.DockStyle.Fill;
            this.concession.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.concession.Location = new System.Drawing.Point(371, 88);
            this.concession.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.concession.Name = "concession";
            this.concession.Size = new System.Drawing.Size(176, 22);
            this.concession.TabIndex = 13;
            // 
            // basisLabel
            // 
            this.basisLabel.AutoSize = false;
            this.basisLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.basisLabel.Location = new System.Drawing.Point(9, 113);
            this.basisLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.basisLabel.Name = "basisLabel";
            this.basisLabel.Size = new System.Drawing.Size(175, 14);
            this.basisLabel.TabIndex = 14;
            this.basisLabel.Text = "Condition Base";
            // 
            // basis
            // 
            this.basis.AccessibleName = "Condition Base";
            this.basis.Dock = System.Windows.Forms.DockStyle.Fill;
            this.basis.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.basis.Location = new System.Drawing.Point(9, 129);
            this.basis.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.basis.Name = "basis";
            this.basis.Size = new System.Drawing.Size(175, 22);
            this.basis.TabIndex = 15;
            // 
            // conditionLabel
            // 
            this.conditionLabel.AutoSize = false;
            this.conditionLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.conditionLabel.Location = new System.Drawing.Point(190, 113);
            this.conditionLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.conditionLabel.Name = "conditionLabel";
            this.conditionLabel.Size = new System.Drawing.Size(175, 14);
            this.conditionLabel.TabIndex = 16;
            this.conditionLabel.Text = "Condition";
            // 
            // condition
            // 
            this.condition.AccessibleName = "Condition";
            this.condition.Dock = System.Windows.Forms.DockStyle.Fill;
            this.condition.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.condition.Location = new System.Drawing.Point(190, 129);
            this.condition.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.condition.Name = "condition";
            this.condition.Size = new System.Drawing.Size(175, 22);
            this.condition.TabIndex = 17;
            // 
            // amountLabel
            // 
            this.amountLabel.AutoSize = false;
            this.amountLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.amountLabel.Location = new System.Drawing.Point(371, 113);
            this.amountLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.amountLabel.Name = "amountLabel";
            this.amountLabel.Size = new System.Drawing.Size(176, 14);
            this.amountLabel.TabIndex = 18;
            this.amountLabel.Text = "Amount (Min / Exact)";
            // 
            // amount
            // 
            this.amount.AccessibleName = "Amount (Min / Exact)";
            this.amount.DecimalPlaces = 2;
            this.amount.Dock = System.Windows.Forms.DockStyle.Fill;
            this.amount.Location = new System.Drawing.Point(371, 129);
            this.amount.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.amount.Maximum = new decimal(new int[] {
            1000000000,
            0,
            0,
            0});
            this.amount.Minimum = new decimal(new int[] {
            1000000000,
            0,
            0,
            -2147483648});
            this.amount.Name = "amount";
            this.amount.Size = new System.Drawing.Size(176, 22);
            this.amount.TabIndex = 19;
            // 
            // transport
            // 
            this.transport.Dock = System.Windows.Forms.DockStyle.Fill;
            this.transport.Location = new System.Drawing.Point(9, 154);
            this.transport.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.transport.Name = "transport";
            this.transport.Size = new System.Drawing.Size(175, 21);
            this.transport.TabIndex = 20;
            this.transport.Text = "Transport fee only";
            // 
            // queryCourse
            // 
            this.queryCourse.CheckState = System.Windows.Forms.CheckState.Checked;
            this.queryCourse.Dock = System.Windows.Forms.DockStyle.Fill;
            this.queryCourse.Location = new System.Drawing.Point(190, 154);
            this.queryCourse.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.queryCourse.Name = "queryCourse";
            this.queryCourse.Size = new System.Drawing.Size(175, 21);
            this.queryCourse.TabIndex = 21;
            this.queryCourse.Text = "Query by course";
            this.queryCourse.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // advanced
            // 
            this.advanced.Dock = System.Windows.Forms.DockStyle.Fill;
            this.advanced.Location = new System.Drawing.Point(371, 155);
            this.advanced.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.advanced.Name = "advanced";
            this.advanced.Size = new System.Drawing.Size(176, 20);
            this.advanced.TabIndex = 22;
            this.advanced.Text = "More filters";
            // 
            // advancedCaption
            // 
            this.advancedCaption.AutoSize = false;
            this.filters.SetColumnSpan(this.advancedCaption, 3);
            this.advancedCaption.Dock = System.Windows.Forms.DockStyle.Fill;
            this.advancedCaption.Location = new System.Drawing.Point(9, 178);
            this.advancedCaption.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.advancedCaption.Name = "advancedCaption";
            this.advancedCaption.Size = new System.Drawing.Size(538, 23);
            this.advancedCaption.TabIndex = 23;
            // 
            // scopeBox
            // 
            this.scopeBox.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(248)))), ((int)(((byte)(248)))), ((int)(((byte)(255)))));
            this.scopeBox.Controls.Add(this.scopeRows);
            this.scopeBox.Dock = System.Windows.Forms.DockStyle.Fill;
            this.scopeBox.Location = new System.Drawing.Point(571, 5);
            this.scopeBox.Margin = new System.Windows.Forms.Padding(5);
            this.scopeBox.Name = "scopeBox";
            this.scopeBox.Size = new System.Drawing.Size(231, 187);
            this.scopeBox.TabIndex = 1;
            // 
            // scopeRows
            // 
            this.scopeRows.ColumnCount = 1;
            this.scopeRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.scopeRows.Controls.Add(this.scopeTitle, 0, 0);
            this.scopeRows.Controls.Add(this.byCourse, 0, 1);
            this.scopeRows.Controls.Add(this.bySection, 0, 2);
            this.scopeRows.Controls.Add(this.whole, 0, 3);
            this.scopeRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.scopeRows.Location = new System.Drawing.Point(0, 0);
            this.scopeRows.Margin = new System.Windows.Forms.Padding(0);
            this.scopeRows.Name = "scopeRows";
            this.scopeRows.Padding = new System.Windows.Forms.Padding(9, 3, 7, 4);
            this.scopeRows.RowCount = 4;
            this.scopeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.scopeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.scopeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.scopeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.scopeRows.Size = new System.Drawing.Size(231, 187);
            this.scopeRows.TabIndex = 0;
            // 
            // scopeTitle
            // 
            this.scopeTitle.AutoSize = false;
            this.scopeTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.scopeTitle.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.scopeTitle.Location = new System.Drawing.Point(12, 4);
            this.scopeTitle.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.scopeTitle.Name = "scopeTitle";
            this.scopeTitle.Size = new System.Drawing.Size(209, 27);
            this.scopeTitle.TabIndex = 0;
            this.scopeTitle.Text = "Report Scope";
            // 
            // byCourse
            // 
            this.byCourse.CheckState = System.Windows.Forms.CheckState.Checked;
            this.byCourse.Dock = System.Windows.Forms.DockStyle.Fill;
            this.byCourse.Location = new System.Drawing.Point(12, 33);
            this.byCourse.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.byCourse.Name = "byCourse";
            this.byCourse.Size = new System.Drawing.Size(209, 26);
            this.byCourse.TabIndex = 1;
            this.byCourse.Text = "List By Course";
            this.byCourse.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // bySection
            // 
            this.bySection.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bySection.Location = new System.Drawing.Point(12, 62);
            this.bySection.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.bySection.Name = "bySection";
            this.bySection.Size = new System.Drawing.Size(209, 26);
            this.bySection.TabIndex = 2;
            this.bySection.Text = "List By Section";
            // 
            // whole
            // 
            this.whole.Dock = System.Windows.Forms.DockStyle.Fill;
            this.whole.Location = new System.Drawing.Point(12, 91);
            this.whole.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.whole.Name = "whole";
            this.whole.Size = new System.Drawing.Size(209, 90);
            this.whole.TabIndex = 3;
            this.whole.Text = "Whole Institute";
            // 
            // typeBox
            // 
            this.typeBox.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(248)))), ((int)(((byte)(248)))), ((int)(((byte)(255)))));
            this.typeBox.Controls.Add(this.typeRows);
            this.typeBox.Dock = System.Windows.Forms.DockStyle.Fill;
            this.typeBox.Location = new System.Drawing.Point(812, 5);
            this.typeBox.Margin = new System.Windows.Forms.Padding(5);
            this.typeBox.Name = "typeBox";
            this.typeBox.Size = new System.Drawing.Size(232, 187);
            this.typeBox.TabIndex = 2;
            // 
            // typeRows
            // 
            this.typeRows.ColumnCount = 1;
            this.typeRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.typeRows.Controls.Add(this.typeTitle, 0, 0);
            this.typeRows.Controls.Add(this.standard, 0, 1);
            this.typeRows.Controls.Add(this.allFees, 0, 2);
            this.typeRows.Controls.Add(this.allTotal, 0, 3);
            this.typeRows.Controls.Add(this.allOne, 0, 4);
            this.typeRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.typeRows.Location = new System.Drawing.Point(0, 0);
            this.typeRows.Margin = new System.Windows.Forms.Padding(0);
            this.typeRows.Name = "typeRows";
            this.typeRows.Padding = new System.Windows.Forms.Padding(9, 3, 7, 4);
            this.typeRows.RowCount = 5;
            this.typeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.typeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.typeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.typeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.typeRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.typeRows.Size = new System.Drawing.Size(232, 187);
            this.typeRows.TabIndex = 0;
            // 
            // typeTitle
            // 
            this.typeTitle.AutoSize = false;
            this.typeTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.typeTitle.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.typeTitle.Location = new System.Drawing.Point(12, 4);
            this.typeTitle.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.typeTitle.Name = "typeTitle";
            this.typeTitle.Size = new System.Drawing.Size(210, 27);
            this.typeTitle.TabIndex = 0;
            this.typeTitle.Text = "Report Type";
            // 
            // standard
            // 
            this.standard.CheckState = System.Windows.Forms.CheckState.Checked;
            this.standard.Dock = System.Windows.Forms.DockStyle.Fill;
            this.standard.Location = new System.Drawing.Point(12, 33);
            this.standard.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.standard.Name = "standard";
            this.standard.Size = new System.Drawing.Size(210, 26);
            this.standard.TabIndex = 1;
            this.standard.Text = "Standard Filter";
            this.standard.ToggleState = Telerik.WinControls.Enumerations.ToggleState.On;
            // 
            // allFees
            // 
            this.allFees.Dock = System.Windows.Forms.DockStyle.Fill;
            this.allFees.Location = new System.Drawing.Point(12, 62);
            this.allFees.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.allFees.Name = "allFees";
            this.allFees.Size = new System.Drawing.Size(210, 26);
            this.allFees.TabIndex = 2;
            this.allFees.Text = "All Fees-1";
            // 
            // allTotal
            // 
            this.allTotal.Dock = System.Windows.Forms.DockStyle.Fill;
            this.allTotal.Location = new System.Drawing.Point(12, 91);
            this.allTotal.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.allTotal.Name = "allTotal";
            this.allTotal.Size = new System.Drawing.Size(210, 26);
            this.allTotal.TabIndex = 3;
            this.allTotal.Text = "All Fees Total";
            // 
            // allOne
            // 
            this.allOne.Dock = System.Windows.Forms.DockStyle.Fill;
            this.allOne.Location = new System.Drawing.Point(12, 120);
            this.allOne.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.allOne.Name = "allOne";
            this.allOne.Size = new System.Drawing.Size(210, 61);
            this.allOne.TabIndex = 4;
            this.allOne.Text = "All In 1 Row";
            // 
            // receiptPage
            // 
            this.receiptPage.Controls.Add(this.receiptReport);
            this.receiptPage.Controls.Add(this.receiptInputs);
            this.receiptPage.ItemSize = new System.Drawing.SizeF(355F, 28F);
            this.receiptPage.Location = new System.Drawing.Point(10, 37);
            this.receiptPage.Name = "receiptPage";
            this.receiptPage.Size = new System.Drawing.Size(1049, 362);
            this.receiptPage.Text = "Receipt Search";
            // 
            // receiptReport
            //
            this.receiptReport.Dock = System.Windows.Forms.DockStyle.Fill;
            this.receiptReport.Location = new System.Drawing.Point(0, 37);
            //
            //
            //
            this.receiptReport.MasterTemplate.AllowAddNewRow = false;
            this.receiptReport.MasterTemplate.AllowDeleteRow = false;
            this.receiptReport.MasterTemplate.AutoGenerateColumns = false;
            this.receiptReport.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn43.FieldName = "ReceiptNumber";
            gridViewTextBoxColumn43.HeaderText = "Receipt No.";
            gridViewTextBoxColumn43.Name = "ReceiptNumber";
            gridViewTextBoxColumn43.Width = 98;
            gridViewTextBoxColumn44.FieldName = "Id";
            gridViewTextBoxColumn44.HeaderText = "Student ID";
            gridViewTextBoxColumn44.Name = "Id";
            gridViewTextBoxColumn44.Width = 70;
            gridViewTextBoxColumn45.FieldName = "Student";
            gridViewTextBoxColumn45.HeaderText = "Student Name";
            gridViewTextBoxColumn45.Name = "Student";
            gridViewTextBoxColumn45.Width = 145;
            gridViewTextBoxColumn46.FieldName = "Head";
            gridViewTextBoxColumn46.HeaderText = "Fee Header";
            gridViewTextBoxColumn46.Name = "Head";
            gridViewTextBoxColumn46.Width = 140;
            gridViewDecimalColumn13.FieldName = "Paid";
            gridViewDecimalColumn13.FormatString = "{0:N2}";
            gridViewDecimalColumn13.HeaderText = "Paid (₹)";
            gridViewDecimalColumn13.Name = "Paid";
            gridViewDecimalColumn13.Width = 99;
            gridViewDecimalColumn14.FieldName = "Concession";
            gridViewDecimalColumn14.FormatString = "{0:N2}";
            gridViewDecimalColumn14.HeaderText = "Concession (₹)";
            gridViewDecimalColumn14.Name = "Concession";
            gridViewDecimalColumn14.Width = 99;
            gridViewTextBoxColumn47.FieldName = "Date";
            gridViewTextBoxColumn47.HeaderText = "Fee Date";
            gridViewTextBoxColumn47.Name = "Date";
            gridViewTextBoxColumn47.Width = 97;
            gridViewTextBoxColumn48.FieldName = "Time";
            gridViewTextBoxColumn48.HeaderText = "Fee Time";
            gridViewTextBoxColumn48.Name = "Time";
            gridViewTextBoxColumn48.Width = 88;
            gridViewTextBoxColumn49.FieldName = "PaymentMode";
            gridViewTextBoxColumn49.HeaderText = "Payment Mode";
            gridViewTextBoxColumn49.Name = "PaymentMode";
            gridViewTextBoxColumn49.Width = 106;
            gridViewTextBoxColumn50.FieldName = "Acknowledgement";
            gridViewTextBoxColumn50.HeaderText = "Ack / UTR";
            gridViewTextBoxColumn50.Name = "Acknowledgement";
            gridViewTextBoxColumn50.Width = 115;
            this.receiptReport.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn43,
            gridViewTextBoxColumn44,
            gridViewTextBoxColumn45,
            gridViewTextBoxColumn46,
            gridViewDecimalColumn13,
            gridViewDecimalColumn14,
            gridViewTextBoxColumn47,
            gridViewTextBoxColumn48,
            gridViewTextBoxColumn49,
            gridViewTextBoxColumn50});
            this.receiptReport.MasterTemplate.EnableFiltering = true;
            this.receiptReport.MasterTemplate.EnableGrouping = false;
            this.receiptReport.MasterTemplate.MultiSelect = true;
            this.receiptReport.MasterTemplate.ShowFilteringRow = false;
            this.receiptReport.MasterTemplate.ShowRowHeaderColumn = false;
            this.receiptReport.MasterTemplate.ViewDefinition = tableViewDefinition5;
            this.receiptReport.Name = "receiptReport";
            this.receiptReport.ReadOnly = true;
            this.receiptReport.ShowGroupPanel = false;
            this.receiptReport.Size = new System.Drawing.Size(1049, 325);
            this.receiptReport.TabIndex = 0;
            //
            // receiptInputs
            // 
            this.receiptInputs.ColumnCount = 4;
            this.receiptInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 82F));
            this.receiptInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 200F));
            this.receiptInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 135F));
            this.receiptInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.receiptInputs.Controls.Add(this.receiptLabel, 0, 0);
            this.receiptInputs.Controls.Add(this.receipt, 1, 0);
            this.receiptInputs.Controls.Add(this.findReceipt, 2, 0);
            this.receiptInputs.Dock = System.Windows.Forms.DockStyle.Top;
            this.receiptInputs.Location = new System.Drawing.Point(0, 0);
            this.receiptInputs.Name = "receiptInputs";
            this.receiptInputs.Padding = new System.Windows.Forms.Padding(6, 2, 6, 2);
            this.receiptInputs.RowCount = 1;
            this.receiptInputs.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.receiptInputs.Size = new System.Drawing.Size(1049, 37);
            this.receiptInputs.TabIndex = 1;
            // 
            // receiptLabel
            // 
            this.receiptLabel.AutoSize = false;
            this.receiptLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.receiptLabel.Location = new System.Drawing.Point(9, 3);
            this.receiptLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.receiptLabel.Name = "receiptLabel";
            this.receiptLabel.Size = new System.Drawing.Size(76, 31);
            this.receiptLabel.TabIndex = 1;
            this.receiptLabel.Text = "Receipt number";
            // 
            // receipt
            // 
            this.receipt.AccessibleName = "Receipt number";
            this.receipt.Dock = System.Windows.Forms.DockStyle.Fill;
            this.receipt.Location = new System.Drawing.Point(91, 3);
            this.receipt.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.receipt.Name = "receipt";
            this.receipt.NullText = "Enter exact receipt number";
            this.receipt.Size = new System.Drawing.Size(194, 30);
            this.receipt.TabIndex = 2;
            // 
            // findReceipt
            // 
            this.findReceipt.Dock = System.Windows.Forms.DockStyle.Fill;
            this.findReceipt.Location = new System.Drawing.Point(291, 4);
            this.findReceipt.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.findReceipt.Name = "findReceipt";
            this.findReceipt.Size = new System.Drawing.Size(129, 29);
            this.findReceipt.TabIndex = 3;
            this.findReceipt.Text = "Search Receipts";
            // 
            // datePage
            // 
            this.datePage.Controls.Add(this.collectionReport);
            this.datePage.Controls.Add(this.dateInputs);
            this.datePage.ItemSize = new System.Drawing.SizeF(362F, 28F);
            this.datePage.Location = new System.Drawing.Point(0, 0);
            this.datePage.Name = "datePage";
            this.datePage.Size = new System.Drawing.Size(200, 100);
            this.datePage.Text = "Collection Dates";
            // 
            // collectionReport
            //
            this.collectionReport.Dock = System.Windows.Forms.DockStyle.Fill;
            this.collectionReport.Location = new System.Drawing.Point(0, 37);
            //
            //
            //
            this.collectionReport.MasterTemplate.AllowAddNewRow = false;
            this.collectionReport.MasterTemplate.AllowDeleteRow = false;
            this.collectionReport.MasterTemplate.AutoGenerateColumns = false;
            this.collectionReport.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn51.FieldName = "Date";
            gridViewTextBoxColumn51.HeaderText = "Fee Date";
            gridViewTextBoxColumn51.Name = "Date";
            gridViewTextBoxColumn51.Width = 86;
            gridViewTextBoxColumn52.FieldName = "Time";
            gridViewTextBoxColumn52.HeaderText = "Fee Time";
            gridViewTextBoxColumn52.Name = "Time";
            gridViewTextBoxColumn52.Width = 78;
            gridViewTextBoxColumn53.FieldName = "ReceiptNumber";
            gridViewTextBoxColumn53.HeaderText = "Receipt No.";
            gridViewTextBoxColumn53.Name = "ReceiptNumber";
            gridViewTextBoxColumn53.Width = 87;
            gridViewTextBoxColumn54.FieldName = "Id";
            gridViewTextBoxColumn54.HeaderText = "Student ID";
            gridViewTextBoxColumn54.Name = "Id";
            gridViewTextBoxColumn54.Width = 62;
            gridViewTextBoxColumn55.FieldName = "Student";
            gridViewTextBoxColumn55.HeaderText = "Student Name";
            gridViewTextBoxColumn55.Name = "Student";
            gridViewTextBoxColumn55.Width = 128;
            gridViewTextBoxColumn56.FieldName = "Head";
            gridViewTextBoxColumn56.HeaderText = "Fee Header";
            gridViewTextBoxColumn56.Name = "Head";
            gridViewTextBoxColumn56.Width = 124;
            gridViewDecimalColumn15.FieldName = "Paid";
            gridViewDecimalColumn15.FormatString = "{0:N2}";
            gridViewDecimalColumn15.HeaderText = "Paid (₹)";
            gridViewDecimalColumn15.Name = "Paid";
            gridViewDecimalColumn15.Width = 88;
            gridViewDecimalColumn16.FieldName = "Concession";
            gridViewDecimalColumn16.FormatString = "{0:N2}";
            gridViewDecimalColumn16.HeaderText = "Concession (₹)";
            gridViewDecimalColumn16.Name = "Concession";
            gridViewDecimalColumn16.Width = 88;
            gridViewTextBoxColumn57.FieldName = "PaymentMode";
            gridViewTextBoxColumn57.HeaderText = "Payment Mode";
            gridViewTextBoxColumn57.Name = "PaymentMode";
            gridViewTextBoxColumn57.Width = 94;
            gridViewTextBoxColumn58.FieldName = "Acknowledgement";
            gridViewTextBoxColumn58.HeaderText = "Ack / UTR";
            gridViewTextBoxColumn58.Name = "Acknowledgement";
            gridViewTextBoxColumn58.Width = 100;
            this.collectionReport.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn51,
            gridViewTextBoxColumn52,
            gridViewTextBoxColumn53,
            gridViewTextBoxColumn54,
            gridViewTextBoxColumn55,
            gridViewTextBoxColumn56,
            gridViewDecimalColumn15,
            gridViewDecimalColumn16,
            gridViewTextBoxColumn57,
            gridViewTextBoxColumn58});
            this.collectionReport.MasterTemplate.EnableFiltering = true;
            this.collectionReport.MasterTemplate.EnableGrouping = false;
            this.collectionReport.MasterTemplate.MultiSelect = true;
            this.collectionReport.MasterTemplate.ShowFilteringRow = false;
            this.collectionReport.MasterTemplate.ShowRowHeaderColumn = false;
            this.collectionReport.MasterTemplate.ViewDefinition = tableViewDefinition6;
            this.collectionReport.Name = "collectionReport";
            this.collectionReport.ReadOnly = true;
            this.collectionReport.ShowGroupPanel = false;
            this.collectionReport.Size = new System.Drawing.Size(200, 63);
            this.collectionReport.TabIndex = 0;
            //
            // dateInputs
            // 
            this.dateInputs.ColumnCount = 6;
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 78F));
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 156F));
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 65F));
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 156F));
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 130F));
            this.dateInputs.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.dateInputs.Controls.Add(this.dateFromLabel, 0, 0);
            this.dateInputs.Controls.Add(this.dateFrom, 1, 0);
            this.dateInputs.Controls.Add(this.dateToLabel, 2, 0);
            this.dateInputs.Controls.Add(this.dateTo, 3, 0);
            this.dateInputs.Controls.Add(this.applyDates, 4, 0);
            this.dateInputs.Dock = System.Windows.Forms.DockStyle.Top;
            this.dateInputs.Location = new System.Drawing.Point(0, 0);
            this.dateInputs.Name = "dateInputs";
            this.dateInputs.Padding = new System.Windows.Forms.Padding(6, 2, 6, 2);
            this.dateInputs.RowCount = 1;
            this.dateInputs.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.dateInputs.Size = new System.Drawing.Size(200, 37);
            this.dateInputs.TabIndex = 1;
            // 
            // dateFromLabel
            // 
            this.dateFromLabel.AutoSize = false;
            this.dateFromLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dateFromLabel.Location = new System.Drawing.Point(9, 3);
            this.dateFromLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.dateFromLabel.Name = "dateFromLabel";
            this.dateFromLabel.Size = new System.Drawing.Size(72, 31);
            this.dateFromLabel.TabIndex = 1;
            this.dateFromLabel.Text = "From date";
            // 
            // dateFrom
            // 
            this.dateFrom.AccessibleName = "From date";
            this.dateFrom.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dateFrom.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.dateFrom.Location = new System.Drawing.Point(87, 3);
            this.dateFrom.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.dateFrom.Name = "dateFrom";
            this.dateFrom.ShowCheckBox = true;
            this.dateFrom.Size = new System.Drawing.Size(150, 30);
            this.dateFrom.TabIndex = 2;
            this.dateFrom.TabStop = false;
            this.dateFrom.Text = "22-11-2026";
            this.dateFrom.Value = new System.DateTime(2026, 11, 22, 0, 45, 6, 41);
            // 
            // dateToLabel
            // 
            this.dateToLabel.AutoSize = false;
            this.dateToLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dateToLabel.Location = new System.Drawing.Point(243, 3);
            this.dateToLabel.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.dateToLabel.Name = "dateToLabel";
            this.dateToLabel.Size = new System.Drawing.Size(59, 31);
            this.dateToLabel.TabIndex = 3;
            this.dateToLabel.Text = "To date";
            // 
            // dateTo
            // 
            this.dateTo.AccessibleName = "To date";
            this.dateTo.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dateTo.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.dateTo.Location = new System.Drawing.Point(308, 3);
            this.dateTo.Margin = new System.Windows.Forms.Padding(3, 1, 3, 2);
            this.dateTo.Name = "dateTo";
            this.dateTo.ShowCheckBox = true;
            this.dateTo.Size = new System.Drawing.Size(150, 30);
            this.dateTo.TabIndex = 4;
            this.dateTo.TabStop = false;
            this.dateTo.Text = "22-11-2026";
            this.dateTo.Value = new System.DateTime(2026, 11, 22, 0, 45, 6, 48);
            // 
            // applyDates
            // 
            this.applyDates.Dock = System.Windows.Forms.DockStyle.Fill;
            this.applyDates.Location = new System.Drawing.Point(464, 4);
            this.applyDates.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.applyDates.Name = "applyDates";
            this.applyDates.Size = new System.Drawing.Size(124, 29);
            this.applyDates.TabIndex = 5;
            this.applyDates.Text = "Apply Dates";
            // 
            // reportPane
            // 
            this.reportPane.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(248)))), ((int)(((byte)(248)))), ((int)(((byte)(255)))));
            this.reportPane.Controls.Add(this.reportRows);
            this.reportPane.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reportPane.Location = new System.Drawing.Point(5, 185);
            this.reportPane.Margin = new System.Windows.Forms.Padding(5);
            this.reportPane.Name = "reportPane";
            this.reportPane.Size = new System.Drawing.Size(1066, 56);
            this.reportPane.TabIndex = 5;
            // 
            // reportRows
            // 
            this.reportRows.ColumnCount = 4;
            this.reportRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.reportRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 90F));
            this.reportRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 92F));
            this.reportRows.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 144F));
            this.reportRows.Controls.Add(this.reportTitle, 0, 0);
            this.reportRows.Controls.Add(this.exportButton, 1, 0);
            this.reportRows.Controls.Add(this.expand, 2, 0);
            this.reportRows.Controls.Add(this.generate, 3, 0);
            this.reportRows.Controls.Add(this.applied, 0, 1);
            this.reportRows.Controls.Add(this.cashierClosing, 0, 2);
            this.reportRows.Controls.Add(this.dataQuality, 0, 3);
            this.reportRows.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reportRows.Location = new System.Drawing.Point(0, 0);
            this.reportRows.Margin = new System.Windows.Forms.Padding(0);
            this.reportRows.Name = "reportRows";
            this.reportRows.Padding = new System.Windows.Forms.Padding(8, 5, 8, 6);
            this.reportRows.RowCount = 5;
            this.reportRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 33F));
            this.reportRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.reportRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 0F));
            this.reportRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 0F));
            this.reportRows.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.reportRows.Size = new System.Drawing.Size(1066, 56);
            this.reportRows.TabIndex = 0;
            // 
            // reportTitle
            // 
            this.reportTitle.AutoSize = false;
            this.reportTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reportTitle.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.reportTitle.Location = new System.Drawing.Point(11, 6);
            this.reportTitle.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.reportTitle.Name = "reportTitle";
            this.reportTitle.Size = new System.Drawing.Size(718, 31);
            this.reportTitle.TabIndex = 0;
            this.reportTitle.Text = "Report Data Grid";
            // 
            // exportButton
            // 
            this.exportButton.Dock = System.Windows.Forms.DockStyle.Fill;
            this.exportButton.Items.AddRange(new Telerik.WinControls.RadItem[] {
            this.exportExcel,
            this.exportPdf,
            this.exportPrint});
            this.exportButton.Location = new System.Drawing.Point(735, 7);
            this.exportButton.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.exportButton.Name = "exportButton";
            this.exportButton.Size = new System.Drawing.Size(84, 29);
            this.exportButton.TabIndex = 1;
            this.exportButton.Text = "Export";
            // 
            // exportExcel
            // 
            this.exportExcel.Name = "exportExcel";
            this.exportExcel.Text = "Export to Excel";
            // 
            // exportPdf
            // 
            this.exportPdf.Name = "exportPdf";
            this.exportPdf.Text = "Export to PDF";
            // 
            // exportPrint
            // 
            this.exportPrint.Name = "exportPrint";
            this.exportPrint.Text = "Print Report";
            // 
            // expand
            // 
            this.expand.Dock = System.Windows.Forms.DockStyle.Fill;
            this.expand.Location = new System.Drawing.Point(825, 7);
            this.expand.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.expand.Name = "expand";
            this.expand.Size = new System.Drawing.Size(86, 29);
            this.expand.TabIndex = 2;
            this.expand.Text = "Expand";
            // 
            // generate
            // 
            this.generate.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(205)))), ((int)(((byte)(189)))), ((int)(((byte)(251)))));
            this.generate.Dock = System.Windows.Forms.DockStyle.Fill;
            this.generate.Location = new System.Drawing.Point(917, 7);
            this.generate.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.generate.Name = "generate";
            this.generate.Size = new System.Drawing.Size(138, 29);
            this.generate.TabIndex = 3;
            this.generate.Text = "Generate Report";
            // 
            // applied
            // 
            this.applied.AutoSize = false;
            this.reportRows.SetColumnSpan(this.applied, 4);
            this.applied.Dock = System.Windows.Forms.DockStyle.Fill;
            this.applied.Location = new System.Drawing.Point(11, 39);
            this.applied.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.applied.Name = "applied";
            this.applied.Size = new System.Drawing.Size(1044, 21);
            this.applied.TabIndex = 4;
            //
            // cashierClosing
            //
            this.cashierClosing.AutoSize = false;
            this.reportRows.SetColumnSpan(this.cashierClosing, 4);
            this.cashierClosing.Dock = System.Windows.Forms.DockStyle.Fill;
            this.cashierClosing.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold);
            this.cashierClosing.Location = new System.Drawing.Point(11, 62);
            this.cashierClosing.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.cashierClosing.Name = "cashierClosing";
            this.cashierClosing.Size = new System.Drawing.Size(1044, 1);
            this.cashierClosing.TabIndex = 5;
            this.cashierClosing.Visible = false;
            //
            // dataQuality
            //
            this.dataQuality.AutoSize = false;
            this.reportRows.SetColumnSpan(this.dataQuality, 4);
            this.dataQuality.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dataQuality.Location = new System.Drawing.Point(11, 62);
            this.dataQuality.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.dataQuality.Name = "dataQuality";
            this.dataQuality.Size = new System.Drawing.Size(1044, 1);
            this.dataQuality.TabIndex = 6;
            this.dataQuality.Visible = false;
            // 
            // actions
            // 
            this.actions.ColumnCount = 6;
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 116F));
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 20F));
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 20F));
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 20F));
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 20F));
            this.actions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 20F));
            this.actions.Controls.Add(this.quick, 0, 0);
            this.actions.Controls.Add(this.print, 1, 0);
            this.actions.Controls.Add(this.excel, 2, 0);
            this.actions.Controls.Add(this.pdf, 3, 0);
            this.actions.Controls.Add(this.dues, 4, 0);
            this.actions.Controls.Add(this.reminders, 5, 0);
            this.actions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.actions.Location = new System.Drawing.Point(0, 659);
            this.actions.Margin = new System.Windows.Forms.Padding(0);
            this.actions.Name = "actions";
            this.actions.RowCount = 1;
            this.actions.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.actions.Size = new System.Drawing.Size(1076, 46);
            this.actions.TabIndex = 6;
            // 
            // quick
            // 
            this.quick.AutoSize = false;
            this.quick.Dock = System.Windows.Forms.DockStyle.Fill;
            this.quick.Font = new System.Drawing.Font("Segoe UI", 11F, System.Drawing.FontStyle.Bold);
            this.quick.Location = new System.Drawing.Point(3, 1);
            this.quick.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.quick.Name = "quick";
            this.quick.Size = new System.Drawing.Size(110, 44);
            this.quick.TabIndex = 0;
            this.quick.Text = "Quick Actions";
            // 
            // print
            // 
            this.print.Dock = System.Windows.Forms.DockStyle.Fill;
            this.print.Location = new System.Drawing.Point(119, 2);
            this.print.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.print.Name = "print";
            this.print.Size = new System.Drawing.Size(186, 42);
            this.print.TabIndex = 1;
            this.print.Text = "Print Report";
            // 
            // excel
            // 
            this.excel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.excel.Location = new System.Drawing.Point(311, 2);
            this.excel.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.excel.Name = "excel";
            this.excel.Size = new System.Drawing.Size(186, 42);
            this.excel.TabIndex = 2;
            this.excel.Text = "Export to Excel";
            // 
            // pdf
            // 
            this.pdf.Dock = System.Windows.Forms.DockStyle.Fill;
            this.pdf.Location = new System.Drawing.Point(503, 2);
            this.pdf.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.pdf.Name = "pdf";
            this.pdf.Size = new System.Drawing.Size(186, 42);
            this.pdf.TabIndex = 3;
            this.pdf.Text = "Export to PDF";
            // 
            // dues
            // 
            this.dues.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dues.Location = new System.Drawing.Point(695, 2);
            this.dues.Margin = new System.Windows.Forms.Padding(3, 2, 3, 2);
            this.dues.Name = "dues";
            this.dues.Size = new System.Drawing.Size(186, 42);
            this.dues.TabIndex = 4;
            this.dues.Text = "View Dues Report";
            // 
            // reminders
            //
            this.reminders.Dock = System.Windows.Forms.DockStyle.Fill;
            this.reminders.Items.AddRange(new Telerik.WinControls.RadItem[] {
            this.reminderSms,
            this.reminderWhatsApp,
            this.reminderEmail});
            this.reminders.Location = new System.Drawing.Point(887, 3);
            this.reminders.Name = "reminders";
            this.reminders.Size = new System.Drawing.Size(186, 40);
            this.reminders.TabIndex = 5;
            this.reminders.Text = "Fee reminders";
            //
            // reminderSms
            //
            this.reminderSms.Name = "reminderSms";
            this.reminderSms.Text = "Prepare SMS drafts";
            //
            // reminderWhatsApp
            //
            this.reminderWhatsApp.Name = "reminderWhatsApp";
            this.reminderWhatsApp.Text = "Prepare WhatsApp drafts";
            //
            // reminderEmail
            //
            this.reminderEmail.Name = "reminderEmail";
            this.reminderEmail.Text = "Prepare email drafts";
            //
            // status
            // 
            this.status.AutoSize = false;
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(3, 706);
            this.status.Margin = new System.Windows.Forms.Padding(3, 1, 3, 1);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(1070, 21);
            this.status.TabIndex = 7;
            // 
            // FeeReports
            // 
            this.AutoScroll = true;
            this.AutoScrollMinSize = new System.Drawing.Size(1100, 740);
            this.ClientSize = new System.Drawing.Size(1280, 820);
            this.Controls.Add(this.canvas);
            this.MinimumSize = new System.Drawing.Size(760, 520);
            this.Name = "FeeReports";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterParent;
            this.Text = "Fee Reports";
            ((System.ComponentModel.ISupportInitialize)(this.canvas)).EndInit();
            this.canvas.ResumeLayout(false);
            this.layout.ResumeLayout(false);
            this.brand.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.school)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.back)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.hero)).EndInit();
            this.hero.ResumeLayout(false);
            this.heroRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.reportIcon)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reportArt)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.title)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.subtitle)).EndInit();
            this.cards.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.studentTotalCard)).EndInit();
            this.studentTotalCard.ResumeLayout(false);
            this.studentTotalRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.studentTotalCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentTotal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.paidTotalCard)).EndInit();
            this.paidTotalCard.ResumeLayout(false);
            this.paidTotalRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.paidTotalCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.paidTotal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueTotalCard)).EndInit();
            this.dueTotalCard.ResumeLayout(false);
            this.dueTotalRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.dueTotalCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueTotal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionRateCard)).EndInit();
            this.collectionRateCard.ResumeLayout(false);
            this.collectionRateRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.collectionRateCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionRate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.filterTabs)).EndInit();
            this.filterTabs.ResumeLayout(false);
            this.filterPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.report.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.report)).EndInit();
            this.filterPanels.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.filterBox)).EndInit();
            this.filterBox.ResumeLayout(false);
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.configuration)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feeTypeLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feeType)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.modeLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.mode)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concession)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.basisLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.basis)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.conditionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.condition)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.amountLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.amount)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.transport)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.queryCourse)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.advanced)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.advancedCaption)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.scopeBox)).EndInit();
            this.scopeBox.ResumeLayout(false);
            this.scopeRows.ResumeLayout(false);
            this.scopeRows.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.scopeTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.byCourse)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bySection)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.whole)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.typeBox)).EndInit();
            this.typeBox.ResumeLayout(false);
            this.typeRows.ResumeLayout(false);
            this.typeRows.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.typeTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.standard)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.allFees)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.allTotal)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.allOne)).EndInit();
            this.receiptPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.receiptReport.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.receiptReport)).EndInit();
            this.receiptInputs.ResumeLayout(false);
            this.receiptInputs.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.receiptLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.receipt)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.findReceipt)).EndInit();
            this.datePage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.collectionReport.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collectionReport)).EndInit();
            this.dateInputs.ResumeLayout(false);
            this.dateInputs.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.dateFromLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateFrom)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateToLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dateTo)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDates)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reportPane)).EndInit();
            this.reportPane.ResumeLayout(false);
            this.reportRows.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.reportTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.expand)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.generate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applied)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.cashierClosing)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dataQuality)).EndInit();
            this.actions.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.quick)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.print)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.excel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.pdf)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dues)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reminders)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }
}
