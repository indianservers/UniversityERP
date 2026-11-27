namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private const string BrandingField = "desktopSchoolBranding";
    private static readonly string[] BrandingImageFields = ["logo", "signature", "seal"];
    private static readonly string[] BrandingTextFields = ["school_name", "sub_line", "address_line1", "address_line2",
        "address_line3", "contact_info", "email", "website", "affiliation_no", "principal_name", "principal_designation",
        "signature_center", "place_of_issue"];

    private Dictionary<string, object>? CaptureIssuedDesign()
    {
        if (templateDocument == null || !linkBranding || linkedSchool == null) return templateDocument;
        var branding = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
        foreach (string key in BrandingImageFields)
            if (SchoolImage(key) is { Length: > 0 } image) branding[key] = Convert.ToBase64String(image);
        foreach (string key in BrandingTextFields)
            if (SchoolText(key) is { Length: > 0 } text) branding[key] = text;
        return new Dictionary<string, object>(templateDocument) { [BrandingField] = branding };
    }

    internal bool LoadHistoricalCertificate(string id, Dictionary<string, object> design, Dictionary<string, string> fields)
    {
        historicalCertificateId = id;
        if (!LoadDesign(id, design, null, "", 0, false)) return false;
        if (design.TryGetValue(BrandingField, out object? archived) && archived is Dictionary<string, object> branding)
        {
            savedBranding = new Dictionary<string, object>(branding, StringComparer.OrdinalIgnoreCase);
            savedBrandingImages = new(StringComparer.OrdinalIgnoreCase);
            foreach (string key in BrandingImageFields)
            {
                string encoded = Value(savedBranding, key);
                if (encoded.Length == 0) continue;
                try { savedBrandingImages.Add(key, Convert.FromBase64String(encoded)); }
                catch (FormatException) { }
            }
        }
        else linkBranding = false;
        mergedFields = fields;
        studentSearch.Visible = recipientCourse.Visible = recipientSection.Visible = findStudent.Visible =
            moreRecipients.Visible = studentPicker.Visible = previewInputs.Visible = issueCertificate.Visible =
            reviewRecipients.Visible = false;
        lookup.Height = 31;
        lookupStatus.Text = id;
        exportPdf.Text = "Download issued PDF";
        exportPdf.Enabled = true;
        Text = $"Issued Certificate — {id}";
        return true;
    }
}
