using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.ClassAttendanceData;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceReconciliation : RadForm
{
    internal sealed record Difference(Scope Scope, DateTime Period, MonthValue Total, MonthValue Calendar)
    {
        public bool Pick { get; set; }
        public string Name => $"{Scope.Title} · {Period:MMMM yyyy}";
        public string Monthly => Format(Total);
        public string Daily => Format(Calendar);
        public decimal Days => Total.Working - Calendar.Working;
        public string PreviousReview => Total.Review;

        private static string Format(MonthValue value) =>
            $"{value.Working.ToString("0.##", CultureInfo.CurrentCulture)} days / " +
            (value.Hours?.ToString("0.##", CultureInfo.CurrentCulture) is string hours ? $"{hours} h" : "hours not set");
    }

    private readonly Difference[] entries = [];
    internal Difference[] Selection { get; private set; } = [];
    internal Difference? Review { get; private set; }
    internal bool KeepOverride => resolution.SelectedIndex == 1;
    internal string Reason => reason.Text.Trim();

    public ClassAttendanceReconciliation() => InitializeComponent();

    internal ClassAttendanceReconciliation(Difference[] entries) : this()
    {
        this.entries = entries;
        differences.DataSource = entries;
        summary.Text = entries.Length == 0 ? "No calendar/monthly differences for this selection."
            : $"{entries.Length} differences. Manual totals never create date records.";
        apply.Enabled = review.Enabled = entries.Length > 0;
    }

    private void ResolutionChanged(object? sender, EventArgs e) => reason.Enabled = KeepOverride;

    private void ApplyClick(object? sender, EventArgs e)
    {
        differences.EndEdit();
        Selection = entries.Where(item => item.Pick).ToArray();
        if (Selection.Length == 0)
        {
            validation.Text = "Select at least one discrepancy to resolve.";
            return;
        }
        if (KeepOverride && Reason.Length == 0)
        {
            validation.Text = "Enter a review reason when keeping a monthly override.";
            reason.Focus();
            return;
        }
        DialogResult = DialogResult.OK;
    }

    private void ReviewClick(object? sender, EventArgs e)
    {
        if (differences.CurrentRow?.DataBoundItem is not Difference entry) return;
        Review = entry;
        DialogResult = DialogResult.OK;
    }
}
