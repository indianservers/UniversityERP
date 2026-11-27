using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed class DatabaseSettings(string host, uint port, string database, string username, string password)
{
    public string Host { get; } = host;
    public uint Port { get; } = port;
    public string Database { get; } = database;
    public string Username { get; } = username;
    public string Password { get; } = password;

    private static readonly string FilePath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Institute Management Software", ".env");

    public static DatabaseSettings Load()
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        if (File.Exists(FilePath))
        {
            foreach (string line in File.ReadLines(FilePath))
            {
                string[] parts = line.Split(['='], 2);
                if (parts.Length == 2 && !parts[0].TrimStart().StartsWith("#", StringComparison.Ordinal))
                {
                    values[parts[0].Trim()] = parts[1];
                }
            }
        }

        string Read(string key, string fallback = "") =>
            values.TryGetValue(key, out string? value) ? value : fallback;

        if (!uint.TryParse(Read("MYSQL_PORT", "3306"), out uint port)
            || port is 0 or > 65535)
        {
            throw new FormatException("Set MYSQL_PORT to a number between 1 and 65535.");
        }

        return new DatabaseSettings(Read("MYSQL_HOST", "127.0.0.1"), port,
            Read("MYSQL_DATABASE", "management_software"), Read("MYSQL_USER"), Read("MYSQL_PASSWORD"));
    }

    public MySqlConnection CreateConnection()
    {
        var builder = new MySqlConnectionStringBuilder
        {
            Server = Host,
            Port = Port,
            Database = Database,
            UserID = Username,
            Password = Password,
            ConnectionTimeout = 5
        };
        return new MySqlConnection(builder.ConnectionString);
    }

    public void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
        string temporaryPath = FilePath + "." + Guid.NewGuid().ToString("N");
        try
        {
            File.WriteAllLines(temporaryPath,
            [
                $"MYSQL_HOST={Host}",
                $"MYSQL_PORT={Port}",
                $"MYSQL_DATABASE={Database}",
                $"MYSQL_USER={Username}",
                $"MYSQL_PASSWORD={Password}"
            ]);
            if (File.Exists(FilePath))
            {
                File.Replace(temporaryPath, FilePath, null);
            }
            else
            {
                File.Move(temporaryPath, FilePath);
            }
        }
        finally
        {
            File.Delete(temporaryPath);
        }
    }
}
