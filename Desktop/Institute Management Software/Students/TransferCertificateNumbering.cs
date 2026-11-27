using System.Globalization;
using System.Text.RegularExpressions;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class TransferCertificateNumbering
{
    internal const string DefaultFormat = "TC-{year}-{seq:05d}";

    private static readonly Regex Tokens = new(
        @"\{\{|\}\}|\{(?<name>year|academic_year|seq)(?::(?<format>[^{}]+))?\}|[{}]",
        RegexOptions.CultureInvariant);

    internal static async Task<string> NextOriginalAsync(MySqlConnection db, MySqlTransaction transaction,
        string academicYear)
    {
        using var settings = LocalQuery.Command(db, "SELECT id_format FROM transfer_certificate_settings WHERE id=1 FOR UPDATE");
        settings.Transaction = transaction;
        string pattern = Convert.ToString(await settings.ExecuteScalarAsync().ConfigureAwait(false)) ?? DefaultFormat;
        int year = DateTime.Today.Year;
        using var count = LocalQuery.Command(db, """
            SELECT COUNT(*) FROM transfer_certificate_records
            WHERE COALESCE(is_duplicate,0)=0 AND YEAR(issued_at)=@year
            """, ("year", year));
        count.Transaction = transaction;
        int sequence = checked(Convert.ToInt32(await count.ExecuteScalarAsync().ConfigureAwait(false)) + 1);
        using var check = LocalQuery.Command(db,
            "SELECT certificate_id FROM transfer_certificate_records WHERE certificate_id=@id LIMIT 1", ("id", ""));
        check.Transaction = transaction;
        string? previous = null;
        for (;; sequence = checked(sequence + 1))
        {
            string candidate = Format(pattern, year, academicYear, sequence);
            if (candidate == previous)
            {
                pattern = DefaultFormat;
                candidate = Format(pattern, year, academicYear, sequence);
            }
            check.Parameters["@id"].Value = candidate;
            if (await check.ExecuteScalarAsync().ConfigureAwait(false) is null) return candidate;
            previous = candidate;
        }
    }

    internal static string Format(string pattern, int year, string academicYear, int sequence)
    {
        string calendarYear = year.ToString(CultureInfo.InvariantCulture);
        string fallback = $"TC-{calendarYear}-{sequence.ToString("D5", CultureInfo.InvariantCulture)}";
        if (string.IsNullOrWhiteSpace(pattern)) return fallback;
        bool invalid = false;
        string result = Tokens.Replace(pattern.Trim(), token =>
        {
            if (token.Value is "{{" or "}}") return token.Value.Substring(0, 1);
            string name = token.Groups["name"].Value;
            string format = token.Groups["format"].Value;
            if (name == "seq" && (format.Length == 0 || format == "d"))
                return sequence.ToString(CultureInfo.InvariantCulture);
            if (name == "seq" && format.Length > 2 && format[0] == '0' && format.EndsWith("d", StringComparison.Ordinal) &&
                int.TryParse(format.Substring(1, format.Length - 2), NumberStyles.None, CultureInfo.InvariantCulture,
                    out int width) && width is >= 1 and <= 80)
                return sequence.ToString($"D{width}", CultureInfo.InvariantCulture);
            if (format.Length == 0 && name == "year") return calendarYear;
            if (format.Length == 0 && name == "academic_year")
                return academicYear.Length == 0 ? calendarYear : academicYear;
            invalid = true;
            return "";
        });
        if (invalid || result.Length is 0 or > 80) return fallback;
        return result;
    }
}
