using System.Text;

namespace Institute_Management_Software;

internal static class UiErrorLog
{
    private static readonly object Sync = new();

    internal static string Path { get; } = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "InstituteManagementSoftware", "logs", "ui-errors.log");

    internal static void Write(string source, Exception error)
    {
        try
        {
            string directory = System.IO.Path.GetDirectoryName(Path)!;
            Directory.CreateDirectory(directory);
            string entry = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] {source}\r\n{error}\r\n\r\n";
            lock (Sync) File.AppendAllText(Path, entry, Encoding.UTF8);
        }
        catch
        {
            // Error reporting must never become a second application failure.
        }
    }
}
