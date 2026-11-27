using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement
{
    private const int MembersPageSize = 25;
    private int membersOffset;
    private string membersQuery = "";

    private async void LibraryPageChanged(object? sender, EventArgs e)
    {
        if (libraryTabs.SelectedPage == membersPage)
            await RunAsync(LoadMembersAsync);
    }

    private async void SearchMembersClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        membersQuery = membersSearch.Text.Trim();
        membersOffset = 0;
        await LoadMembersAsync();
    });

    private void MembersSearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        SearchMembersClick(sender, e);
    }

    private async void PreviousMembersClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        membersOffset = Math.Max(0, membersOffset - MembersPageSize);
        await LoadMembersAsync();
    });

    private async void NextMembersClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        membersOffset += MembersPageSize;
        await LoadMembersAsync();
    });

    private async Task LoadMembersAsync()
    {
        var page = await Task.Run(() => LibraryCirculationData.ListMembersAsync(membersQuery, MembersPageSize, membersOffset));
        if (IsDisposed) return;
        if (membersOffset >= page.Total && membersOffset > 0)
        {
            membersOffset = Math.Max(0, (page.Total - 1) / MembersPageSize * MembersPageSize);
            await LoadMembersAsync();
            return;
        }
        membersGrid.DataSource = page.Rows;
        previousMembers.Enabled = membersOffset > 0;
        nextMembers.Enabled = membersOffset + page.Rows.Rows.Count < page.Total;
        membersCaption.Text = page.Rows.Rows.Count > 0
            ? $"{membersOffset + 1}–{membersOffset + page.Rows.Rows.Count} of {page.Total}"
            : "No active students match this search.";
    }

    private void OpenStudentRegisterClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(typeof(StudentDetailedView));
    }

    private async void MembersCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Row?.DataBoundItem is not DataRowView member) return;
        string id = LocalQuery.Text(member.Row, "Stud_ID");
        if (e.Column.Name == "History")
        {
            loanSearch.Text = id;
            loanStatus.SelectedValue = "";
            libraryTabs.SelectedPage = loansPage;
            await RunAsync(async () => { offset = 0; await LoadLoansAsync(); });
            return;
        }
        if (e.Column.Name != "Issue") return;

        var pickerRows = member.Row.Table.Clone();
        pickerRows.Columns.Remove("loan_limit");
        pickerRows.ImportRow(member.Row);
        libraryTabs.SelectedPage = issuePage;
        studentFinderQuery = studentSearch.Text = id;
        studentOffset = 0;
        previousStudent.Enabled = nextStudent.Enabled = false;
        studentRange.Text = "1–1";
        studentChoice.DataSource = pickerRows;
        SetBorrowerCaptions();
        studentChoice.SelectedValue = id;
        UpdateSelection(sender, e);
    }
}
