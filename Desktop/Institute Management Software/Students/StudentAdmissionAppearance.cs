using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal static class StudentAdmissionAppearance
{
    internal static readonly Color AdmissionBlue = Color.FromArgb(10, 91, 240);
    internal static readonly Color AdmissionInk = Color.FromArgb(14, 30, 64);
    internal static readonly Color AdmissionBackground = Color.FromArgb(230, 239, 253);
    internal static readonly Color AdmissionSurface = Color.FromArgb(248, 251, 255);
    internal static void StyleAdmissionTabs(RadPageView pages)
    {
        pages.Margin = new Padding(0, 3, 0, 2);
        pages.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        if (pages.ViewElement is RadPageViewStripElement strip)
        {
            strip.StripButtons = StripViewButtons.None;
            strip.ItemFitMode = StripViewItemFitMode.Fill;
            strip.BackColor = AdmissionSurface;
            strip.ItemContainer.MinSize = new Size(0, 43);
        }
        string[] tabIcons = ["\uE77B", "\uE716", "\uE707", "\uE82D", "\uE8B7"];
        for (int i = 0; i < pages.Pages.Count; i++)
        {
            var page = pages.Pages[i];
            var icon = CreateAdmissionTabIcon(tabIcons[Math.Min(i, tabIcons.Length - 1)], AdmissionBlue);
            var selectedIcon = CreateAdmissionTabIcon(tabIcons[Math.Min(i, tabIcons.Length - 1)], Color.White);
            void UpdateTab()
            {
                bool selected = pages.SelectedPage == page;
                page.Image = selected ? selectedIcon : icon;
                page.Item.DrawFill = true;
                page.Item.GradientStyle = GradientStyles.Solid;
                page.Item.BackColor = selected ? AdmissionBlue : AdmissionSurface;
                page.Item.ForeColor = selected ? Color.White : AdmissionInk;
            }
            UpdateTab();
            pages.SelectedPageChanged += (_, _) => UpdateTab();
            page.Disposed += (_, _) =>
            {
                icon.Dispose();
                selectedIcon.Dispose();
            };
        }
    }

    internal static Control BuildAdmissionInsurance(string title, string icon, RadTextBox company, RadTextBox number,
        RadTextBox member, DateTimePicker expiry, out CheckBox enrolled)
    {
        var card = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 1, RowCount = 2, BackColor = Color.FromArgb(235, 243, 254), Margin = new Padding(4, 6, 8, 0) };
        card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        card.RowStyles.Add(new RowStyle(SizeType.Absolute, 41));
        card.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        var header = new Panel { Dock = DockStyle.Fill };
        var badge = AdmissionIcon(icon, 15);
        badge.Dock = DockStyle.Left;
        badge.Width = 42;
        var caption = AdmissionLabel(title, 11, true);
        caption.Dock = DockStyle.Fill;
        var toggle = new CheckBox { Text = "Enrolled", Dock = DockStyle.Right, Width = 89, ForeColor = AdmissionInk };
        enrolled = toggle;
        header.Controls.AddRange([caption, toggle, badge]);
        card.Controls.Add(header, 0, 0);

        var terms = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 2, RowCount = 2, Visible = false };
        terms.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        terms.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        terms.RowStyles.Add(new RowStyle(SizeType.Absolute, 53));
        terms.RowStyles.Add(new RowStyle(SizeType.Absolute, 53));
        terms.Controls.Add(AdmissionField("Company", "", company), 0, 0);
        terms.Controls.Add(AdmissionField("Policy No.", "", number), 1, 0);
        terms.Controls.Add(AdmissionField("Member ID", "", member), 0, 1);
        terms.Controls.Add(AdmissionField("Valid Until", "", expiry), 1, 1);
        card.Controls.Add(terms, 0, 1);
        toggle.CheckedChanged += (_, _) => terms.Visible = toggle.Checked;
        return card;
    }

    internal static Panel AdmissionField(string text, string glyph, Control control, bool required = false)
    {
        var field = new Panel { Dock = DockStyle.Fill, Margin = new Padding(4, 0, 8, 2) };
        var stack = new Panel { Dock = DockStyle.Fill, Padding = new Padding(3, 1, 2, 0) };
        var title = AdmissionLabel(required ? text + " *" : text, 10, true);
        title.Dock = DockStyle.Top;
        title.Height = 21;
        control.Dock = DockStyle.Fill;
        control.AccessibleName = text;
        control.Font = new Font("Segoe UI", 10F);
        if (control is RadTextBox input) input.AutoSize = false;
        if (control is RadDropDownList dropDown) dropDown.AutoSize = false;
        stack.Controls.AddRange([control, title]);
        field.Controls.Add(stack);
        if (glyph.Length != 0)
        {
            var icon = AdmissionIcon(glyph, 15);
            icon.Dock = DockStyle.Left;
            icon.Width = 35;
            field.Controls.Add(icon);
        }
        return field;
    }

    internal static Label AdmissionLabel(string text, float size, bool bold = false) => new()
    {
        Text = text, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
        ForeColor = AdmissionInk, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true
    };

    internal static Bitmap CreateAdmissionTabIcon(string glyph, Color color)
    {
        var bitmap = new Bitmap(21, 20);
        using var graphics = Graphics.FromImage(bitmap);
        using var font = new Font("Segoe MDL2 Assets", 12F);
        TextRenderer.DrawText(graphics, glyph, font, new Rectangle(0, 0, 20, 20), color,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        return bitmap;
    }

    internal static Label AdmissionIcon(string glyph, float size) => new()
    {
        Text = glyph, ForeColor = AdmissionBlue, Font = new Font("Segoe MDL2 Assets", size),
        TextAlign = ContentAlignment.MiddleCenter
    };

    internal static void AdmissionButton(RadButton button, bool primary = false)
    {
        button.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        button.ForeColor = primary ? Color.White : AdmissionInk;
        button.ButtonElement.ButtonFillElement.BackColor = primary ? AdmissionBlue : Color.FromArgb(235, 243, 255);
        button.ButtonElement.ButtonFillElement.GradientStyle = GradientStyles.Solid;
    }
}
