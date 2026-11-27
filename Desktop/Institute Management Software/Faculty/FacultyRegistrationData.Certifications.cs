namespace Institute_Management_Software;

internal static partial class FacultyRegistrationData
{
    internal sealed record Credential(string Name, string Category, string Issuer, string CredentialId,
        string IssueDate, string ExpiryDate, string Url, string Skills, string Description)
    {
        public string ExpiryStatus => ExpiryDate.Length == 0 ? "Non-expiring" :
            string.CompareOrdinal(ExpiryDate, DateTime.Today.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)) < 0
                ? "Expired" : "Valid until " + ExpiryDate;
    }

    private static object CredentialMetadata(Credential[] records) => records.Select(row => new
    {
        name = row.Name, category = row.Category, issuer = row.Issuer, credential_id = row.CredentialId,
        issue_date = row.IssueDate, expiry_date = row.ExpiryDate, url = row.Url,
        skills = row.Skills, description = row.Description
    }).ToArray();

    internal static string? CredentialError(Credential row)
    {
        if (row.Name.Length == 0)
            return "Certificate Name is required.";
        if (row.IssueDate.Length > 0 && row.ExpiryDate.Length > 0 &&
            string.CompareOrdinal(row.ExpiryDate, row.IssueDate) < 0)
            return "Expiry must follow the issue date.";
        if (row.Url.Length > 0 && !IsWebAddress(row.Url))
            return "Use an http:// or https:// Verification URL.";
        return null;
    }
}
