using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class ScreenFinder : RadForm
{
    private readonly RadTextBox search = new() { Dock = DockStyle.Top, NullText = "Screen name, admission number or receipt number" };
    private readonly RadListControl results = new() { Dock = DockStyle.Fill };
    private readonly RadButton open = new() { Text = "Open", Dock = DockStyle.Bottom };
    private readonly System.Windows.Forms.Timer delay = new() { Interval = 250 };
    private readonly (string Label, Type FormType)[] pages;
    private readonly string year;
    private int revision;

    public DashboardLink? SelectedLink { get; private set; }

    public ScreenFinder(IEnumerable<(string Label, Type FormType)> destinations, string year)
    {
        this.year = year;
        pages = destinations.OrderBy(page => page.Label).ToArray();
        Text = "Search local ERP";
        ClientSize = new Size(580, 430);
        StartPosition = FormStartPosition.CenterParent;
        Controls.Add(results);
        Controls.Add(search);
        Controls.Add(open);
        AcceptButton = open;
        search.TextChanged += (_, _) =>
        {
            revision++;
            delay.Stop();
            ShowScreenMatches();
            if (search.Text.Trim().Length > 0) delay.Start();
        };
        delay.Tick += async (_, _) =>
        {
            delay.Stop();
            await ShowRecordMatchesAsync();
        };
        Disposed += (_, _) => delay.Dispose();
        open.Click += (_, _) => OpenSelected();
        results.DoubleClick += (_, _) => OpenSelected();
        results.SelectedIndexChanged += (_, _) => open.Enabled = results.SelectedItem?.Tag is DashboardLink;
        Shown += (_, _) => search.Focus();
        ShowScreenMatches();
    }

    private void AddHeader(string text) => results.Items.Add(new RadListDataItem(text) { Enabled = false });

    private void AddLink(DashboardLink link, string title) =>
        results.Items.Add(new RadListDataItem(title) { Tag = link });

    private void ShowScreenMatches()
    {
        results.Items.Clear();
        var matches = pages.Where(page => page.Label.IndexOf(search.Text.Trim(), StringComparison.CurrentCultureIgnoreCase) >= 0);
        foreach (var page in matches.Take(25))
        {
            if (results.Items.Count == 0) AddHeader("Screens");
            AddLink(new DashboardLink { Kind = "screen", Value = page.FormType.Name, Caption = page.Label }, page.Label);
        }
        ChooseResult();
    }

    private void ChooseResult()
    {
        if (results.SelectedItem?.Tag is DashboardLink) return;
        results.SelectedItem = results.Items.Cast<RadListDataItem>().FirstOrDefault(item => item.Tag is DashboardLink);
        open.Enabled = results.SelectedItem != null;
    }

    private async Task ShowRecordMatchesAsync()
    {
        int request = revision;
        string query = search.Text.Trim();
        string prefix = query.Replace("!", "!!").Replace("%", "!%").Replace("_", "!_") + "%";
        try
        {
            var (students, receipts) = await LocalQuery.RunAsync(async connection =>
            {
                var studentMatches = await LocalQuery.ReadAsync(connection, """
                    SELECT Stud_ID, AdmnNo, Stud_Name, Course FROM studfulldetails
                    WHERE AdmnNo LIKE @prefix ESCAPE '!' ORDER BY AdmnNo, Stud_Name LIMIT 12
                    """, ("prefix", prefix)).ConfigureAwait(false);
                var receiptMatches = new DataTable();
                if (query.All(char.IsDigit))
                {
                    receiptMatches = await LocalQuery.ReadAsync(connection, """
                        SELECT CAST(Fee_Reciept_No AS CHAR) AS Receipt, AcademicYear, MAX(ST_Name) AS Student
                        FROM fees_feestransactions
                        WHERE CAST(Fee_Reciept_No AS CHAR) LIKE @prefix ESCAPE '!'
                        GROUP BY Fee_Reciept_No,AcademicYear
                        ORDER BY (COALESCE(AcademicYear,'')=@year) DESC, Fee_Reciept_No DESC LIMIT 12
                        """, ("prefix", prefix), ("year", year)).ConfigureAwait(false);
                }
                return (studentMatches, receiptMatches);
            });
            if (IsDisposed || request != revision) return;
            if (students.Rows.Count > 0)
            {
                AddHeader("Students");
                foreach (DataRow row in students.Rows)
                {
                    string admission = LocalQuery.Text(row, "AdmnNo");
                    AddLink(new DashboardLink { Kind = "student", Value = LocalQuery.Text(row, "Stud_ID"), Caption = $"Student {admission}" },
                        $"{admission} · {LocalQuery.Text(row, "Stud_Name")} · {LocalQuery.Text(row, "Course")}");
                }
            }
            if (receipts.Rows.Count > 0)
            {
                AddHeader("Fee receipts");
                foreach (DataRow row in receipts.Rows)
                {
                    string number = LocalQuery.Text(row, "Receipt");
                    string academic = LocalQuery.Text(row, "AcademicYear");
                    var link = new DashboardLink { Kind = "receipt", Value = number, Year = academic, Caption = $"Receipt {number}" };
                    AddLink(link, $"#{number} · {academic} · {LocalQuery.Text(row, "Student")}");
                }
            }
            if (results.Items.Count == 0) AddHeader("No matching screens or local records.");
            ChooseResult();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && request == revision) AddHeader("Local records unavailable. Screen search is still available.");
        }
    }

    private void OpenSelected()
    {
        if (results.SelectedItem?.Tag is DashboardLink link)
        {
            SelectedLink = link;
            DialogResult = DialogResult.OK;
        }
    }
}
