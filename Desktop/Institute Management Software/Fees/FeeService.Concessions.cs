using System.Globalization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeService
{
    internal Task<FeeRow[]> GetConcessionsAsync(string year, string course = "", string section = "",
        string studentId = "", string type = "") => ReadAsync(db => Read(db, null, $"""
            SELECT c.*,s.Stud_Name,s.Section,
                COALESCE(c.ConcessionValue,c.Amount) AS EnteredValue, ({ActiveConcession}) AS AppliesToday
            FROM fee_consessions c LEFT JOIN studfulldetails s ON s.Stud_ID=c.Stud_ID
            WHERE c.AcademicYear=@year AND (@course='' OR COALESCE(c.Course,s.Course)=@course)
              AND (@section='' OR s.Section=@section) AND (@student='' OR c.Stud_ID=@student)
              AND (@type='' OR c.Feetype=@type) ORDER BY c.id DESC
            """, ("year", year), ("course", course), ("section", section), ("student", studentId.Trim()), ("type", type))
        .Select(row =>
        {
            row["ConcessionValue"] = row["EnteredValue"];
            return row;
        }).ToArray());

    internal Task<FeeRow> AddConcessionAsync(string studentId, string course, string year, string type, FeeRow terms) =>
        WriteAsync((db, tx) => SaveConcession(db, tx, null, studentId, course, year, type, terms));

    internal Task<FeeRow> UpdateConcessionAsync(int id, FeeRow terms) => WriteAsync((db, tx) =>
    {
        var previous = GetConcession(db, tx, id);
        return SaveConcession(db, tx, previous, Value(previous, "Stud_ID"), Value(previous, "Course"),
            Value(previous, "AcademicYear"), Value(previous, "Feetype"), terms);
    });

    private static FeeRow GetConcession(MySqlConnection db, MySqlTransaction tx, int id) =>
        Read(db, tx, "SELECT * FROM fee_consessions WHERE id=@id", ("id", id)).FirstOrDefault()
        ?? throw new InvalidOperationException("The concession no longer exists.");

    private FeeRow SaveConcession(MySqlConnection db, MySqlTransaction tx, FeeRow? previous, string studentId,
        string course, string year, string type, FeeRow terms)
    {
        var student = GetStudent(db, tx, studentId);
        if (previous == null && (Value(student, "Course") != course || Flag(student, "Deactive")))
            throw new InvalidOperationException("The student's enrollment changed. Reload the student");
        if (!ExpectedFees(db, tx, student, Required(year, "academic year"), course)
                .TryGetValue(Required(type, "fee type"), out var fee) || fee.Amount <= 0)
            throw new InvalidOperationException("No assigned fee exists for this concession.");

        decimal entered = Money(Amount(terms, "amount"), positive: true);
        string mode = Value(terms, "mode");
        string from = Value(terms, "valid_from");
        string to = Value(terms, "valid_to");
        bool required = Flag(terms, "approval_required") || (previous != null && Flag(previous, "ApprovalRequired"));
        string requested = Value(terms, "approval_status");
        string status = required ? "pending" : "approved";
        string? approvedBy = null;
        object? approvedAt = null;
        if (mode is not ("amount" or "percentage") || (mode == "percentage" && entered > 100m))
            throw new InvalidOperationException("Enter a valid currency amount or percentage up to 100.");
        if (from.Length > 0 && to.Length > 0 && string.CompareOrdinal(from, to) > 0)
            throw new InvalidOperationException("Valid From must be on or before Valid To.");
        if (requested is not ("" or "pending" or "approved" or "rejected"))
            throw new InvalidOperationException("Select a valid approval status.");
        if (required && (requested is "approved" or "rejected"))
        {
            if (!CanApprove)
                throw new InvalidOperationException("Only administrators can approve or reject concessions.");
            status = requested;
            if (status == "approved")
            {
                approvedBy = actor;
                approvedAt = DateTime.UtcNow;
            }
        }

        bool unchanged = previous != null && Value(previous, "ConcessionMode") == mode
            && (previous["ConcessionValue"] == null ? Amount(previous, "Amount") : Amount(previous, "ConcessionValue")) == entered
            && Value(previous, "ValidFrom") == from && Value(previous, "ValidTo") == to;
        if (previous != null && Flag(previous, "ApprovalRequired") && Value(previous, "ApprovalStatus") == "approved"
            && !CanApprove && !unchanged)
            throw new InvalidOperationException("Only administrators can change approved concession terms.");

        bool preserve = previous != null && unchanged && required == Flag(previous, "ApprovalRequired") && requested.Length == 0;
        decimal credit = mode == "percentage" ? Round(fee.Amount * entered / 100m) : entered;
        if (preserve && previous != null)
        {
            status = Value(previous, "ApprovalStatus");
            approvedBy = Value(previous, "ApprovedBy");
            approvedAt = previous["ApprovedAt"];
            credit = Amount(previous, "Amount");
        }
        if (credit <= 0)
            throw new InvalidOperationException("The concession credit must be at least 0.01.");

        int? previousId = previous == null ? null : Convert.ToInt32(previous["id"]);
        if (status == "approved" && !preserve)
        {
            object? overlapping = Scalar(db, tx, """
                SELECT COALESCE(SUM(Amount),0) FROM fee_consessions
                WHERE Stud_ID=@student AND Feetype=@type AND AcademicYear=@year AND ApprovalStatus='approved'
                  AND (@previous IS NULL OR id<>@previous)
                  AND (ValidFrom IS NULL OR @to IS NULL OR ValidFrom<=@to)
                  AND (ValidTo IS NULL OR ValidTo>=GREATEST(CURRENT_DATE,COALESCE(@from,CURRENT_DATE)))
                """, ("student", studentId), ("type", type), ("year", year), ("previous", previousId),
                ("from", from.Length == 0 ? null : from), ("to", to.Length == 0 ? null : to));
            decimal maximum = Math.Max(0, fee.Amount - TotalByType(History(db, tx, studentId, year), type)
                - Round(Convert.ToDecimal(overlapping, CultureInfo.InvariantCulture)));
            if (credit > maximum)
                throw new InvalidOperationException($"Concession exceeds the pending amount. Maximum: {maximum:N2}.");
        }

        int id = previousId ?? NextId(db, tx, "fee_consessions", "id");
        (string, object?)[] args = [("id", id), ("student", studentId), ("course", course), ("year", year),
            ("type", type), ("amount", credit), ("mode", mode), ("entered", entered), ("remarks", Value(terms, "remarks1")),
            ("reference", Value(terms, "remarks2")), ("from", from.Length == 0 ? null : from),
            ("to", to.Length == 0 ? null : to), ("required", required), ("status", status),
            ("approver", string.IsNullOrEmpty(approvedBy) ? null : approvedBy), ("approvedAt", approvedAt)];
        if (previous == null)
            Execute(db, tx, """
                INSERT INTO fee_consessions (id,Stud_ID,Course,AcademicYear,Feetype,Amount,ConcessionMode,ConcessionValue,
                    Remarks1,Remarks2,ValidFrom,ValidTo,ApprovalRequired,ApprovalStatus,ApprovedBy,ApprovedAt)
                VALUES (@id,@student,@course,@year,@type,@amount,@mode,@entered,@remarks,@reference,@from,@to,
                    @required,@status,@approver,@approvedAt)
                """, args);
        else
            Execute(db, tx, """
                UPDATE fee_consessions SET Amount=@amount,ConcessionMode=@mode,ConcessionValue=@entered,
                    Remarks1=@remarks,Remarks2=@reference,ValidFrom=@from,ValidTo=@to,ApprovalRequired=@required,
                    ApprovalStatus=@status,ApprovedBy=@approver,ApprovedAt=@approvedAt WHERE id=@id
                """, args);

        var after = GetConcession(db, tx, id);
        Audit(db, tx, previous == null ? "ADD_CONCESSION" : "UPDATE_CONCESSION", "concession", id, after, previous, after);
        return new FeeRow { ["id"] = id, ["approval_status"] = status, ["message"] = "Concession saved." };
    }

    internal Task<FeeRow> DeleteConcessionAsync(int id) => WriteAsync((db, tx) =>
    {
        var before = GetConcession(db, tx, id);
        if (Flag(before, "ApprovalRequired") && Value(before, "ApprovalStatus") == "approved" && !CanApprove)
            throw new InvalidOperationException("Only administrators can delete approved concessions.");
        return ChangeRecord(db, tx, "fee_consessions", id, "concession", "DELETE_CONCESSION",
            "DELETE FROM fee_consessions WHERE id=@id");
    });

    internal static FeeRow Concession(decimal amount, bool percentage, string remarks, string reference,
        DateTime? from, DateTime? to, bool approvalRequired, string? decision)
    {
        if (percentage && amount > 100m)
            throw new InvalidOperationException("Enter a percentage from 0.01 to 100.");
        if (from.HasValue && to.HasValue && from.Value.Date > to.Value.Date)
            throw new InvalidOperationException("Valid From must be on or before Valid To.");

        return new FeeRow
        {
            ["amount"] = Money(amount, positive: true), ["remarks1"] = remarks.Trim(), ["remarks2"] = reference.Trim(),
            ["mode"] = percentage ? "percentage" : "amount", ["valid_from"] = from.HasValue ? Date(from.Value) : null!,
            ["valid_to"] = to.HasValue ? Date(to.Value) : null!, ["approval_required"] = approvalRequired,
            ["approval_status"] = decision!
        };
    }

}
