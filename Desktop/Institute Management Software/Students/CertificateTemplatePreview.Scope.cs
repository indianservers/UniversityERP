using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private const int RecipientPageSize = 200;
    private sealed record RecipientScope(string Term, string Course, string Section);
    private sealed record RecipientPage(DataTable Rows, long Total, string Year);
    private RecipientScope? loadedScope;
    private int recipientOffset;
    private long recipientTotal;
    private bool updatingScope;
    private (string Course, string Section)[] sectionOptions = [];
    private (string Course, string Section, long Count)[] scopeCounts = [];

    private RecipientScope CurrentRecipientScope() => new(studentSearch.Text.Trim(),
        Convert.ToString(recipientCourse.SelectedValue) ?? "", Convert.ToString(recipientSection.SelectedValue) ?? "");

    private bool RecipientScopeDirty => loadedScope != null && recipientGrid.Rows.Count > 0 && CurrentRecipientScope() != loadedScope;

    private async void LoadRecipientScope(object? sender, EventArgs e)
    {
        if (historicalCertificateId != null) return;
        try
        {
            var metadata = await LocalQuery.RunAsync(async db =>
            {
                using var courses = await LocalQuery.ReadAsync(db, """
                    SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course
                    """).ConfigureAwait(false);
                using var sections = await LocalQuery.ReadAsync(db, """
                    SELECT DISTINCT Course,Section FROM primarydata_sections ORDER BY Course,Section
                    """).ConfigureAwait(false);
                bool hasInactive = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
                using var counts = await LocalQuery.ReadAsync(db, $"""
                    SELECT Course,Section,COUNT(*) AS NumberOfStudents FROM studfulldetails
                    {(hasInactive ? "WHERE COALESCE(Deactive,0)=0" : "")}
                    GROUP BY Course,Section
                    """).ConfigureAwait(false);
                return (
                    Courses: courses.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Course")).Where(value => value.Length > 0).ToArray(),
                    Sections: sections.Rows.Cast<DataRow>().Select(row => (LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"))).ToArray(),
                    Counts: counts.Rows.Cast<DataRow>().Select(row => (LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"),
                        Convert.ToInt64(row["NumberOfStudents"]))).ToArray());
            });
            if (IsDisposed) return;
            sectionOptions = metadata.Sections;
            scopeCounts = metadata.Counts;
            updatingScope = true;
            try
            {
                recipientCourse.Items.Clear();
                AddScopeItem(recipientCourse, "", "All classes", scopeCounts.Sum(item => item.Count));
                foreach (string course in metadata.Courses)
                    AddScopeItem(recipientCourse, course, course, scopeCounts.Where(item => item.Course == course).Sum(item => item.Count));
                recipientCourse.SelectedIndex = 0;
                recipientCourse.Enabled = metadata.Courses.Length > 0;
                UpdateRecipientSections();
            }
            finally { updatingScope = false; }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && loadedScope == null) lookupStatus.Text = "Class filters unavailable. " + error.Message;
        }
    }

    private void RecipientCourseChanged(object? sender, EventArgs e)
    {
        if (updatingScope) return;
        updatingScope = true;
        try { UpdateRecipientSections(); }
        finally { updatingScope = false; }
        RecipientScopeChanged(sender, e);
    }

    private void UpdateRecipientSections()
    {
        string course = Convert.ToString(recipientCourse.SelectedValue) ?? "";
        var relevant = scopeCounts.Where(item => course.Length == 0 || item.Course == course).ToArray();
        var sections = sectionOptions.Where(item => course.Length == 0 || item.Course == course)
            .Select(item => item.Section).Where(value => value.Length > 0).Distinct().OrderBy(value => value).ToArray();
        recipientSection.Items.Clear();
        AddScopeItem(recipientSection, "", "All sections", relevant.Sum(item => item.Count));
        foreach (string section in sections)
            AddScopeItem(recipientSection, section, section, relevant.Where(item => item.Section == section).Sum(item => item.Count));
        recipientSection.SelectedIndex = 0;
        recipientSection.Enabled = sections.Length > 0;
    }

    private static void AddScopeItem(RadDropDownList control, string value, string label, long count) =>
        control.Items.Add(new RadListDataItem { Value = value, Text = $"{label} ({count:N0})" });

    private void RecipientScopeChanged(object? sender, EventArgs e)
    {
        if (updatingScope) return;
        issueRecipients.Enabled = activeTemplate && !RecipientScopeDirty;
        issueCertificate.Enabled = activeTemplate && mergedFields != null && !issuing && !RecipientScopeDirty &&
            studentPicker.SelectedValue is string student && !issuedStudents.ContainsKey(student);
        moreRecipients.Enabled = !searching && !RecipientScopeDirty && recipientOffset < recipientTotal;
        loadScope.Enabled = moreRecipients.Enabled && !loadingScope && !issuing;
        previewBatch.Enabled = !searching && !issuing && !loadingScope && !RecipientScopeDirty && recipientGrid.Rows.Count > 0;
        if (RecipientScopeDirty) lookupStatus.Text = "Filters changed. Load class & preview to use this scope.";
        else if (loadedScope != null) ReportRecipientScope();
    }

    private void ReportRecipientScope()
    {
        lookupStatus.Text = recipientTotal == 0 ? "No active students found." :
            $"{recipientGrid.Rows.Count:N0} of {recipientTotal:N0} students loaded.";
    }

    private async void MoreRecipientsClicked(object? sender, EventArgs e)
    {
        if (loadedScope != null && !RecipientScopeDirty && recipientOffset < recipientTotal)
            await LoadRecipientsAsync(loadedScope, append: true);
    }

    private static Task<RecipientPage> QueryRecipientsAsync(RecipientScope scope, int offset, bool includeYear) =>
        LocalQuery.RunAsync(async db =>
        {
            bool hasInactive = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
            string where = """
                FROM studfulldetails
                WHERE (@term='' OR Stud_ID LIKE @like OR Stud_Name LIKE @like OR Father_Name LIKE @like OR AdmnNo LIKE @like)
                  AND (@course='' OR Course=@course)
                  AND (@section='' OR Section=@section)
                """ + (hasInactive ? " AND COALESCE(Deactive,0)=0" : "");
            var parameters = new (string, object)[] { ("term", scope.Term), ("like", "%" + scope.Term + "%"),
                ("course", scope.Course), ("section", scope.Section) };
            using var count = LocalQuery.Command(db, "SELECT COUNT(*) " + where, parameters);
            long total = Convert.ToInt64(await count.ExecuteScalarAsync().ConfigureAwait(false));
            var matches = await LocalQuery.ReadAsync(db, "SELECT * " + where + """

                ORDER BY Course,Section,Stud_Name,Stud_ID LIMIT @limit OFFSET @offset
                """, [..parameters, ("limit", RecipientPageSize), ("offset", offset)]).ConfigureAwait(false);
            string year = "";
            if (includeYear && await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false))
            {
                using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear ORDER BY AcademicYear DESC LIMIT 1");
                year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
            }
            return new RecipientPage(matches, total, year);
        });
}
