using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class StudentSearchPresets
{
    internal sealed class Preset
    {
        public Preset() { }
        public string Name { get; set; } = "";
        public string Query { get; set; } = "";
        public Dictionary<string, string> Text { get; set; } = new();
        public Dictionary<string, string[]> Choices { get; set; } = new();
    }

    internal static string? PathForDatabase()
    {
        string? scope = WorkspacePreferences.CurrentScope();
        return scope == null ? null : Path.Combine(Path.GetDirectoryName(scope)!, "StudentSearch", Path.GetFileNameWithoutExtension(scope) + ".dat");
    }

    internal static Preset[] Load(string path)
    {
        if (!File.Exists(path)) return [];
        byte[] plain = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
        return new JavaScriptSerializer().Deserialize<Preset[]>(Encoding.UTF8.GetString(plain)) ?? [];
    }

    internal static void Save(string path, Preset[] presets)
    {
        byte[] plain = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(presets));
        byte[] encrypted = ProtectedData.Protect(plain, null, DataProtectionScope.CurrentUser);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllBytes(temp, encrypted);
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        }
        finally { File.Delete(temp); }
    }
}
