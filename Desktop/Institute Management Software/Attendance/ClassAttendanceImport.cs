using System.Globalization;
using ExcelDataReader;
using ExcelDataReader.Exceptions;
using Microsoft.VisualBasic.FileIO;
using static Institute_Management_Software.ClassAttendanceData;

namespace Institute_Management_Software;

internal static class ClassAttendanceImport
{
    internal sealed record Entry(int Row, Scope Scope, DateTime Period, DateValue? Date, MonthValue? Month);
    internal sealed record Result(int RowCount, Entry[] Entries, string[] Errors);

    internal static Result ReadCsv(string path, DateTime[] periods, Scope[] allowed, Scope[] targets)
    {
        try { return Validate(CsvRows(path), periods, allowed, targets); }
        catch (MalformedLineException error)
        {
            throw new InvalidOperationException($"CSV row {error.LineNumber} has invalid quoting.", error);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new InvalidOperationException("Could not read the CSV file. Check that it is still accessible.", error);
        }
    }

    internal static Result ReadWorkbook(string path, DateTime[] periods, Scope[] allowed, Scope[] targets)
    {
        try { return Validate(WorkbookRows(path), periods, allowed, targets); }
        catch (Exception error) when (error is ExcelReaderException or InvalidDataException or System.Xml.XmlException)
        {
            throw new InvalidOperationException("Could not read the Excel workbook. Choose a valid .xlsx or .xls file.", error);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new InvalidOperationException("Could not open the Excel workbook. Check that it is still accessible.", error);
        }
    }

    private static IEnumerable<string[]> CsvRows(string path)
    {
        using var parser = new TextFieldParser(path) { HasFieldsEnclosedInQuotes = true, TrimWhiteSpace = true };
        parser.SetDelimiters(",");
        while (!parser.EndOfData)
        {
            var row = parser.ReadFields();
            if (row != null && row.Any(value => !string.IsNullOrWhiteSpace(value))) yield return row;
        }
    }

    private static IEnumerable<string[]> WorkbookRows(string path)
    {
        using var stream = File.OpenRead(path);
        using var reader = ExcelReaderFactory.CreateReader(stream);
        string[]? header = null;
        while (reader.Read())
        {
            var row = new string[reader.FieldCount];
            for (int i = 0; i < row.Length; i++)
            {
                string column = header == null || i >= header.Length ? "" : header[i];
                row[i] = reader.GetValue(i) switch
                {
                    DateTime date => date.ToString(column switch
                    {
                        "month" => "yyyy-MM",
                        "start_time" or "end_time" => "HH:mm:ss",
                        _ => "yyyy-MM-dd"
                    }, CultureInfo.InvariantCulture),
                    TimeSpan time when time >= TimeSpan.Zero && time < TimeSpan.FromDays(1) =>
                        time.ToString(@"hh\:mm\:ss", CultureInfo.InvariantCulture),
                    object value => (Convert.ToString(value, CultureInfo.InvariantCulture) ?? "").Trim(),
                    _ => ""
                };
            }
            int last = Array.FindLastIndex(row, value => value.Length > 0);
            if (last < 0) continue;
            if (header == null)
            {
                header = row.Take(last + 1).Select(NormalizeHeader).ToArray();
                yield return header;
            }
            else yield return row.Take(Math.Max(last + 1, header.Length)).ToArray();
        }
    }

    private static string NormalizeHeader(string value) => value.Trim().ToLowerInvariant().Replace(' ', '_');

