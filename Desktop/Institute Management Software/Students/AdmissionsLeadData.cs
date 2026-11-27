using System.Data;
using System.Text.RegularExpressions;

namespace Institute_Management_Software;

internal static class AdmissionsLeadData
{
    internal static readonly string[] Columns =
    [
        "student_name",
        "parent_name",
        "primary_phone",
        "alternate_phone",
        "email",
        "class_interest",
        "academic_year",
        "source_category",
        "source",
        "source_partner",
        "campaign_name",
        "lead_type",
        "lead_quality",
        "expected_fee_plan",
        "area_location",
        "preferred_contact_time",
        "transport_required",
        "hostel_required",
        "stage",
        "priority",
        "status",
        "assigned_to",
        "follow_up_date",
        "next_action",
        "address",
        "notes",
    ];

    internal static Task<int> SaveAsync(int? id, IReadOnlyDictionary<string, string> values)
    {
        if (values["student_name"].Length == 0) throw new InvalidOperationException("Student name is required.");
        if (values["stage"] is not ("new" or "contacted" or "visit_scheduled" or "visit_done" or "application_started" or "closing") ||
            values["priority"] is not ("hot" or "warm" or "cold" or "high" or "medium" or "low"))
            throw new InvalidOperationException("Invalid lead stage or priority.");
        foreach (string value in new[] { values["primary_phone"], values["alternate_phone"] })
        {
            string digits = Regex.Replace(value, "[^0-9]", "");
            if (value.Length != 0 && (!Regex.IsMatch(value, @"^[+0-9() .-]+$") ||
                (digits.Length != 10 && (digits.Length != 12 || !digits.StartsWith("91", StringComparison.Ordinal)))))
                throw new InvalidOperationException("Enter a valid 10 digit phone number, optionally prefixed with 91.");
        }

        return LocalQuery.RunAsync(async db =>
        {
            string name = values["student_name"], year = values["academic_year"];
            string identity = $"{db.Database}:{name.ToLowerInvariant()}:{year}";
            string key;
            using (var hash = System.Security.Cryptography.SHA256.Create())
                key = "enquiry:" + BitConverter.ToString(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(identity)))
                    .Replace("-", "").ToLowerInvariant().Substring(0, 55);
            using var acquire = LocalQuery.Command(db, "SELECT GET_LOCK(@key,5)", ("key", key));

            if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
                throw new InvalidOperationException("This enquiry is being saved. Please retry.");
            try
            {
                using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
                string status = "open";
                if (id.HasValue)
                {
                    using var existing = LocalQuery.Command(db, """
                        SELECT status,stage,archived FROM admissions_pipeline_leads WHERE id=@id FOR UPDATE
                        """, ("id", id.Value));
                    existing.Transaction = tx;
                    using var reader = await existing.ExecuteReaderAsync().ConfigureAwait(false);
                    if (!await reader.ReadAsync().ConfigureAwait(false))
                        throw new InvalidOperationException("Lead not found.");
                    if (!reader.IsDBNull(2) && Convert.ToBoolean(reader.GetValue(2)))
                        throw new InvalidOperationException("Restore the lead before editing.");
                    status = reader.GetString(0);
                    if (status is "won" or "lost" && values["stage"] != reader.GetString(1))
                        throw new InvalidOperationException("A closed lead must keep its closing stage.");
                }

                string[] phones = new[] { Phone(values["primary_phone"]), Phone(values["alternate_phone"]) }
                    .Where(phone => phone.Length != 0).ToArray();
                if (phones.Length != 0)
                {
                    using var duplicates = LocalQuery.Command(db, """
                        SELECT primary_phone,alternate_phone FROM admissions_pipeline_leads
                        WHERE LOWER(TRIM(student_name))=LOWER(@name) AND COALESCE(academic_year,'')=@year AND id<>@id
                        """, ("name", name), ("year", year), ("id", id ?? 0));
                    duplicates.Transaction = tx;
                    using var reader = await duplicates.ExecuteReaderAsync().ConfigureAwait(false);
                    while (await reader.ReadAsync().ConfigureAwait(false))
                        if (phones.Contains(Phone(Convert.ToString(reader.GetValue(0)) ?? "")) ||
                            phones.Contains(Phone(Convert.ToString(reader.GetValue(1)) ?? "")))
                            throw new InvalidOperationException("An enquiry already exists for this student, phone and academic year (including archived leads).");
                }

                string[] assignments = Columns.Select(column => $"{column}=@{column}").ToArray();
                string sql = id.HasValue
                    ? $"UPDATE admissions_pipeline_leads SET {string.Join(",", assignments)} WHERE id=@id"
                    : $"INSERT INTO admissions_pipeline_leads ({string.Join(",", Columns)}) VALUES ({string.Join(",", Columns.Select(column => "@" + column))})";
                var parameters = Columns.Select(column => (column, column == "status" ? (object)status :
                    column == "follow_up_date" && values[column].Length == 0 ? DBNull.Value : values[column])).ToArray();
                using var save = LocalQuery.Command(db, sql, parameters);
                save.Transaction = tx;
                if (id.HasValue) save.Parameters.AddWithValue("id", id.Value);
                await save.ExecuteNonQueryAsync().ConfigureAwait(false);
                int savedId = id ?? checked((int)save.LastInsertedId);
                if (!id.HasValue)
                {
                    using var code = LocalQuery.Command(db, "UPDATE admissions_pipeline_leads SET lead_code=@code WHERE id=@id",
                        ("code", $"LEAD-{savedId:00000}"), ("id", savedId));
                    code.Transaction = tx;
                    await code.ExecuteNonQueryAsync().ConfigureAwait(false);
                }
                tx.Commit();
                return savedId;
            }
            finally
            {
                using var release = LocalQuery.Command(db, "SELECT RELEASE_LOCK(@key)", ("key", key));
                await release.ExecuteScalarAsync().ConfigureAwait(false);
            }
        });
    }

    internal static string Phone(string value)
    {
        string digits = Regex.Replace(value, "[^0-9]", "");
        return digits.Length <= 10 ? digits : digits.Substring(digits.Length - 10);
    }
}
