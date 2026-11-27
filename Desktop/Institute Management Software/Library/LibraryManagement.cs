using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement : RadForm
{
    private const int PageSize = 50;
    private LibraryMasterData.Snapshot? catalog;
    private LibraryCirculationPolicy? policy;
    private string issueKey = Guid.NewGuid().ToString("N");
    private string? pendingIssueIdentity;
    private bool busy;
    private int offset;
    private int auditOffset;

    public LibraryManagement() => InitializeComponent();

    private async void LibraryShown(object? sender, EventArgs e) => await RunAsync(LoadWorkspaceAsync);
    private async void RefreshClick(object? sender, EventArgs e) => await RunAsync(LoadWorkspaceAsync);

    private async Task LoadWorkspaceAsync()
    {
        catalog = await Task.Run(() => LibraryMasterData.ReadAsync(includeArchived: true));
        policy = await Task.Run(LibraryCirculationData.PolicyAsync);
        if (IsDisposed) return;
        updatingCopyPickers = true;
        try
        {
            FillChoices(titleChoice, catalog.Titles.Rows.Cast<DataRow>().Select(row =>
            {
                string authors = LocalQuery.Text(row, "authors");
                string title = LocalQuery.Text(row, "title");
                return new RadListDataItem(authors.Length > 0 ? $"{title} · {authors}" : title, Convert.ToInt32(row["id"]));
            }), "Select a book title", titleChoice.SelectedValue);
        }
        finally { updatingCopyPickers = false; }
        RenderCopies();
        RenderCatalog();
        var counts = await Task.Run(LibraryCirculationData.ReadOverviewAsync);
        if (IsDisposed) return;
        metrics.Text = $"Book titles {counts.Titles} · Physical copies {counts.Copies} · Available now {counts.Available} · On loan {counts.OnLoan}";
        attentionSummary.Text = $"{counts.Overdue} overdue · {counts.Damaged} damaged · {counts.Lost} lost. " +
            (counts.Overdue > 0 ? "Open the overdue list to follow up." : "No overdue loans right now.");
        loanDays.Value = policy.LoanDays;
        maximumLoans.Value = policy.MaximumLoans;
        maximumRenewals.Value = policy.MaximumRenewals;
        if (!dueDate.Checked)
        {
            dueDate.Value = DateTime.Today.AddDays(policy.LoanDays);
            dueDate.Checked = true;
        }
        policySummary.Text = $"{policy.LoanDays}-day loan period · Up to {policy.MaximumLoans} current loans · {policy.MaximumRenewals} renewals";
        var borrower = SelectedBorrower();
        if (borrower != null)
            borrower["active_loans"] = await Task.Run(() => LibraryCirculationData.CountBorrowerLoansAsync(LocalQuery.Text(borrower, "Stud_ID")));
        if (IsDisposed) return;
        UpdateSelection(this, EventArgs.Empty);
        await LoadLoansAsync();
        await LoadAnalyticsAsync();
        await LoadAuditAsync();
        if (!IsDisposed && libraryTabs.SelectedPage == membersPage) await LoadMembersAsync();
    }

    private const int IssuePageSize = 20;
    private int studentOffset;
    private int copyOffset;
    private string studentFinderQuery = "";
    private string copyFinderQuery = "";
    private bool copyFinderStarted;
    private bool updatingCopyPickers;
    private int selectedIssueCopy;

    private async void FindStudentClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        studentFinderQuery = studentSearch.Text.Trim();
        await LoadBorrowerPageAsync(0);
    });

    private async void PreviousStudentClick(object? sender, EventArgs e) =>
        await RunAsync(() => LoadBorrowerPageAsync(Math.Max(0, studentOffset - IssuePageSize)));

    private async void NextStudentClick(object? sender, EventArgs e) =>
        await RunAsync(() => LoadBorrowerPageAsync(studentOffset + IssuePageSize));

    private async Task LoadBorrowerPageAsync(int start)
    {
        var rows = await Task.Run(() => LibraryCirculationData.ListStudentsAsync(studentFinderQuery, IssuePageSize + 1, start));
        if (IsDisposed) return;
        if (rows.Rows.Count == 0 && start > 0)
        {
            await LoadBorrowerPageAsync(Math.Max(0, start - IssuePageSize));
            return;
        }
        studentOffset = start;
        bool more = rows.Rows.Count > IssuePageSize;
        if (more) rows.Rows.RemoveAt(IssuePageSize);
        string selectedId = studentChoice.SelectedValue as string ?? "";
        var previous = (studentChoice.DataSource as DataTable)?.Rows.Cast<DataRow>()
            .FirstOrDefault(row => LocalQuery.Text(row, "Stud_ID") == selectedId);
        var display = rows;
        int resultCount = rows.Rows.Count;
        if (previous != null && !display.Rows.Cast<DataRow>().Any(row => LocalQuery.Text(row, "Stud_ID") == selectedId))
            display.ImportRow(previous);
        studentChoice.DataSource = display;
        studentChoice.SelectedIndex = -1;
        if (selectedId.Length > 0) studentChoice.SelectedValue = selectedId;
        SetBorrowerCaptions();
        UpdateSelection(this, EventArgs.Empty);
        previousStudent.Enabled = start > 0;
        nextStudent.Enabled = more;
        studentRange.Text = resultCount == 0 ? "No matches" : $"{start + 1}–{start + resultCount}";
    }

    private void SetBorrowerCaptions()
    {
        var columns = studentChoice.EditorControl.Columns;
        columns["Stud_ID"].HeaderText = "ID";
        columns["Stud_Name"].HeaderText = "Name";
        columns["Father_Name"].HeaderText = "Father's name";
        columns["AdmnNo"].HeaderText = "Admission number";
        columns["Course"].HeaderText = "Class";
        columns["Section"].HeaderText = "Section";
        columns["active_loans"].IsVisible = false;
    }

    private void SearchStudentKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        FindStudentClick(sender, e);
    }

    private void TitleChanged(object? sender, EventArgs e)
    {
        if (updatingCopyPickers) return;
        selectedIssueCopy = 0;
        RenderCopies();
    }

    private void IssueCopyChanged(object? sender, EventArgs e)
    {
        if (updatingCopyPickers || sender is not RadDropDownList picker) return;
        selectedIssueCopy = NumericChoice(picker);
        RenderCopies();
    }

    private void FindCopiesClick(object? sender, EventArgs e)
    {
        copyFinderQuery = copySearch.Text.Trim();
        copyFinderStarted = true;
        copyOffset = 0;
        RenderCopies();
    }

    private void PreviousIssueCopyClick(object? sender, EventArgs e)
    {
        copyOffset = Math.Max(0, copyOffset - IssuePageSize);
        RenderCopies();
    }

    private void NextIssueCopyClick(object? sender, EventArgs e)
    {
        copyOffset += IssuePageSize;
        RenderCopies();
    }

    private void SearchCopyKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        FindCopiesClick(sender, e);
    }

    private void RenderCopies()
    {
        if (catalog == null) return;
        int titleId = NumericChoice(titleChoice);
        var available = catalog.Copies.Rows.Cast<DataRow>()
            .Where(row => LocalQuery.Text(row, "availability") == "Available").ToList();
        var selected = available.FirstOrDefault(row => Convert.ToInt32(row["id"]) == selectedIssueCopy);
        if (selected == null) selectedIssueCopy = 0;
        var titleCopies = titleId == 0 ? new List<DataRow>() : available
            .Where(row => Convert.ToInt32(row["title_id"]) == titleId).ToList();
        var matches = available.Where(row => copyFinderStarted &&
            new[] { "accession", "title", "authors", "rack_code" }.Any(key =>
                LocalQuery.Text(row, key).IndexOf(copyFinderQuery, StringComparison.CurrentCultureIgnoreCase) >= 0)).ToList();
        copyOffset = Math.Min(copyOffset, Math.Max(0, (matches.Count - 1) / IssuePageSize * IssuePageSize));
        var page = matches.Skip(copyOffset).Take(IssuePageSize).ToList();
        int count = page.Count;
        if (copyFinderStarted && selected != null && !page.Contains(selected)) page.Add(selected);
        updatingCopyPickers = true;
        try
        {
            FillChoices(titleCopyChoice, titleCopies.Select(row => BuildIssueCopyChoice(row, false)),
                titleId == 0 ? "Choose a book or search below" : titleCopies.Count == 0 ? "No available copies" : "Select an accession",
                selectedIssueCopy);
            titleCopyChoice.Enabled = titleCopies.Count > 0;
            FillChoices(copyChoice, page.Select(row => BuildIssueCopyChoice(row, true)), "Select an available copy", selectedIssueCopy);
            copyChoice.Enabled = page.Count > 0;
        }
        finally { updatingCopyPickers = false; }
        previousIssueCopy.Enabled = copyOffset > 0;
        nextIssueCopy.Enabled = copyOffset + count < matches.Count;
        copyRange.Text = count > 0 ? $"{copyOffset + 1}–{copyOffset + count} of {matches.Count}" :
            copyFinderStarted ? "No matches" : "";
        UpdateSelection(this, EventArgs.Empty);
    }

    private static RadListDataItem BuildIssueCopyChoice(DataRow row, bool showTitle)
    {
        string accession = LocalQuery.Text(row, "accession");
        string rack = LocalQuery.Text(row, "rack_code");
        string title = showTitle ? LocalQuery.Text(row, "title") + " · " : "";
        return new RadListDataItem($"{title}{accession} · {(rack.Length > 0 ? rack : "Rack not assigned")}",
            Convert.ToInt32(row["id"]));
    }

    private static int NumericChoice(RadDropDownList choices) => choices.SelectedValue is int id ? id : 0;

    private static void FillChoices(RadDropDownList choices, IEnumerable<RadListDataItem> values, string placeholder, object? selected)
    {
        choices.Items.Clear();
        choices.Items.Add(new RadListDataItem(placeholder, 0));
        foreach (var item in values) choices.Items.Add(item);
        choices.SelectedItem = choices.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? choices.Items[0];
    }

    private DataRow? SelectedBorrower()
    {
        string id = studentChoice.SelectedValue as string ?? "";
        return (studentChoice.DataSource as DataTable)?.Rows.Cast<DataRow>()
            .FirstOrDefault(row => LocalQuery.Text(row, "Stud_ID") == id);
    }

    private void UpdateSelection(object? sender, EventArgs e)
    {
        var borrower = SelectedBorrower();
        int copyId = selectedIssueCopy;
        var copy = copyId > 0 ? catalog?.Copies.Rows.Cast<DataRow>()
            .FirstOrDefault(row => Convert.ToInt32(row["id"]) == copyId && LocalQuery.Text(row, "availability") == "Available") : null;
        issue.Enabled = !busy && borrower != null && copy != null && catalog?.Racks.Rows.Count > 0;

        if (borrower == null) borrowerPreview.Text = "Select a student.";
        else
        {
            string course = $"{LocalQuery.Text(borrower, "Course")} {LocalQuery.Text(borrower, "Section")}".Trim();
            string limit = policy?.MaximumLoans.ToString(CultureInfo.CurrentCulture) ?? "—";
            borrowerPreview.Text = $"{LocalQuery.Text(borrower, "Stud_Name")}  ·  {(course.Length > 0 ? course : "Class not specified")}  ·  Active student  ·  Member ID {LocalQuery.Text(borrower, "Stud_ID")}  ·  Books on loan {LocalQuery.Text(borrower, "active_loans")} / {limit}";
        }

        if (copy == null) selection.Text = "Select an available copy.";
        else
        {
            string rack = LocalQuery.Text(copy, "rack_code");
            selection.Text = $"{LocalQuery.Text(copy, "title")}  ·  Accession {LocalQuery.Text(copy, "accession")}  ·  Rack {(rack.Length > 0 ? rack : "Not specified")}  ·  Available copy selected";
        }
    }

    private async void IssueClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        string student = studentChoice.SelectedValue as string ?? "";
        int copy = selectedIssueCopy;
        string identity = $"{student}|{copy}";
        if (!string.Equals(identity, pendingIssueIdentity, StringComparison.Ordinal))
        {
            issueKey = Guid.NewGuid().ToString("N");
            pendingIssueIdentity = identity;
        }
        DateTime? due = dueDate.Checked ? dueDate.Value.Date : null;
        string note = lendingNotes.Text;
        var loan = await Task.Run(() => LibraryCirculationData.IssueAsync(copy, student, due, note, issueKey));
        if (IsDisposed) return;
        pendingIssueIdentity = null;
        lendingNotes.Clear();
        studentChoice.SelectedIndex = -1;
        await LoadWorkspaceAsync();
        await ShowReceiptAsync(loan.Id);
        status.Text = "Book issued successfully.";
    });

    private async void SearchLoansClick(object? sender, EventArgs e) => await RunAsync(async () => { offset = 0; await LoadLoansAsync(); });
    private async void PreviousLoansClick(object? sender, EventArgs e) => await RunAsync(async () => { offset = Math.Max(0, offset - PageSize); await LoadLoansAsync(); });
    private async void NextLoansClick(object? sender, EventArgs e) => await RunAsync(async () => { offset += PageSize; await LoadLoansAsync(); });

    private async Task LoadLoansAsync()
    {
        string query = loanSearch.Text.Trim();
        string filter = loanStatus.SelectedValue as string ?? "";
        var rows = await Task.Run(() => LibraryCirculationData.ListLoansAsync(query, filter, null, null, PageSize + 1, offset));
        if (IsDisposed) return;
        if (rows.Rows.Count == 0 && offset > 0) { offset = Math.Max(0, offset - PageSize); await LoadLoansAsync(); return; }
        bool more = rows.Rows.Count > PageSize;
        if (more) rows.Rows.RemoveAt(PageSize);
        loanGrid.DataSource = rows;
        previousLoans.Enabled = offset > 0;
        nextLoans.Enabled = more;
        loanCount.Text = rows.Rows.Count == 0 ? "No loans match this search." : $"Loans {offset + 1}–{offset + rows.Rows.Count}";
    }

    private async void LoanCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView view) return;
        int id = Convert.ToInt32(view.Row["id"]);
        if (e.Column.Name == "Receipt")
        {
            await RunAsync(() => ShowReceiptAsync(id));
            return;
        }
        if (!view.Row.IsNull("returned_on"))
        {
            status.Text = "This loan was already returned.";
            return;
        }
        string book = LocalQuery.Text(view.Row, "title");
        string student = LocalQuery.Text(view.Row, "Stud_Name");
        if (e.Column.Name == "Return")
        {
            using var dialog = new LibraryReturnDialog($"{book} · {student}");
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            await RunAsync(async () =>
            {
                string condition = dialog.Condition;
                bool returned = await Task.Run(() => LibraryCirculationData.ReturnAsync(id, condition));
                if (IsDisposed) return;
                await LoadWorkspaceAsync();
                status.Text = returned ? "Book returned." : "This loan was already returned.";
            });
        }
        else if (e.Column.Name == "Renew")
        {
            if (Convert.ToInt32(view.Row["renewals"]) >= Convert.ToInt32(view.Row["renewal_limit"]))
            {
                status.Text = "Renewal limit reached.";
                return;
            }
            if (MessageBox.Show(this, $"Renew {book} for {student}? This extends the due date by the saved loan period and uses one renewal.",
                "Renew loan", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
            string request = Guid.NewGuid().ToString("N");
            await RunAsync(async () =>
            {
                await Task.Run(() => LibraryCirculationData.RenewAsync(id, request));
                if (IsDisposed) return;
                await LoadWorkspaceAsync();
                status.Text = "Loan renewed.";
            });
        }
    }

    private async Task ShowReceiptAsync(int id)
    {
        var receipt = await Task.Run(() => LibraryCirculationData.ReadReceiptAsync(id));
        if (IsDisposed) return;
        using var dialog = new LibraryReceiptDialog(ReceiptText(receipt.Loan, receipt.School));
        dialog.ShowDialog(this);
    }

    internal static string ReceiptText(DataRow row, string school)
    {
        string Read(string key) => LocalQuery.Text(row, key);
        string Day(string key) => row.IsNull(key) ? "—" : Convert.ToDateTime(row[key]).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        string returned = row.IsNull("returned_on") ? "—" : Convert.ToDateTime(row["returned_on"]).ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
        var fields = new[]
        {
            ("Student", Read("Stud_Name").Length > 0 ? Read("Stud_Name") : Read("stud_id")), ("Student ID", Read("stud_id")),
            ("Class", $"{Read("Course")} {Read("Section")}".Trim()), ("Book", Read("title")), ("Accession", Read("accession")),
            ("Issued", Day("issued_on")), ("Due", Day("due_on")), ("Status", Read("status")), ("Returned", returned),
            ("Condition", row.IsNull("return_condition") ? "—" : Read("return_condition")), ("Issued by", Read("issued_by"))
        };
        string heading = school.Length > 0 ? $"{school} · LIBRARY" : "LIBRARY";
        return $"{heading}\nLending receipt #{Read("id")}\n\n" + string.Join(Environment.NewLine, fields.Select(item => $"{item.Item1}: {item.Item2}"));
    }

    private async void SavePolicyClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var next = new LibraryCirculationPolicy((int)loanDays.Value, (int)maximumLoans.Value, (int)maximumRenewals.Value);
        await Task.Run(() => LibraryCirculationData.UpdatePolicyAsync(next));
        if (IsDisposed) return;
        dueDate.Checked = false;
        await LoadWorkspaceAsync();
        status.Text = "Policy updated for future loans.";
    });

    private void OpenSettingsRacksClick(object? sender, EventArgs e) => libraryTabs.SelectedPage = racksPage;

    private void OpenMasterSettingsClick(object? sender, EventArgs e)
    {
        if (MdiParent is not MainWindow window) return;
        window.OpenPage(typeof(Administration));
        if (window.ActiveMdiChild is Administration administration &&
            administration.Controls["pages"] is RadPageView administrationTabs)
        {
            var libraryMaster = administrationTabs.Pages.FirstOrDefault(page => page.Name == "libraryPane");
            if (libraryMaster != null) administrationTabs.SelectedPage = libraryMaster;
        }
    }

    private void OpenIssueClick(object? sender, EventArgs e) => libraryTabs.SelectedPage = issuePage;
    private void OpenLoansClick(object? sender, EventArgs e) => libraryTabs.SelectedPage = loansPage;
    private async void OpenOverdueClick(object? sender, EventArgs e)
    {
        libraryTabs.SelectedPage = loansPage;
        loanStatus.SelectedValue = "overdue";
        await RunAsync(async () => { offset = 0; await LoadLoansAsync(); });
    }

    private async void AddTitleClick(object? sender, EventArgs e) => await EditMasterAsync(LibraryMaster.Title);
    private async void AddRackClick(object? sender, EventArgs e) => await EditMasterAsync(LibraryMaster.Rack);
    private async void AddCopyClick(object? sender, EventArgs e) => await EditMasterAsync(LibraryMaster.Copy);

    private Task EditMasterAsync(LibraryMaster kind, DataRow? row = null, int selectedTitleId = 0) => RunAsync(async () =>
    {
        if (catalog == null) return;
        using var editor = new LibraryMasterEditor(kind, catalog, row, selectedTitleId);
        if (editor.ShowDialog(this) != DialogResult.OK) { await LoadWorkspaceAsync(); return; }
        await LoadWorkspaceAsync();
        status.Text = "Saved successfully.";
    });

    private void RenderCatalog()
    {
        if (catalog == null) return;
        RenderCatalogPage();
        RenderRackPage();
    }

    private static IEnumerable<DataRow> FilterCatalog(DataTable source, string term, string? availability, string category)
    {
        string[] searchable = ["title", "authors", "isbn", "publisher", "category", "edition", "volume", "language",
            "publication_year", "accession", "rack_code"];
        foreach (DataRow row in source.Rows)
        {
            if (category.Length > 0 && CultureInfo.CurrentCulture.CompareInfo.Compare(
                LocalQuery.Text(row, "category"), category, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) != 0)
                continue;
            if (availability != null)
            {
                string actualStatus = LocalQuery.Text(row, "availability");
                if (availability.Length == 0 ? actualStatus == "Archived" : actualStatus != availability)
                    continue;
            }
            if (term.Length > 0 && !searchable.Any(key => source.Columns.Contains(key) && Matches(row, key, term))
                && (!source.Columns.Contains("isbn") || StripIsbn(LocalQuery.Text(row, "isbn"))
                    .IndexOf(StripIsbn(term), StringComparison.CurrentCultureIgnoreCase) < 0))
                continue;
            yield return row;
        }
    }

    private static bool Matches(DataRow row, string key, string term) =>
        LocalQuery.Text(row, key).IndexOf(term, StringComparison.CurrentCultureIgnoreCase) >= 0;

    private static string StripIsbn(string value) => value.Replace("-", "").Replace(" ", "");

    private async void CatalogCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView view) return;
        var kind = e.Row.ViewTemplate == booksGrid.MasterTemplate ? LibraryMaster.Title :
            e.Row.ViewTemplate == racksGrid.MasterTemplate ? LibraryMaster.Rack : LibraryMaster.Copy;
        if (e.Column.Name == "AddCopy")
        {
            await EditMasterAsync(LibraryMaster.Copy, selectedTitleId: Convert.ToInt32(view.Row["id"]));
            return;
        }
        if (e.Column.Name == "Issue")
        {
            if (LocalQuery.Text(view.Row, "availability") != "Available") return;
            titleChoice.SelectedValue = Convert.ToInt32(view.Row["title_id"]);
            selectedIssueCopy = Convert.ToInt32(view.Row["id"]);
            RenderCopies();
            libraryTabs.SelectedPage = issuePage;
            studentSearch.Focus();
            return;
        }
        if (kind == LibraryMaster.Copy && !view.Row.IsNull("loan_id"))
        {
            status.Text = "Return this copy before editing or archiving it.";
            return;
        }
        if (e.Column.Name == "Edit") { await EditMasterAsync(kind, view.Row); return; }
        bool archive = kind == LibraryMaster.Copy;
        if (MessageBox.Show(this, archive ? "Archive this copy and retain its lending history?" : $"Delete this {kind.ToString().ToLowerInvariant()}?",
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await RunAsync(async () =>
        {
            int id = Convert.ToInt32(view.Row["id"]);
            await Task.Run(() => LibraryMasterData.RemoveAsync(kind, id));
            if (IsDisposed) return;
            await LoadWorkspaceAsync();
            status.Text = archive ? "Copy archived." : "Deleted successfully.";
        });
    }

    private void FormatCopyCommand(object? sender, CellFormattingEventArgs e)
    {
        if (e.CellElement is not GridCommandCellElement cell || cell.RowInfo.DataBoundItem is not DataRowView copy)
            return;
        cell.CommandButton.Enabled = cell.ColumnInfo.Name == "Issue"
            ? LocalQuery.Text(copy.Row, "availability") == "Available"
            : copy.Row.IsNull("loan_id");
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        libraryTabs.Enabled = refresh.Enabled = false;
        status.Text = "Loading library…";
        bool failed = false;
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || FeeUi.IsExpectedError(error))
        {
            failed = true;
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                if (!failed && status.Text == "Loading library…") status.Text = "";
                libraryTabs.Enabled = refresh.Enabled = true;
                UpdateSelection(this, EventArgs.Empty);
            }
        }
    }
}
