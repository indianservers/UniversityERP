using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class AdministrationData
{
    public static Task<(DataTable Banks, DataTable Groups, DataTable Subgroups)> LoadFinanceAsync() =>
        LocalQuery.RunAsync(async db =>
        {
            var banks = await LocalQuery.ReadAsync(db,
                "SELECT Bank FROM primarydata_bankslist ORDER BY Bank").ConfigureAwait(false);
            var groups = await LocalQuery.ReadAsync(db,
                "SELECT id AS GroupName FROM fees_misli_groupheaders ORDER BY id").ConfigureAwait(false);
            var subgroups = await LocalQuery.ReadAsync(db, """
                SELECT id AS ID, `Group` AS GroupName, SubGroup, Amount
                FROM fees_misli_subgroupheaders ORDER BY id
                """).ConfigureAwait(false);
            return (banks, groups, subgroups);
        });

    public static Task AddBankAsync(string bank) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO primarydata_bankslist (Bank) VALUES (@bank)",
                ("bank", bank)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This bank already exists.", error);
        }
    });

    public static Task AddMiscFeeGroupAsync(string group) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO fees_misli_groupheaders (id) VALUES (@group)",
                ("group", group)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This misc fee group already exists.", error);
        }
    });

    public static Task AddMiscFeeSubgroupAsync(string group, string subgroup, string amount) =>
        WriteAsync(async (db, transaction) =>
        {
            using var command = LocalQuery.Command(db,
                "SELECT id FROM fees_misli_groupheaders WHERE id = @group", ("group", group));
            command.Transaction = transaction;
            if (await command.ExecuteScalarAsync().ConfigureAwait(false) is not string storedGroup)
                throw new InvalidOperationException("Select an existing misc fee group.");

            await ExecuteAsync(db, transaction, """
                INSERT INTO fees_misli_subgroupheaders (id, `Group`, SubGroup, Amount)
                SELECT COALESCE(MAX(id), 0) + 1, @group, @subgroup, @amount FROM fees_misli_subgroupheaders
                """, ("group", storedGroup), ("subgroup", subgroup), ("amount", amount)).ConfigureAwait(false);
        });

    public static Task DeleteBankAsync(string bank) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_bankslist WHERE Bank = @bank", ("bank", bank)));

    public static Task DeleteMiscFeeGroupAsync(string group) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM fees_misli_groupheaders WHERE id = @group", ("group", group)));

    public static Task DeleteMiscFeeSubgroupAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM fees_misli_subgroupheaders WHERE id = @id", ("id", id)));
}
