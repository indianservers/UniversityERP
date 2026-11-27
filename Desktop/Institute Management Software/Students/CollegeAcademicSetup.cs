using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeAcademicSetupData;

namespace Institute_Management_Software;

public sealed partial class CollegeAcademicSetup : RadForm
{
    private sealed record RegistryRow(string Code, string Title, string Regulation, string Batch, string Term, string Credits);

    private Workspace? data;
    private bool busy;
    private bool binding;

    public CollegeAcademicSetup() => InitializeComponent();

    private async void WorkspaceShown(object? sender, EventArgs args) => await RunAsync(LoadWorkspaceAsync);
    private async void RefreshClick(object? sender, EventArgs args) => await RunAsync(LoadWorkspaceAsync);

    private async Task LoadWorkspaceAsync()
    {
        var snapshot = await LoadAsync();
        if (IsDisposed) return;
        data = snapshot;
        long filter = SelectedId(curriculumFilter), editor = SelectedId(subjectCurriculum);
        int term = SelectedTerm;
        binding = true;
        BindCurricula(curriculumFilter, "All curricula", filter);
        BindCurricula(subjectCurriculum, "Select curriculum", editor);
        BindTerms(term);
        yearStatus.Text = snapshot.CurrentYear.Length == 0 ? "Academic Year: —" : $"Academic Year: {snapshot.CurrentYear}";
        binding = false;
        configuration.Enabled = true;
        RenderRegistry();
    }

    private void BindCurricula(RadDropDownList list, string placeholder, long keep)
    {
        list.Items.Clear();
        list.Items.Add(new RadListDataItem(placeholder, 0L));
        foreach (var curriculum in data?.Curricula ?? [])
            list.Items.Add(new RadListDataItem(curriculum.Label, curriculum.Id));
        list.SelectedItem = list.Items.FirstOrDefault(item => Equals(item.Value, keep)) ?? list.Items[0];
    }

    private static long SelectedId(RadDropDownList list) => list.SelectedItem?.Value is long id ? id : 0;
    private int SelectedTerm => termFilter.SelectedItem?.Value is int value ? value : 0;
    private static string Choice(RadDropDownList list) => Convert.ToString(list.SelectedItem?.Value) ?? "";

    private void CurriculumFilterChanged(object? sender, EventArgs args)
    {
        if (binding || data == null) return;
        binding = true;
        BindTerms(0);
        long curriculum = SelectedId(curriculumFilter);
        if (curriculum != 0) subjectCurriculum.SelectedItem = subjectCurriculum.Items.FirstOrDefault(item => Equals(item.Value, curriculum));
        binding = false;
        RenderRegistry();
    }

    private void BindTerms(int keep)
    {
        long id = SelectedId(curriculumFilter);
        var curriculum = data?.Curricula.FirstOrDefault(item => item.Id == id);
        var terms = (data?.Subjects ?? []).Where(item => id == 0 || item.CurriculumId == id)
            .Select(item => item.Term).Distinct().OrderBy(term => term);
        termFilter.Items.Clear();
        termFilter.Items.Add(new RadListDataItem("All terms",0));
        foreach (int term in terms)
            termFilter.Items.Add(new RadListDataItem($"{(curriculum?.Calendar == "annual" ? "Year" : "Semester")} {term}",term));
        termFilter.SelectedItem = termFilter.Items.FirstOrDefault(item => Equals(item.Value,keep)) ?? termFilter.Items[0];
    }

    private void TermFilterChanged(object? sender, EventArgs args)
    {
        if (binding) return;
        if (SelectedTerm > 0) subjectTerm.Text = SelectedTerm.ToString(CultureInfo.CurrentCulture);
        RenderRegistry();
    }

    private void SearchChanged(object? sender, EventArgs args) => RenderRegistry();

    private void RenderRegistry()
    {
        if (data == null) return;
        long filter = SelectedId(curriculumFilter);
        int term = SelectedTerm;
        string query = search.Text.Trim();
        var lookup = data.Curricula.ToDictionary(item => item.Id);
        lookup.TryGetValue(filter, out var curriculum);
        var scope = data.Subjects.Where(item => (filter == 0 || item.CurriculumId == filter) && (term == 0 || item.Term == term)).ToArray();
        string Term(Subject subject) => lookup[subject.CurriculumId].Calendar == "annual" ? $"Year {subject.Term}" : $"Sem {subject.Term}";
        bool Match(Subject subject)
        {
            var owner = lookup[subject.CurriculumId];
            return new[] { subject.Code, subject.Title, owner.Programme, owner.Regulation, owner.Batch, Term(subject), subject.Category, subject.ElectiveGroup }
                .Any(value => value.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0);
        }
        subjectsGrid.DataSource = scope.Where(Match).Select(item => new RegistryRow(item.Code,
            item.Category != "elective" ? item.Title : item.Title + (item.ElectiveGroup.Length == 0 ? " · Elective" : $" · Elective ({item.ElectiveGroup})"),
            lookup[item.CurriculumId].Regulation, lookup[item.CurriculumId].Batch, Term(item),
            item.Credits == 0 ? "Non-credit" : item.Credits.ToString("0.##"))).ToArray();
        summary.Text = $"Regulation: {curriculum?.Regulation ?? "All"} · Batch: {curriculum?.Batch ?? "All"} · Subjects: {scope.Length} · Total credits: {scope.Sum(item => item.Credits):0.##}";
        empty.Text = scope.Length == 0 ? "No curriculum subjects for this selection."
            : subjectsGrid.Rows.Count == 0 ? "No subjects match the search." : "";
    }

