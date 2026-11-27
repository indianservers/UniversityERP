using Microsoft.VisualBasic.FileIO;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class LocalSetupForm : RadForm
{
    private readonly string step;
    private readonly RadTextBox first = new() { Dock = DockStyle.Top, MaxLength = 255 };
    private readonly RadTextBox second = new() { Dock = DockStyle.Top, MaxLength = 45 };
    private readonly RadButton save = new() { Text = "Save", Dock = DockStyle.Top };
    private readonly RadLabel feedback = new() { Dock = DockStyle.Fill };

    public LocalSetupForm(string step)
    {
        this.step = step;
        Text = step == "year" ? "Set Academic Year" : step == "class" ? "Add Class and Section" : "Import Students";
        ClientSize = new Size(570, 220);
        var content = new Panel { Dock = DockStyle.Fill, Padding = new Padding(16) };
        Controls.Add(content);
        content.Controls.Add(feedback);
        content.Controls.Add(save);
        if (step == "class")
        {
            content.Controls.Add(second);
            content.Controls.Add(Label("Section"));
        }
        if (step != "import") content.Controls.Add(first);
        content.Controls.Add(Label(step switch
        {
            "year" => "Academic year (for example 2026-27)",
            "class" => "Class or course",
            _ => "CSV headers: StudentId, AdmissionNo, Name, Course, Section"
        }));
        if (step == "import") save.Text = "Choose CSV and import";
        save.Click += async (_, _) => await SaveAsync();
    }

    private static RadLabel Label(string text) => new() { Dock = DockStyle.Top, Text = text };

    private async Task SaveAsync()
    {
        string value = first.Text.Trim();
        string section = second.Text.Trim();
        string? path = null;
        if (step == "import")
        {
            using var picker = new OpenFileDialog { Filter = "CSV files (*.csv)|*.csv", CheckFileExists = true };
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            path = picker.FileName;
        }
        else if (step == "year" ? value.Length is 0 or > 25 : value.Length is 0 or > 45 || section.Length == 0)
        {
            feedback.Text = "Enter valid details before saving.";
            return;
        }

        save.Enabled = false;
        try
        {
            var settings = DatabaseSettings.Load();
            Task<int> SaveDataAsync() => Task.Run(() => SaveData(settings, step, value, section, path));
            int count = MdiParent is MainWindow workspace
                ? await workspace.WithProgressAsync("Saving local setup…", SaveDataAsync)
                : await SaveDataAsync();
            if (!IsDisposed) feedback.Text = step == "import" ? $"Imported {count:N0} students." : "Saved successfully.";
            if (MdiParent is MainWindow owner && owner.MdiChildren.OfType<DashboardForm>().FirstOrDefault() is DashboardForm dashboard)
                await dashboard.RefreshDashboardAsync(null);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is MalformedLineException)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) save.Enabled = true;
        }
    }

    internal static int SaveData(DatabaseSettings settings, string step, string value, string section, string? path)
    {
        var students = path == null ? [] : ReadCsv(path);
        using var db = settings.CreateConnection();
        db.Open();
        using var transaction = db.BeginTransaction(System.Data.IsolationLevel.Serializable);

        MySqlCommand Command(string sql, params (string Name, object Value)[] arguments)
        {
            var command = LocalQuery.Command(db, sql, arguments);
            command.Transaction = transaction;
            return command;
        }
        void Execute(string sql, params (string Name, object Value)[] args)
        {
            using var command = Command(sql, args);
            command.ExecuteNonQuery();
        }

        if (step == "year")
        {
            Execute("INSERT IGNORE INTO academicyears (AcademicYears) VALUES (@year)", ("year", value));
            Execute("DELETE FROM academicyear WHERE AcademicYear <> @year", ("year", value));
            Execute("INSERT IGNORE INTO academicyear (AcademicYear) VALUES (@year)", ("year", value));
        }
        else if (step == "class")
        {
            Execute("""
                INSERT INTO primarydata_courses (ID,Course,`Show`)
                SELECT COALESCE(MAX(ID),0)+1,@course,1 FROM primarydata_courses
                HAVING SUM(CASE WHEN Course=@course THEN 1 ELSE 0 END)=0 OR COUNT(*)=0
                """, ("course", value));
            Execute("UPDATE primarydata_courses SET `Show`=1 WHERE Course=@course", ("course", value));
            Execute("""
                INSERT INTO primarydata_sections (ID,Course,Section)
                SELECT COALESCE(MAX(ID),0)+1,@course,@section FROM primarydata_sections
                HAVING SUM(CASE WHEN Course=@course AND Section=@section THEN 1 ELSE 0 END)=0 OR COUNT(*)=0
                """, ("course", value), ("section", section));
        }
        else
        {
            foreach (var row in students)
            {
                using var target = Command("SELECT COUNT(*) FROM primarydata_sections WHERE Course=@course AND Section=@section",
                    ("course", row[3]), ("section", row[4]));
                if (Convert.ToInt32(target.ExecuteScalar()) == 0)
                    throw new InvalidOperationException($"Add class {row[3]} and section {row[4]} before importing.");
                using var existing = Command("SELECT COUNT(*) FROM studfulldetails WHERE Stud_ID=@id OR AdmnNo=@admission",
                    ("id", row[0]), ("admission", row[1]));
                if (Convert.ToInt32(existing.ExecuteScalar()) > 0)
                    throw new InvalidOperationException($"Student ID or admission number already exists for {row[1]}.");
                Execute("""
                    INSERT INTO studfulldetails(Stud_ID,AdmnNo,Stud_Name,Course,Section)
                    VALUES(@id,@admission,@name,@course,@section)
                    """, ("id", row[0]), ("admission", row[1]), ("name", row[2]), ("course", row[3]), ("section", row[4]));
            }
        }

        transaction.Commit();
        return students.Count;
    }

    private static List<string[]> ReadCsv(string path)
    {
        using var parser = new TextFieldParser(path) { HasFieldsEnclosedInQuotes = true };
        parser.SetDelimiters(",");
        string[] expected = ["StudentId", "AdmissionNo", "Name", "Course", "Section"];
        if (!(parser.ReadFields() ?? []).SequenceEqual(expected, StringComparer.OrdinalIgnoreCase))
            throw new FormatException("CSV must start with: StudentId,AdmissionNo,Name,Course,Section");
        var rows = new List<string[]>();
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var admissions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        while (!parser.EndOfData)
        {
            var fields = (parser.ReadFields() ?? []).Select(field => field.Trim()).ToArray();
            if (fields.Length != 5 || fields.Any(field => field.Length is 0 or > 45))
                throw new FormatException($"Data row {rows.Count + 1} requires five values of 1–45 characters.");
            if (!ids.Add(fields[0]) || !admissions.Add(fields[1]))
                throw new FormatException($"Duplicate student ID or admission number on data row {rows.Count + 1}.");
            rows.Add(fields);
        }
        if (rows.Count == 0) throw new FormatException("The CSV has no student rows.");
        return rows;
    }
}
