using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CommunicationQueueSchema
{
    internal static async Task EnsureAsync(MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "mega_communication_queue", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS mega_communication_queue (
                    id INT AUTO_INCREMENT PRIMARY KEY, batch_id VARCHAR(64) NOT NULL,
                    campaign_type VARCHAR(50) NOT NULL, audience VARCHAR(20) NOT NULL, channel VARCHAR(20) NOT NULL,
                    delivery_channels_json TEXT, subject VARCHAR(255), template_message TEXT, rendered_message TEXT NOT NULL,
                    workspace_mode VARCHAR(40), source_type VARCHAR(40), source_ref VARCHAR(100), attachment_json LONGTEXT,
                    stud_id VARCHAR(50), stud_name VARCHAR(255), course VARCHAR(100), section VARCHAR(50),
                    exam_name VARCHAR(150), recipient_name VARCHAR(255), recipient_role VARCHAR(50),
                    parent_username VARCHAR(100), mobile_number VARCHAR(30), email VARCHAR(255), info_note TEXT,
                    status VARCHAR(20) NOT NULL DEFAULT 'draft', error_message TEXT, created_by VARCHAR(100),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    sent_at DATETIME, scheduled_at DATETIME,
                    INDEX idx_mega_queue_status (status), INDEX idx_mega_queue_stud (stud_id),
                    INDEX idx_mega_queue_batch (batch_id), INDEX idx_mega_queue_audience (audience)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        else
        {
            foreach (var (column, ddl) in new (string Column, string Definition)[]
            {
                ("delivery_channels_json", "delivery_channels_json TEXT"),
                ("workspace_mode", "workspace_mode VARCHAR(40)"),
                ("source_type", "source_type VARCHAR(40)"),
                ("source_ref", "source_ref VARCHAR(100)"),
                ("attachment_json", "attachment_json LONGTEXT")
            })
            {
                if (await LocalQuery.HasColumnAsync(db, "mega_communication_queue", column).ConfigureAwait(false)) continue;
                using var alter = LocalQuery.Command(db, $"ALTER TABLE mega_communication_queue ADD COLUMN {ddl}");
                try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
                catch (MySqlException error) when (error.Number == 1060) { }
            }
        }
    }
}
