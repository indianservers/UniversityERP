"""Narrow Unicode upgrade for messaging text; never alters unrelated school tables."""
ALLOWED_TABLES = frozenset({"message_templates", "sms_bridge_messages"})


def ensure_message_text_unicode(connection, table, *, allow_schema_change=False):
    if table not in ALLOWED_TABLES:
        raise ValueError("Unsupported messaging table")
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT DISTINCT CHARACTER_SET_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND CHARACTER_SET_NAME IS NOT NULL", (table,))
        charsets = {str(row[0]).lower() for row in cursor.fetchall()}
        if not charsets or charsets == {"utf8mb4"}:
            return
        from database import is_production_safe_mode
        if is_production_safe_mode() and not allow_schema_change:
            raise RuntimeError("Install the messaging UTF-8 migration before saving multilingual messages")
        cursor.execute(f"ALTER TABLE `{table}` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        connection.commit()
    finally:
        cursor.close()
