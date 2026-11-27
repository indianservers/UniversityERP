using System.Drawing.Drawing2D;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentDetailedView
{
    private static readonly Color ProfileInk = Color.FromArgb(15, 29, 57);
    private static readonly Color ProfileBlue = Color.FromArgb(21, 83, 153);
    private static readonly Color ProfileBackground = Color.FromArgb(233, 241, 252);
    private static readonly Color ProfileBorder = Color.FromArgb(194, 212, 235);
    private static readonly Color DetailBackground = Color.FromArgb(247, 250, 254);
    private readonly Label[] personalValues = new Label[16];
    private readonly Label[] summaryBadges = new Label[5];
    private Label profileIdentity = null!;
    private Label portraitName = null!;
    private Label portraitClass = null!;
    private Label loadedProfile = null!;
    private RowStyle photoPlaceholderRow = null!;

    private void ConfigureProfileLayout()
    {
        ClientSize = new Size(1060, 760);
        MinimumSize = new Size(820, 580);
        Size desktop = Screen.FromControl(this).WorkingArea.Size;
        Size = new Size(Math.Min(Width, desktop.Width), Math.Min(Height, desktop.Height));
        StartPosition = FormStartPosition.CenterParent;
        layout.BackColor = ProfileBackground;
        layout.Padding = new Padding(12, 10, 12, 0);
        layout.RowStyles[0].Height = 108;
        layout.RowStyles[1].Height = 46;
        layout.RowStyles[3].SizeType = SizeType.Absolute;
        layout.RowStyles[3].Height = 36;
        layout.ColumnStyles[0].Width = 112;
        label.AutoSize = false;
        label.Dock = DockStyle.Fill;
        label.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        label.ForeColor = ProfileInk;
        label.TextAlignment = ContentAlignment.MiddleCenter;
        label.BackColor = Color.FromArgb(222, 234, 250);
        studentId.AutoSize = false;
        studentId.Font = new Font("Segoe UI", 11F);
        studentId.Margin = new Padding(10, 7, 14, 7);
        loadProfile.AutoSize = false;
        loadProfile.Dock = DockStyle.Fill;
        loadProfile.Width = 128;
        loadProfile.Margin = new Padding(3, 7, 3, 7);
        loadProfile.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        loadProfile.ForeColor = Color.White;
        loadProfile.ButtonElement.ButtonFillElement.BackColor = Color.FromArgb(49, 119, 194);
        loadProfile.ButtonElement.ButtonFillElement.BackColor2 = ProfileBlue;
        loadProfile.ButtonElement.ButtonFillElement.GradientStyle = Telerik.WinControls.GradientStyles.Linear;
        loadProfile.ButtonElement.ButtonFillElement.NumberOfColors = 2;

        ConfigureProfileTabs();
        string[] sectionIcons = ["\uE77B", "\uE7BE", "\uE8D1", "\uE8C7", "\uEA8F"];
        for (int i = 0; i < sections.Pages.Count; i++)
        {
            var page = sections.Pages[i];
            var icon = new Bitmap(21, 19);
            using var graphics = Graphics.FromImage(icon);
            using var font = new Font("Segoe MDL2 Assets", 10F);
            TextRenderer.DrawText(graphics, sectionIcons[i], font, new Rectangle(0, 0, 19, 19),
                ProfileBlue, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            page.Image = icon;
            page.Disposed += (_, _) => icon.Dispose();
        }

        layout.Controls.Remove(heading);
        var header = new ProfileSurface(true) { Dock = DockStyle.Fill, Margin = new Padding(0, 0, 0, 7) };
        var brand = new Panel { Dock = DockStyle.Left, Width = 232, BackColor = Color.Transparent };
        var emblem = new Panel { BackColor = Color.Transparent };
        emblem.SetBounds(12, 19, 54, 54);
        emblem.Paint += (_, e) =>
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using var circle = new SolidBrush(Color.FromArgb(218, 234, 252));
            using var cap = new SolidBrush(ProfileBlue);
            using var tassel = new Pen(ProfileBlue, 2);
            e.Graphics.FillEllipse(circle, 0, 0, 54, 54);
            Point[] mortarboard = [new(8, 23), new(27, 15), new(46, 23), new(27, 31)];
            Point[] crown = [new(15, 28), new(27, 34), new(39, 28), new(39, 35), new(27, 40), new(15, 35)];
            e.Graphics.FillPolygon(cap, mortarboard);
            e.Graphics.FillPolygon(cap, crown);
            e.Graphics.DrawLine(tassel, 44, 24, 44, 36);
        };
        var title = ProfileLabel("Student Profile", 15, true);
        title.SetBounds(67, 26, 164, 37);
        brand.Controls.AddRange([emblem, title]);
        brand.Paint += (_, e) =>
        {
            using var pen = new Pen(ProfileBorder);
            e.Graphics.DrawLine(pen, brand.Width - 1, 12, brand.Width - 1, brand.Height - 12);
        };

        var summary = new Panel { Dock = DockStyle.Fill, Padding = new Padding(18, 5, 8, 3), BackColor = Color.Transparent };
        heading.Font = new Font("Segoe UI", 20F, FontStyle.Bold);
        heading.ForeColor = ProfileInk;
        heading.Dock = DockStyle.Top;
        heading.Height = 36;
        heading.Text = "";
        profileIdentity = ProfileLabel("", 10);
        profileIdentity.Dock = DockStyle.Top;
        profileIdentity.Height = 26;
        var badges = new FlowLayoutPanel { Dock = DockStyle.Fill, WrapContents = true, BackColor = Color.Transparent };
        for (int i = 0; i < summaryBadges.Length; i++)
        {
            var badge = ProfileLabel("", 9, true, i == 0 ? Color.FromArgb(7, 104, 79) : ProfileInk);
            badge.AutoSize = true;
            badge.BackColor = i == 0 ? Color.FromArgb(218, 242, 234) : i == 1
                ? Color.FromArgb(222, 237, 253) : Color.FromArgb(235, 230, 251);
            badge.Padding = new Padding(7, 3, 7, 3);
            badge.Margin = new Padding(0, 2, 8, 1);
            badge.Visible = false;
            summaryBadges[i] = badge;
            badges.Controls.Add(badge);
        }
        summary.Controls.AddRange([badges, profileIdentity, heading]);
        header.Controls.AddRange([summary, brand]);
        layout.Controls.Add(header, 0, 0);
        layout.SetColumnSpan(header, 3);

        ConfigurePersonalDetails();

        layout.Controls.Remove(feedback);
        var footer = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, Margin = Padding.Empty, ColumnCount = 2, RowCount = 1,
            BackColor = Color.FromArgb(231, 239, 252)
        };
        footer.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        footer.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        footer.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        feedback.AutoSize = false;
        feedback.Dock = DockStyle.Fill;
        feedback.TextAlignment = ContentAlignment.MiddleLeft;
        feedback.ForeColor = ProfileInk;
        feedback.Font = new Font("Segoe UI", 10F);
        loadedProfile = ProfileLabel("", 9);
        loadedProfile.AutoSize = true;
        loadedProfile.Dock = DockStyle.Fill;
        footer.Controls.Add(feedback, 0, 0);
        footer.Controls.Add(loadedProfile, 1, 0);
        layout.Controls.Add(footer, 0, 3);
        layout.SetColumnSpan(footer, 3);
    }

    private void ConfigureProfileTabs()
    {
        sections.Margin = new Padding(0, 8, 0, 4);
        sections.Font = new Font("Segoe UI", 9F);
        if (sections.ViewElement is RadPageViewStripElement strip)
        {
            strip.StripButtons = StripViewButtons.None;
            strip.ItemFitMode = StripViewItemFitMode.Fill;
            strip.BackColor = DetailBackground;
            strip.ItemContainer.MinSize = new Size(0, 36);
        }

        AddProfileTabGroup("Academics", academicPage, marksPage);
        AddProfileTabGroup("Attendance", attendancePage, absencePage);
        AddProfileTabGroup("Fees & Insurance", feesPage, insurancePage);
        AddProfileTabGroup("Communications", noticesPage, queuePage, complaintsPage, grievancesPage);
        sections.SelectedPage = personalPage;
    }

    private void AddProfileTabGroup(string title, params RadPageViewPage[] pages)
    {
        var group = new RadPageViewPage { Text = title };
        var tabs = new RadPageView { Dock = DockStyle.Fill, Font = sections.Font };
        if (tabs.ViewElement is RadPageViewStripElement strip)
        {
            strip.StripButtons = StripViewButtons.None;
            strip.BackColor = DetailBackground;
        }
        foreach (var page in pages) tabs.Controls.Add(page);
        tabs.SelectedPage = pages[0];
        group.Controls.Add(tabs);
        sections.Controls.Add(group);
    }

    private void ConfigurePersonalDetails()
    {
        personalPage.BackColor = ProfileBackground;
        var cards = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, BackColor = ProfileBackground
        };
        cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 77));
        cards.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 23));
        cards.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        var details = new ProfileSurface { Dock = DockStyle.Fill, Margin = new Padding(0, 6, 7, 6), Padding = new Padding(16, 10, 16, 12) };
        var detailTitle = ProfileLabel("▤   Personal Details", 16, true);
        detailTitle.Dock = DockStyle.Top;
        detailTitle.Height = 32;
        var columns = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, BackColor = Color.Transparent };
        columns.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 51));
        columns.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 49));
        columns.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        AddPersonalColumn(columns, 0,
            ["▣   Student ID", "#    Admission Number", "◇   Class / Course", "▱   Section", "⚥   Gender", "□   Date of Birth", "⊞   Date of Joining", "♧   Blood Group"]);
        AddPersonalColumn(columns, 1,
            ["▤   Seat Type", "◇   Category", "▱   Subcategory", "♙   Father’s Name", "♙   Mother’s Name", "☎   Mobile", "☎   Landline", "⊙   Address"]);
        details.Controls.AddRange([columns, detailTitle]);

        var portrait = new ProfileSurface(true)
        {
            Dock = DockStyle.Fill, Margin = new Padding(7, 6, 0, 6), Padding = new Padding(10, 10, 10, 8)
        };
        var portraitLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4, BackColor = Color.Transparent
        };
        portraitLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        photoPlaceholderRow = new RowStyle(SizeType.Absolute, 32);
        portraitLayout.RowStyles.Add(photoPlaceholderRow);
        portraitLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 27));
        portraitLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 27));
        studentPhoto.Dock = DockStyle.Fill;
        studentPhoto.BackColor = Color.FromArgb(226, 236, 248);
        studentPhoto.Margin = new Padding(4);
        studentPhoto.SizeChanged += (_, _) =>
        {
            if (studentPhoto.Width < 24 || studentPhoto.Height < 24) return;
            using var shape = RoundedProfileShape(studentPhoto.ClientRectangle);
            studentPhoto.Region = new Region(shape);
        };
        photoPlaceholder.AutoSize = false;
        photoPlaceholder.Dock = DockStyle.Fill;
        photoPlaceholder.TextAlignment = ContentAlignment.MiddleCenter;
        portraitName = ProfileLabel("", 14, true);
        portraitClass = ProfileLabel("", 9);
        foreach (var caption in new[] { portraitName, portraitClass })
        {
            caption.Dock = DockStyle.Fill;
            caption.TextAlign = ContentAlignment.MiddleCenter;
        }
        portraitLayout.Controls.Add(studentPhoto, 0, 0);
        portraitLayout.Controls.Add(photoPlaceholder, 0, 1);
        portraitLayout.Controls.Add(portraitName, 0, 2);
        portraitLayout.Controls.Add(portraitClass, 0, 3);
        portrait.Controls.Add(portraitLayout);
        cards.Controls.Add(details, 0, 0);
        cards.Controls.Add(portrait, 1, 0);
        var contacts = new ProfileSurface
        {
            Dock = DockStyle.Fill, Margin = new Padding(0, 0, 0, 4), Padding = new Padding(12, 5, 12, 8)
        };
        var contactsTitle = ProfileLabel("Parent Contacts", 12, true);
        contactsTitle.Dock = DockStyle.Top;
        contactsTitle.Height = 24;
        contactsLayout.BackColor = DetailBackground;
        contacts.Controls.AddRange([contactsLayout, contactsTitle]);

        var overview = new Panel { Dock = DockStyle.Fill, AutoScroll = true, BackColor = ProfileBackground };
        var content = new TableLayoutPanel { Dock = DockStyle.Top, ColumnCount = 1, RowCount = 2 };
        content.Height = 456;
        content.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        content.RowStyles.Add(new RowStyle(SizeType.Absolute, 145));
        content.Controls.Add(cards, 0, 0);
        content.Controls.Add(contacts, 0, 1);
        overview.ClientSizeChanged += (_, _) => content.Height = Math.Max(456, overview.ClientSize.Height);
        overview.Controls.Add(content);
        personalPage.Controls.Add(overview);
        overview.PerformLayout();
    }

    private void AddPersonalColumn(TableLayoutPanel columns, int column, string[] captions)
    {
        var fields = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 2, RowCount = captions.Length,
            BackColor = ProfileBorder, Padding = new Padding(1),
            Margin = column == 0 ? new Padding(0, 6, 8, 9) : new Padding(8, 6, 0, 9)
        };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 48));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 52));
        for (int row = 0; row < captions.Length; row++)
        {
            fields.RowStyles.Add(new RowStyle(SizeType.Percent, 100F / captions.Length));
            var caption = ProfileLabel(captions[row], 10, true);
            caption.BackColor = column == 0 && row == 0 ? Color.FromArgb(211, 229, 251) : Color.FromArgb(230, 239, 251);
            var value = ProfileLabel("", 10);
            value.BackColor = DetailBackground;
            foreach (var cell in new[] { caption, value })
            {
                cell.Dock = DockStyle.Fill;
                cell.Margin = new Padding(0, 0, cell == caption ? 1 : 0, row == captions.Length - 1 ? 0 : 1);
                cell.Padding = new Padding(9, 0, 5, 0);
            }
            personalValues[column * captions.Length + row] = value;
            fields.Controls.Add(caption, 0, row);
            fields.Controls.Add(value, 1, row);
        }
        columns.Controls.Add(fields, column, 0);
    }

    private void SetProfilePresentation(string name, string id, string course, string section, string[] badges)
    {
        heading.Text = portraitName.Text = name;
        profileIdentity.Text = id.Length == 0 ? "" : $"Student ID:  {id}     │     Class/Course:  {course}     │     Section:  {section}";
        portraitClass.Text = id.Length == 0 ? "" : $"{course}   │   Section {section}";
        loadedProfile.Text = id.Length == 0 ? "" : $"Student: {id}     │     Last Loaded: {DateTime.Now:yyyy-MM-dd h:mm tt}";
        for (int i = 0; i < summaryBadges.Length; i++)
        {
            summaryBadges[i].Text = i < badges.Length ? badges[i] : "";
            summaryBadges[i].Visible = summaryBadges[i].Text.Length > 0;
        }
    }

    private static Label ProfileLabel(string text, float size, bool bold = false, Color? color = null) => new()
    {
        Text = text, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
        ForeColor = color ?? ProfileInk, BackColor = Color.Transparent,
        TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true
    };

    private static GraphicsPath RoundedProfileShape(Rectangle bounds)
    {
        var shape = new GraphicsPath();
        const int corner = 22;
        shape.AddArc(bounds.Left, bounds.Top, corner, corner, 180, 90);
        shape.AddArc(bounds.Right - corner, bounds.Top, corner, corner, 270, 90);
        shape.AddArc(bounds.Right - corner, bounds.Bottom - corner, corner, corner, 0, 90);
        shape.AddArc(bounds.Left, bounds.Bottom - corner, corner, corner, 90, 90);
        shape.CloseFigure();
        return shape;
    }

    private sealed class ProfileSurface : Panel
    {
        private readonly bool waves;

        internal ProfileSurface(bool waves = false)
        {
            this.waves = waves;
            DoubleBuffered = true;
            ResizeRedraw = true;
            BackColor = ProfileBackground;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (Width < 24 || Height < 24) return;
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var bounds = new Rectangle(1, 1, Width - 3, Height - 3);
            using var shape = RoundedProfileShape(bounds);
            using var fill = new LinearGradientBrush(bounds, DetailBackground, Color.FromArgb(237, 244, 253), 90);
            e.Graphics.FillPath(fill, shape);
            if (waves)
            {
                GraphicsState state = e.Graphics.Save();
                e.Graphics.SetClip(shape, CombineMode.Intersect);
                for (int band = 0; band < 2; band++)
                {
                    using var wave = new GraphicsPath();
                    int offset = band * 15;
                    wave.AddBezier(Width / 2F, Height + 8, Width * .78F, Height - 3 - offset,
                        Width * .88F, Height - 68 + offset, Width, Height - 58 + offset);
                    wave.AddLine(Width, Height + 8, Width / 2F, Height + 8);
                    using var tint = new SolidBrush(Color.FromArgb(70, 147, 191, 246));
                    e.Graphics.FillPath(tint, wave);
                }
                e.Graphics.Restore(state);
            }
            using var outline = new Pen(ProfileBorder);
            e.Graphics.DrawPath(outline, shape);
        }
    }
}
