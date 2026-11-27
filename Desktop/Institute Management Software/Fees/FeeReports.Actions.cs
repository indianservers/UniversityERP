using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class FeeReports
{
    private bool changingScope;

    private void WireReportActions()
    {
        Shown += ReportShown;
        Resize += ReportResize;
        back.Click += BackClick;
        reset.Click += ResetClick;
        year.SelectedIndexChanged += YearChanged;
        course.SelectedIndexChanged += CourseChanged;
        queryCourse.ToggleStateChanged += ScopeChanged;
        byCourse.ToggleStateChanged += ScopeChanged;
        bySection.ToggleStateChanged += ScopeChanged;
        whole.ToggleStateChanged += ScopeChanged;
        foreach (var type in new[] { standard, allFees, allTotal, allOne })
            type.ToggleStateChanged += ReportTypeChanged;
        advanced.Click += AdvancedClick;
        findReceipt.Click += FindReceiptClick;
        receipt.KeyDown += ReceiptKeyDown;
        applyDates.Click += GenerateClick;
        expand.Click += ExpandClick;
        generate.Click += GenerateClick;
        filterTabs.SelectedPageChanged += ReportTabChanged;
        foreach (var grid in new[] { report, receiptReport, collectionReport })
        {
            grid.CellFormatting += ReportCellFormatting;
            grid.FilterChanged += ReportFilterChanged;
        }
        print.Click += PrintClick;
        excel.Click += ExcelClick;
        pdf.Click += PdfClick;
        exportPrint.Click += PrintClick;
        exportExcel.Click += ExcelClick;
        exportPdf.Click += PdfClick;
        dues.Click += DuesClick;
        reminderSms.Click += ReminderSmsClick;
        reminderWhatsApp.Click += ReminderWhatsAppClick;
        reminderEmail.Click += ReminderEmailClick;
    }

    private async void ScopeChanged(object? sender, EventArgs e)
    {
        if (changingScope || busy || sender is RadRadioButton { IsChecked: false }) return;
        var selected = sender is RadRadioButton scope ? scope
            : !queryCourse.IsChecked ? whole : bySection.IsChecked ? bySection : byCourse;
        SelectScope(selected);
        UpdateButtons();
        await RunAsync(LoadFiltersAsync);
    }

    private void SelectScope(RadRadioButton selected)
    {
        changingScope = true;
        try
        {
            selected.IsChecked = true;
            foreach (var scope in new[] { byCourse, bySection, whole })
                if (!ReferenceEquals(scope, selected)) scope.IsChecked = false;
            queryCourse.IsChecked = !ReferenceEquals(selected, whole);
        }
        finally { changingScope = false; }
    }

    private void ReportTypeChanged(object? sender, EventArgs e)
    {
        if (sender is not RadRadioButton { IsChecked: true } selected) return;
        foreach (var type in new[] { standard, allFees, allTotal, allOne })
            if (!ReferenceEquals(type, selected)) type.IsChecked = false;
    }
}
