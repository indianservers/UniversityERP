using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class InventoryPostingData
{
    internal sealed record Line(int ItemId, decimal Quantity, decimal Price, decimal Tax, decimal Discount, string Batch, DateTime? Expiry);
    internal sealed record Draft(DateTime Date, string Party, string Phone, string Gstin, string SupplierInvoice,
        string Mode, string PaymentStatus, decimal? Paid, string Notes, string RequestKey, Line[] Lines);
    internal sealed record Totals(decimal Subtotal, decimal Discount, decimal Tax, decimal Total);
    internal sealed record Result(int Id, string Number, decimal Total, decimal Paid);

    internal static Totals Calculate(Line line)
    {
        if (line.Quantity < 0.001m || line.Price < 0 || line.Tax is < 0 or > 100 || line.Discount < 0)
            throw new InvalidOperationException("Enter a positive quantity, nonnegative price and discount, and tax between 0 and 100.");
        decimal subtotal = Money(line.Quantity * line.Price);
        if (line.Discount > subtotal) throw new InvalidOperationException("Line discount cannot exceed the line amount.");
        decimal tax = Money((subtotal - line.Discount) * line.Tax / 100);
        return new Totals(subtotal, line.Discount, tax, subtotal - line.Discount + tax);
    }

    internal static Task<DataTable> ListAsync(bool purchase) => LocalQuery.RunAsync(async db =>
    {
        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        var (header, _, _, _, day, party, number, kind) = Spec(purchase);
        return await LocalQuery.ReadAsync(db, $"""
            SELECT h.id AS Id,h.{number} AS Number,h.{day} AS Date,h.{party} AS Party,h.grand_total AS Total,
              COALESCE(s.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) AS Paid,
              h.grand_total-COALESCE(s.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) AS Outstanding,
              COALESCE(s.state,'posted') AS State,h.payment_status AS PaymentStatus
            FROM {header} h LEFT JOIN inventory_document_state s ON s.kind=@kind AND s.document_id=h.id
            ORDER BY h.{day} DESC,h.id DESC
            """, ("kind", kind)).ConfigureAwait(false);
    });

    internal static Task<DataTable> LinesAsync(bool purchase, int id) => LocalQuery.RunAsync(db =>
    {
        var (_, lines, foreign, price, _, _, _, _) = Spec(purchase);
        string batch = purchase ? ",l.batch_no AS Batch,l.expiry_date AS Expiry" : "";
        return LocalQuery.ReadAsync(db, $"""
            SELECT i.item_name AS Item,l.quantity AS Quantity,l.{price} AS Price,l.tax_rate AS TaxRate,
                l.discount AS Discount,l.tax_amount AS Tax,l.line_total AS Total{batch}
            FROM {lines} l JOIN inventory_items i ON i.id=l.item_id WHERE l.{foreign}=@id ORDER BY l.id
            """, ("id", id));
    });

    internal static Task<Result> PostAsync(bool purchase, Draft draft) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(draft.Party)) throw new InvalidOperationException("Supplier or customer is required.");
        if (draft.Lines.Length == 0) throw new InvalidOperationException("Add at least one line.");
        if (draft.Lines.Select(line => line.ItemId).Distinct().Count() != draft.Lines.Length)
            throw new InvalidOperationException("Use one line per item.");
        Totals[] totals = draft.Lines.Select(Calculate).ToArray();
        decimal total = totals.Sum(line => line.Total);
        decimal paid = Money(draft.Paid ?? (draft.PaymentStatus == "Paid" ? total : 0));
        if (paid < 0 || paid > total) throw new InvalidOperationException("Paid amount must be between zero and document total.");
        if (draft.PaymentStatus == "Part Paid" && (paid <= 0 || paid >= total))
            throw new InvalidOperationException("Part-paid documents require an actual partial amount.");

        var (header, lines, foreign, price, dayColumn, partyColumn, numberColumn, kind) = Spec(purchase);
        string day = Day(draft.Date);
        string actor = Environment.UserName;
        string payload = Payload(purchase, draft, day);
        string hash;
        using (var sha = SHA256.Create())
            hash = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(payload))).Replace("-", "").ToLowerInvariant();

        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        using var controls = Command(db, tx, "SELECT COALESCE(closed_through,'') FROM cashbook_controls WHERE id=1 FOR UPDATE");
        string closed = await controls.ExecuteScalarAsync().ConfigureAwait(false) as string
            ?? throw new InvalidOperationException("Inventory accounting controls are unavailable.");
        using (var replay = Command(db, tx, $"""
            SELECT r.kind,r.payload_hash,r.document_id,h.{numberColumn} AS document_number,h.grand_total,
                COALESCE(s.amount_paid,0) AS paid
            FROM inventory_post_requests r LEFT JOIN {header} h ON h.id=r.document_id AND r.kind=@kind
            LEFT JOIN inventory_document_state s ON s.kind=@kind AND s.document_id=r.document_id
            WHERE r.request_key=@request
            """, ("kind", kind), ("request", draft.RequestKey)))
        using (var row = await replay.ExecuteReaderAsync().ConfigureAwait(false))
            if (await row.ReadAsync().ConfigureAwait(false))
            {
                if (Convert.ToString(row["kind"]) != kind || Convert.ToString(row["payload_hash"]) != hash)
                    throw new InvalidOperationException("Posting request key was already used with different data.");
                return new Result(Convert.ToInt32(row["document_id"]), Convert.ToString(row["document_number"])!,
                    Convert.ToDecimal(row["grand_total"]), Convert.ToDecimal(row["paid"]));
            }
        if (string.CompareOrdinal(day, closed) <= 0) throw new InvalidOperationException("This accounting period is closed.");

        foreach (var line in draft.Lines)
        {
            if (purchase && line.Expiry is DateTime expiry && expiry.Date < draft.Date.Date)
                throw new InvalidOperationException("Expiry cannot precede purchase date.");
            using var stock = Command(db, tx, "SELECT available FROM (" + InventoryMovementData.StockSql + " AND i.id=@item) stock",
                ("item", line.ItemId));
            object? available = await stock.ExecuteScalarAsync().ConfigureAwait(false);
            if (available == null) throw new InvalidOperationException("Invalid or archived item.");
            if (!purchase && line.Quantity > Convert.ToDecimal(available)) throw new InvalidOperationException("Insufficient stock.");
        }

        string phone = purchase ? "supplier_phone" : "customer_phone";
        string gstin = purchase ? "supplier_gstin" : "customer_gstin";
        string invoiceColumn = purchase ? ",supplier_invoice_no" : "";
        string invoiceValue = purchase ? ",@invoice" : "";
        string status = paid == total ? "Paid" : paid == 0 ? "Pending" : "Part Paid";
        long id = await InsertAsync(db, tx, $"""
            INSERT INTO {header} ({numberColumn},{dayColumn},{partyColumn},{phone},{gstin},payment_mode,payment_status,
                subtotal,tax_total,discount_total,grand_total,notes,created_by{invoiceColumn})
            VALUES (@temporary,@day,@party,@phone,@gstin,@mode,@status,@subtotal,@tax,@discount,@total,@notes,@actor{invoiceValue})
            """, ("temporary", Guid.NewGuid().ToString("N")), ("day", day), ("party", draft.Party.Trim()), ("phone", draft.Phone),
            ("gstin", draft.Gstin), ("mode", draft.Mode), ("status", status), ("subtotal", totals.Sum(line => line.Subtotal)),
            ("tax", totals.Sum(line => line.Tax)), ("discount", totals.Sum(line => line.Discount)), ("total", total),
            ("notes", draft.Notes), ("actor", actor), ("invoice", draft.SupplierInvoice)).ConfigureAwait(false);

        string number = $"{(purchase ? "PUR" : "INV")}-{draft.Date.Year}-{id:000000}";
        await ExecuteAsync(db, tx, $"UPDATE {header} SET {numberColumn}=@number WHERE id=@id", ("number", number), ("id", id)).ConfigureAwait(false);
        await ExecuteAsync(db, tx, "INSERT INTO inventory_document_state (kind,document_id,amount_paid) VALUES (@kind,@id,@paid)",
            ("kind", kind), ("id", id), ("paid", paid)).ConfigureAwait(false);
        string batchColumns = purchase ? ",batch_no,expiry_date" : "";
        string batchValues = purchase ? ",@batch,@expiry" : "";
        for (int i = 0; i < draft.Lines.Length; i++)
        {
            var line = draft.Lines[i];
            var amount = totals[i];
            await ExecuteAsync(db, tx, $"""
                INSERT INTO {lines} ({foreign},item_id,quantity,{price},tax_rate,discount,tax_amount,line_total{batchColumns})
                VALUES (@id,@item,@quantity,@price,@taxRate,@discount,@tax,@total{batchValues})
                """, ("id", id), ("item", line.ItemId), ("quantity", line.Quantity), ("price", line.Price),
                ("taxRate", line.Tax), ("discount", amount.Discount), ("tax", amount.Tax), ("total", amount.Total),
                ("batch", line.Batch), ("expiry", line.Expiry.HasValue ? Day(line.Expiry.Value) : "")).ConfigureAwait(false);
        }

        if (paid > 0)
            await RecordPaymentAsync(db, tx, purchase, kind, id, number, draft.Party.Trim(), draft.Mode, day, paid, actor, $"inventory:{kind}:{id}:initial", $"initial:{kind}:{id}").ConfigureAwait(false);
        await ExecuteAsync(db, tx, """
            INSERT INTO inventory_post_requests(request_key,kind,payload_hash,document_id) VALUES (@request,@kind,@hash,@id)
            """, ("request", draft.RequestKey), ("kind", kind), ("hash", hash), ("id", id)).ConfigureAwait(false);
        await AuditAsync(db, tx, "inventory", id, "post_" + kind, actor, payload).ConfigureAwait(false);
        tx.Commit();
        return new Result(checked((int)id), number, total, paid);
    });

    internal static Task<long> PayAsync(bool purchase, int id, DateTime date, decimal amount, string mode, string request) =>
        LocalQuery.RunAsync(async db =>
        {
            if (amount <= 0) throw new InvalidOperationException("Enter a positive payment amount.");
            var (header, _, _, _, _, partyColumn, numberColumn, kind) = Spec(purchase);
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
            using var controls = Command(db, tx, "SELECT COALESCE(closed_through,'') FROM cashbook_controls WHERE id=1 FOR UPDATE");
            string closed = await controls.ExecuteScalarAsync().ConfigureAwait(false) as string
                ?? throw new InvalidOperationException("Inventory accounting controls are unavailable.");
            using (var replay = Command(db, tx,
                "SELECT kind,document_id,amount,entry_id FROM inventory_payments WHERE request_key=@request", ("request", request)))
            using (var reader = await replay.ExecuteReaderAsync().ConfigureAwait(false))
                if (await reader.ReadAsync().ConfigureAwait(false))
                {
                    if (Convert.ToString(reader["kind"]) != kind || Convert.ToInt32(reader["document_id"]) != id ||
                        Convert.ToDecimal(reader["amount"]) != amount)
                        throw new InvalidOperationException("Request key already used for another payment.");
                    return Convert.ToInt64(reader["entry_id"]);
                }

            string number, party;
            decimal total, paid;
            using (var document = Command(db, tx, $"""
                SELECT h.{numberColumn} AS number,h.{partyColumn} AS party,h.grand_total,
                       COALESCE(s.state,'posted') AS state,
                       COALESCE(s.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) AS paid
                FROM {header} h LEFT JOIN inventory_document_state s ON s.kind=@kind AND s.document_id=h.id
                WHERE h.id=@id FOR UPDATE
                """, ("id", id), ("kind", kind)))
            using (var reader = await document.ExecuteReaderAsync().ConfigureAwait(false))
            {
                if (!await reader.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Document not found.");
                if (Convert.ToString(reader["state"]) != "posted") throw new InvalidOperationException("Document is cancelled.");
                number = Convert.ToString(reader["number"])!;
                party = Convert.ToString(reader["party"])!;
                total = Convert.ToDecimal(reader["grand_total"]);
                paid = Convert.ToDecimal(reader["paid"]);
            }
            if (paid + amount > total) throw new InvalidOperationException("Payment exceeds outstanding balance.");
            string day = Day(date);
            if (string.CompareOrdinal(day, closed) <= 0) throw new InvalidOperationException("This accounting period is closed.");
            string actor = Environment.UserName;
            long entry = await RecordPaymentAsync(db, tx, purchase, kind, id, number, party, mode, day, amount, actor,
                "payment:" + request, request).ConfigureAwait(false);
            await ExecuteAsync(db, tx, """
                INSERT INTO inventory_document_state(kind,document_id,amount_paid) VALUES (@kind,@id,@paid)
                ON DUPLICATE KEY UPDATE amount_paid=VALUES(amount_paid)
                """, ("id", id), ("kind", kind), ("paid", paid + amount)).ConfigureAwait(false);
            await ExecuteAsync(db, tx, $"UPDATE {header} SET payment_status=@status WHERE id=@id",
                ("id", id), ("status", paid + amount == total ? "Paid" : "Part Paid")).ConfigureAwait(false);
            var payload = new JavaScriptSerializer().Serialize(new { amount = amount.ToString(CultureInfo.InvariantCulture),
                payment_date = day, payment_mode = mode, request_key = request });
            await AuditAsync(db, tx, "inventory", id, "payment", actor, payload).ConfigureAwait(false);
            tx.Commit();
            return entry;
        });

    private static async Task<long> RecordPaymentAsync(MySqlConnection db, MySqlTransaction tx, bool purchase, string kind, long id,
        string number, string party, string mode, string day, decimal paid, string actor, string source, string request)
    {
        string type = purchase ? "expense" : "income";
        string paymentMode = mode == "Bank Transfer" ? "Bank" : mode;
        string paidBy = purchase ? "" : party;
        string paidTo = purchase ? party : "";
        long entry = await InsertAsync(db, tx, """
            INSERT INTO cashbook_entries (entry_type,entry_date,entry_time,category,amount,payment_mode,received_by,paid_by,paid_to,reference_no,remarks,created_by)
            VALUES (@type,@day,'12:00','Inventory',@paid,@mode,'',@paidBy,@paidTo,@number,'',@actor)
            """, ("type", type), ("day", day), ("paid", paid), ("mode", paymentMode), ("paidBy", paidBy), ("paidTo", paidTo),
            ("number", number), ("actor", actor)).ConfigureAwait(false);
        string voucher = $"{(purchase ? "PV" : "RV")}-{day.Substring(0, 4)}-{entry:000000}";
        await ExecuteAsync(db, tx, """
            INSERT INTO cashbook_documents(entry_id,voucher_no,state,source_key) VALUES (@entry,@voucher,'posted',@source)
            """, ("entry", entry), ("voucher", voucher), ("source", source)).ConfigureAwait(false);
        await ExecuteAsync(db, tx, """
            INSERT INTO inventory_payments(kind,document_id,amount,entry_id,request_key) VALUES (@kind,@id,@paid,@entry,@request)
            """, ("kind", kind), ("id", id), ("paid", paid), ("entry", entry), ("request", request)).ConfigureAwait(false);
        string payload = new JavaScriptSerializer().Serialize(new
        {
            entry_type = type, entry_date = day, entry_time = "12:00", category = "Inventory",
            amount = paid.ToString(CultureInfo.InvariantCulture), payment_mode = paymentMode, paid_to = paidTo,
            paid_by = paidBy, received_by = "", reference_no = number, remarks = ""
        });
        await AuditAsync(db, tx, "cashbook", entry, "create", actor, payload).ConfigureAwait(false);
        return entry;
    }

    private static Task AuditAsync(MySqlConnection db, MySqlTransaction tx, string module, long id, string action, string actor, string payload) =>
        ExecuteAsync(db, tx, """
            INSERT INTO operations_audit (module,record_id,action,reason,before_data,after_data,actor)
            VALUES (@module,@id,@action,'','null',@payload,@actor)
            """, ("module", module), ("id", id), ("action", action), ("payload", payload), ("actor", actor));

    private static string Payload(bool purchase, Draft draft, string day)
    {
        var fields = new Dictionary<string, object?>
        {
            [purchase ? "purchase_date" : "sale_date"] = day,
            [purchase ? "supplier_name" : "customer_name"] = draft.Party,
            [purchase ? "supplier_phone" : "customer_phone"] = draft.Phone,
            [purchase ? "supplier_gstin" : "customer_gstin"] = draft.Gstin,
            ["payment_mode"] = draft.Mode, ["payment_status"] = draft.PaymentStatus,
            ["amount_paid"] = draft.Paid?.ToString(CultureInfo.InvariantCulture), ["notes"] = draft.Notes,
            ["request_key"] = draft.RequestKey,
            ["lines"] = draft.Lines.Select(line =>
            {
                var values = new Dictionary<string, object> { ["item_id"] = line.ItemId, ["quantity"] = line.Quantity,
                    [purchase ? "unit_cost" : "unit_price"] = line.Price, ["tax_rate"] = line.Tax, ["discount"] = line.Discount };
                if (purchase)
                {
                    values["batch_no"] = line.Batch;
                    values["expiry_date"] = line.Expiry is DateTime expiry ? Day(expiry) : "";
                }
                return values;
            }).ToArray()
        };
        if (purchase) fields["supplier_invoice_no"] = draft.SupplierInvoice;
        return new JavaScriptSerializer().Serialize(fields);
    }

    private static (string Header, string Lines, string Foreign, string Price, string Day, string Party, string Number, string Kind) Spec(bool purchase) =>
        purchase ? ("inventory_purchase_headers", "inventory_purchase_lines", "purchase_id", "unit_cost", "purchase_date", "supplier_name", "purchase_no", "purchase")
            : ("inventory_sale_headers", "inventory_sale_lines", "sale_id", "unit_price", "sale_date", "customer_name", "invoice_no", "sale");

    private static string Day(DateTime date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static decimal Money(decimal amount) => Math.Round(amount, 2, MidpointRounding.AwayFromZero);

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        using var command = Command(db, tx, sql, args);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<long> InsertAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        using var command = Command(db, tx, sql, args);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        return command.LastInsertedId;
    }
}
