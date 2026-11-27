using System.Globalization;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static class FeeData
{
    internal static string Value(FeeRow row, string key)
    {
        if (!row.TryGetValue(key, out object? value))
            return "";
        return value is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
    }

    internal static decimal Amount(FeeRow row, string key) =>
        decimal.TryParse(Value(row, key), NumberStyles.Float, CultureInfo.InvariantCulture, out decimal amount) ? amount : 0m;

    internal static bool Flag(FeeRow row, string key) =>
        string.Equals(Value(row, key), "true", StringComparison.OrdinalIgnoreCase) || Amount(row, key) != 0;

    internal static DateTime? PaymentDate(FeeRow row)
    {
        string value = Value(row, "On_Date").Trim();
        if (value.Length > 10)
            value = value.Substring(0, 10);
        return DateTime.TryParseExact(value, ["yyyy-MM-dd", "dd-MM-yyyy", "dd/MM/yyyy"],
            CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime date) ? date : null;
    }

    internal static FeeRow Record(FeeRow row, string key) =>
        row.TryGetValue(key, out var value) && value is FeeRow record ? record : new();

    internal static FeeRow[] Rows(FeeRow row, string key) =>
        row.TryGetValue(key, out var value) && value is FeeRow[] records ? records : [];

    internal static string[] Options(FeeRow row, string key) =>
        row.TryGetValue(key, out var value) && value is string[] options ? options : [];
}
