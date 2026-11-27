"""Additive document tables for newly provisioned institute databases."""
from pathlib import Path


def ensure_drive_document_tables(connection):
    sql = '\n'.join(Path(__file__).with_name('migrations').joinpath(name).read_text(encoding='utf-8')
                    for name in ('20261105_drive_documents.sql', '20261108_drive_backups.sql'))
    sql = "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))
    cursor = connection.cursor()
    try:
        for statement in sql.split(";"):
            if statement.strip():
                cursor.execute(statement)
        connection.commit()
    finally:
        cursor.close()
