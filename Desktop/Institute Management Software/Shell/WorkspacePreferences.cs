using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal sealed class WorkspacePreferences
{
    private string? filePath;
    internal string? Scope => filePath;
    public string[] Pins { get; set; } = [nameof(FeePayment), nameof(SearchStudent), nameof(ClassAttendance), nameof(MasteringMarks)];
    public string[] AdvancedDashboardPins { get; set; } = [];
    public string[] StudentOperationsPins { get; set; } = [nameof(FeePayment), nameof(SearchStudent), nameof(StudentAttendance), nameof(AddStudent)];
    public DashboardLink[] Recent { get; set; } = [];
    public string Year { get; set; } = "";
    public Dictionary<string, Dictionary<string, string>> GrievanceFilters { get; set; } = new(StringComparer.Ordinal);

    public static WorkspacePreferences Load() => Load(CurrentScope());

    internal static WorkspacePreferences Load(string? path)
    {
        try
        {
            var result = File.Exists(path)
                ? new JavaScriptSerializer().Deserialize<WorkspacePreferences>(File.ReadAllText(path!)) ?? new()
                : new WorkspacePreferences();
            result.filePath = path;
            return result;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            return new WorkspacePreferences { filePath = path };
        }
    }

    public void Save()
    {
        string path = filePath ?? throw new InvalidOperationException("Database settings are required to save workspace preferences.");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temp, new JavaScriptSerializer().Serialize(this));
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        }
        finally
        {
            File.Delete(temp);
        }
    }

    internal static string? CurrentScope()
    {
        try { return FilePath(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { return null; }
    }

    private static string FilePath()
    {
        var database = DatabaseSettings.Load();
        using var sha = SHA256.Create();
        string id = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(
            $"{database.Host.ToLowerInvariant()}:{database.Port}/{database.Database}/{database.Username}"))).Replace("-", "");
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Institute Management Software", "Workspace", id + ".json");
    }
}
