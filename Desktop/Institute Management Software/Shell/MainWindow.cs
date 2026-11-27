using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class MainWindow : Form
{
    private readonly List<(string Label, Type FormType)> destinations = [];
    private readonly Dictionary<string, Form> windows = new(StringComparer.Ordinal);
    private readonly Dictionary<Type, Image> destinationImages = new();
    private readonly FlowLayoutPanel windowStrip = new()
    {
        Dock = DockStyle.Top, Height = 37, AutoScroll = true, WrapContents = false, Padding = new Padding(4),
        BackColor = Color.FromArgb(227, 238, 252), Visible = false
    };
    private readonly System.Windows.Forms.Timer busyTimer = new() { Interval = 200 };
    private int pendingWork;

    internal WorkspacePreferences Preferences { get; private set; } = WorkspacePreferences.Load();
    internal IReadOnlyList<(string Label, Type FormType)> Destinations => destinations;
    internal Image? GetDestinationImage(Type formType) =>
        destinationImages.TryGetValue(formType, out Image? image) ? image : null;
    internal event EventHandler? RecentChanged;

    internal bool SyncPreferences()
    {
        string? scope = WorkspacePreferences.CurrentScope();
        if (string.Equals(scope, Preferences.Scope, StringComparison.OrdinalIgnoreCase)) return false;
        Preferences = WorkspacePreferences.Load(scope);
        RecentChanged?.Invoke(this, EventArgs.Empty);
        return true;
    }

    public MainWindow()
    {
        InitializeComponent();
        Controls.OfType<MdiClient>().First().BackColor = Color.FromArgb(237, 244, 253);
        Controls.Add(windowStrip);
        Controls.SetChildIndex(windowStrip, Controls.GetChildIndex(ribbonViewport));
        BindModulePages();
        StackRibbonCommands();
        Shown += (_, _) =>
        {
            OpenPage(typeof(DashboardForm));
        };
        MdiChildActivate += (_, _) => UpdateTabSelection();
        busyTimer.Tick += (_, _) => radProgressBar1.Value1 = (radProgressBar1.Value1 + 9) % 100;
        Disposed += (_, _) => busyTimer.Dispose();
    }

    internal async Task<T> WithProgressAsync<T>(string label, Func<Task<T>> work)
    {
        pendingWork++;
        radProgressBar1.Text = label;
        if (pendingWork == 1)
        {
            radProgressBar1.Value1 = 3;
            busyTimer.Start();
        }
        try { return await work(); }
        finally
        {
            pendingWork--;
            if (pendingWork == 0 && !IsDisposed)
            {
                busyTimer.Stop();
                radProgressBar1.Value1 = 0;
                radProgressBar1.Text = "Powered by Indian Servers Pvt Limited";
            }
        }
    }

    private void BindButton<TForm>(RadButtonElement button) where TForm : Form, new()
    {
        destinations.Add((button.Text, typeof(TForm)));
        if (button.Image != null) destinationImages[typeof(TForm)] = button.Image;
        button.Click += (_, _) => OpenPage(typeof(TForm));
    }

    internal void OpenPage(Type formType)
    {
        var destination = destinations.FirstOrDefault(item => item.FormType == formType);
        var link = new DashboardLink { Kind = "screen", Value = formType.Name, Caption = destination.Label ?? formType.Name };
        OpenChild(link, () => (Form)Activator.CreateInstance(formType)!, formType != typeof(DashboardForm));
    }

    internal void OpenStudentDetails(string studentId)
    {
        var link = new DashboardLink { Kind = "student-profile", Value = studentId, Caption = "Student Profile" };
        OpenChild(link, () => new StudentDetailedView(studentId), false);
    }

    internal void OpenFacultyProfile(string facultyId)
    {
        var link = new DashboardLink { Kind = "faculty-profile", Value = facultyId, Caption = "Faculty Profile 360°" };
        var profile = (FacultyProfile360)OpenChild(link, () => new FacultyProfile360(facultyId), false);
        profile.SelectFacultyById(facultyId);
    }

    internal Task OpenFacultyHrmProfileAsync(string facultyId)
    {
        var link = new DashboardLink { Kind = "faculty-hrm-profile", Value = facultyId, Caption = "Faculty HRM Profile 360" };
        var profile = (FacultyHRMProfile360)OpenChild(link, () => new FacultyHRMProfile360(), false);
        return profile.OpenFacultyAsync(facultyId);
    }

    internal void OpenFacultyDocumentVault(string facultyId)
    {
        var link = new DashboardLink { Kind = "faculty-documents", Value = facultyId, Caption = "Faculty Document Vault" };
        var vault = (FacultyDocumentVault)OpenChild(link, () => new FacultyDocumentVault(), false);
        vault.SelectFaculty(facultyId);
    }

    internal void OpenCollegeMarksEntry(long offeringId, CollegeMarksScope scope)
    {
        var link = new DashboardLink { Kind = "college-marks", Value = offeringId.ToString(), Caption = $"Marks Entry · {scope.Name}" };
        OpenChild(link, () => new CollegeMarksEntry(scope), false);
    }

    internal void OpenStudentEditor(string studentId)
    {
        var link = new DashboardLink { Kind = "student-edit", Value = studentId, Caption = "Edit Student" };
        OpenChild(link, () => new EditStudent(studentId), false);
    }

    internal void OpenLink(DashboardLink link)
    {
        if (link.Kind == "screen")
        {
            var destination = destinations.FirstOrDefault(item => item.FormType.Name == link.Value);
            if (destination.FormType != null) OpenPage(destination.FormType);
            return;
        }

        OpenChild(link, () => link.Kind switch
        {
            "outstanding" => new FeeReports(link.Year, true),
            "setup-year" => new LocalSetupForm("year"),
            "setup-class" => new LocalSetupForm("class"),
            "setup-import" => new LocalSetupForm("import"),
            _ => new LocalRecordsForm(link)
        }, !link.Kind.StartsWith("setup-", StringComparison.Ordinal));
    }

    private Form OpenChild(DashboardLink link, Func<Form> createForm, bool remember)
    {
        SyncPreferences();
        string key = link.Kind == "screen" && link.Value == nameof(DashboardForm)
            ? link.Key : $"{Preferences.Scope}|{link.Key}";
        if (!windows.TryGetValue(key, out Form? form))
        {
            form = createForm();
            form.MdiParent = this;
            form.StartPosition = FormStartPosition.WindowsDefaultLocation;
            var workspace = Controls.OfType<MdiClient>().First();
            if (workspace.ClientSize.Width > 12 && workspace.ClientSize.Height > 12)
            {
                form.Size = new Size(Math.Min(form.Width, workspace.ClientSize.Width - 12),
                                     Math.Min(form.Height, workspace.ClientSize.Height - 12));
            }
            if (form is DashboardForm or FeePayment or ClassAttendance or AttendanceAnalysis) form.WindowState = FormWindowState.Maximized;
            windows.Add(key, form);
            form.FormClosed += (_, _) =>
            {
                windows.Remove(key);
                RebuildWindowStrip();
            };
            form.TextChanged += (_, _) => RebuildWindowStrip();
            form.Show();
            RebuildWindowStrip();
        }

        ActivateChild(form);
        if (remember)
        {
            Preferences.Recent = new[] { link }.Concat((Preferences.Recent ?? []).Where(item => item.Key != link.Key)).Take(8).ToArray();
            try { Preferences.Save(); }
            catch (Exception error) when (LocalQuery.IsConnectionError(error)) { }
            RecentChanged?.Invoke(this, EventArgs.Empty);
        }
        return form;
    }

    private void RebuildWindowStrip()
    {
        if (IsDisposed || Disposing || windowStrip.IsDisposed) return;
        while (windowStrip.Controls.Count > 0) windowStrip.Controls[0].Dispose();
        foreach (var form in windows.Values)
        {
            var panel = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Padding = new Padding(0), Margin = new Padding(1), Tag = form };
            var button = new RadButton { Text = form.Text, AutoSize = true, Height = 25, Margin = new Padding(0) };
            var close = new RadButton { Text = "×", AccessibleName = "Close " + form.Text, Size = new Size(25, 25), Margin = new Padding(0) };
            button.Click += (_, _) => ActivateChild(form);
            close.Click += (_, _) => form.Close();
            panel.Controls.AddRange([button, close]);
            windowStrip.Controls.Add(panel);
        }
        windowStrip.Visible = windows.Count > 0;
        UpdateTabSelection();
    }

    private void UpdateTabSelection()
    {
        foreach (var panel in windowStrip.Controls.OfType<FlowLayoutPanel>())
        {
            var button = (RadButton)panel.Controls[0];
            button.ButtonElement.Font = ReferenceEquals(panel.Tag, ActiveMdiChild) ? WindowTabFonts.Active : WindowTabFonts.Regular;
        }
    }

    private static class WindowTabFonts
    {
        internal static readonly Font Regular = new("Segoe UI", 9F);
        internal static readonly Font Active = new("Segoe UI", 9F, FontStyle.Bold);
    }

    private static void ActivateChild(Form form)
    {
        if (form.WindowState == FormWindowState.Minimized)
            form.WindowState = form is FeePayment ? FormWindowState.Maximized : FormWindowState.Normal;
        form.Activate();
    }

    private void StackRibbonCommands()
    {
        foreach (var tab in radRibbonBar1.CommandTabs.OfType<RibbonTab>())
        foreach (var group in tab.Items.OfType<RadRibbonBarGroup>())
        {
            var buttons = group.Items.OfType<RadButtonElement>().ToArray();
            if (buttons.Length < 2 || buttons.Length != group.Items.Count) continue;

            group.Items.Clear();
            for (int index = 0; index < buttons.Length; index += 3)
            {
                var stack = new RadRibbonBarButtonGroup { Orientation = Orientation.Vertical };
                foreach (var button in buttons.Skip(index).Take(3))
                {
                    if (button.Image is Image icon)
                        button.Image = new Bitmap(icon, new Size(18, 18));
                    button.TextImageRelation = TextImageRelation.ImageBeforeText;
                    button.ImageAlignment = ContentAlignment.MiddleLeft;
                    button.TextAlignment = ContentAlignment.MiddleLeft;
                    button.TextWrap = true;
                    button.MinSize = new Size(0, 28);
                    button.MaxSize = new Size(166, 0);
                    button.Padding = new Padding(3, 0, 3, 0);
                    stack.Items.Add(button);
                }
                group.Items.Add(stack);
            }
        }
    }

    internal void FindScreen()
    {
        SyncPreferences();
        using var picker = new ScreenFinder(destinations, Preferences.Year);
        if (picker.ShowDialog(this) == DialogResult.OK && picker.SelectedLink != null)
            OpenLink(picker.SelectedLink);
    }

    protected override bool ProcessCmdKey(ref Message message, Keys keyData)
    {
        if (keyData != (Keys.Control | Keys.K)) return base.ProcessCmdKey(ref message, keyData);
        FindScreen();
        return true;
    }

    private void MainWindow_Load(object sender, EventArgs e)
    {

    }
}
