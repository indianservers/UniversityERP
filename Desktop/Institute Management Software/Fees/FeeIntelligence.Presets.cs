using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class FeeIntelligencePreset
{
    public string Year { get; set; } = "";
    public string[] Courses { get; set; } = [];
    public string[] Sections { get; set; } = [];
    public string[] Heads { get; set; } = [];
    public string[] Categories { get; set; } = [];
    public string[] Seats { get; set; } = [];
    public string[] Modes { get; set; } = [];
    public string Status { get; set; } = "";
    public string Population { get; set; } = "";
    public string Structure { get; set; } = "";
    public string Group { get; set; } = "";
    public string From { get; set; } = "";
    public string Through { get; set; } = "";
    public string Search { get; set; } = "";
    public bool Exceptions { get; set; }

    internal static string? PathForWorkspace() => WorkspacePath(".dat");

    internal static string? PathForRememberedFilters() => WorkspacePath(".last.dat");

    private static string? WorkspacePath(string extension)
    {
        string? scope = WorkspacePreferences.CurrentScope();
        return scope == null ? null : Path.Combine(Path.GetDirectoryName(scope)!, "FeeIntelligence",
            Path.GetFileNameWithoutExtension(scope) + extension);
    }

    internal static FeeIntelligencePreset? Read(string path)
    {
        if (!File.Exists(path)) return null;
        var bytes = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
        return new JavaScriptSerializer().Deserialize<FeeIntelligencePreset>(Encoding.UTF8.GetString(bytes));
    }

    internal void Save(string path)
    {
        var bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(this));
        var secured = ProtectedData.Protect(bytes, null, DataProtectionScope.CurrentUser);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllBytes(temp, secured);
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        }
        finally { File.Delete(temp); }
    }
}

public sealed partial class FeeIntelligence
{
    private const string PresetDateFormat = "yyyy-MM-dd";

    private void SavePresetClick(object? sender, EventArgs e)
    {
        if (snapshot == null || loading) return;
        if (from.Checked && through.Checked && from.Value.Date > through.Value.Date)
        {
            status.Text = "The From date must be on or before the To date.";
            return;
        }
        try
        {
            string path = FeeIntelligencePreset.PathForWorkspace() ??
                throw new InvalidOperationException("Database settings are required to save a filter preset.");
            CaptureFilters(Choice(year)).Save(path);
            status.Text = "Saved this filter preset on this device for the current workspace.";
        }
        catch (Exception error) when (PresetStorageError(error))
        {
            status.Text = "Unable to save this filter preset. The report is still available.";
        }
    }

    private async void LoadPresetClick(object? sender, EventArgs e)
    {
        if (loading) return;
        FeeIntelligencePreset? preset;
        try
        {
            string path = FeeIntelligencePreset.PathForWorkspace() ??
                throw new InvalidOperationException("Database settings are required to load a filter preset.");
            preset = FeeIntelligencePreset.Read(path);
        }
        catch (Exception error) when (PresetStorageError(error))
        {
            status.Text = "Unable to read the saved filter preset. The report is still available.";
            return;
        }
        if (preset == null)
        {
            status.Text = "No saved filter preset for this workspace.";
            return;
        }
        await LoadAsync(preset.Year, preset);
        if (!IsDisposed && visible != null) status.Text = "Saved filter preset applied. " + status.Text;
    }

    private FeeIntelligencePreset CaptureFilters(string selectedYear) => new()
    {
        Year = selectedYear,
        Courses = Checks(courses), Sections = Checks(section), Heads = Checks(head), Categories = Checks(category),
        Seats = Checks(seat), Modes = Checks(modes), Status = Choice(balance), Population = Choice(population),
        Structure = Choice(structure), Group = Choice(group), From = PresetDate(from), Through = PresetDate(through),
        Search = search.Text, Exceptions = exceptions.Checked
    };

    private static FeeIntelligencePreset? ReadRememberedFilters()
    {
        try
        {
            string? path = FeeIntelligencePreset.PathForRememberedFilters();
            return path == null ? null : FeeIntelligencePreset.Read(path);
        }
        catch (Exception error) when (PresetStorageError(error))
        {
            return null;
        }
    }

    private void RememberAppliedFilters()
    {
        try
        {
            string? path = FeeIntelligencePreset.PathForRememberedFilters();
            // An automatic restore applies the scope to the configured current academic year.
            if (path != null) CaptureFilters("").Save(path);
        }
        catch (Exception error) when (PresetStorageError(error))
        {
            status.Text += " This filter scope could not be remembered.";
        }
    }

    private static bool PresetStorageError(Exception error) => LocalQuery.IsConnectionError(error) ||
        error is CryptographicException or ArgumentException;

    private static string PresetDate(RadDateTimePicker control) =>
        control.Checked ? control.Value.ToString(PresetDateFormat, CultureInfo.InvariantCulture) : "";

    private void RestorePresetFields(FeeIntelligencePreset preset)
    {
        SetChoices(balance, ["Advance", "Settled", "Partial", "Unpaid"], preset.Status);
        SetChoices(population, ["Active + orphan records", "All", "Inactive only"], preset.Population, false);
        SetChoices(structure, ["Standard", "All in one row"], preset.Structure, false);
        SetChoices(group, ["Course", "Section", "Seat type", "Category"], preset.Group, false);
        RestoreDate(from, preset.From);
        RestoreDate(through, preset.Through);
        search.Text = preset.Search;
        exceptions.Checked = preset.Exceptions;
    }

    private static void RestoreDate(RadDateTimePicker control, string value)
    {
        if (DateTime.TryParseExact(value, PresetDateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) &&
            day >= control.MinDate && day <= control.MaxDate)
        {
            control.Value = day;
            control.Checked = true;
        }
        else control.Checked = false;
    }
}
