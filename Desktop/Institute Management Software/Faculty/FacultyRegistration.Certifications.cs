namespace Institute_Management_Software;

public sealed partial class FacultyRegistration
{
    private readonly List<FacultyRegistrationData.Credential> credentialRecords = [];
    private int credentialEditIndex = -1;
    private static readonly FacultyRegistrationData.Credential EmptyCredential =
        new("", "", "", "", "", "", "", "", "");

    private FacultyRegistrationData.Credential ReadCredential() => new(
        Value(credentialName), credentialCategory.SelectedIndex <= 0 ? "" : Value(credentialCategory),
        Value(credentialIssuer), Value(credentialCredentialId), DateText(credentialIssueDate),
        DateText(credentialExpiryDate), Value(credentialUrl), Value(credentialSkills), Value(credentialDescription));

    private void AddCredential(object? sender, EventArgs e)
    {
        var row = ReadCredential();
        if (FacultyRegistrationData.CredentialError(row) is { } error)
        {
            status.Text = error;
            return;
        }
        if (credentialEditIndex >= 0)
            credentialRecords[credentialEditIndex] = row;
        else
        {
            if (credentialRecords.Count >= 500)
            {
                status.Text = "A faculty profile can have up to 500 certifications.";
                return;
            }
            credentialRecords.Add(row);
        }
        BindCredentials();
        ResetCredential();
        dirty = true;
        status.Text = "Certificate ready to save.";
    }

    private void EditCredential(object? sender, EventArgs e)
    {
        if (credentialsGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Credential row)
        {
            status.Text = "Select a certificate to edit.";
            return;
        }
        credentialEditIndex = credentialRecords.FindIndex(item => ReferenceEquals(item, row));
        credentialName.Text = row.Name;
        credentialCategory.SelectedIndex = Math.Max(0, credentialCategory.FindStringExact(row.Category));
        credentialIssuer.Text = row.Issuer;
        credentialCredentialId.Text = row.CredentialId;
        credentialIssueDate.NullableValue = ParseExperienceDate(row.IssueDate);
        credentialExpiryDate.NullableValue = ParseExperienceDate(row.ExpiryDate);
        credentialUrl.Text = row.Url;
        credentialSkills.Text = row.Skills;
        credentialDescription.Text = row.Description;
        credentialAdd.Text = "Apply Changes";
    }

    private void RemoveCredential(object? sender, EventArgs e)
    {
        if (credentialsGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Credential row)
        {
            status.Text = "Select a certificate to remove.";
            return;
        }
        int index = credentialRecords.FindIndex(item => ReferenceEquals(item, row));
        if (index < 0)
            return;
        credentialRecords.RemoveAt(index);
        BindCredentials();
        ResetCredential();
        dirty = true;
        status.Text = "Certificate removed from this registration.";
    }

    private void ClearCredential(object? sender, EventArgs e) => ResetCredential();

    private void BindCredentials() => credentialsGrid.DataSource = credentialRecords.ToArray();

    private void ResetCredential()
    {
        foreach (var input in new[] { credentialName, credentialIssuer, credentialCredentialId,
            credentialUrl, credentialSkills, credentialDescription })
            input.Clear();
        credentialIssueDate.NullableValue = null;
        credentialExpiryDate.NullableValue = null;
        credentialCategory.SelectedIndex = 0;
        credentialEditIndex = -1;
        credentialAdd.Text = "Add Certificate";
    }
}
