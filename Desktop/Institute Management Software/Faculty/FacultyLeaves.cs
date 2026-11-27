using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class FacultyLeaves : RadForm
{
    private int page = 1, total;
    private bool busy;

    public FacultyLeaves()
    {
        InitializeComponent();
        Load += LoadChoices;
        tabs.SelectedPageChanged += ScopeChanged;
        search.KeyDown += SearchKeyDown;
        apply.Click += ApplyClick;
        reset.Click += ResetClick;
        previous.Click += PageClick;
        next.Click += PageClick;
        grid.CurrentRowChanged += RowChanged;
        reviewButton.Click += ReviewClick;
        refresh.Click += RefreshClick;
    }

    private async void LoadChoices(object? sender, EventArgs e) => await Run(async () =>
    {
        holidayDate.NullableValue = DateTime.Today;
        var choices = await FacultyLeavesData.OptionsAsync();
        if (IsDisposed) return;
        SetOptions(department, choices.Departments, "All Departments");
        SetOptions(designation, choices.Designations, "All Designations");
        SetOptions(leaveType, choices.Types, "All Leave Types");
        SetOptions(year, choices.Years, "All Academic Years", choices.Current);
        await Reload();
    });

    private async void ApplyClick(object? sender, EventArgs e)
    {
        page = 1;
        await Run(Reload);
    }

    private void SearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        apply.PerformClick();
    }

    private async void ResetClick(object? sender, EventArgs e) => await Run(async () =>
    {
        search.Clear();
        statusFilter.SelectedIndex = department.SelectedIndex = designation.SelectedIndex = leaveType.SelectedIndex = 0;
        sort.SelectedIndex = pageSize.SelectedIndex = 0;
        from.NullableValue = to.NullableValue = null;
        page = 1;
        await Reload();
    });

    private async void ScopeChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        review.DataSource = overlaps.DataSource = null;
        page = 1;
        await Run(Reload);
    }

    private async void PageClick(object? sender, EventArgs e)
    {
        int nextPage = page + (sender == next ? 1 : -1);
        if (nextPage < 1 || (nextPage - 1) * Size() >= total) return;
        await Run(async () => { page = nextPage; await Reload(); });
    }

    private async void ReviewClick(object? sender, EventArgs e) => await Run(async () =>
    {
        if (grid.CurrentRow?.DataBoundItem is not DataRowView selected) return;
        var row = selected.Row;
        int id = (int)LocalQuery.Amount(row, "id");
        string Text(string column) => LocalQuery.Text(row, column);
        string Date(string column) => row[column] is DateTime value ? FacultyLeavesData.Iso(value) : Text(column);
        var details = await FacultyLeavesData.ReviewAsync(id, Text("Department"), Date("FromDate"), Date("ToDate"));
        if (IsDisposed) return;
        review.DataSource = details.History;
        overlaps.DataSource = details.DepartmentOverlaps;
        footer.Text = $"Application {id} · revision {Text("Revision")} · {details.History.Rows.Count} audit event(s) · {details.DepartmentOverlaps.Rows.Count} department overlap(s)";
    });

    private void RowChanged(object? sender, EventArgs e)
    {
        review.DataSource = overlaps.DataSource = null;
        UpdateActions();
    }

    private async Task Run(Func<Task> operation)
    {
        if (busy) return;
        busy = true;
        filters.Enabled = tabs.Enabled = false;
        UpdateActions();
        try { await operation(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) footer.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                tabs.Enabled = true;
                UpdateActions();
            }
        }
    }

    private async Task Reload()
    {
        bool holidayView = tabs.SelectedPage == holidayPage;
        filters.Visible = !holidayView;
        holidayEditor.Visible = holidayView;
        applicationPane.Visible = !holidayView;
        holidays.Visible = holidayView;
        if (holidayView)
        {
            var rows = await FacultyLeavesData.HolidaysAsync();
            if (IsDisposed) return;
            holidays.DataSource = rows;
            footer.Text = rows.Rows.Count == 0 ? "No faculty holidays found." : $"{rows.Rows.Count:N0} faculty holiday(s).";
            return;
        }
        if (from.NullableValue > to.NullableValue)
        {
            grid.DataSource = null;
            total = 0;
            footer.Text = "Date range is reversed.";
            return;
        }
        var result = await FacultyLeavesData.ApplicationsAsync(new FacultyLeavesData.Filters(
            search.Text.Trim(), Selected(statusFilter), Selected(department), Selected(designation), Selected(leaveType), Selected(year),
            from.NullableValue, to.NullableValue, Selected(sort), page, Size(), tabs.SelectedPage == approvalsPage));
        if (IsDisposed) return;
        total = result.Total;
        if (page > 1 && (page - 1) * Size() >= total)
        {
            page = Math.Max(1, (total + Size() - 1) / Size());
            await Reload();
            return;
        }
        grid.DataSource = result.Rows;
        string pageRange = $"{(total == 0 ? 0 : (page - 1) * Size() + 1)}–{Math.Min(page * Size(), total)} of {total:N0} applications";
        footer.Text = $"{pageRange}     Pending {result.Pending:N0}     Approved {result.Approved:N0}     Rejected {result.Rejected:N0}";
    }

    private int Size() => int.TryParse(Selected(pageSize), out int size) ? size : 10;

    private void UpdateActions()
    {
        bool applicationView = tabs.SelectedPage != holidayPage;
        filters.Enabled = applicationView && !busy;
        previous.Enabled = applicationView && !busy && page > 1;
        next.Enabled = applicationView && !busy && page * Size() < total;
        reviewButton.Enabled = applicationView && !busy && grid.CurrentRow?.DataBoundItem is DataRowView;
        refresh.Enabled = !busy;
        holidayEditor.Enabled = !applicationView && !busy;
    }

    private async void SaveHolidayClick(object? sender, EventArgs e)
    {
        if (holidayDate.NullableValue is not DateTime date || string.IsNullOrWhiteSpace(holidayTitle.Text))
        {
            footer.Text = "Enter holiday date and title.";
            return;
        }
        await Run(async () =>
        {
            await FacultyLeavesData.SaveHolidayAsync(new FacultyLeavesData.Holiday(date, holidayTitle.Text,
                holidayType.Text, holidayApplies.Text, holidayRemarks.Text));
            if (IsDisposed) return;
            holidayTitle.Clear();
            holidayRemarks.Clear();
            footer.Text = "Holiday saved. Refreshing the calendar…";
            await Reload();
            if (!IsDisposed) footer.Text = "Holiday saved. " + footer.Text;
        });
    }

    private async void RefreshClick(object? sender, EventArgs e) => await Run(Reload);
}