    private static Result Validate(IEnumerable<string[]> source, DateTime[] periods, Scope[] allowed, Scope[] targets)
    {
        using var input = source.GetEnumerator();
        if (!input.MoveNext())
            throw new InvalidOperationException("Include column headers and at least one data row.");
        var header = input.Current.Select(NormalizeHeader).ToArray();
        if (header.Distinct().Count() != header.Length)
            throw new InvalidOperationException("Column headers must be unique.");
        var entries = new List<Entry>();
        var errors = new List<string>();
        var seen = new HashSet<(Scope Scope, DateTime Period, bool Monthly)>();
        int rows = 0;
        while (input.MoveNext())
        {
            if (++rows > 10000) throw new InvalidOperationException("Import at most 10,000 rows.");
            int row = rows + 1;
            var cells = input.Current;
            if (cells.Length != header.Length)
            {
                errors.Add($"Row {row}: Column count differs from the header.");
                continue;
            }
            var values = header.Select((name, index) => (name, value: cells[index])).ToDictionary(pair => pair.name, pair => pair.value);
            string Field(string name) => values.TryGetValue(name, out string? value) ? value : "";
            try
            {
                string type = Field("type").ToLowerInvariant();
                if (type.Length == 0) type = Field("date").Length > 0 ? "date" : "month";
                string course = Field("course");
                var scopes = course.Length == 0 ? targets : [new Scope(course == "Institute" ? "" : course, Field("section"))];
                if (scopes.Length == 0) throw new InvalidOperationException("Select at least one class.");
                foreach (var scope in scopes)
                    if (scope != Institute && !allowed.Contains(scope))
                        throw new InvalidOperationException($"Unknown class or section: {scope.Title}.");

                DateTime period;
                DateValue? date = null;
                MonthValue? month = null;
                if (type is "day" or "date")
                {
                    if (!DateTime.TryParseExact(Field("date"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out period)
                        || !periods.Contains(MonthOf(period)))
                        throw new InvalidOperationException("Date must be valid ISO YYYY-MM-DD within the academic year.");
                    string status = Field("status").ToLowerInvariant().Replace(" day", "");
                    decimal? hours = Number(Field("hours"), "Hours");
                    decimal? periodsCount = Number(Field("periods"), "Periods");
                    if (periodsCount.HasValue && (periodsCount < 0 || periodsCount > 24 || decimal.Truncate(periodsCount.Value) != periodsCount))
                        throw new InvalidOperationException("Periods must be whole numbers from 0 to 24.");
                    string typeValue = Field("holiday_type");
                    string start = Field("start_time"), end = Field("end_time");
                    date = new DateValue(status, hours, (int?)periodsCount, Field("note"), typeValue.Length == 0 ? "Institute" : typeValue,
                        start.Length == 0 ? null : start, end.Length == 0 ? null : end);
                    ValidateDate(date);
                    if (status != "working") date = date with { Hours = 0, Periods = 0, Start = null, End = null };
                }
                else if (type == "month")
                {
                    string field = Field("month");
                    if (!DateTime.TryParseExact(field, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out period))
                        period = periods.FirstOrDefault(item => item.ToString("MMMM", CultureInfo.InvariantCulture) == field);
                    if (!periods.Contains(period)) throw new InvalidOperationException("Month must be YYYY-MM within the academic year.");
                    month = new MonthValue(Number(Field("working"), "Working days", true)!.Value,
                        Number(Field("holidays"), "Holidays", true), Number(Field("hours"), "Hours"));
                    ValidateMonth(period, month);
                }
                else throw new InvalidOperationException("Type must be date or month.");

                var keys = scopes.Select(scope => (scope, period, month != null)).ToArray();
                if (keys.Any(seen.Contains))
                    throw new InvalidOperationException($"Duplicate {type} for {period:yyyy-MM-dd}.");
                foreach (var scope in scopes) entries.Add(new Entry(row, scope, period, date, month));
                seen.UnionWith(keys);
            }
            catch (InvalidOperationException error)
            {
                errors.Add($"Row {row}: {error.Message}");
            }
        }
        if (rows == 0) throw new InvalidOperationException("Include column headers and at least one data row.");
        return new Result(rows, entries.ToArray(), errors.ToArray());
    }

    private static decimal? Number(string value, string label, bool required = false)
    {
        if (value.Length == 0)
        {
            if (required) throw new InvalidOperationException($"{label} is required.");
            return null;
        }
        return decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal number)
            ? number : throw new InvalidOperationException($"{label} must be a number.");
    }
}
