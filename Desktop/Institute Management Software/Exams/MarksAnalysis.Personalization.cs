using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MarksAnalysisData;

namespace Institute_Management_Software;

public sealed partial class MarksAnalysis
{
    private string? analysisPreferencesPath;
    private System.Windows.Forms.Timer? analysisPreferencesTimer;
    private StudentPortrait? pickerPortrait;
    private string? pendingAnalysisSubject;
    private Dictionary<string, string> analysisChartPreferences = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Task<byte[]?>> portraitLoads = new(StringComparer.Ordinal);

    private sealed class SavedAnalysisView
    {
        public string View { get; set; } = "";
        public Dictionary<string, string> Charts { get; set; } = new(StringComparer.Ordinal);
        public string Display { get; set; } = "";
        public string Mode { get; set; } = "";
        public string Subject { get; set; } = "";
    }

    private void InitializeAnalysisPersonalization()
    {
        Shown += (_, _) =>
        {
            pickerPortrait = new StudentPortrait(44)
            {
                Name = "studentPickerPortrait",
                Location = new Point(students.Right - 82, students.Top),
                Size = new Size(82, students.Height),
                Visible = false
            };
            filters.Controls.Add(pickerPortrait);
            students.Width -= pickerPortrait.Width + 6;
            students.SelectedIndexChanged += (_, _) => UpdateStudentPickerPortrait();
            UpdateStudentPickerPortrait();
        };
        foreach (var control in new[] { display, mode })
            control.SelectedIndexChanged += (_, _) =>
            {
                if (!loading) QueueAnalysisPreferenceSave();
            };
        view.SelectedIndexChanged += (_, _) =>
        {
            if (analysisPreferencesPath == null) return;
            ApplyAnalysisChartPreference();
            if (!loading) QueueAnalysisPreferenceSave();
        };
        charts.SelectedIndexChanged += (_, _) =>
        {
            if (loading || analysisPreferencesPath == null) return;
            string current = FeeUi.Selected(view), chartOption = FeeUi.Selected(charts);
            if (current.Length == 0 || chartOption.Length == 0) return;
            analysisChartPreferences[current] = chartOption;
            QueueAnalysisPreferenceSave();
        };
        subject.SelectedIndexChanged += (_, _) =>
        {
            if (loading) return;
            pendingAnalysisSubject = null;
            QueueAnalysisPreferenceSave();
        };
        FormClosed += (_, _) =>
        {
            if (!loading && analysisPreferencesTimer?.Enabled == true) SaveAnalysisPreferences();
            analysisPreferencesTimer?.Dispose();
        };
    }

    private void RestoreAnalysisPreferences()
    {
        string? scope = WorkspacePreferences.CurrentScope();
        if (scope == null || year.Length == 0) return;
        using var hash = SHA256.Create();
        string key = Path.GetFileNameWithoutExtension(scope) + ":" + year;
        string scopeKey = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-", "");
        analysisPreferencesPath = Path.Combine(Path.GetDirectoryName(scope)!, "MarksAnalysis", scopeKey + ".json");

        try
        {
            if (!File.Exists(analysisPreferencesPath)) return;
            var preferences = new JavaScriptSerializer().Deserialize<SavedAnalysisView>(File.ReadAllText(analysisPreferencesPath));
            if (preferences == null) return;
            analysisChartPreferences = preferences.Charts ?? new(StringComparer.Ordinal);
            RestoreSelection(view, preferences.View);
            ApplyAnalysisChartPreference();
            RestoreSelection(display, preferences.Display);
            string comparison = preferences.Mode;
            if (selectedExams.Count < 2 && comparison is "Improvement / decline" or "Progress trend")
                comparison = "Percentage";
            RestoreSelection(mode, comparison);
            pendingAnalysisSubject = string.IsNullOrEmpty(preferences.Subject) ? null : preferences.Subject;
            ApplyPendingAnalysisSubject();
            if (analysis != null) RefreshResults();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            // Cosmetic preferences are optional, including malformed and inaccessible files.
        }
    }

    private void ApplyAnalysisChartPreference()
    {
        if (!analysisChartPreferences.TryGetValue(FeeUi.Selected(view), out string? chartOption) ||
            !RestoreSelection(charts, chartOption))
            RestoreSelection(charts, "Line");
    }

    private void ApplyPendingAnalysisSubject()
    {
        if (pendingAnalysisSubject is { } preferred && RestoreSelection(subject, preferred))
            pendingAnalysisSubject = null;
    }

    private static bool RestoreSelection(RadDropDownList control, string? value)
    {
        if (string.IsNullOrEmpty(value)) return false;
        int index = control.FindStringExact(value);
        if (index < 0) return false;
        if (control.SelectedIndex != index) control.SelectedIndex = index;
        return true;
    }

    private void QueueAnalysisPreferenceSave()
    {
        if (analysisPreferencesPath == null || IsDisposed) return;
        if (analysisPreferencesTimer == null)
        {
            analysisPreferencesTimer = new System.Windows.Forms.Timer { Interval = 250 };
            analysisPreferencesTimer.Tick += (_, _) =>
            {
                if (!loading) SaveAnalysisPreferences();
            };
        }
        analysisPreferencesTimer.Stop();
        analysisPreferencesTimer.Start();
    }

