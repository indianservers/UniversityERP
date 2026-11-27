using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class InventorySchema
{
    private const string LockName = "SHA2(CONCAT(DATABASE(), ':inv_workspace_v1'), 256)";
    private const string Ddl = """
        CREATE TABLE IF NOT EXISTS inventory_goods_types (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            description VARCHAR(500) DEFAULT NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_inventory_goods_type_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            sku VARCHAR(80) DEFAULT NULL,
            item_name VARCHAR(180) NOT NULL,
            goods_type_id INT DEFAULT NULL,
            unit VARCHAR(30) NOT NULL DEFAULT 'Nos',
            reorder_level DECIMAL(14,3) NOT NULL DEFAULT 0,
            description VARCHAR(500) DEFAULT NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_inventory_item_sku (sku),
            KEY idx_inventory_item_name (item_name),
            KEY idx_inventory_item_type (goods_type_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_purchase_headers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            purchase_no VARCHAR(60) NOT NULL,
            purchase_date VARCHAR(20) NOT NULL,
            supplier_name VARCHAR(180) NOT NULL,
            supplier_phone VARCHAR(40) DEFAULT NULL,
            supplier_gstin VARCHAR(40) DEFAULT NULL,
            supplier_invoice_no VARCHAR(100) DEFAULT NULL,
            payment_mode VARCHAR(50) DEFAULT 'Cash',
            payment_status VARCHAR(30) DEFAULT 'Paid',
            subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
            tax_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            discount_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            grand_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            notes TEXT,
            created_by VARCHAR(120) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_inventory_purchase_no (purchase_no),
            KEY idx_inventory_purchase_date (purchase_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_purchase_lines (
            id INT AUTO_INCREMENT PRIMARY KEY,
            purchase_id INT NOT NULL,
            item_id INT NOT NULL,
            quantity DECIMAL(14,3) NOT NULL,
            unit_cost DECIMAL(14,2) NOT NULL,
            tax_rate DECIMAL(7,2) NOT NULL DEFAULT 0,
            discount DECIMAL(14,2) NOT NULL DEFAULT 0,
            tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
            line_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            batch_no VARCHAR(100) DEFAULT NULL,
            expiry_date VARCHAR(20) DEFAULT NULL,
            KEY idx_inventory_purchase_line_header (purchase_id),
            KEY idx_inventory_purchase_line_item (item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_sale_headers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            invoice_no VARCHAR(60) NOT NULL,
            sale_date VARCHAR(20) NOT NULL,
            customer_name VARCHAR(180) NOT NULL,
            customer_phone VARCHAR(40) DEFAULT NULL,
            customer_gstin VARCHAR(40) DEFAULT NULL,
            payment_mode VARCHAR(50) DEFAULT 'Cash',
            payment_status VARCHAR(30) DEFAULT 'Paid',
            subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
            tax_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            discount_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            grand_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            notes TEXT,
            created_by VARCHAR(120) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_inventory_invoice_no (invoice_no),
            KEY idx_inventory_sale_date (sale_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_sale_lines (
            id INT AUTO_INCREMENT PRIMARY KEY,
            sale_id INT NOT NULL,
            item_id INT NOT NULL,
            quantity DECIMAL(14,3) NOT NULL,
            unit_price DECIMAL(14,2) NOT NULL,
            tax_rate DECIMAL(7,2) NOT NULL DEFAULT 0,
            discount DECIMAL(14,2) NOT NULL DEFAULT 0,
            tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
            line_total DECIMAL(14,2) NOT NULL DEFAULT 0,
            KEY idx_inventory_sale_line_header (sale_id),
            KEY idx_inventory_sale_line_item (item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS operations_audit (id INT AUTO_INCREMENT PRIMARY KEY, module VARCHAR(30), record_id INT, action VARCHAR(40), reason VARCHAR(500), before_data LONGTEXT, after_data LONGTEXT, actor VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS cashbook_controls (id INT PRIMARY KEY, closed_through VARCHAR(10), expense_limit DECIMAL(14,2) NOT NULL DEFAULT 10000) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_document_state (kind VARCHAR(20), document_id INT, state VARCHAR(20) DEFAULT 'posted', amount_paid DECIMAL(14,2) DEFAULT 0, PRIMARY KEY(kind,document_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_movements (id INT AUTO_INCREMENT PRIMARY KEY, item_id INT, movement_date VARCHAR(10), kind VARCHAR(30), quantity DECIMAL(14,3), unit_cost DECIMAL(14,2) DEFAULT 0, recipient VARCHAR(180), reason VARCHAR(500), parent_id INT, created_by VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(item_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS cashbook_documents (entry_id INT PRIMARY KEY, voucher_no VARCHAR(60) UNIQUE, state VARCHAR(20) DEFAULT 'posted', source_key VARCHAR(150) UNIQUE, reversal_id INT, attachment_name VARCHAR(180), attachment_data LONGTEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_payments (id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20), document_id INT, amount DECIMAL(14,2), entry_id INT, request_key VARCHAR(100) UNIQUE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_post_requests (request_key VARCHAR(100) PRIMARY KEY, kind VARCHAR(20), payload_hash VARCHAR(64), document_id INT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS cashbook_entries (
            id INT AUTO_INCREMENT PRIMARY KEY,
            entry_type VARCHAR(20) NOT NULL,
            entry_date VARCHAR(20) NOT NULL,
            entry_time VARCHAR(20) DEFAULT NULL,
            category VARCHAR(120) DEFAULT NULL,
            amount DECIMAL(14,2) NOT NULL DEFAULT 0,
            payment_mode VARCHAR(40) DEFAULT 'Cash',
            received_by VARCHAR(180) DEFAULT NULL,
            paid_by VARCHAR(180) DEFAULT NULL,
            paid_to VARCHAR(180) DEFAULT NULL,
            reference_no VARCHAR(120) DEFAULT NULL,
            remarks TEXT,
            created_by VARCHAR(120) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_cashbook_date (entry_date),
            KEY idx_cashbook_type (entry_type)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        CREATE TABLE IF NOT EXISTS inventory_parties (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(180) NOT NULL UNIQUE, phone VARCHAR(40) DEFAULT '', gstin VARCHAR(40) DEFAULT '') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """;

    internal static async Task EnsureAsync(MySqlConnection db)
    {
        using var ready = LocalQuery.Command(db, """
            SELECT
                (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN
                  ('inventory_goods_types','inventory_items','inventory_purchase_headers','inventory_purchase_lines',
                   'inventory_sale_headers','inventory_sale_lines','operations_audit','cashbook_controls',
                   'inventory_document_state','inventory_movements','cashbook_documents','inventory_payments',
                   'inventory_post_requests','cashbook_entries','inventory_parties')) = 15
                AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
                     AND table_name='inventory_items' AND column_name IN ('cost_price','sale_price','barcode','location','variants')) = 5
            """);
        if (Convert.ToBoolean(await ready.ExecuteScalarAsync().ConfigureAwait(false)))
        {
            using var existing = LocalQuery.Command(db, "SELECT id FROM cashbook_controls WHERE id=1");
            if (await existing.ExecuteScalarAsync().ConfigureAwait(false) != null) return;
        }
        using var acquire = LocalQuery.Command(db, $"SELECT GET_LOCK({LockName},30)");
        if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
            throw new InvalidOperationException("Inventory setup is busy. Try again.");
        try
        {
            foreach (string sql in Ddl.Split(';').Select(statement => statement.Trim()).Where(statement => statement.Length > 0))
            {
                using var command = LocalQuery.Command(db, sql);
                await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            foreach (var (name, definition) in new[]
            {
                ("cost_price", "DECIMAL(14,2) NOT NULL DEFAULT 0"),
                ("sale_price", "DECIMAL(14,2) NOT NULL DEFAULT 0"),
                ("barcode", "VARCHAR(100) NOT NULL DEFAULT ''"),
                ("location", "VARCHAR(120) NOT NULL DEFAULT 'Main Store'"),
                ("variants", "VARCHAR(200) NOT NULL DEFAULT ''")
            })
            {
                if (await LocalQuery.HasColumnAsync(db, "inventory_items", name).ConfigureAwait(false)) continue;
                using var alter = LocalQuery.Command(db, $"ALTER TABLE inventory_items ADD COLUMN {name} {definition}");
                await alter.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            using var controls = LocalQuery.Command(db, "INSERT IGNORE INTO cashbook_controls (id,closed_through) VALUES (1,'')");
            await controls.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        finally
        {
            using var release = LocalQuery.Command(db, $"SELECT RELEASE_LOCK({LockName})");
            try { await release.ExecuteScalarAsync().ConfigureAwait(false); }
            catch (MySqlException) { MySqlConnection.ClearPool(db); }
        }
    }
}
