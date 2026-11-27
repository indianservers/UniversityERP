using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeService
{
    internal Task<FeeRow> GetMetadataAsync() => ReadAsync(db =>
    {
        string current = Convert.ToString(Scalar(db, null, "SELECT AcademicYear FROM academicyear LIMIT 1"))?.Trim() ?? "";
        string[] years = Read(db, null, "SELECT * FROM academicyears").Select(row => Convert.ToString(row.Values.First()) ?? "").ToArray();
        string[] seats = Exists(db, "primarydata_seattype")
            ? Read(db, null, "SELECT * FROM primarydata_seattype").Select(row => Convert.ToString(row.Values.First()) ?? "").ToArray()
            : [];
        return new FeeRow
        {
            ["current_academic_year"] = current, ["academic_years"] = new[] { current }.Concat(years).Distinct().ToArray(),
            ["courses"] = Read(db, null, "SELECT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course")
                .Select(row => Value(row, "Course")).ToArray(),
            ["seat_types"] = new[] { "ALL", "Hostel" }.Concat(seats).Distinct().ToArray(),
            ["username"] = actor, ["can_approve_concessions"] = CanApprove
        };
    });

    internal Task<FeeRow> GetDependentFiltersAsync(string course, string year) => ReadAsync(db => new FeeRow
    {
        ["sections"] = Read(db, null, "SELECT DISTINCT Section FROM primarydata_sections WHERE Course=@course ORDER BY Section",
            ("course", course)).Select(row => Value(row, "Section")).ToArray(),
        ["fee_types"] = Read(db, null, """
            SELECT DISTINCT Type FROM fees_feestructure
            WHERE (@course='' OR Course=@course) AND AcademicYear=@year AND AddToDue=1 ORDER BY Type
            """, ("course", course), ("year", year)).Select(row => Value(row, "Type")).Append("Other").Distinct().ToArray()
    });

    internal Task<FeeRow[]> GetStudentsAsync(string course, string section) => ReadAsync(db => Read(db, null, """
        SELECT Stud_ID,Stud_Name,Father_Name,Mother_Name,AdmnNo,MobileNumber
        FROM studfulldetails WHERE Course=@course AND Section=@section AND COALESCE(Deactive,0)=0 ORDER BY Stud_Name
        """, ("course", course), ("section", section)));

    internal Task<byte[]?> GetStudentPhotoAsync(string studentId) => ReadAsync(db => ReadStudentPhoto(db, studentId));

    internal static byte[]? ReadStudentPhoto(MySqlConnection db, string studentId)
    {
        var tables = Read(db, null, """
            SELECT TABLE_NAME FROM information_schema.TABLES
            WHERE TABLE_SCHEMA=DATABASE() AND LOWER(TABLE_NAME)='studentimages'
            ORDER BY BINARY TABLE_NAME<>'studentimages', BINARY TABLE_NAME
            """);
        foreach (var row in tables)
        {
            string table = Value(row, "TABLE_NAME");
            if (!table.Equals("studentimages", StringComparison.OrdinalIgnoreCase)) continue;
            object? photo = Scalar(db, null, $"SELECT Photo FROM `{table}` WHERE Stud_ID=@id ORDER BY id DESC LIMIT 1",
                ("id", studentId));
            if (ReadPhotoBytes(photo) is { } bytes) return bytes;
        }
        return null;
    }

    internal static byte[]? ReadPhotoBytes(object? photo)
    {
        if (photo is byte[] bytes) return bytes.Length == 0 ? null : bytes;
        if (photo is not string text || string.IsNullOrWhiteSpace(text)) return null;
        text = text.Trim();
        if (text.StartsWith("data:image", StringComparison.OrdinalIgnoreCase))
        {
            int separator = text.IndexOf(',');
            if (separator < 0) return null;
            text = text.Substring(separator + 1);
        }
        try { return Convert.FromBase64String(text); }
        catch (FormatException) { return null; }
    }

    internal Task<FeeRow[]> GetStructureAsync(string course, string year) => ReadAsync(db => Read(db, null, """
        SELECT ID,Course,Type,Amount,StudSeatType,AcademicYear,AddToDue,Installments
        FROM fees_feestructure WHERE (@course='' OR Course=@course) AND AcademicYear=@year ORDER BY Course,Type,StudSeatType
        """, ("course", course), ("year", year)));

    private static (string Name, object? Value)[] StructureArguments(string course, string year, string type, string seat,
        decimal amount, bool due, int installments)
    {
        if (installments is < 1 or > 24)
            throw new InvalidOperationException("Enter between 1 and 24 installments.");
        return [("course", Required(course, "class")), ("year", Required(year, "academic year")),
            ("type", Required(type, "fee type")), ("seat", Required(seat, "seat type")), ("amount", Money(amount)),
            ("due", due), ("installments", installments)];
    }

    internal Task<FeeRow> AddStructureAsync(string course, string year, string type, string seat, decimal amount, bool due,
        int installments) => WriteAsync((db, tx) => AddStructure(db, tx, course, year, type, seat, amount, due, installments));

    internal async Task<FeeRow> AddStructureForClassesAsync(string[] courses, string year, string type, string seat,
        decimal amount, bool due, int installments)
    {
        if (courses.Length == 0)
            throw new InvalidOperationException("There are no classes to apply the fee to.");
        var failures = new List<FeeRow>();
        int count = 0;
        foreach (string course in courses.Distinct())
        {
            try
            {
                await AddStructureAsync(course, year, type, seat, amount, due, installments);
                count++;
            }
            catch (Exception error) when (error is MySqlException or InvalidOperationException)
            {
                failures.Add(new FeeRow { ["course"] = course, ["error"] = error.Message });
            }
        }
        return new FeeRow { ["message"] = $"Added fee type to {count} class(es).", ["failed"] = failures.ToArray() };
    }

    private FeeRow AddStructure(MySqlConnection db, MySqlTransaction tx, string course, string year, string type, string seat,
        decimal amount, bool due, int installments)
    {
        var args = StructureArguments(course, year, type, seat, amount, due, installments);
        if (Scalar(db, tx, """
            SELECT ID FROM fees_feestructure WHERE Course=@course AND Type=@type AND AcademicYear=@year
              AND COALESCE(NULLIF(TRIM(StudSeatType),''),'ALL')=@seat LIMIT 1
            """, args) != null)
            throw new InvalidOperationException("That fee type already exists for the class, year and seat type.");

        int id = NextId(db, tx, "fees_feestructure");
        Execute(db, tx, """
            INSERT INTO fees_feestructure (ID,Course,Type,Amount,AddToDue,StudSeatType,AcademicYear,Installments)
            VALUES (@id,@course,@type,@amount,@due,@seat,@year,@installments)
            """, [.. args, ("id", id)]);
        Execute(db, tx, "INSERT INTO fees_account2 (ID,Course,Type,Amount) VALUES (@id,@course,@type,0)",
            ("id", NextId(db, tx, "fees_account2")), ("course", course), ("type", type));
        int first = NextId(db, tx, "fees_studentfeesstructure");
        int students = Execute(db, tx, $"""
            INSERT INTO fees_studentfeesstructure (ID,Course,Section,Stud_ID,STName,Type,Amount,AcademicYear)
            SELECT @first+ROW_NUMBER() OVER(ORDER BY s.Stud_ID)-1,@course,s.Section,s.Stud_ID,s.Stud_Name,@type,@amount,@year
            FROM studfulldetails s WHERE s.Course=@course AND COALESCE(s.Deactive,0)=0 AND {SeatMatches}
            """, [.. args, ("first", first)]);
        FeeRow row = Read(db, tx, "SELECT * FROM fees_feestructure WHERE ID=@id", ("id", id)).Single();
        Audit(db, tx, "ADD_FEE_TYPE", "fee_structure", id, row, after: row);
        return Success($"Fee type added for {students:N0} students.");
    }

    internal Task<FeeRow> UpdateStructureAsync(string course, string year, string type, string seat, decimal amount, bool due,
        int installments) => WriteAsync((db, tx) => UpdateStructure(db, tx, course, year, type, seat, amount, due, installments));

    internal Task<FeeRow> UpdateStructureAmountsAsync((int Id, decimal Original, decimal Amount)[] changes) =>
        WriteAsync((db, tx) => UpdateStructureAmounts(db, tx, changes));

    private FeeRow UpdateStructureAmounts(MySqlConnection db, MySqlTransaction tx,
        (int Id, decimal Original, decimal Amount)[] changes)
    {
        foreach (var change in changes.OrderBy(item => item.Id))
        {
            var row = Read(db, tx, "SELECT * FROM fees_feestructure WHERE ID=@id FOR UPDATE", ("id", change.Id)).SingleOrDefault()
                ?? throw new InvalidOperationException("A fee type was removed. Refresh before saving.");
            if (Amount(row, "Amount") != change.Original)
                throw new InvalidOperationException("A fee amount changed since it was loaded. Refresh before saving.");
            string seat = Value(row, "StudSeatType").Trim();
            UpdateStructure(db, tx, Value(row, "Course"), Value(row, "AcademicYear"), Value(row, "Type"),
                seat.Length > 0 ? seat : "ALL", change.Amount, Flag(row, "AddToDue"), Math.Max(1, (int)Amount(row, "Installments")), row);
        }
        return Success($"Saved {changes.Length:N0} fee amount(s).");
    }

    private FeeRow UpdateStructure(MySqlConnection db, MySqlTransaction tx, string course, string year, string type, string seat,
        decimal amount, bool due, int installments, FeeRow? lockedRow = null)
    {
        var args = StructureArguments(course, year, type, seat, amount, due, installments);
        var row = lockedRow ?? Read(db, tx, """
            SELECT * FROM fees_feestructure WHERE Course=@course AND Type=@type AND AcademicYear=@year
              AND COALESCE(NULLIF(TRIM(StudSeatType),''),'ALL')=@seat ORDER BY ID LIMIT 1
            """, args).FirstOrDefault() ?? throw new InvalidOperationException("The fee type no longer exists.");
        int id = Convert.ToInt32(row["ID"]);
        Execute(db, tx, lockedRow != null ? "UPDATE fees_feestructure SET Amount=@amount WHERE ID=@id"
            : "UPDATE fees_feestructure SET Amount=@amount,AddToDue=@due,Installments=@installments WHERE ID=@id",
            [.. args, ("id", id)]);
        if (Amount(row, "Amount") != amount)
            Execute(db, tx, $"""
                UPDATE fees_studentfeesstructure f JOIN studfulldetails s ON s.Stud_ID=f.Stud_ID
                SET f.Amount=@amount WHERE f.Course=@course AND f.Type=@type AND f.AcademicYear=@year
                  AND f.Amount=@prior AND {SeatMatches}
                """, [.. args, ("prior", Amount(row, "Amount"))]);
        var after = Read(db, tx, "SELECT * FROM fees_feestructure WHERE ID=@id", ("id", id)).Single();
        Audit(db, tx, "UPDATE_FEE_TYPE", "fee_structure", id, after, row, after);
        return Success("Fee type updated.");
    }

    internal Task<FeeRow> DeleteStructureAsync(string course, string year, string type) => WriteAsync((db, tx) =>
    {
        (string, object?)[] args = [("course", course), ("year", year), ("type", type)];
        const string match = " WHERE Course=@course AND Type=@type AND AcademicYear=@year";
        var rows = Read(db, tx, "SELECT * FROM fees_feestructure" + match, args);
        if (rows.Length == 0)
            throw new InvalidOperationException("The fee type no longer exists.");
        foreach (var transaction in Read(db, tx, "SELECT * FROM fees_feestransactions" + match, args))
            Audit(db, tx, "DELETE_TRANSACTION", "transaction", transaction["ID"], transaction, transaction);
        Execute(db, tx, "DELETE FROM fees_feestransactions" + match, args);
        Execute(db, tx, "DELETE FROM fees_studentfeesstructure" + match, args);
        Execute(db, tx, "DELETE FROM fees_feestructure" + match, args);
        Execute(db, tx, "DELETE FROM fees_account2 WHERE Course=@course AND Type=@type", args);
        foreach (var row in rows)
            Audit(db, tx, "DELETE_FEE_TYPE", "fee_structure", row["ID"], row, row);
        return Success("Fee type deleted.");
    });

    internal Task<FeeRow[]> GetTransactionsAsync(string year, string course, string studentId, DateTime? from, DateTime? to) =>
        ReadAsync(db =>
        {
            if (from.HasValue && to.HasValue && from.Value.Date > to.Value.Date)
                throw new InvalidOperationException("The start date must come before or equal the end date.");
            string resolvedYear = year.Trim();
            if (resolvedYear.Length == 0)
                resolvedYear = Convert.ToString(Scalar(db, null, "SELECT AcademicYear FROM academicyear LIMIT 1"))?.Trim() ?? "";
            var rows = Read(db, null, """
                SELECT t.* FROM fees_feestransactions t
                WHERE (@year='' OR t.AcademicYear=@year)
                  AND (@course='' OR t.Course=@course) AND (@student='' OR t.Stud_ID=@student)
                  AND EXISTS (
                      SELECT 1 FROM studfulldetails s
                      WHERE s.Stud_ID=t.Stud_ID AND COALESCE(s.Deactive,0)=0
                  )
                ORDER BY t.ID DESC
                """, ("year", resolvedYear), ("course", course), ("student", studentId.Trim()));
            return !from.HasValue && !to.HasValue ? rows : rows.Where(row =>
                PaymentDate(row) is DateTime date && (!from.HasValue || date >= from.Value.Date)
                && (!to.HasValue || date <= to.Value.Date)).ToArray();
        });

    private FeeRow ChangeRecord(MySqlConnection db, MySqlTransaction tx, string table, int id, string entity,
        string action, string sql, params (string Name, object? Value)[] args)
    {
        var before = Read(db, tx, $"SELECT * FROM `{table}` WHERE ID=@id", ("id", id)).FirstOrDefault()
            ?? throw new InvalidOperationException("The selected record no longer exists.");
        Execute(db, tx, sql, [.. args, ("id", id)]);
        var after = Read(db, tx, $"SELECT * FROM `{table}` WHERE ID=@id", ("id", id)).FirstOrDefault();
        Audit(db, tx, action, entity, id, after ?? before, before, after);
        return Success("Changes saved.");
    }

    internal Task<FeeRow> UpdateTransactionAsync(int id, string year, string type, decimal amount, DateTime date,
        DateTime time, string paidBy, string details, int? receiptNo) => WriteAsync((db, tx) =>
    {
        if (Scalar(db, tx, """
            SELECT 1 FROM fees_feestransactions target JOIN fees_feestransactions other
              ON other.Fee_Reciept_No=COALESCE(@receipt,target.Fee_Reciept_No) AND other.AcademicYear=@year
             AND other.Stud_ID<>target.Stud_ID WHERE target.ID=@id LIMIT 1
            """, ("receipt", receiptNo), ("year", year), ("id", id)) != null)
            throw new InvalidOperationException("That receipt number already belongs to another student in this academic year.");
        return ChangeRecord(db, tx, "fees_feestransactions", id, "transaction", "UPDATE_TRANSACTION", """
            UPDATE fees_feestransactions SET AcademicYear=@year,Type=@type,Amount_Paid=@amount,On_Date=@date,
                Time=@time,PaidBy=@paid,Details=@details,Fee_Reciept_No=COALESCE(@receipt,Fee_Reciept_No) WHERE ID=@id
            """, ("year", Required(year, "academic year")), ("type", Required(type, "fee type")), ("amount", Money(amount)),
            ("date", Date(date)), ("time", Time(time)), ("paid", paidBy.Trim()), ("details", details.Trim()), ("receipt", receiptNo));
    });

    internal Task<FeeRow> DeleteTransactionAsync(int id) => WriteAsync((db, tx) =>
        ChangeRecord(db, tx, "fees_feestransactions", id, "transaction", "DELETE_TRANSACTION",
            "DELETE FROM fees_feestransactions WHERE ID=@id"));

    internal Task<FeeRow[]> GetStudentFeesAsync(string year, string course, string section, string studentId, string type) =>
        ReadAsync(db => Read(db, null, """
            SELECT f.* FROM fees_studentfeesstructure f JOIN studfulldetails s ON s.Stud_ID=f.Stud_ID
            WHERE COALESCE(s.Deactive,0)=0 AND f.AcademicYear=@year AND (@course='' OR f.Course=@course)
              AND (@section='' OR f.Section=@section) AND (@student='' OR f.Stud_ID=@student)
              AND (@type='' OR f.Type=@type) ORDER BY f.Course,f.Section,f.STName,f.Type
            """, ("year", year), ("course", course), ("section", section), ("student", studentId.Trim()), ("type", type)));

    internal Task<FeeRow> UpdateStudentFeeAsync(int id, string year, string type, decimal amount) =>
        WriteAsync((db, tx) => ChangeRecord(db, tx, "fees_studentfeesstructure", id, "student_fee", "UPDATE_STUDENT_FEE_ROW",
            "UPDATE fees_studentfeesstructure SET AcademicYear=@year,Type=@type,Amount=@amount WHERE ID=@id",
            ("year", Required(year, "academic year")), ("type", Required(type, "fee type")), ("amount", Money(amount))));

}