    private void SaveAnalysisPreferences()
    {
        analysisPreferencesTimer?.Stop();
        if (analysisPreferencesPath is not { } path) return;
        var preferences = new SavedAnalysisView
        {
            View = FeeUi.Selected(view), Charts = analysisChartPreferences, Display = FeeUi.Selected(display),
            Mode = FeeUi.Selected(mode), Subject = pendingAnalysisSubject ?? FeeUi.Selected(subject)
        };
        string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            try
            {
                File.WriteAllText(temporary, new JavaScriptSerializer().Serialize(preferences));
                if (File.Exists(path)) File.Replace(temporary, path, null);
                else File.Move(temporary, path);
            }
            finally
            {
                File.Delete(temporary);
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            // An unavailable settings folder must not block analysis.
        }
    }

    private async void UpdateStudentPickerPortrait()
    {
        if (pickerPortrait == null || pickerPortrait.IsDisposed) return;
        var choice = students.SelectedItem as StudentChoice ?? students.Items.OfType<StudentChoice>().FirstOrDefault();
        await BindPortraitAsync(pickerPortrait, choice?.Student);
    }

    private void AddStudentPortrait(Form dialog, Student student)
    {
        var portrait = new StudentPortrait(92) { Dock = DockStyle.Right, Width = 144, Name = "studentDrilldownPortrait" };
        dialog.Controls.Add(portrait);
        dialog.Shown += async (_, _) => await BindPortraitAsync(portrait, student);
    }

    private async Task BindPortraitAsync(StudentPortrait portrait, Student? student)
    {
        if (portrait.IsDisposed) return;
        string? id = student?.Id;
        if (portrait.StudentId == id) return;
        portrait.SetStudent(student);
        if (id == null) return;
        byte[]? bytes = await GetStudentPortraitAsync(id);
        if (!portrait.IsDisposed && portrait.StudentId == id)
            portrait.SetImage(StudentPhotoImage.Decode(bytes));
    }

    private Task<byte[]?> GetStudentPortraitAsync(string id)
    {
        if (portraitLoads.TryGetValue(id, out var load)) return load;
        if (portraitLoads.Count >= 32) portraitLoads.Remove(portraitLoads.Keys.First());
        return portraitLoads[id] = ReadPortraitAsync(id);
    }

    private static async Task<byte[]?> ReadPortraitAsync(string id)
    {
        try { return await StudentEditData.LoadPhotoAsync(id).ConfigureAwait(false); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException) { return null; }
    }

    private static string StudentInitials(string name) => string.Concat(name.Split((char[]?)null,
        StringSplitOptions.RemoveEmptyEntries).Take(2).Select(part => char.ToUpperInvariant(part[0])));

    private sealed record ReportPortrait(Student Student, byte[]? Bytes);

    private async Task<Dictionary<string, ReportPortrait>> LoadReportPortraitsAsync(Control owner, Analysis snapshot, Table report)
    {
        var portraits = new Dictionary<string, ReportPortrait>(StringComparer.Ordinal);
        var included = new HashSet<string>(report.Lines.Select(line => line.Student).OfType<string>(), StringComparer.Ordinal);
        foreach (var student in snapshot.Selected.Select(row => row.Student).Where(student => included.Contains(student.Id))
            .GroupBy(student => student.Id).Select(group => group.First()))
        {
            if (owner.IsDisposed) break;
            portraits.Add(student.Id, new ReportPortrait(student, await GetStudentPortraitAsync(student.Id)));
        }
        return portraits;
    }

    private static void DrawReportPortrait(Graphics graphics, RectangleF bounds, Font font, ReportPortrait portrait)
    {
        graphics.FillRectangle(Brushes.AliceBlue, bounds);
        using var image = StudentPhotoImage.Decode(portrait.Bytes);
        if (image == null)
        {
            using var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            graphics.DrawString(StudentInitials(portrait.Student.Name), font, Brushes.MidnightBlue, bounds, format);
            return;
        }
        float scale = Math.Min(bounds.Width / image.Width, bounds.Height / image.Height);
        float width = image.Width * scale, height = image.Height * scale;
        graphics.DrawImage(image, bounds.X + (bounds.Width - width) / 2, bounds.Y + (bounds.Height - height) / 2, width, height);
    }

    private sealed class StudentPortrait : Panel
    {
        private readonly PictureBox picture;
        private readonly Label initials;
        public string? StudentId { get; private set; }

        internal StudentPortrait(int imageHeight)
        {
            var avatar = new Panel { Dock = DockStyle.Top, Height = imageHeight, BackColor = Color.AliceBlue };
            picture = new PictureBox { Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom, Visible = false };
            initials = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, ForeColor = Color.MidnightBlue };
            avatar.Controls.Add(picture);
            avatar.Controls.Add(initials);
            Padding = new Padding(3, 1, 3, 0);
            Controls.Add(avatar);
        }

        internal void SetStudent(Student? student)
        {
            StudentId = student?.Id;
            AccessibleName = student == null ? "Student photo" : "Photo of " + student.Name;
            initials.Text = student == null ? "" : StudentInitials(student.Name);
            SetImage(null);
            Visible = student != null;
        }

        internal void SetImage(Image? image)
        {
            var old = picture.Image;
            picture.Image = image;
            picture.Visible = image != null;
            initials.Visible = image == null;
            old?.Dispose();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) picture.Image?.Dispose();
            base.Dispose(disposing);
        }
    }
}
