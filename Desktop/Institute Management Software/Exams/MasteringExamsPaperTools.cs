using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using static Institute_Management_Software.MasteringExamsData;

namespace Institute_Management_Software;

internal static class MasteringExamsPaperTools
{
    internal sealed record Template(string Name, Paper[] Papers, bool Custom);

    private sealed class StoredPaper
    {
        public string Name { get; set; } = "";
        public int Maximum { get; set; }
        public int Pass { get; set; }
    }

    private static readonly object TemplateLock = new();
    private static readonly Template[] Builtins =
    [
        Builtin("Primary School", "Telugu", "Hindi", "English", "Maths", "EVS", "Computer", "GK", "Drawing"),
        Builtin("Languages and Core Subjects", "Telugu", "Hindi", "English", "Maths", "Science", "Social Studies")
    ];

    internal static Paper[] ParsePastedRows(string text, string defaultMaximum, string defaultPass)
    {
        var lines = Regex.Split(text, @"\r\n|\r|\n").Where(line => !string.IsNullOrWhiteSpace(line)).ToArray();
        if (lines.Length != 0 && Regex.IsMatch(lines[0], @"^\s*(subject|paper)\b.*max", RegexOptions.IgnoreCase))
            lines = lines.Skip(1).ToArray();
        if (lines.Length is < 1 or > 12) throw new InvalidOperationException("Paste between 1 and 12 rows.");

        var result = new Paper[lines.Length];
        for (int index = 0; index < lines.Length; index++)
        {
            string[] cells = lines[index].Split('\t');
            string name = cells[0].Trim();
            var problems = new List<string>();
            if (cells.Length > 3)
                throw new InvalidOperationException($"Row {index + 1}: Use at most three columns: Subject, Max, Pass.");
            if (name.Length == 0) problems.Add("Subject name is required.");
            else if (name.Length > 45) problems.Add("Use 45 characters or fewer.");
            bool hasMax = WholeNumber(cells.Length >= 2 ? cells[1] : defaultMaximum, out int maximum) && maximum > 0;
            if (!hasMax) problems.Add("Enter a positive whole number for max marks.");
            if (!WholeNumber(cells.Length == 3 ? cells[2] : defaultPass, out int pass) || pass < 0)
                problems.Add("Enter a whole number of 0 or more for pass marks.");
            else if (hasMax && pass > maximum) problems.Add("Pass marks cannot exceed maximum marks.");
            if (problems.Count > 0)
                throw new InvalidOperationException($"Row {index + 1}: {string.Join(" ", problems)}");
            result[index] = new Paper(index + 1, name, maximum, pass);
        }
        return result;
    }

    private static bool WholeNumber(string text, out int value)
    {
        value = 0;
        if (!decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal number) &&
            !decimal.TryParse(text, NumberStyles.Float, CultureInfo.CurrentCulture, out number)) return false;
        if (number != decimal.Truncate(number) || number < int.MinValue || number > int.MaxValue) return false;
        value = (int)number;
        return true;
    }

    internal static Template[] LoadTemplates()
    {
        string path = TemplatePath();
        lock (TemplateLock)
        {
            var choices = Builtins.ToDictionary(template => template.Name, StringComparer.Ordinal);
            foreach (var entry in ReadCustom(path))
                choices[entry.Key] = new Template(entry.Key, entry.Value.Select((paper, index) =>
                    new Paper(index + 1, paper.Name, paper.Maximum, paper.Pass)).ToArray(), true);
            return choices.Values.ToArray();
        }
    }

    internal static void SaveTemplate(string name, Paper[] papers)
    {
        string path = TemplatePath();
        lock (TemplateLock)
        {
            var custom = ReadCustom(path);
            custom[name] = papers.Select(paper => new StoredPaper { Name = paper.Name, Maximum = paper.Maximum, Pass = paper.Pass }).ToArray();
            WriteCustom(path, custom);
        }
    }

    internal static void RemoveTemplate(string name)
    {
        string path = TemplatePath();
        lock (TemplateLock)
        {
            var custom = ReadCustom(path);
            if (!custom.Remove(name)) throw new InvalidOperationException("Choose one of your custom templates to remove.");
            WriteCustom(path, custom);
        }
    }

    private static string TemplatePath()
    {
        string scope = WorkspacePreferences.CurrentScope() ?? throw new InvalidOperationException("Template storage is unavailable.");
        return Path.ChangeExtension(scope, ".exam-paper-templates.json");
    }

    private static Dictionary<string, StoredPaper[]> ReadCustom(string path)
    {
        try
        {
            return File.Exists(path)
                ? new JavaScriptSerializer().Deserialize<Dictionary<string, StoredPaper[]>>(File.ReadAllText(path)) ?? new()
                : new();
        }
        catch (ArgumentException error) { throw new InvalidOperationException("Could not read saved subject templates.", error); }
    }

    private static void WriteCustom(string path, Dictionary<string, StoredPaper[]> custom)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, new JavaScriptSerializer().Serialize(custom));
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
        finally { File.Delete(temporary); }
    }

    private static Template Builtin(string name, params string[] subjects) =>
        new(name, subjects.Select((subject, index) => new Paper(index + 1, subject, 100, 35)).ToArray(), false);
}