    private void SubjectCategoryChanged(object? sender, EventArgs args)
    {
        bool elective = Choice(category) == "elective";
        electiveCaption.Visible = electiveGroup.Visible = elective;
        if (!elective) electiveGroup.Clear();
    }

    private void CreditTypeChanged(object? sender, EventArgs args)
    {
        credits.Enabled = Choice(creditType) != "none";
        if (!credits.Enabled) credits.Text = "0";
        else if (credits.Text == "0") credits.Clear();
    }

    private async void AddSubjectClick(object? sender, EventArgs args) => await RunAsync(async () =>
    {
        long id = SelectedId(subjectCurriculum);
        if (id == 0) throw new InvalidOperationException("Select a curriculum.");
        if (!int.TryParse(subjectTerm.Text, out int term) || term is < 1 or > 20)
            throw new InvalidOperationException("Enter a term number from 1 to 20.");
        decimal value = 0;
        if (Choice(creditType) != "none" &&
            (!(decimal.TryParse(credits.Text, NumberStyles.Number, CultureInfo.CurrentCulture, out value) ||
               decimal.TryParse(credits.Text, NumberStyles.Number, CultureInfo.InvariantCulture, out value)) || value <= 0))
            throw new InvalidOperationException("Enter positive credits or select Non-credit.");
        await AddSubjectAsync(new Subject(0, id, term, subjectCode.Text.Trim(), subjectTitle.Text.Trim(), Choice(category), value,
            Choice(component), electiveGroup.Text.Trim(), prerequisite.Text.Trim()));
        if (IsDisposed) return;
        subjectCode.Clear();
        subjectTitle.Clear();
        prerequisite.Clear();
        electiveGroup.Clear();
        if (credits.Enabled) credits.Clear();
        await LoadWorkspaceAsync();
        feedback.Text = "Subject saved.";
    });

    private async void AddCurriculumClick(object? sender, EventArgs args)
    {
        using var dialog = new CollegeAcademicSetupCurriculumDialog();
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        await RunAsync(async () =>
        {
            long id = await AddCurriculumAsync(dialog.Department, dialog.Programme, dialog.Batch, dialog.Regulation, dialog.Calendar);
            if (IsDisposed) return;
            await LoadWorkspaceAsync();
            curriculumFilter.SelectedItem = curriculumFilter.Items.Single(item => Equals(item.Value,id));
            feedback.Text = "Curriculum saved.";
        });
    }

    private async void AddLabClick(object? sender, EventArgs args)
    {
        if (data == null) return;
        using var dialog = new CollegeAcademicSetupLabDialog(data);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        await RunAsync(async () =>
        {
            await AddLabBatchAsync(dialog.SubjectId, dialog.Year, dialog.BatchName);
            if (!IsDisposed) feedback.Text = "Lab batch saved.";
        });
    }

    private void BackClick(object? sender, EventArgs args)
    {
        if (MdiParent is MainWindow window) window.OpenPage(typeof(DashboardForm));
        else Close();
    }

    private async Task RunAsync(Func<Task> work)
    {
        if (busy || IsDisposed) return;
        busy = true;
        workspace.Enabled = false;
        feedback.Text = "";
        try { await work(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) workspace.Enabled = true;
        }
    }
}

internal sealed partial class CollegeAcademicSetupCurriculumDialog : RadForm
{
    internal CollegeAcademicSetupCurriculumDialog() => InitializeComponent();

    internal string Department => department.Text.Trim();
    internal string Programme => programme.Text.Trim();
    internal string Batch => batch.Text.Trim();
    internal string Regulation => regulation.Text.Trim();
    internal string Calendar => Convert.ToString(calendar.SelectedItem?.Value) ?? "";

    private void AddClick(object? sender, EventArgs args)
    {
        if (new[] { Department, Programme, Batch, Regulation, Calendar }.Any(string.IsNullOrWhiteSpace))
        {
            feedback.Text = "Complete all curriculum fields.";
            return;
        }
        DialogResult = DialogResult.OK;
    }
}

internal sealed partial class CollegeAcademicSetupLabDialog : RadForm
{
    internal CollegeAcademicSetupLabDialog(Workspace workspace)
    {
        InitializeComponent();
        var courses = workspace.Curricula.ToDictionary(item => item.Id);
        foreach (var item in workspace.Subjects.Where(item => item.Component == "practical"))
            subject.Items.Add(new RadListDataItem($"{courses[item.CurriculumId].Label} / {item.Code} · {item.Title}",item.Id));
        foreach (string academicYear in workspace.Years)
            year.Items.Add(academicYear);
        year.SelectedItem = year.Items.FirstOrDefault(item => item.Text == workspace.CurrentYear);
    }

    internal long SubjectId => subject.SelectedItem?.Value is long id ? id : 0;
    internal string Year => year.SelectedItem?.Text ?? "";
    internal string BatchName => batch.Text.Trim();

    private void AddClick(object? sender, EventArgs args)
    {
        if (SubjectId == 0 || Year.Length == 0 || BatchName.Length == 0)
        {
            feedback.Text = "Select a practical subject and year, then enter a batch name.";
            return;
        }
        DialogResult = DialogResult.OK;
    }
}
