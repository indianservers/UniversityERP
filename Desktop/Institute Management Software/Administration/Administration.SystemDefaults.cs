using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class Administration
{
    private bool defaultsLoaded;
    private byte[]? savedProfileLogo;
    private byte[]? stagedProfileLogo;

    private async void SystemDefaultsSelected(object? sender, EventArgs e)
    {
        if (DesignMode || defaultsLoaded || pages.SelectedPage != systemDefaultsPage) return;
        await RunAsync(async () =>
        {
            await RefreshInstituteProfileAsync();
            await RefreshDepartmentsAsync();
            defaultsLoaded = !IsDisposed;
        });
    }

    private async Task RefreshInstituteProfileAsync()
    {
        var profile = await AdministrationDefaultsData.LoadProfileAsync();
        if (IsDisposed) return;

        instituteName.Text = profile?.Name ?? "";
        instituteSubLine.Text = profile?.SubLine ?? "";
        instituteAddress1.Text = profile?.Address1 ?? "";
        instituteAddress2.Text = profile?.Address2 ?? "";
        instituteAddress3.Text = profile?.Address3 ?? "";
        instituteContact.Text = profile?.Contact ?? "";
        instituteReceiptNote.Text = profile?.ReceiptNote ?? "";
        instituteLoginTicker.Text = profile?.LoginTicker ?? "";
        instituteSignatureLeft.Text = profile?.SignatureLeft ?? "";
        instituteSignatureCenter.Text = profile?.SignatureCenter ?? "";
        instituteSignatureRight.Text = profile?.SignatureRight ?? "";
        savedProfileLogo = profile?.Logo;
        stagedProfileLogo = null;
        removeInstituteLogo.Checked = false;
        PreviewInstituteLogo(savedProfileLogo);
        saveProfile.Enabled = true;
        profileStatus.Text = profile?.UpdatedAt is DateTime updated ? $"Last updated: {updated:yyyy-MM-dd HH:mm:ss}" : "";
    }

    private async void SaveInstituteProfileClick(object? sender, EventArgs e)
    {
        var profile = new AdministrationDefaultsData.Profile(
            instituteName.Text.Trim(), instituteSubLine.Text.Trim(), instituteAddress1.Text.Trim(),
            instituteAddress2.Text.Trim(), instituteAddress3.Text.Trim(), instituteContact.Text.Trim(),
            instituteReceiptNote.Text.Trim(), instituteLoginTicker.Text.Trim(), instituteSignatureLeft.Text.Trim(),
            instituteSignatureCenter.Text.Trim(), instituteSignatureRight.Text.Trim(), stagedProfileLogo, null);
        bool clearLogo = removeInstituteLogo.Checked;
        await RunAsync(async () =>
        {
            await AdministrationDefaultsData.SaveProfileAsync(profile, clearLogo);
            await RefreshInstituteProfileAsync();
            if (!IsDisposed) feedback.Text = "Institute profile saved successfully.";
        });
    }

    private void ChooseInstituteLogoClick(object? sender, EventArgs e)
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Choose Institute Logo",
            Filter = "Images (*.png;*.jpg;*.jpeg;*.gif;*.bmp)|*.png;*.jpg;*.jpeg;*.gif;*.bmp|All files (*.*)|*.*"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;

        try
        {
            byte[] bytes = File.ReadAllBytes(dialog.FileName);
            if (!PreviewInstituteLogo(bytes))
            {
                feedback.Text = "Choose a supported image for the institute logo.";
                return;
            }
            stagedProfileLogo = bytes;
            removeInstituteLogo.Checked = false;
            feedback.Text = "";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            feedback.Text = error.Message;
        }
    }

    private void RemoveInstituteLogoChanged(object? sender, EventArgs e)
    {
        if (removeInstituteLogo.Checked) stagedProfileLogo = null;
        PreviewInstituteLogo(removeInstituteLogo.Checked ? null : stagedProfileLogo ?? savedProfileLogo);
    }

    private bool PreviewInstituteLogo(byte[]? bytes)
    {
        Bitmap? image = null;
        if (bytes is { Length: > 0 })
        {
            try
            {
                using var stream = new MemoryStream(bytes);
                using var source = Image.FromStream(stream);
                image = new Bitmap(source);
            }
            catch (ArgumentException)
            {
                return false;
            }
        }

        var previous = instituteLogoPreview.Image;
        instituteLogoPreview.Image = image;
        previous?.Dispose();
        return true;
    }

    private async Task RefreshDepartmentsAsync()
    {
        var rows = await AdministrationDefaultsData.LoadDepartmentsAsync();
        if (!IsDisposed) departmentsGrid.DataSource = rows;
    }

    private async void AddDepartmentClick(object? sender, EventArgs e)
    {
        string department = departmentName.Text.Trim();
        if (department.Length == 0)
        {
            feedback.Text = "Enter a department.";
            departmentName.Focus();
            return;
        }
        await RunAsync(async () =>
        {
            await AdministrationDefaultsData.AddDepartmentAsync(department);
            if (IsDisposed) return;
            departmentName.Clear();
            await RefreshDepartmentsAsync();
            if (!IsDisposed) feedback.Text = "Added successfully";
        });
    }

    private async void DeleteDepartmentClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView row) return;
        if (MessageBox.Show(this, "Are you sure you want to delete this setting? Related data might be affected.",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        string department = LocalQuery.Text(row.Row, "department");
        await RunAsync(async () =>
        {
            await AdministrationDefaultsData.DeleteDepartmentAsync(department);
            await RefreshDepartmentsAsync();
            if (!IsDisposed) feedback.Text = "Deleted successfully";
        });
    }

    private void DisposeInstituteLogo(object? sender, EventArgs e) => instituteLogoPreview.Image?.Dispose();
}
