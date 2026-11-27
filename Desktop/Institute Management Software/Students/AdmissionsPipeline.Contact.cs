using System.Data;
using System.Diagnostics;
using System.Net.Mail;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private void SetContactActions(DataRow? row)
    {
        string primary = row == null ? "" : Value(row, "primary_phone");
        string phone = AdmissionsLeadData.Phone(primary.Length != 0 || row == null ? primary : Value(row, "alternate_phone"));
        string email = row == null ? "" : Value(row, "email").Trim();

        SetContactLink(callLead, phone.Length == 0 ? null : new Uri($"tel:{phone}"));
        SetContactLink(whatsappLead, phone.Length == 0 ? null : new Uri($"https://wa.me/91{phone}"));
        SetContactLink(smsLead, phone.Length == 0 ? null : new Uri($"sms:{phone}"));
        SetContactLink(emailLead, EmailLink(email));
    }

    private static Uri? EmailLink(string email)
    {
        if (email.Length == 0) return null;
        try
        {
            var address = new MailAddress(email);
            if (address.Address != email) return null;
            return new Uri("mailto:" + Uri.EscapeDataString(address.Address).Replace("%40", "@"));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private void SetContactLink(RadButton button, Uri? link)
    {
        button.Tag = link;
        button.Enabled = apply.Enabled && link != null;
    }

    private void ContactLeadClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled || sender is not RadButton { Enabled: true, Tag: Uri link } button) return;
        try
        {
            using var process = Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
        }
        catch (System.ComponentModel.Win32Exception)
        {
            feedback.Text = $"Windows could not open an app for {button.Text}.";
        }
    }
}
