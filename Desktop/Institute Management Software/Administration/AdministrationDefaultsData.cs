using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class AdministrationDefaultsData
{
    internal sealed record Profile(
        string Name, string SubLine, string Address1, string Address2, string Address3,
        string Contact, string ReceiptNote, string LoginTicker, string SignatureLeft,
        string SignatureCenter, string SignatureRight, byte[]? Logo, DateTime? UpdatedAt);

    internal static Task<Profile?> LoadProfileAsync() => LocalQuery.RunAsync(async db =>
    {
        bool hasTicker = await LocalQuery.HasColumnAsync(db, "school_profile", "login_ticker_text").ConfigureAwait(false);
        string ticker = hasTicker ? "login_ticker_text" : "NULL AS login_ticker_text";
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT school_name, sub_line, address_line1, address_line2, address_line3, contact_info,
                receipt_note, {ticker}, signature_left, signature_center, signature_right, logo, updated_at
            FROM school_profile WHERE id = 1
            """).ConfigureAwait(false);
        if (rows.Rows.Count == 0) return null;
        var row = rows.Rows[0];
        return new Profile(LocalQuery.Text(row, "school_name"), LocalQuery.Text(row, "sub_line"),
            LocalQuery.Text(row, "address_line1"), LocalQuery.Text(row, "address_line2"), LocalQuery.Text(row, "address_line3"),
            LocalQuery.Text(row, "contact_info"), LocalQuery.Text(row, "receipt_note"), LocalQuery.Text(row, "login_ticker_text"),
            LocalQuery.Text(row, "signature_left"), LocalQuery.Text(row, "signature_center"), LocalQuery.Text(row, "signature_right"),
            row["logo"] as byte[], row["updated_at"] is DateTime timestamp ? timestamp : null);
    });

    internal static Task SaveProfileAsync(Profile profile, bool clearLogo) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "school_profile", "login_ticker_text").ConfigureAwait(false))
        {
            using var addTicker = LocalQuery.Command(db, "ALTER TABLE school_profile ADD COLUMN login_ticker_text TEXT");
            try
            {
                await addTicker.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            catch (MySqlException error) when (error.Number == 1060)
            {
                // Another session added the column after the schema check.
            }
        }

        using var command = LocalQuery.Command(db, """
            INSERT INTO school_profile (id, school_name, sub_line, address_line1, address_line2, address_line3,
                contact_info, receipt_note, login_ticker_text, signature_left, signature_center, signature_right, logo)
            VALUES (1, @name, @subLine, @address1, @address2, @address3, @contact, @receiptNote,
                @loginTicker, @signatureLeft, @signatureCenter, @signatureRight, @logo)
            ON DUPLICATE KEY UPDATE school_name = @name, sub_line = @subLine, address_line1 = @address1,
                address_line2 = @address2, address_line3 = @address3, contact_info = @contact,
                receipt_note = @receiptNote, login_ticker_text = @loginTicker, signature_left = @signatureLeft,
                signature_center = @signatureCenter, signature_right = @signatureRight,
                logo = CASE WHEN @logo IS NOT NULL OR @clearLogo THEN @logo ELSE logo END
            """, ("name", profile.Name), ("subLine", profile.SubLine), ("address1", profile.Address1), ("address2", profile.Address2),
            ("address3", profile.Address3), ("contact", profile.Contact), ("receiptNote", profile.ReceiptNote),
            ("loginTicker", profile.LoginTicker), ("signatureLeft", profile.SignatureLeft),
            ("signatureCenter", profile.SignatureCenter), ("signatureRight", profile.SignatureRight),
            ("logo", (object?)profile.Logo ?? DBNull.Value), ("clearLogo", clearLogo));
        return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    });

    internal static Task<DataTable> LoadDepartmentsAsync() => LocalQuery.RunAsync(db =>
        LocalQuery.ReadAsync(db, "SELECT department FROM primarydata_departments ORDER BY department"));

    internal static Task AddDepartmentAsync(string name) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "INSERT INTO primarydata_departments (department) VALUES (@name)", ("name", name));
        try
        {
            return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This department already exists.", error);
        }
    });

    internal static Task DeleteDepartmentAsync(string name) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "DELETE FROM primarydata_departments WHERE department = @name", ("name", name));
        return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    });
}
