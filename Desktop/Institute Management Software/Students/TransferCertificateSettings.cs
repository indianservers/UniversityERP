using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class TransferCertificate
{
    private Dictionary<string, RadTextBox> TemplateDefaults => new()
    {
        ["conduct"] = defaultConduct,
        ["mother_tongue"] = defaultMotherTongue,
        ["medium_instruction"] = defaultMediumInstruction,
        ["languages_part1"] = defaultLanguagesPart1,
        ["languages_part2"] = defaultLanguagesPart2,
        ["optional_part3"] = defaultOptionalPart3,
        ["checked_by"] = defaultCheckedBy,
        ["principal_label"] = defaultPrincipalLabel,
        ["note_text"] = defaultNoteText,
        ["college_name_place"] = defaultCollegeNamePlace,
    };

    private bool settingsBusy;

    private async void SettingsPageChanged(object? sender, EventArgs e)
    {
        if (workspaceTabs.SelectedPage != settingsPage || settingsBusy) return;
        settingsBusy = true;
        saveSettings.Enabled = false;
        try
        {
            var (pattern, blocks, defaults) = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "transfer_certificate_settings", "id_format").ConfigureAwait(false))
                    return (TransferCertificateNumbering.DefaultFormat, false, "");
                var settings = await LocalQuery.ReadAsync(db, """
                    SELECT * FROM transfer_certificate_settings WHERE id=1
                    """).ConfigureAwait(false);
                return settings.Rows.Count == 0 ? (TransferCertificateNumbering.DefaultFormat, false, "") :
                    (LocalQuery.Text(settings.Rows[0], "id_format"), LocalQuery.Amount(settings.Rows[0], "block_fee_dues") == 1,
                    settings.Columns.Contains("defaults_json") ? LocalQuery.Text(settings.Rows[0], "defaults_json") : "");
            });
            if (IsDisposed) return;
            numberFormat.Text = pattern;
            blockFees.IsChecked = blocks;
            var values = TransferCertificateDefaults.Parse(defaults);
            foreach (var entry in TemplateDefaults)
                entry.Value.Text = values.TryGetValue(entry.Key, out var value) ? value : "";
            settingsFeedback.Text = "";
            saveSettings.Enabled = true;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) settingsFeedback.Text = error.Message;
        }
        finally { settingsBusy = false; }
    }

    private async void SaveSettingsClicked(object? sender, EventArgs e)
    {
        if (settingsBusy) return;
        string pattern = numberFormat.Text.Trim();
        if (pattern.Length == 0) pattern = TransferCertificateNumbering.DefaultFormat;
        bool blocks = blockFees.IsChecked;
        string defaults = new JavaScriptSerializer().Serialize(TemplateDefaults.ToDictionary(item => item.Key, item => item.Value.Text));
        settingsBusy = true;
        settingsPanel.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
                using var command = LocalQuery.Command(db, """
                    UPDATE transfer_certificate_settings SET id_format=@format,block_fee_dues=@block,
                        auto_deactivate_student=1,defaults_json=@defaults,updated_by='Desktop operator' WHERE id=1
                    """, ("format", pattern), ("block", blocks ? 1 : 0), ("defaults", defaults));
                return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            });
            if (IsDisposed) return;
            numberFormat.Text = pattern;
            settingsFeedback.Text = "TC settings saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) settingsFeedback.Text = error.Message;
        }
        finally
        {
            settingsBusy = false;
            if (!IsDisposed) settingsPanel.Enabled = true;
        }
    }
}
