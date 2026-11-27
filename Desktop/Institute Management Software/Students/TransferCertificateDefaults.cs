using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class TransferCertificateDefaults
{
    internal static readonly (string Key, string Label, int Limit)[] Fields =
    [
        ("conduct", "Conduct", 120), ("mother_tongue", "Mother tongue", 120),
        ("medium_instruction", "Medium of instruction", 120), ("languages_part1", "Languages Part I", 255),
        ("languages_part2", "Languages Part II", 255), ("optional_part3", "Optional subjects Part III", 255),
        ("checked_by", "Checked by", 120), ("principal_label", "Principal label", 180),
        ("note_text", "Certificate note", 1000), ("college_name_place", "College name and place", 255)
    ];

    internal static Dictionary<string, string> Parse(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(json) ?? new(); }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException) { return new(); }
    }
}
