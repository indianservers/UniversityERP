using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class FacultyDocumentPreview : RadForm
{
    private readonly PictureBox picture = new() { Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, Height = 34, AutoSize = false };
    private MemoryStream? imageStream;
    private RadPdfViewer? pdf;
    private MemoryStream? pdfStream;
    private readonly RadButton download = new() { Text = "Download", Width = 100 };
    private readonly RadButton history = new() { Text = "History", Width = 100 };

    internal FacultyDocumentPreview(DataRow row)
    {
        string filename = LocalQuery.Text(row, "Filename");
        Text = $"Document Preview · {LocalQuery.Text(row, "CertificateId")}";
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(820, 620);
        var title = new RadLabel { Dock = DockStyle.Top, Height = 35, AutoSize = false, Text = LocalQuery.Text(row, "Title") };
        var details = new RadLabel { Dock = DockStyle.Top, Height = 28, AutoSize = false,
            Text = $"{LocalQuery.Text(row, "FacultyName")} · {LocalQuery.Text(row, "Type")} · {LocalQuery.Text(row, "Verification")}" };
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 40, FlowDirection = FlowDirection.RightToLeft };
        var close = new RadButton { Text = "Close", DialogResult = DialogResult.Cancel };
        actions.Controls.AddRange([close, download, history]);
        Controls.AddRange([picture, status, actions, details, title]);
        CancelButton = close;
        download.Click += async (_, _) =>
        {
            download.Enabled = false;
            try { await FacultyDocumentDownload.SaveAsync(this, row, () => true, message => status.Text = message); }
            finally { if (!IsDisposed) download.Enabled = true; }
        };
        history.Click += (_, _) =>
        {
            using var dialog = new FacultyDocumentHistory(LocalQuery.Text(row, "FacultyId"), Convert.ToInt32(row["DocumentId"]),
                LocalQuery.Text(row, "CertificateId"));
            dialog.ShowDialog(this);
        };
        Load += async (_, _) =>
        {
            string extension = Path.GetExtension(filename).ToLowerInvariant();
            if (extension is not (".png" or ".jpg" or ".jpeg" or ".pdf"))
            {
                status.Text = "Download this document to open it with an installed viewer.";
                return;
            }
            status.Text = "Loading document…";
            try
            {
                byte[]? data = await FacultyProfile360Data.ReadDocumentAsync(LocalQuery.Text(row, "FacultyId"), Convert.ToInt32(row["DocumentId"]));
                if (IsDisposed) return;
                if (data is not { Length: > 0 })
                {
                    status.Text = "The saved document has no preview file.";
                    return;
                }
                if (extension == ".pdf")
                {
                    if (!data.AsSpan().StartsWith("%PDF-"u8))
                    {
                        status.Text = "The saved file is not a PDF.";
                        return;
                    }
                    pdfStream = new MemoryStream(data, writable: false);
                    pdf = new RadPdfViewer { Dock = DockStyle.Fill };
                    pdf.DocumentLoaded += (_, _) => { if (!IsDisposed) status.Text = filename; };
                    pdf.DataError += (_, _) => { if (!IsDisposed) status.Text = "The saved PDF could not be previewed."; };
                    picture.Visible = false;
                    Controls.Add(pdf);
                    pdf.SendToBack();
                    pdf.LoadDocument(pdfStream);
                    return;
                }
                imageStream = new MemoryStream(data, writable: false);
                var image = Image.FromStream(imageStream, useEmbeddedColorManagement: false, validateImageData: true);
                if (image.RawFormat.Guid != System.Drawing.Imaging.ImageFormat.Png.Guid &&
                    image.RawFormat.Guid != System.Drawing.Imaging.ImageFormat.Jpeg.Guid)
                {
                    image.Dispose();
                    status.Text = "The saved file is not a PNG or JPEG image.";
                    return;
                }
                picture.Image = image;
                status.Text = filename;
            }
            catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = "The saved document could not be previewed.";
            }
        };
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            picture.Image?.Dispose();
            picture.Image = null;
            imageStream?.Dispose();
            pdf?.Dispose();
            pdfStream?.Dispose();
        }
        base.Dispose(disposing);
    }
}
