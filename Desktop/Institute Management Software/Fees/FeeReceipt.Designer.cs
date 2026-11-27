using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeReceipt
{
    private RichTextBox preview = null!;
    private PictureBox logoPreview = null!;
    private RadButton print = null!;
    private RadButton duplicate = null!;
    private RadButton half = null!;
    private RadButton pdf = null!;
    private RadButton close = null!;

    private void InitializeComponent()
    {
        SuspendLayout();
        preview = new RichTextBox();
        logoPreview = new PictureBox();
        print = new RadButton();
        duplicate = new RadButton();
        half = new RadButton();
        pdf = new RadButton();
        close = new RadButton();

        preview.Name = "preview";
        preview.Location = new Point(12, 12);
        preview.Size = new Size(678, 540);
        preview.Multiline = true;
        preview.ReadOnly = true;
        preview.ScrollBars = RichTextBoxScrollBars.Both;
        preview.WordWrap = false;
        preview.DetectUrls = false;
        preview.AccessibleName = "Fee receipt preview";
        preview.BackColor = Color.White;
        preview.BorderStyle = BorderStyle.FixedSingle;
        preview.Font = new Font("Segoe UI", 10F);
        preview.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;
        logoPreview.Name = "logoPreview";
        logoPreview.Location = new Point(12, 12);
        logoPreview.Size = new Size(76, 52);
        logoPreview.SizeMode = PictureBoxSizeMode.Zoom;
        logoPreview.AccessibleName = "School logo";
        logoPreview.Visible = false;
        print.Name = "print";
        print.Location = new Point(12, 568);
        print.Size = new Size(88, 32);
        print.Text = "Print";
        print.BackColor = Color.FromArgb(201, 225, 255);
        print.Click += PrintClick;
        print.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        duplicate.Name = "duplicate";
        duplicate.Location = new Point(110, 568);
        duplicate.Size = new Size(137, 32);
        duplicate.Text = "Print with Duplicate";
        duplicate.BackColor = Color.FromArgb(201, 225, 255);
        duplicate.Click += DuplicateClick;
        duplicate.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        half.Name = "half";
        half.Location = new Point(257, 568);
        half.Size = new Size(120, 32);
        half.Text = "Print Half Page";
        half.BackColor = Color.FromArgb(201, 225, 255);
        half.Click += HalfClick;
        half.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        pdf.Name = "pdf";
        pdf.Location = new Point(387, 568);
        pdf.Size = new Size(109, 32);
        pdf.Text = "Save as PDF";
        pdf.BackColor = Color.FromArgb(201, 225, 255);
        pdf.Click += PdfClick;
        pdf.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        close.Name = "close";
        close.Location = new Point(595, 568);
        close.Size = new Size(95, 32);
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        close.Anchor = AnchorStyles.Bottom | AnchorStyles.Right;
        Text = "Fee Receipt";
        ClientSize = new Size(702, 613);
        MinimumSize = new Size(685, 450);
        StartPosition = FormStartPosition.CenterParent;
        CancelButton = close;
        Controls.Add(preview);
        Controls.Add(logoPreview);
        Controls.Add(print);
        Controls.Add(duplicate);
        Controls.Add(half);
        Controls.Add(pdf);
        Controls.Add(close);
        ResumeLayout(false);
    }
}
