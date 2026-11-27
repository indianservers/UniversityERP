using System.Diagnostics;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class HallTickets
{
    internal static Uri ParentTicketUri(string schoolAddress, string exam, string year)
    {
        if (string.IsNullOrWhiteSpace(exam) || string.IsNullOrWhiteSpace(year))
            throw new InvalidOperationException("The saved batch must have an examination and academic year.");
        return HostedExamWorkspace.WorkspaceUri(schoolAddress,
            $"ParentDashboard.html?hall_ticket_exam={Uri.EscapeDataString(exam)}&hall_ticket_year={Uri.EscapeDataString(year)}");
    }

    private void SharePortalClick(object? sender, EventArgs e)
    {
        if (current?.Batch is not { } batch || current.Tickets.Length == 0) return;
        using var dialog = new RadForm
        {
            Text = "Share through Parent Portal", ClientSize = new Size(660, 242),
            StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog,
            MinimizeBox = false, MaximizeBox = false
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(16), ColumnCount = 1, RowCount = 5 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 23));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 45));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var address = new RadTextBox { Dock = DockStyle.Fill, AccessibleName = "School ERP web address", MaxLength = 2048,
            NullText = "https://school.example.com/" };
        var status = new RadLabel { Dock = DockStyle.Fill, AutoSize = false };
        var copy = new RadButton { Text = "Copy portal link", Width = 145 };
        var open = new RadButton { Text = "Open portal", Width = 125 };
        var cancel = new RadButton { Text = "Close", DialogResult = DialogResult.Cancel };
        var tools = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(0, 6, 0, 0) };
        tools.Controls.AddRange([copy, open, cancel]);
        layout.Controls.Add(new Label { Dock = DockStyle.Fill, Text =
            $"Share access for {batch.Exam} · {batch.Year}. Parents sign in and select their linked student. The link contains no student details." }, 0, 0);
        layout.Controls.Add(new RadLabel { Text = "School ERP web address", Dock = DockStyle.Fill }, 0, 1);
        layout.Controls.Add(address, 0, 2);
        layout.Controls.Add(tools, 0, 3);
        layout.Controls.Add(status, 0, 4);
        dialog.Controls.Add(layout);
        dialog.AcceptButton = copy;
        dialog.CancelButton = cancel;

        try { address.Text = HostedExamWorkspace.SavedAddress(); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
        void Share(Action<Uri> action, string message)
        {
            try
            {
                action(ParentTicketUri(address.Text, batch.Exam, batch.Year));
                status.Text = message;
            }
            catch (Exception error) when (error is InvalidOperationException or UriFormatException
                or System.Runtime.InteropServices.ExternalException)
            {
                status.Text = error.Message;
            }
        }
        copy.Click += (_, _) => Share(link => Clipboard.SetText(link.AbsoluteUri), "Parent Portal link copied.");
        open.Click += (_, _) => Share(link => Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true }),
            "Opened the Parent Portal in your browser.");
        dialog.ShowDialog(this);
    }
}
