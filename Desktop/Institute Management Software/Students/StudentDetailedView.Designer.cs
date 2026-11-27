using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentDetailedView
{
    private RadLabel heading = null!;
    private RadLabel feedback = null!;
    private RadTextBox studentId = null!;
    private RadButton loadProfile = null!;
    private RadGridView academicHistory = null!;
    private RadLabel academicStatus = null!;
    private RadGridView attendanceHistory = null!;
    private RadLabel attendanceStatus = null!;
    private RadGridView absenceHistory = null!;
    private RadLabel absenceStatus = null!;
    private RadGridView marksGrid = null!;
    private RadLabel marksStatus = null!;
    private RadLabel examComparisonStatus = null!;
    private RadLabel examComparisonSummary = null!;
    private RadGridView examComparisonGrid = null!;
    private Chart examComparisonChart = null!;
    private Chart examTrendChart = null!;
    private Chart subjectComparisonChart = null!;
    private RadCheckedDropDownList comparisonExams = null!;
    private RadButton analyzeComparison = null!, selectAllComparison = null!, clearComparison = null!;
    private RadDropDownList examChoice = null!;
    private RadGridView feesDues = null!;
    private RadGridView feePayments = null!;
    private RadLabel feesStatus = null!;
    private PictureBox studentPhoto = null!;
    private RadLabel photoPlaceholder = null!;
    private RadGridView insuranceGrid = null!;
    private RadLabel insuranceStatus = null!;
    private RadGridView contactsGrid = null!;
    private RadLabel contactsStatus = null!;
    private RadGridView complaintsGrid = null!;
    private RadLabel complaintsStatus = null!;
    private RadGridView parentNoticesGrid = null!;
    private RadLabel parentNoticesStatus = null!;
    private RadGridView schoolNoticesGrid = null!;
    private RadLabel schoolNoticesStatus = null!;
    private RadGridView queueGrid = null!;
    private RadLabel queueStatus = null!;
    private RadGridView grievancesGrid = null!;
    private RadLabel grievancesStatus = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn13 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn14 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn15 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn16 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn17 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn18 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn19 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition5 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn20 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn21 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn22 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn23 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn24 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn25 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition6 = new Telerik.WinControls.UI.TableViewDefinition();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea1 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Legend legend1 = new System.Windows.Forms.DataVisualization.Charting.Legend();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea2 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn26 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn27 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn28 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn29 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn30 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition7 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn31 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn32 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn33 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn34 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn35 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition8 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn36 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn37 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn38 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn39 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn40 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition9 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn41 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn42 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn43 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn44 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn45 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn46 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition10 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn47 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn48 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn49 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn50 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn51 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition11 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn52 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn53 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn54 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition12 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn55 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn56 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn57 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition13 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn58 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn59 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn60 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn61 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn62 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn63 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn64 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition14 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn65 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn66 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn67 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn68 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn69 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn70 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn71 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition15 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.label = new Telerik.WinControls.UI.RadLabel();
            this.studentId = new Telerik.WinControls.UI.RadTextBox();
            this.loadProfile = new Telerik.WinControls.UI.RadButton();
            this.sections = new Telerik.WinControls.UI.RadPageView();
            this.personalPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.photoPlaceholder = new Telerik.WinControls.UI.RadLabel();
            this.studentPhoto = new System.Windows.Forms.PictureBox();
            this.academicPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.academicLayout = new System.Windows.Forms.TableLayoutPanel();
            this.academicStatus = new Telerik.WinControls.UI.RadLabel();
            this.academicHistory = new Telerik.WinControls.UI.RadGridView();
            this.attendancePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.attendanceLayout = new System.Windows.Forms.TableLayoutPanel();
            this.attendanceStatus = new Telerik.WinControls.UI.RadLabel();
            this.attendanceHistory = new Telerik.WinControls.UI.RadGridView();
            this.absencePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.absenceLayout = new System.Windows.Forms.TableLayoutPanel();
            this.absenceStatus = new Telerik.WinControls.UI.RadLabel();
            this.absenceHistory = new Telerik.WinControls.UI.RadGridView();
            this.marksPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.marksLayout = new System.Windows.Forms.TableLayoutPanel();
            this.examLabel = new Telerik.WinControls.UI.RadLabel();
            this.examChoice = new Telerik.WinControls.UI.RadDropDownList();
            this.marksStatus = new Telerik.WinControls.UI.RadLabel();
            this.marksGrid = new Telerik.WinControls.UI.RadGridView();
            this.examComparisonStatus = new Telerik.WinControls.UI.RadLabel();
            this.comparisonActions = new System.Windows.Forms.FlowLayoutPanel();
            this.comparisonExams = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.selectAllComparison = new Telerik.WinControls.UI.RadButton();
            this.clearComparison = new Telerik.WinControls.UI.RadButton();
            this.analyzeComparison = new Telerik.WinControls.UI.RadButton();
            this.examComparisonSummary = new Telerik.WinControls.UI.RadLabel();
            this.comparisonTabs = new Telerik.WinControls.UI.RadPageView();
            this.comparisonResultsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.examComparisonGrid = new Telerik.WinControls.UI.RadGridView();
            this.comparisonChartPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.examComparisonChart = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.comparisonTrendPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.examTrendChart = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.examPaperComparisonPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.examPaperComparisonGrid = new Telerik.WinControls.UI.RadGridView();
            this.comparisonSubjectsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.subjectComparisonChart = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.feesPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.feesLayout = new System.Windows.Forms.TableLayoutPanel();
            this.feesStatus = new Telerik.WinControls.UI.RadLabel();
            this.dueHeading = new Telerik.WinControls.UI.RadLabel();
            this.feesDues = new Telerik.WinControls.UI.RadGridView();
            this.paymentsHeading = new Telerik.WinControls.UI.RadLabel();
            this.feePayments = new Telerik.WinControls.UI.RadGridView();
            this.insurancePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.insuranceLayout = new System.Windows.Forms.TableLayoutPanel();
            this.insuranceStatus = new Telerik.WinControls.UI.RadLabel();
            this.insuranceGrid = new Telerik.WinControls.UI.RadGridView();
            this.contactsLayout = new System.Windows.Forms.TableLayoutPanel();
            this.contactsStatus = new Telerik.WinControls.UI.RadLabel();
            this.contactsGrid = new Telerik.WinControls.UI.RadGridView();
            this.complaintsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.complaintsLayout = new System.Windows.Forms.TableLayoutPanel();
            this.complaintsStatus = new Telerik.WinControls.UI.RadLabel();
            this.complaintsGrid = new Telerik.WinControls.UI.RadGridView();
            this.noticesPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.noticesLayout = new System.Windows.Forms.TableLayoutPanel();
            this.parentNoticesStatus = new Telerik.WinControls.UI.RadLabel();
            this.parentNoticesGrid = new Telerik.WinControls.UI.RadGridView();
            this.schoolNoticesStatus = new Telerik.WinControls.UI.RadLabel();
            this.schoolNoticesGrid = new Telerik.WinControls.UI.RadGridView();
            this.queuePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.queueLayout = new System.Windows.Forms.TableLayoutPanel();
            this.queueStatus = new Telerik.WinControls.UI.RadLabel();
            this.queueGrid = new Telerik.WinControls.UI.RadGridView();
            this.grievancesPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.grievancesLayout = new System.Windows.Forms.TableLayoutPanel();
            this.grievancesStatus = new Telerik.WinControls.UI.RadLabel();
            this.grievancesGrid = new Telerik.WinControls.UI.RadGridView();
            this.feedback = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.label)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentId)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadProfile)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sections)).BeginInit();
            this.sections.SuspendLayout();
            this.personalPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.photoPlaceholder)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPhoto)).BeginInit();
            this.academicPage.SuspendLayout();
            this.academicLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.academicStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicHistory)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicHistory.MasterTemplate)).BeginInit();
            this.attendancePage.SuspendLayout();
            this.attendanceLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceHistory)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceHistory.MasterTemplate)).BeginInit();
            this.absencePage.SuspendLayout();
            this.absenceLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.absenceStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.absenceHistory)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.absenceHistory.MasterTemplate)).BeginInit();
            this.marksPage.SuspendLayout();
            this.marksLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examChoice)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonStatus)).BeginInit();
            this.comparisonActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.comparisonExams)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectAllComparison)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearComparison)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.analyzeComparison)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.comparisonTabs)).BeginInit();
            this.comparisonTabs.SuspendLayout();
            this.comparisonResultsPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonGrid.MasterTemplate)).BeginInit();
            this.comparisonChartPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonChart)).BeginInit();
            this.comparisonTrendPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examTrendChart)).BeginInit();
            this.feesPage.SuspendLayout();
            this.feesLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.feesStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesDues)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesDues.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.paymentsHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feePayments)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feePayments.MasterTemplate)).BeginInit();
            this.insurancePage.SuspendLayout();
            this.insuranceLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceGrid.MasterTemplate)).BeginInit();
            this.contactsLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.contactsStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.contactsGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.contactsGrid.MasterTemplate)).BeginInit();
            this.complaintsPage.SuspendLayout();
            this.complaintsLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsGrid.MasterTemplate)).BeginInit();
            this.noticesPage.SuspendLayout();
            this.noticesLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesGrid.MasterTemplate)).BeginInit();
            this.queuePage.SuspendLayout();
            this.queueLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.queueStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.queueGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.queueGrid.MasterTemplate)).BeginInit();
            this.grievancesPage.SuspendLayout();
            this.grievancesLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // layout
            // 
            this.layout.ColumnCount = 3;
            this.layout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 105F));
            this.layout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.layout.Controls.Add(this.heading, 0, 0);
            this.layout.Controls.Add(this.label, 0, 1);
            this.layout.Controls.Add(this.studentId, 1, 1);
            this.layout.Controls.Add(this.loadProfile, 2, 1);
            this.layout.Controls.Add(this.sections, 0, 2);
            this.layout.Controls.Add(this.feedback, 0, 3);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(12);
            this.layout.RowCount = 4;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle());
            this.layout.Size = new System.Drawing.Size(760, 570);
            this.layout.TabIndex = 0;
            // 
            // heading
            // 
            this.layout.SetColumnSpan(this.heading, 3);
            this.heading.AutoSize = false;
            this.heading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.heading.Font = new System.Drawing.Font("Segoe UI", 13F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(15, 15);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(99, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Student Profile";
            // 
            // label
            // 
            this.label.Location = new System.Drawing.Point(15, 47);
            this.label.Name = "label";
            this.label.Size = new System.Drawing.Size(59, 18);
            this.label.TabIndex = 1;
            this.label.Text = "Student ID";
            // 
            // studentId
            // 
            this.studentId.AccessibleName = "Student ID";
            this.studentId.Dock = System.Windows.Forms.DockStyle.Fill;
            this.studentId.Location = new System.Drawing.Point(120, 47);
            this.studentId.MaxLength = 64;
            this.studentId.Name = "studentId";
            this.studentId.Size = new System.Drawing.Size(553, 20);
            this.studentId.TabIndex = 2;
            // 
            // loadProfile
            // 
            this.loadProfile.AutoSize = true;
            this.loadProfile.Location = new System.Drawing.Point(679, 47);
            this.loadProfile.Name = "loadProfile";
            this.loadProfile.Size = new System.Drawing.Size(66, 18);
            this.loadProfile.TabIndex = 3;
            this.loadProfile.Text = "Load Profile";
            // 
            // sections
            // 
            this.layout.SetColumnSpan(this.sections, 3);
            this.sections.Controls.Add(this.personalPage);
            this.sections.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sections.Location = new System.Drawing.Point(15, 81);
            this.sections.Name = "sections";
            this.sections.SelectedPage = this.personalPage;
            this.sections.Size = new System.Drawing.Size(730, 450);
            this.sections.TabIndex = 4;
            // 
            // personalPage
            // 
            this.personalPage.ItemSize = new System.Drawing.SizeF(96F, 28F);
            this.personalPage.Location = new System.Drawing.Point(10, 37);
            this.personalPage.Name = "personalPage";
            this.personalPage.Size = new System.Drawing.Size(709, 402);
            this.personalPage.Text = "Personal Details";
            // 
            // photoPlaceholder
            // 
            this.photoPlaceholder.Dock = System.Windows.Forms.DockStyle.Top;
            this.photoPlaceholder.Location = new System.Drawing.Point(10, 165);
            this.photoPlaceholder.Name = "photoPlaceholder";
            this.photoPlaceholder.Size = new System.Drawing.Size(145, 18);
            this.photoPlaceholder.TabIndex = 0;
            this.photoPlaceholder.Text = "No photo on file";
            // 
            // studentPhoto
            // 
            this.studentPhoto.AccessibleName = "Student photo";
            this.studentPhoto.Dock = System.Windows.Forms.DockStyle.Top;
            this.studentPhoto.Location = new System.Drawing.Point(10, 10);
            this.studentPhoto.Name = "studentPhoto";
            this.studentPhoto.Size = new System.Drawing.Size(145, 155);
            this.studentPhoto.SizeMode = System.Windows.Forms.PictureBoxSizeMode.Zoom;
            this.studentPhoto.TabIndex = 1;
            this.studentPhoto.TabStop = false;
            // 
            // academicPage
            // 
            this.academicPage.Controls.Add(this.academicLayout);
            this.academicPage.ItemSize = new System.Drawing.SizeF(103F, 28F);
            this.academicPage.Location = new System.Drawing.Point(0, 0);
            this.academicPage.Name = "academicPage";
            this.academicPage.Size = new System.Drawing.Size(200, 100);
            this.academicPage.Text = "Academic History";
            // 
            // academicLayout
            // 
            this.academicLayout.ColumnCount = 1;
            this.academicLayout.Controls.Add(this.academicStatus, 0, 0);
            this.academicLayout.Controls.Add(this.academicHistory, 0, 1);
            this.academicLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.academicLayout.Location = new System.Drawing.Point(0, 0);
            this.academicLayout.Name = "academicLayout";
            this.academicLayout.RowCount = 2;
            this.academicLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.academicLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.academicLayout.Size = new System.Drawing.Size(200, 100);
            this.academicLayout.TabIndex = 0;
            // 
            // academicStatus
            // 
            this.academicStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.academicStatus.Location = new System.Drawing.Point(3, 3);
            this.academicStatus.Name = "academicStatus";
            this.academicStatus.Size = new System.Drawing.Size(240, 20);
            this.academicStatus.TabIndex = 0;
            this.academicStatus.Text = "Choose a student to view qualifications.";
            // 
            // academicHistory
            // 
            this.academicHistory.Dock = System.Windows.Forms.DockStyle.Fill;
            this.academicHistory.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.academicHistory.MasterTemplate.AllowAddNewRow = false;
            this.academicHistory.MasterTemplate.AutoGenerateColumns = false;
            this.academicHistory.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn3.FieldName = "Qualify_Exam";
            gridViewTextBoxColumn3.HeaderText = "Qualifying Exam";
            gridViewTextBoxColumn3.Name = "Qualify_Exam";
            gridViewTextBoxColumn4.FieldName = "Board_Institute";
            gridViewTextBoxColumn4.HeaderText = "Board / Institute";
            gridViewTextBoxColumn4.Name = "Board_Institute";
            gridViewTextBoxColumn5.FieldName = "Year_Of_Passing";
            gridViewTextBoxColumn5.HeaderText = "Year of Passing";
            gridViewTextBoxColumn5.Name = "Year_Of_Passing";
            gridViewTextBoxColumn6.FieldName = "Percentage";
            gridViewTextBoxColumn6.HeaderText = "Percentage";
            gridViewTextBoxColumn6.Name = "Percentage";
            gridViewTextBoxColumn7.FieldName = "Class_Division";
            gridViewTextBoxColumn7.HeaderText = "Class / Division";
            gridViewTextBoxColumn7.Name = "Class_Division";
            this.academicHistory.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7});
            this.academicHistory.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.academicHistory.Name = "academicHistory";
            this.academicHistory.ReadOnly = true;
            this.academicHistory.ShowGroupPanel = false;
            this.academicHistory.Size = new System.Drawing.Size(240, 68);
            this.academicHistory.TabIndex = 1;
            // 
            // attendancePage
            // 
            this.attendancePage.Controls.Add(this.attendanceLayout);
            this.attendancePage.ItemSize = new System.Drawing.SizeF(73F, 28F);
            this.attendancePage.Location = new System.Drawing.Point(0, 0);
            this.attendancePage.Name = "attendancePage";
            this.attendancePage.Size = new System.Drawing.Size(200, 100);
            this.attendancePage.Text = "Attendance";
            // 
            // attendanceLayout
            // 
            this.attendanceLayout.ColumnCount = 1;
            this.attendanceLayout.Controls.Add(this.attendanceStatus, 0, 0);
            this.attendanceLayout.Controls.Add(this.attendanceHistory, 0, 1);
            this.attendanceLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.attendanceLayout.Location = new System.Drawing.Point(0, 0);
            this.attendanceLayout.Name = "attendanceLayout";
            this.attendanceLayout.RowCount = 2;
            this.attendanceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.attendanceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.attendanceLayout.Size = new System.Drawing.Size(200, 100);
            this.attendanceLayout.TabIndex = 0;
            // 
            // attendanceStatus
            // 
            this.attendanceStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.attendanceStatus.Location = new System.Drawing.Point(3, 3);
            this.attendanceStatus.Name = "attendanceStatus";
            this.attendanceStatus.Size = new System.Drawing.Size(240, 20);
            this.attendanceStatus.TabIndex = 0;
            this.attendanceStatus.Text = "Choose a student to view attendance.";
            // 
            // attendanceHistory
            // 
            this.attendanceHistory.Dock = System.Windows.Forms.DockStyle.Fill;
            this.attendanceHistory.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.attendanceHistory.MasterTemplate.AllowAddNewRow = false;
            this.attendanceHistory.MasterTemplate.AutoGenerateColumns = false;
            this.attendanceHistory.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn8.FieldName = "Name";
            gridViewTextBoxColumn8.HeaderText = "Month";
            gridViewTextBoxColumn8.Name = "Name";
            gridViewTextBoxColumn9.FieldName = "Working";
            gridViewTextBoxColumn9.HeaderText = "Working days";
            gridViewTextBoxColumn9.Name = "Working";
            gridViewTextBoxColumn10.FieldName = "Present";
            gridViewTextBoxColumn10.HeaderText = "Present days";
            gridViewTextBoxColumn10.Name = "Present";
            gridViewTextBoxColumn11.FieldName = "Absent";
            gridViewTextBoxColumn11.HeaderText = "Absent days";
            gridViewTextBoxColumn11.Name = "Absent";
            gridViewTextBoxColumn12.FieldName = "Percentage";
            gridViewTextBoxColumn12.HeaderText = "Attendance %";
            gridViewTextBoxColumn12.Name = "Percentage";
            this.attendanceHistory.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewTextBoxColumn10,
            gridViewTextBoxColumn11,
            gridViewTextBoxColumn12});
            this.attendanceHistory.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.attendanceHistory.Name = "attendanceHistory";
            this.attendanceHistory.ReadOnly = true;
            this.attendanceHistory.ShowGroupPanel = false;
            this.attendanceHistory.Size = new System.Drawing.Size(240, 68);
            this.attendanceHistory.TabIndex = 1;
            // 
            // absencePage
            // 
            this.absencePage.Controls.Add(this.absenceLayout);
            this.absencePage.ItemSize = new System.Drawing.SizeF(83F, 28F);
            this.absencePage.Location = new System.Drawing.Point(0, 0);
            this.absencePage.Name = "absencePage";
            this.absencePage.Size = new System.Drawing.Size(200, 100);
            this.absencePage.Text = "Absent Dates";
            // 
            // absenceLayout
            // 
            this.absenceLayout.ColumnCount = 1;
            this.absenceLayout.Controls.Add(this.absenceStatus, 0, 0);
            this.absenceLayout.Controls.Add(this.absenceHistory, 0, 1);
            this.absenceLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.absenceLayout.Location = new System.Drawing.Point(0, 0);
            this.absenceLayout.Name = "absenceLayout";
            this.absenceLayout.RowCount = 2;
            this.absenceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.absenceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.absenceLayout.Size = new System.Drawing.Size(200, 100);
            this.absenceLayout.TabIndex = 0;
            // 
            // absenceStatus
            // 
            this.absenceStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.absenceStatus.Location = new System.Drawing.Point(3, 3);
            this.absenceStatus.Name = "absenceStatus";
            this.absenceStatus.Size = new System.Drawing.Size(240, 20);
            this.absenceStatus.TabIndex = 0;
            this.absenceStatus.Text = "Choose a student to view absent dates.";
            // 
            // absenceHistory
            // 
            this.absenceHistory.Dock = System.Windows.Forms.DockStyle.Fill;
            this.absenceHistory.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.absenceHistory.MasterTemplate.AllowAddNewRow = false;
            this.absenceHistory.MasterTemplate.AutoGenerateColumns = false;
            this.absenceHistory.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn13.FieldName = "Date";
            gridViewTextBoxColumn13.HeaderText = "Date";
            gridViewTextBoxColumn13.Name = "Date";
            gridViewTextBoxColumn14.FieldName = "Periods";
            gridViewTextBoxColumn14.HeaderText = "Missed Periods";
            gridViewTextBoxColumn14.Name = "Periods";
            gridViewTextBoxColumn15.FieldName = "Count";
            gridViewTextBoxColumn15.HeaderText = "Count";
            gridViewTextBoxColumn15.Name = "Count";
            this.absenceHistory.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn13,
            gridViewTextBoxColumn14,
            gridViewTextBoxColumn15});
            this.absenceHistory.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.absenceHistory.Name = "absenceHistory";
            this.absenceHistory.ReadOnly = true;
            this.absenceHistory.ShowGroupPanel = false;
            this.absenceHistory.Size = new System.Drawing.Size(240, 68);
            this.absenceHistory.TabIndex = 1;
            // 
            // marksPage
            // 
            this.marksPage.Controls.Add(this.marksLayout);
            this.marksPage.ItemSize = new System.Drawing.SizeF(46F, 28F);
            this.marksPage.Location = new System.Drawing.Point(10, 37);
            this.marksPage.Name = "marksPage";
            this.marksPage.Size = new System.Drawing.Size(709, 402);
            this.marksPage.Text = "Marks";
            // 
            // marksLayout
            // 
            this.marksLayout.ColumnCount = 2;
            this.marksLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 75F));
            this.marksLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.marksLayout.Controls.Add(this.examLabel, 0, 0);
            this.marksLayout.Controls.Add(this.examChoice, 1, 0);
            this.marksLayout.Controls.Add(this.marksStatus, 0, 1);
            this.marksLayout.Controls.Add(this.marksGrid, 0, 2);
            this.marksLayout.Controls.Add(this.examComparisonStatus, 0, 3);
            this.marksLayout.Controls.Add(this.comparisonActions, 0, 4);
            this.marksLayout.Controls.Add(this.examComparisonSummary, 0, 5);
            this.marksLayout.Controls.Add(this.comparisonTabs, 0, 6);
            this.marksLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.marksLayout.Location = new System.Drawing.Point(0, 0);
            this.marksLayout.Name = "marksLayout";
            this.marksLayout.RowCount = 7;
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 55F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 38F));
            this.marksLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 45F));
            this.marksLayout.Size = new System.Drawing.Size(709, 402);
            this.marksLayout.TabIndex = 0;
            // 
            // examLabel
            // 
            this.examLabel.Location = new System.Drawing.Point(3, 3);
            this.examLabel.Name = "examLabel";
            this.examLabel.Size = new System.Drawing.Size(33, 18);
            this.examLabel.TabIndex = 0;
            this.examLabel.Text = "Exam";
            // 
            // examChoice
            // 
            this.examChoice.AccessibleName = "Exam";
            this.examChoice.Dock = System.Windows.Forms.DockStyle.Top;
            this.examChoice.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.examChoice.Location = new System.Drawing.Point(78, 3);
            this.examChoice.Name = "examChoice";
            this.examChoice.Size = new System.Drawing.Size(628, 20);
            this.examChoice.TabIndex = 1;
            // 
            // marksStatus
            // 
            this.marksLayout.SetColumnSpan(this.marksStatus, 2);
            this.marksStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.marksStatus.Location = new System.Drawing.Point(3, 32);
            this.marksStatus.Name = "marksStatus";
            this.marksStatus.Size = new System.Drawing.Size(703, 20);
            this.marksStatus.TabIndex = 2;
            this.marksStatus.Text = "Choose a student to view results.";
            // 
            // marksGrid
            // 
            this.marksLayout.SetColumnSpan(this.marksGrid, 2);
            this.marksGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.marksGrid.Location = new System.Drawing.Point(3, 58);
            // 
            // 
            // 
            this.marksGrid.MasterTemplate.AllowAddNewRow = false;
            this.marksGrid.MasterTemplate.AutoGenerateColumns = false;
            this.marksGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn16.FieldName = "Name";
            gridViewTextBoxColumn16.HeaderText = "Paper";
            gridViewTextBoxColumn16.Name = "Name";
            gridViewTextBoxColumn16.Width = 171;
            gridViewTextBoxColumn17.FieldName = "DisplayMark";
            gridViewTextBoxColumn17.HeaderText = "Marks";
            gridViewTextBoxColumn17.Name = "Mark";
            gridViewTextBoxColumn17.Width = 171;
            gridViewTextBoxColumn18.FieldName = "Maximum";
            gridViewTextBoxColumn18.HeaderText = "Maximum";
            gridViewTextBoxColumn18.Name = "Maximum";
            gridViewTextBoxColumn18.Width = 171;
            gridViewTextBoxColumn19.FieldName = "PassMark";
            gridViewTextBoxColumn19.HeaderText = "Pass Mark";
            gridViewTextBoxColumn19.Name = "PassMark";
            gridViewTextBoxColumn19.Width = 172;
            this.marksGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn16,
            gridViewTextBoxColumn17,
            gridViewTextBoxColumn18,
            gridViewTextBoxColumn19});
            this.marksGrid.MasterTemplate.ViewDefinition = tableViewDefinition5;
            this.marksGrid.Name = "marksGrid";
            this.marksGrid.ReadOnly = true;
            this.marksGrid.ShowGroupPanel = false;
            this.marksGrid.Size = new System.Drawing.Size(703, 132);
            this.marksGrid.TabIndex = 3;
            // 
            // examComparisonStatus
            // 
            this.marksLayout.SetColumnSpan(this.examComparisonStatus, 2);
            this.examComparisonStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examComparisonStatus.Location = new System.Drawing.Point(3, 196);
            this.examComparisonStatus.Name = "examComparisonStatus";
            this.examComparisonStatus.Size = new System.Drawing.Size(703, 20);
            this.examComparisonStatus.TabIndex = 4;
            this.examComparisonStatus.Text = "Exam Comparison";
            // 
            // comparisonActions
            // 
            this.marksLayout.SetColumnSpan(this.comparisonActions, 2);
            this.comparisonActions.Controls.Add(this.comparisonExams);
            this.comparisonActions.Controls.Add(this.selectAllComparison);
            this.comparisonActions.Controls.Add(this.clearComparison);
            this.comparisonActions.Controls.Add(this.analyzeComparison);
            this.comparisonActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.comparisonActions.Location = new System.Drawing.Point(3, 222);
            this.comparisonActions.Name = "comparisonActions";
            this.comparisonActions.Size = new System.Drawing.Size(703, 26);
            this.comparisonActions.TabIndex = 5;
            this.comparisonActions.WrapContents = false;
            // 
            // comparisonExams
            // 
            this.comparisonExams.AccessibleName = "Exams to compare";
            this.comparisonExams.Location = new System.Drawing.Point(3, 3);
            this.comparisonExams.Name = "comparisonExams";
            this.comparisonExams.Size = new System.Drawing.Size(220, 20);
            this.comparisonExams.TabIndex = 0;
            // 
            // selectAllComparison
            // 
            this.selectAllComparison.Enabled = false;
            this.selectAllComparison.Location = new System.Drawing.Point(229, 3);
            this.selectAllComparison.Name = "selectAllComparison";
            this.selectAllComparison.Size = new System.Drawing.Size(75, 24);
            this.selectAllComparison.TabIndex = 1;
            this.selectAllComparison.Text = "Select all";
            // 
            // clearComparison
            // 
            this.clearComparison.Enabled = false;
            this.clearComparison.Location = new System.Drawing.Point(310, 3);
            this.clearComparison.Name = "clearComparison";
            this.clearComparison.Size = new System.Drawing.Size(70, 24);
            this.clearComparison.TabIndex = 2;
            this.clearComparison.Text = "Clear";
            // 
            // analyzeComparison
            // 
            this.analyzeComparison.Enabled = false;
            this.analyzeComparison.Location = new System.Drawing.Point(386, 3);
            this.analyzeComparison.Name = "analyzeComparison";
            this.analyzeComparison.Size = new System.Drawing.Size(115, 24);
            this.analyzeComparison.TabIndex = 3;
            this.analyzeComparison.Text = "Analyze selected";
            // 
            // examComparisonSummary
            // 
            this.examComparisonSummary.AccessibleName = "Selected exam summary";
            this.examComparisonSummary.AutoSize = false;
            this.marksLayout.SetColumnSpan(this.examComparisonSummary, 2);
            this.examComparisonSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examComparisonSummary.Location = new System.Drawing.Point(3, 254);
            this.examComparisonSummary.Name = "examComparisonSummary";
            this.examComparisonSummary.Size = new System.Drawing.Size(703, 32);
            this.examComparisonSummary.TabIndex = 6;
            // 
            // comparisonTabs
            // 
            this.marksLayout.SetColumnSpan(this.comparisonTabs, 2);
            this.comparisonTabs.Controls.Add(this.comparisonResultsPage);
            this.comparisonTabs.Controls.Add(this.comparisonChartPage);
            this.comparisonTabs.Controls.Add(this.comparisonTrendPage);
            this.comparisonTabs.Controls.Add(this.comparisonSubjectsPage);
            this.comparisonTabs.Controls.Add(this.examPaperComparisonPage);
            this.comparisonTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.comparisonTabs.Location = new System.Drawing.Point(3, 292);
            this.comparisonTabs.Name = "comparisonTabs";
            this.comparisonTabs.SelectedPage = this.comparisonResultsPage;
            this.comparisonTabs.Size = new System.Drawing.Size(703, 107);
            this.comparisonTabs.TabIndex = 7;
            // 
            // comparisonResultsPage
            // 
            this.comparisonResultsPage.Controls.Add(this.examComparisonGrid);
            this.comparisonResultsPage.ItemSize = new System.Drawing.SizeF(51F, 28F);
            this.comparisonResultsPage.Location = new System.Drawing.Point(10, 37);
            this.comparisonResultsPage.Name = "comparisonResultsPage";
            this.comparisonResultsPage.Size = new System.Drawing.Size(682, 59);
            this.comparisonResultsPage.Text = "Results";
            // 
            // examComparisonGrid
            // 
            this.examComparisonGrid.AccessibleName = "Exam Comparison";
            this.examComparisonGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examComparisonGrid.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.examComparisonGrid.MasterTemplate.AllowAddNewRow = false;
            this.examComparisonGrid.MasterTemplate.AutoGenerateColumns = false;
            this.examComparisonGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn20.FieldName = "Name";
            gridViewTextBoxColumn20.HeaderText = "Exam";
            gridViewTextBoxColumn20.Name = "Name";
            gridViewTextBoxColumn20.Width = 111;
            gridViewTextBoxColumn21.FieldName = "Percentage";
            gridViewTextBoxColumn21.FormatString = "{0:0.##}";
            gridViewTextBoxColumn21.HeaderText = "Student %";
            gridViewTextBoxColumn21.Name = "Percentage";
            gridViewTextBoxColumn21.Width = 111;
            gridViewTextBoxColumn22.FieldName = "ClassAverage";
            gridViewTextBoxColumn22.FormatString = "{0:0.##}";
            gridViewTextBoxColumn22.HeaderText = "Class Average %";
            gridViewTextBoxColumn22.Name = "ClassAverage";
            gridViewTextBoxColumn22.Width = 111;
            gridViewTextBoxColumn23.FieldName = "Grade";
            gridViewTextBoxColumn23.HeaderText = "Grade";
            gridViewTextBoxColumn23.Name = "Grade";
            gridViewTextBoxColumn23.Width = 111;
            gridViewTextBoxColumn24.FieldName = "Rank";
            gridViewTextBoxColumn24.HeaderText = "Section Rank";
            gridViewTextBoxColumn24.Name = "Rank";
            gridViewTextBoxColumn24.Width = 111;
            Telerik.WinControls.UI.GridViewTextBoxColumn classStrengthColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            classStrengthColumn.FieldName = "ClassStrength";
            classStrengthColumn.Name = "ClassStrength";
            classStrengthColumn.HeaderText = "Section Size";
            classStrengthColumn.Width = 85;
            gridViewTextBoxColumn25.FieldName = "Percentile";
            gridViewTextBoxColumn25.FormatString = "{0:0.##}";
            gridViewTextBoxColumn25.HeaderText = "Percentile";
            gridViewTextBoxColumn25.Name = "Percentile";
            gridViewTextBoxColumn25.Width = 111;
            Telerik.WinControls.UI.GridViewTextBoxColumn examResultColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            examResultColumn.FieldName = "Result";
            examResultColumn.Name = "Result";
            examResultColumn.HeaderText = "Result";
            examResultColumn.Width = 85;
            this.examComparisonGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn20,
            gridViewTextBoxColumn21,
            gridViewTextBoxColumn22,
            gridViewTextBoxColumn23,
            examResultColumn,
            gridViewTextBoxColumn24,
            classStrengthColumn,
            gridViewTextBoxColumn25});
            this.examComparisonGrid.MasterTemplate.ViewDefinition = tableViewDefinition6;
            this.examComparisonGrid.Name = "examComparisonGrid";
            this.examComparisonGrid.ReadOnly = true;
            this.examComparisonGrid.ShowGroupPanel = false;
            this.examComparisonGrid.Size = new System.Drawing.Size(682, 59);
            this.examComparisonGrid.TabIndex = 0;
            // 
            // comparisonChartPage
            // 
            this.comparisonChartPage.Controls.Add(this.examComparisonChart);
            this.comparisonChartPage.ItemSize = new System.Drawing.SizeF(107F, 28F);
            this.comparisonChartPage.Location = new System.Drawing.Point(0, 0);
            this.comparisonChartPage.Name = "comparisonChartPage";
            this.comparisonChartPage.Size = new System.Drawing.Size(200, 100);
            this.comparisonChartPage.Text = "Comparison Chart";
            // 
            // examComparisonChart
            // 
            this.examComparisonChart.AccessibleName = "Student and class average percentages by exam";
            chartArea1.AxisX.Interval = 1D;
            chartArea1.AxisX.MajorGrid.Enabled = false;
            chartArea1.AxisY.LabelStyle.Format = "0\'%\'";
            chartArea1.AxisY.Maximum = 100D;
            chartArea1.AxisY.Minimum = 0D;
            chartArea1.Name = "ChartArea1";
            this.examComparisonChart.ChartAreas.Add(chartArea1);
            this.examComparisonChart.Dock = System.Windows.Forms.DockStyle.Fill;
            legend1.Docking = System.Windows.Forms.DataVisualization.Charting.Docking.Top;
            legend1.Name = "Legend1";
            this.examComparisonChart.Legends.Add(legend1);
            this.examComparisonChart.Location = new System.Drawing.Point(0, 0);
            this.examComparisonChart.Name = "examComparisonChart";
            this.examComparisonChart.Size = new System.Drawing.Size(200, 100);
            this.examComparisonChart.TabIndex = 0;
            // 
            // comparisonTrendPage
            // 
            this.comparisonTrendPage.Controls.Add(this.examTrendChart);
            this.comparisonTrendPage.ItemSize = new System.Drawing.SizeF(112F, 28F);
            this.comparisonTrendPage.Location = new System.Drawing.Point(0, 0);
            this.comparisonTrendPage.Name = "comparisonTrendPage";
            this.comparisonTrendPage.Size = new System.Drawing.Size(200, 100);
            this.comparisonTrendPage.Text = "Performance Trend";
            // 
            // examTrendChart
            // 
            this.examTrendChart.AccessibleName = "Student performance percentage by exam";
            chartArea2.AxisX.Interval = 1D;
            chartArea2.AxisX.MajorGrid.Enabled = false;
            chartArea2.AxisY.LabelStyle.Format = "0\'%\'";
            chartArea2.AxisY.Maximum = 100D;
            chartArea2.AxisY.Minimum = 0D;
            chartArea2.Name = "ChartArea1";
            this.examTrendChart.ChartAreas.Add(chartArea2);
            this.examTrendChart.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examTrendChart.Location = new System.Drawing.Point(0, 0);
            this.examTrendChart.Name = "examTrendChart";
            this.examTrendChart.Size = new System.Drawing.Size(200, 100);
            this.examTrendChart.TabIndex = 0;
            // 
            // examPaperComparisonPage
            //
            this.examPaperComparisonPage.Controls.Add(this.examPaperComparisonGrid);
            this.examPaperComparisonPage.Name = "examPaperComparisonPage";
            this.examPaperComparisonPage.Text = "Paper Results";
            //
            // examPaperComparisonGrid
            //
            Telerik.WinControls.UI.GridViewTextBoxColumn examPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn subjectPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn maximumPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn passMarkPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn enteredMarkPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn classAverageMarkPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn statusPaperColumn = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            examPaperColumn.FieldName = "Exam";
            examPaperColumn.Name = "Exam";
            examPaperColumn.HeaderText = "Exam";
            examPaperColumn.Width = 125;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(examPaperColumn);
            subjectPaperColumn.FieldName = "Subject";
            subjectPaperColumn.Name = "Subject";
            subjectPaperColumn.HeaderText = "Subject";
            subjectPaperColumn.Width = 125;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(subjectPaperColumn);
            maximumPaperColumn.FieldName = "Maximum";
            maximumPaperColumn.Name = "Maximum";
            maximumPaperColumn.HeaderText = "Max";
            maximumPaperColumn.Width = 55;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(maximumPaperColumn);
            passMarkPaperColumn.FieldName = "PassMark";
            passMarkPaperColumn.Name = "PassMark";
            passMarkPaperColumn.HeaderText = "Pass";
            passMarkPaperColumn.Width = 55;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(passMarkPaperColumn);
            enteredMarkPaperColumn.FieldName = "EnteredMark";
            enteredMarkPaperColumn.Name = "EnteredMark";
            enteredMarkPaperColumn.HeaderText = "Student";
            enteredMarkPaperColumn.Width = 65;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(enteredMarkPaperColumn);
            classAverageMarkPaperColumn.FieldName = "ClassAverageMark";
            classAverageMarkPaperColumn.Name = "ClassAverageMark";
            classAverageMarkPaperColumn.HeaderText = "Class Avg";
            classAverageMarkPaperColumn.Width = 75;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(classAverageMarkPaperColumn);
            statusPaperColumn.FieldName = "Status";
            statusPaperColumn.Name = "Status";
            statusPaperColumn.HeaderText = "Status";
            statusPaperColumn.Width = 75;
            this.examPaperComparisonGrid.MasterTemplate.Columns.Add(statusPaperColumn);
            this.examPaperComparisonGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examPaperComparisonGrid.Name = "examPaperComparisonGrid";
            this.examPaperComparisonGrid.ReadOnly = true;
            this.examPaperComparisonGrid.MasterTemplate.AutoGenerateColumns = false;
            this.examPaperComparisonGrid.MasterTemplate.AllowAddNewRow = false;
            this.examPaperComparisonGrid.MasterTemplate.AllowDeleteRow = false;
            this.examPaperComparisonGrid.MasterTemplate.EnableGrouping = false;
            this.examPaperComparisonGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            //
            // comparisonSubjectsPage
            //
            this.comparisonSubjectsPage.Controls.Add(this.subjectComparisonChart);
            this.comparisonSubjectsPage.Name = "comparisonSubjectsPage";
            this.comparisonSubjectsPage.Text = "Subject Comparison";
            //
            // subjectComparisonChart
            //
            System.Windows.Forms.DataVisualization.Charting.ChartArea subjectChartArea = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            subjectChartArea.AxisX.Interval = 1D;
            subjectChartArea.AxisX.MajorGrid.Enabled = false;
            subjectChartArea.AxisY.Minimum = 0D;
            subjectChartArea.AxisY.Title = "Average mark";
            this.subjectComparisonChart.ChartAreas.Add(subjectChartArea);
            this.subjectComparisonChart.Legends.Add(new System.Windows.Forms.DataVisualization.Charting.Legend());
            this.subjectComparisonChart.AccessibleName = "Student and class average marks by subject";
            this.subjectComparisonChart.Dock = System.Windows.Forms.DockStyle.Fill;
            this.subjectComparisonChart.Name = "subjectComparisonChart";
            //
            // feesPage
            // 
            this.feesPage.Controls.Add(this.feesLayout);
            this.feesPage.ItemSize = new System.Drawing.SizeF(38F, 28F);
            this.feesPage.Location = new System.Drawing.Point(0, 0);
            this.feesPage.Name = "feesPage";
            this.feesPage.Size = new System.Drawing.Size(200, 100);
            this.feesPage.Text = "Fees";
            // 
            // feesLayout
            // 
            this.feesLayout.ColumnCount = 1;
            this.feesLayout.Controls.Add(this.feesStatus, 0, 0);
            this.feesLayout.Controls.Add(this.dueHeading, 0, 1);
            this.feesLayout.Controls.Add(this.feesDues, 0, 2);
            this.feesLayout.Controls.Add(this.paymentsHeading, 0, 3);
            this.feesLayout.Controls.Add(this.feePayments, 0, 4);
            this.feesLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feesLayout.Location = new System.Drawing.Point(0, 0);
            this.feesLayout.Name = "feesLayout";
            this.feesLayout.RowCount = 5;
            this.feesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.feesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.feesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.feesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.feesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.feesLayout.Size = new System.Drawing.Size(200, 100);
            this.feesLayout.TabIndex = 0;
            // 
            // feesStatus
            // 
            this.feesStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feesStatus.Location = new System.Drawing.Point(3, 3);
            this.feesStatus.Name = "feesStatus";
            this.feesStatus.Size = new System.Drawing.Size(240, 23);
            this.feesStatus.TabIndex = 0;
            this.feesStatus.Text = "Choose a student to view fees.";
            // 
            // dueHeading
            // 
            this.dueHeading.Location = new System.Drawing.Point(3, 32);
            this.dueHeading.Name = "dueHeading";
            this.dueHeading.Size = new System.Drawing.Size(100, 18);
            this.dueHeading.TabIndex = 1;
            this.dueHeading.Text = "Fee Structure and Balance";
            // 
            // feesDues
            // 
            this.feesDues.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feesDues.Location = new System.Drawing.Point(3, 57);
            // 
            // 
            // 
            this.feesDues.MasterTemplate.AllowAddNewRow = false;
            this.feesDues.MasterTemplate.AutoGenerateColumns = false;
            this.feesDues.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn26.FieldName = "Type";
            gridViewTextBoxColumn26.HeaderText = "Fee Type";
            gridViewTextBoxColumn26.Name = "Type";
            gridViewTextBoxColumn27.FieldName = "Expected";
            gridViewTextBoxColumn27.HeaderText = "Expected";
            gridViewTextBoxColumn27.Name = "Expected";
            gridViewTextBoxColumn28.FieldName = "Paid";
            gridViewTextBoxColumn28.HeaderText = "Paid";
            gridViewTextBoxColumn28.Name = "Paid";
            gridViewTextBoxColumn29.FieldName = "Concession";
            gridViewTextBoxColumn29.HeaderText = "Concession";
            gridViewTextBoxColumn29.Name = "Concession";
            gridViewTextBoxColumn30.FieldName = "Balance";
            gridViewTextBoxColumn30.HeaderText = "Balance";
            gridViewTextBoxColumn30.Name = "Balance";
            this.feesDues.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn26,
            gridViewTextBoxColumn27,
            gridViewTextBoxColumn28,
            gridViewTextBoxColumn29,
            gridViewTextBoxColumn30});
            this.feesDues.MasterTemplate.ViewDefinition = tableViewDefinition7;
            this.feesDues.Name = "feesDues";
            this.feesDues.ReadOnly = true;
            this.feesDues.ShowGroupPanel = false;
            this.feesDues.Size = new System.Drawing.Size(240, 4);
            this.feesDues.TabIndex = 2;
            // 
            // paymentsHeading
            // 
            this.paymentsHeading.Location = new System.Drawing.Point(3, 67);
            this.paymentsHeading.Name = "paymentsHeading";
            this.paymentsHeading.Size = new System.Drawing.Size(100, 18);
            this.paymentsHeading.TabIndex = 3;
            this.paymentsHeading.Text = "Payment History";
            // 
            // feePayments
            // 
            this.feePayments.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feePayments.Location = new System.Drawing.Point(3, 92);
            // 
            // 
            // 
            this.feePayments.MasterTemplate.AllowAddNewRow = false;
            this.feePayments.MasterTemplate.AutoGenerateColumns = false;
            this.feePayments.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn31.FieldName = "Date";
            gridViewTextBoxColumn31.HeaderText = "Date";
            gridViewTextBoxColumn31.Name = "Date";
            gridViewTextBoxColumn32.FieldName = "Receipt";
            gridViewTextBoxColumn32.HeaderText = "Receipt";
            gridViewTextBoxColumn32.Name = "Receipt";
            gridViewTextBoxColumn33.FieldName = "Type";
            gridViewTextBoxColumn33.HeaderText = "Fee Type";
            gridViewTextBoxColumn33.Name = "Type";
            gridViewTextBoxColumn34.FieldName = "Amount";
            gridViewTextBoxColumn34.HeaderText = "Amount";
            gridViewTextBoxColumn34.Name = "Amount";
            gridViewTextBoxColumn35.FieldName = "Mode";
            gridViewTextBoxColumn35.HeaderText = "Mode";
            gridViewTextBoxColumn35.Name = "Mode";
            this.feePayments.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn31,
            gridViewTextBoxColumn32,
            gridViewTextBoxColumn33,
            gridViewTextBoxColumn34,
            gridViewTextBoxColumn35});
            this.feePayments.MasterTemplate.ViewDefinition = tableViewDefinition8;
            this.feePayments.Name = "feePayments";
            this.feePayments.ReadOnly = true;
            this.feePayments.ShowGroupPanel = false;
            this.feePayments.Size = new System.Drawing.Size(240, 5);
            this.feePayments.TabIndex = 4;
            // 
            // insurancePage
            // 
            this.insurancePage.Controls.Add(this.insuranceLayout);
            this.insurancePage.ItemSize = new System.Drawing.SizeF(64F, 28F);
            this.insurancePage.Location = new System.Drawing.Point(0, 0);
            this.insurancePage.Name = "insurancePage";
            this.insurancePage.Size = new System.Drawing.Size(200, 100);
            this.insurancePage.Text = "Insurance";
            // 
            // insuranceLayout
            // 
            this.insuranceLayout.ColumnCount = 1;
            this.insuranceLayout.Controls.Add(this.insuranceStatus, 0, 0);
            this.insuranceLayout.Controls.Add(this.insuranceGrid, 0, 1);
            this.insuranceLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.insuranceLayout.Location = new System.Drawing.Point(0, 0);
            this.insuranceLayout.Name = "insuranceLayout";
            this.insuranceLayout.RowCount = 2;
            this.insuranceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.insuranceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.insuranceLayout.Size = new System.Drawing.Size(200, 100);
            this.insuranceLayout.TabIndex = 0;
            // 
            // insuranceStatus
            // 
            this.insuranceStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.insuranceStatus.Location = new System.Drawing.Point(3, 3);
            this.insuranceStatus.Name = "insuranceStatus";
            this.insuranceStatus.Size = new System.Drawing.Size(240, 20);
            this.insuranceStatus.TabIndex = 0;
            this.insuranceStatus.Text = "Choose a student to view insurance.";
            // 
            // insuranceGrid
            // 
            this.insuranceGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.insuranceGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.insuranceGrid.MasterTemplate.AllowAddNewRow = false;
            this.insuranceGrid.MasterTemplate.AutoGenerateColumns = false;
            this.insuranceGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn36.FieldName = "insurance_type";
            gridViewTextBoxColumn36.HeaderText = "Type";
            gridViewTextBoxColumn36.Name = "insurance_type";
            gridViewTextBoxColumn37.FieldName = "company";
            gridViewTextBoxColumn37.HeaderText = "Company";
            gridViewTextBoxColumn37.Name = "company";
            gridViewTextBoxColumn38.FieldName = "policy_number";
            gridViewTextBoxColumn38.HeaderText = "Policy Number";
            gridViewTextBoxColumn38.Name = "policy_number";
            gridViewTextBoxColumn39.FieldName = "member_id";
            gridViewTextBoxColumn39.HeaderText = "Member ID";
            gridViewTextBoxColumn39.Name = "member_id";
            gridViewTextBoxColumn40.FieldName = "valid_until";
            gridViewTextBoxColumn40.FormatString = "{0:yyyy-MM-dd}";
            gridViewTextBoxColumn40.HeaderText = "Valid Until";
            gridViewTextBoxColumn40.Name = "valid_until";
            this.insuranceGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn36,
            gridViewTextBoxColumn37,
            gridViewTextBoxColumn38,
            gridViewTextBoxColumn39,
            gridViewTextBoxColumn40});
            this.insuranceGrid.MasterTemplate.ViewDefinition = tableViewDefinition9;
            this.insuranceGrid.Name = "insuranceGrid";
            this.insuranceGrid.ReadOnly = true;
            this.insuranceGrid.ShowGroupPanel = false;
            this.insuranceGrid.Size = new System.Drawing.Size(240, 68);
            this.insuranceGrid.TabIndex = 1;
            // 
            // 
            // contactsLayout
            // 
            this.contactsLayout.ColumnCount = 1;
            this.contactsLayout.Controls.Add(this.contactsStatus, 0, 0);
            this.contactsLayout.Controls.Add(this.contactsGrid, 0, 1);
            this.contactsLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.contactsLayout.Location = new System.Drawing.Point(0, 0);
            this.contactsLayout.Name = "contactsLayout";
            this.contactsLayout.RowCount = 2;
            this.contactsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.contactsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.contactsLayout.Size = new System.Drawing.Size(200, 100);
            this.contactsLayout.TabIndex = 0;
            // 
            // contactsStatus
            // 
            this.contactsStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.contactsStatus.Location = new System.Drawing.Point(3, 3);
            this.contactsStatus.Name = "contactsStatus";
            this.contactsStatus.Size = new System.Drawing.Size(240, 20);
            this.contactsStatus.TabIndex = 0;
            this.contactsStatus.Text = "Choose a student to view parent contacts.";
            // 
            // contactsGrid
            // 
            this.contactsGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.contactsGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.contactsGrid.MasterTemplate.AllowAddNewRow = false;
            this.contactsGrid.MasterTemplate.AutoGenerateColumns = false;
            this.contactsGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn41.FieldName = "parent_name";
            gridViewTextBoxColumn41.HeaderText = "Parent";
            gridViewTextBoxColumn41.Name = "parent_name";
            gridViewTextBoxColumn42.FieldName = "parent_username";
            gridViewTextBoxColumn42.HeaderText = "Username";
            gridViewTextBoxColumn42.Name = "parent_username";
            gridViewTextBoxColumn43.FieldName = "email";
            gridViewTextBoxColumn43.HeaderText = "Email";
            gridViewTextBoxColumn43.Name = "email";
            gridViewTextBoxColumn44.FieldName = "mobile1";
            gridViewTextBoxColumn44.HeaderText = "Mobile";
            gridViewTextBoxColumn44.Name = "mobile1";
            gridViewTextBoxColumn45.FieldName = "mobile2";
            gridViewTextBoxColumn45.HeaderText = "Other Mobile";
            gridViewTextBoxColumn45.Name = "mobile2";
            gridViewTextBoxColumn46.FieldName = "address";
            gridViewTextBoxColumn46.HeaderText = "Address";
            gridViewTextBoxColumn46.Name = "address";
            this.contactsGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn41,
            gridViewTextBoxColumn42,
            gridViewTextBoxColumn43,
            gridViewTextBoxColumn44,
            gridViewTextBoxColumn45,
            gridViewTextBoxColumn46});
            this.contactsGrid.MasterTemplate.ViewDefinition = tableViewDefinition10;
            this.contactsGrid.Name = "contactsGrid";
            this.contactsGrid.ReadOnly = true;
            this.contactsGrid.ShowGroupPanel = false;
            this.contactsGrid.Size = new System.Drawing.Size(240, 68);
            this.contactsGrid.TabIndex = 1;
            // 
            // complaintsPage
            // 
            this.complaintsPage.Controls.Add(this.complaintsLayout);
            this.complaintsPage.ItemSize = new System.Drawing.SizeF(73F, 28F);
            this.complaintsPage.Location = new System.Drawing.Point(0, 0);
            this.complaintsPage.Name = "complaintsPage";
            this.complaintsPage.Size = new System.Drawing.Size(200, 100);
            this.complaintsPage.Text = "Complaints";
            // 
            // complaintsLayout
            // 
            this.complaintsLayout.ColumnCount = 1;
            this.complaintsLayout.Controls.Add(this.complaintsStatus, 0, 0);
            this.complaintsLayout.Controls.Add(this.complaintsGrid, 0, 1);
            this.complaintsLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.complaintsLayout.Location = new System.Drawing.Point(0, 0);
            this.complaintsLayout.Name = "complaintsLayout";
            this.complaintsLayout.RowCount = 2;
            this.complaintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.complaintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.complaintsLayout.Size = new System.Drawing.Size(200, 100);
            this.complaintsLayout.TabIndex = 0;
            // 
            // complaintsStatus
            // 
            this.complaintsStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.complaintsStatus.Location = new System.Drawing.Point(3, 3);
            this.complaintsStatus.Name = "complaintsStatus";
            this.complaintsStatus.Size = new System.Drawing.Size(240, 20);
            this.complaintsStatus.TabIndex = 0;
            this.complaintsStatus.Text = "Choose a student to view discipline records.";
            // 
            // complaintsGrid
            // 
            this.complaintsGrid.AutoSizeRows = true;
            this.complaintsGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.complaintsGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.complaintsGrid.MasterTemplate.AllowAddNewRow = false;
            this.complaintsGrid.MasterTemplate.AutoGenerateColumns = false;
            this.complaintsGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn47.FieldName = "On_Date";
            gridViewTextBoxColumn47.HeaderText = "Date";
            gridViewTextBoxColumn47.Name = "On_Date";
            gridViewTextBoxColumn48.FieldName = "ComplaintFrom";
            gridViewTextBoxColumn48.HeaderText = "From";
            gridViewTextBoxColumn48.Name = "ComplaintFrom";
            gridViewTextBoxColumn49.FieldName = "Details";
            gridViewTextBoxColumn49.HeaderText = "Details";
            gridViewTextBoxColumn49.Name = "Details";
            gridViewTextBoxColumn49.WrapText = true;
            gridViewTextBoxColumn50.FieldName = "Taken_Action";
            gridViewTextBoxColumn50.HeaderText = "Action Taken";
            gridViewTextBoxColumn50.Name = "Taken_Action";
            gridViewTextBoxColumn50.WrapText = true;
            gridViewTextBoxColumn51.FieldName = "Status";
            gridViewTextBoxColumn51.HeaderText = "Status";
            gridViewTextBoxColumn51.Name = "Status";
            this.complaintsGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn47,
            gridViewTextBoxColumn48,
            gridViewTextBoxColumn49,
            gridViewTextBoxColumn50,
            gridViewTextBoxColumn51});
            this.complaintsGrid.MasterTemplate.ViewDefinition = tableViewDefinition11;
            this.complaintsGrid.Name = "complaintsGrid";
            this.complaintsGrid.ReadOnly = true;
            this.complaintsGrid.ShowGroupPanel = false;
            this.complaintsGrid.Size = new System.Drawing.Size(240, 68);
            this.complaintsGrid.TabIndex = 1;
            // 
            // noticesPage
            // 
            this.noticesPage.Controls.Add(this.noticesLayout);
            this.noticesPage.ItemSize = new System.Drawing.SizeF(80F, 28F);
            this.noticesPage.Location = new System.Drawing.Point(0, 0);
            this.noticesPage.Name = "noticesPage";
            this.noticesPage.Size = new System.Drawing.Size(200, 100);
            this.noticesPage.Text = "Notifications";
            // 
            // noticesLayout
            // 
            this.noticesLayout.ColumnCount = 1;
            this.noticesLayout.Controls.Add(this.parentNoticesStatus, 0, 0);
            this.noticesLayout.Controls.Add(this.parentNoticesGrid, 0, 1);
            this.noticesLayout.Controls.Add(this.schoolNoticesStatus, 0, 2);
            this.noticesLayout.Controls.Add(this.schoolNoticesGrid, 0, 3);
            this.noticesLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.noticesLayout.Location = new System.Drawing.Point(0, 0);
            this.noticesLayout.Name = "noticesLayout";
            this.noticesLayout.RowCount = 4;
            this.noticesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.noticesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.noticesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.noticesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.noticesLayout.Size = new System.Drawing.Size(200, 100);
            this.noticesLayout.TabIndex = 0;
            // 
            // parentNoticesStatus
            // 
            this.parentNoticesStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.parentNoticesStatus.Location = new System.Drawing.Point(3, 3);
            this.parentNoticesStatus.Name = "parentNoticesStatus";
            this.parentNoticesStatus.Size = new System.Drawing.Size(240, 20);
            this.parentNoticesStatus.TabIndex = 0;
            this.parentNoticesStatus.Text = "Parent notifications";
            // 
            // parentNoticesGrid
            // 
            this.parentNoticesGrid.AutoSizeRows = true;
            this.parentNoticesGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.parentNoticesGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.parentNoticesGrid.MasterTemplate.AllowAddNewRow = false;
            this.parentNoticesGrid.MasterTemplate.AutoGenerateColumns = false;
            this.parentNoticesGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn52.FieldName = "created_at";
            gridViewTextBoxColumn52.HeaderText = "Created";
            gridViewTextBoxColumn52.Name = "created_at";
            gridViewTextBoxColumn52.Width = 150;
            gridViewTextBoxColumn53.FieldName = "target";
            gridViewTextBoxColumn53.HeaderText = "Target";
            gridViewTextBoxColumn53.Name = "target";
            gridViewTextBoxColumn53.Width = 120;
            gridViewTextBoxColumn54.FieldName = "message";
            gridViewTextBoxColumn54.HeaderText = "Message";
            gridViewTextBoxColumn54.Name = "message";
            gridViewTextBoxColumn54.Width = 440;
            gridViewTextBoxColumn54.WrapText = true;
            this.parentNoticesGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn52,
            gridViewTextBoxColumn53,
            gridViewTextBoxColumn54});
            this.parentNoticesGrid.MasterTemplate.ViewDefinition = tableViewDefinition12;
            this.parentNoticesGrid.Name = "parentNoticesGrid";
            this.parentNoticesGrid.ReadOnly = true;
            this.parentNoticesGrid.ShowGroupPanel = false;
            this.parentNoticesGrid.Size = new System.Drawing.Size(240, 18);
            this.parentNoticesGrid.TabIndex = 1;
            // 
            // schoolNoticesStatus
            // 
            this.schoolNoticesStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.schoolNoticesStatus.Location = new System.Drawing.Point(3, 53);
            this.schoolNoticesStatus.Name = "schoolNoticesStatus";
            this.schoolNoticesStatus.Size = new System.Drawing.Size(240, 20);
            this.schoolNoticesStatus.TabIndex = 2;
            this.schoolNoticesStatus.Text = "School notifications";
            // 
            // schoolNoticesGrid
            // 
            this.schoolNoticesGrid.AutoSizeRows = true;
            this.schoolNoticesGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.schoolNoticesGrid.Location = new System.Drawing.Point(3, 79);
            // 
            // 
            // 
            this.schoolNoticesGrid.MasterTemplate.AllowAddNewRow = false;
            this.schoolNoticesGrid.MasterTemplate.AutoGenerateColumns = false;
            this.schoolNoticesGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn55.FieldName = "created_at";
            gridViewTextBoxColumn55.HeaderText = "Created";
            gridViewTextBoxColumn55.Name = "created_at";
            gridViewTextBoxColumn55.Width = 150;
            gridViewTextBoxColumn56.FieldName = "target";
            gridViewTextBoxColumn56.HeaderText = "Target";
            gridViewTextBoxColumn56.Name = "target";
            gridViewTextBoxColumn56.Width = 120;
            gridViewTextBoxColumn57.FieldName = "message";
            gridViewTextBoxColumn57.HeaderText = "Message";
            gridViewTextBoxColumn57.Name = "message";
            gridViewTextBoxColumn57.Width = 440;
            gridViewTextBoxColumn57.WrapText = true;
            this.schoolNoticesGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn55,
            gridViewTextBoxColumn56,
            gridViewTextBoxColumn57});
            this.schoolNoticesGrid.MasterTemplate.ViewDefinition = tableViewDefinition13;
            this.schoolNoticesGrid.Name = "schoolNoticesGrid";
            this.schoolNoticesGrid.ReadOnly = true;
            this.schoolNoticesGrid.ShowGroupPanel = false;
            this.schoolNoticesGrid.Size = new System.Drawing.Size(240, 18);
            this.schoolNoticesGrid.TabIndex = 3;
            // 
            // queuePage
            // 
            this.queuePage.Controls.Add(this.queueLayout);
            this.queuePage.ItemSize = new System.Drawing.SizeF(108F, 28F);
            this.queuePage.Location = new System.Drawing.Point(0, 0);
            this.queuePage.Name = "queuePage";
            this.queuePage.Size = new System.Drawing.Size(200, 100);
            this.queuePage.Text = "Queued Messages";
            // 
            // queueLayout
            // 
            this.queueLayout.ColumnCount = 1;
            this.queueLayout.Controls.Add(this.queueStatus, 0, 0);
            this.queueLayout.Controls.Add(this.queueGrid, 0, 1);
            this.queueLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.queueLayout.Location = new System.Drawing.Point(0, 0);
            this.queueLayout.Name = "queueLayout";
            this.queueLayout.RowCount = 2;
            this.queueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.queueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.queueLayout.Size = new System.Drawing.Size(200, 100);
            this.queueLayout.TabIndex = 0;
            // 
            // queueStatus
            // 
            this.queueStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.queueStatus.Location = new System.Drawing.Point(3, 3);
            this.queueStatus.Name = "queueStatus";
            this.queueStatus.Size = new System.Drawing.Size(240, 20);
            this.queueStatus.TabIndex = 0;
            this.queueStatus.Text = "Queued Messages";
            // 
            // queueGrid
            // 
            this.queueGrid.AutoSizeRows = true;
            this.queueGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.queueGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.queueGrid.MasterTemplate.AllowAddNewRow = false;
            this.queueGrid.MasterTemplate.AutoGenerateColumns = false;
            this.queueGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn58.FieldName = "event_at";
            gridViewTextBoxColumn58.HeaderText = "Date";
            gridViewTextBoxColumn58.Name = "event_at";
            gridViewTextBoxColumn58.WrapText = true;
            gridViewTextBoxColumn59.FieldName = "channel";
            gridViewTextBoxColumn59.HeaderText = "Channel";
            gridViewTextBoxColumn59.Name = "channel";
            gridViewTextBoxColumn59.WrapText = true;
            gridViewTextBoxColumn60.FieldName = "subject";
            gridViewTextBoxColumn60.HeaderText = "Subject";
            gridViewTextBoxColumn60.Name = "subject";
            gridViewTextBoxColumn60.WrapText = true;
            gridViewTextBoxColumn61.FieldName = "rendered_message";
            gridViewTextBoxColumn61.HeaderText = "Message";
            gridViewTextBoxColumn61.Name = "rendered_message";
            gridViewTextBoxColumn61.WrapText = true;
            gridViewTextBoxColumn62.FieldName = "status";
            gridViewTextBoxColumn62.HeaderText = "Status";
            gridViewTextBoxColumn62.Name = "status";
            gridViewTextBoxColumn62.WrapText = true;
            gridViewTextBoxColumn63.FieldName = "error_message";
            gridViewTextBoxColumn63.HeaderText = "Error";
            gridViewTextBoxColumn63.Name = "error_message";
            gridViewTextBoxColumn63.WrapText = true;
            gridViewTextBoxColumn64.FieldName = "info_note";
            gridViewTextBoxColumn64.HeaderText = "Note";
            gridViewTextBoxColumn64.Name = "info_note";
            gridViewTextBoxColumn64.WrapText = true;
            this.queueGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn58,
            gridViewTextBoxColumn59,
            gridViewTextBoxColumn60,
            gridViewTextBoxColumn61,
            gridViewTextBoxColumn62,
            gridViewTextBoxColumn63,
            gridViewTextBoxColumn64});
            this.queueGrid.MasterTemplate.ViewDefinition = tableViewDefinition14;
            this.queueGrid.Name = "queueGrid";
            this.queueGrid.ReadOnly = true;
            this.queueGrid.ShowGroupPanel = false;
            this.queueGrid.Size = new System.Drawing.Size(240, 68);
            this.queueGrid.TabIndex = 1;
            // 
            // grievancesPage
            // 
            this.grievancesPage.Controls.Add(this.grievancesLayout);
            this.grievancesPage.ItemSize = new System.Drawing.SizeF(70F, 28F);
            this.grievancesPage.Location = new System.Drawing.Point(0, 0);
            this.grievancesPage.Name = "grievancesPage";
            this.grievancesPage.Size = new System.Drawing.Size(200, 100);
            this.grievancesPage.Text = "Grievances";
            // 
            // grievancesLayout
            // 
            this.grievancesLayout.ColumnCount = 1;
            this.grievancesLayout.Controls.Add(this.grievancesStatus, 0, 0);
            this.grievancesLayout.Controls.Add(this.grievancesGrid, 0, 1);
            this.grievancesLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.grievancesLayout.Location = new System.Drawing.Point(0, 0);
            this.grievancesLayout.Name = "grievancesLayout";
            this.grievancesLayout.RowCount = 2;
            this.grievancesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.grievancesLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.grievancesLayout.Size = new System.Drawing.Size(200, 100);
            this.grievancesLayout.TabIndex = 0;
            // 
            // grievancesStatus
            // 
            this.grievancesStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.grievancesStatus.Location = new System.Drawing.Point(3, 3);
            this.grievancesStatus.Name = "grievancesStatus";
            this.grievancesStatus.Size = new System.Drawing.Size(240, 20);
            this.grievancesStatus.TabIndex = 0;
            this.grievancesStatus.Text = "Grievances";
            // 
            // grievancesGrid
            // 
            this.grievancesGrid.AutoSizeRows = true;
            this.grievancesGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.grievancesGrid.Location = new System.Drawing.Point(3, 29);
            // 
            // 
            // 
            this.grievancesGrid.MasterTemplate.AllowAddNewRow = false;
            this.grievancesGrid.MasterTemplate.AutoGenerateColumns = false;
            this.grievancesGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn65.FieldName = "title";
            gridViewTextBoxColumn65.HeaderText = "Title";
            gridViewTextBoxColumn65.Name = "title";
            gridViewTextBoxColumn65.WrapText = true;
            gridViewTextBoxColumn66.FieldName = "category";
            gridViewTextBoxColumn66.HeaderText = "Category";
            gridViewTextBoxColumn66.Name = "category";
            gridViewTextBoxColumn66.WrapText = true;
            gridViewTextBoxColumn67.FieldName = "priority";
            gridViewTextBoxColumn67.HeaderText = "Priority";
            gridViewTextBoxColumn67.Name = "priority";
            gridViewTextBoxColumn67.WrapText = true;
            gridViewTextBoxColumn68.FieldName = "status";
            gridViewTextBoxColumn68.HeaderText = "Status";
            gridViewTextBoxColumn68.Name = "status";
            gridViewTextBoxColumn68.WrapText = true;
            gridViewTextBoxColumn69.FieldName = "due_date";
            gridViewTextBoxColumn69.HeaderText = "Due Date";
            gridViewTextBoxColumn69.Name = "due_date";
            gridViewTextBoxColumn69.WrapText = true;
            gridViewTextBoxColumn70.FieldName = "description";
            gridViewTextBoxColumn70.HeaderText = "Description";
            gridViewTextBoxColumn70.Name = "description";
            gridViewTextBoxColumn70.WrapText = true;
            gridViewTextBoxColumn71.FieldName = "resolution_notes";
            gridViewTextBoxColumn71.HeaderText = "Resolution";
            gridViewTextBoxColumn71.Name = "resolution_notes";
            gridViewTextBoxColumn71.WrapText = true;
            this.grievancesGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn65,
            gridViewTextBoxColumn66,
            gridViewTextBoxColumn67,
            gridViewTextBoxColumn68,
            gridViewTextBoxColumn69,
            gridViewTextBoxColumn70,
            gridViewTextBoxColumn71});
            this.grievancesGrid.MasterTemplate.ViewDefinition = tableViewDefinition15;
            this.grievancesGrid.Name = "grievancesGrid";
            this.grievancesGrid.ReadOnly = true;
            this.grievancesGrid.ShowGroupPanel = false;
            this.grievancesGrid.Size = new System.Drawing.Size(240, 68);
            this.grievancesGrid.TabIndex = 1;
            // 
            // feedback
            // 
            this.layout.SetColumnSpan(this.feedback, 3);
            this.feedback.Location = new System.Drawing.Point(15, 537);
            this.feedback.Name = "feedback";
            this.feedback.Size = new System.Drawing.Size(286, 18);
            this.feedback.TabIndex = 5;
            this.feedback.Text = "Enter a student ID or open a result from Student Search.";
            // 
            // StudentDetailedView
            // 
            this.ClientSize = new System.Drawing.Size(760, 570);
            this.Controls.Add(this.layout);
            this.Name = "StudentDetailedView";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Student Profile";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.label)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentId)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadProfile)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sections)).EndInit();
            this.sections.ResumeLayout(false);
            this.personalPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.photoPlaceholder)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.studentPhoto)).EndInit();
            this.academicPage.ResumeLayout(false);
            this.academicLayout.ResumeLayout(false);
            this.academicLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.academicStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicHistory.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicHistory)).EndInit();
            this.attendancePage.ResumeLayout(false);
            this.attendanceLayout.ResumeLayout(false);
            this.attendanceLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceHistory.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceHistory)).EndInit();
            this.absencePage.ResumeLayout(false);
            this.absenceLayout.ResumeLayout(false);
            this.absenceLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.absenceStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.absenceHistory.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.absenceHistory)).EndInit();
            this.marksPage.ResumeLayout(false);
            this.marksLayout.ResumeLayout(false);
            this.marksLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examChoice)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.marksGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonStatus)).EndInit();
            this.comparisonActions.ResumeLayout(false);
            this.comparisonActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.comparisonExams)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectAllComparison)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearComparison)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.analyzeComparison)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.comparisonTabs)).EndInit();
            this.comparisonTabs.ResumeLayout(false);
            this.comparisonResultsPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonGrid)).EndInit();
            this.comparisonChartPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.examComparisonChart)).EndInit();
            this.comparisonTrendPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.examTrendChart)).EndInit();
            this.feesPage.ResumeLayout(false);
            this.feesLayout.ResumeLayout(false);
            this.feesLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.feesStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dueHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesDues.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feesDues)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.paymentsHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feePayments.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feePayments)).EndInit();
            this.insurancePage.ResumeLayout(false);
            this.insuranceLayout.ResumeLayout(false);
            this.insuranceLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.insuranceGrid)).EndInit();
            this.contactsLayout.ResumeLayout(false);
            this.contactsLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.contactsStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.contactsGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.contactsGrid)).EndInit();
            this.complaintsPage.ResumeLayout(false);
            this.complaintsLayout.ResumeLayout(false);
            this.complaintsLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.complaintsGrid)).EndInit();
            this.noticesPage.ResumeLayout(false);
            this.noticesLayout.ResumeLayout(false);
            this.noticesLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.parentNoticesGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.schoolNoticesGrid)).EndInit();
            this.queuePage.ResumeLayout(false);
            this.queueLayout.ResumeLayout(false);
            this.queueLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.queueStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.queueGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.queueGrid)).EndInit();
            this.grievancesPage.ResumeLayout(false);
            this.grievancesLayout.ResumeLayout(false);
            this.grievancesLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.grievancesGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.Shown += this.ProfileShown;
            this.FormClosed += this.ProfileClosed;
            this.studentId.KeyDown += this.StudentIdKeyDown;
            this.loadProfile.Click += this.LoadProfileClick;
            this.examChoice.SelectedIndexChanged += this.ExamChanged;
            this.analyzeComparison.Click += this.AnalyzeComparisonClick;
            this.selectAllComparison.Click += this.SetComparisonChecks;
            this.clearComparison.Click += this.SetComparisonChecks;
            this.ResumeLayout(false);

    }

    private TableLayoutPanel layout;
    private RadLabel label;
    private RadPageView sections;
    private RadPageViewPage personalPage;
    private RadPageViewPage academicPage;
    private TableLayoutPanel academicLayout;
    private RadPageViewPage attendancePage;
    private TableLayoutPanel attendanceLayout;
    private RadPageViewPage absencePage;
    private TableLayoutPanel absenceLayout;
    private RadPageViewPage marksPage;
    private TableLayoutPanel marksLayout;
    private RadLabel examLabel;
    private FlowLayoutPanel comparisonActions;
    private RadPageView comparisonTabs;
    private RadPageViewPage comparisonResultsPage;
    private RadPageViewPage comparisonChartPage;
    private RadPageViewPage comparisonTrendPage;
    private RadPageViewPage comparisonSubjectsPage;
    private RadPageViewPage examPaperComparisonPage;
    private RadGridView examPaperComparisonGrid;
    private RadPageViewPage feesPage;
    private TableLayoutPanel feesLayout;
    private RadLabel dueHeading;
    private RadLabel paymentsHeading;
    private RadPageViewPage insurancePage;
    private TableLayoutPanel insuranceLayout;
    private TableLayoutPanel contactsLayout;
    private RadPageViewPage complaintsPage;
    private TableLayoutPanel complaintsLayout;
    private RadPageViewPage noticesPage;
    private TableLayoutPanel noticesLayout;
    private RadPageViewPage queuePage;
    private TableLayoutPanel queueLayout;
    private RadPageViewPage grievancesPage;
    private TableLayoutPanel grievancesLayout;
}
