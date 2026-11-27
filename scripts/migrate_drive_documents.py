"""Apply the additive Drive-documents migration to one explicitly selected school DB."""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
import database
from tenant_config import is_multi_tenant_mode, get_tenant_by_id


def migrate(conn):
    text = '\n'.join((ROOT / 'backend/migrations' / name).read_text(encoding='utf-8')
                     for name in ('20261105_drive_documents.sql', '20261108_drive_backups.sql'))
    text = '\n'.join(line for line in text.splitlines() if not line.lstrip().startswith('--'))
    cursor = conn.cursor()
    try:
        for statement in text.split(';'):
            if statement.strip(): cursor.execute(statement)
        conn.commit()
    finally: cursor.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tenant-id')
    parser.add_argument('--school-id', default='1')
    args = parser.parse_args()
    if is_multi_tenant_mode():
        if not args.tenant_id or not get_tenant_by_id(args.tenant_id):
            parser.error('A valid --tenant-id is required in multi-tenant mode.')
        conn = database.get_db_connection(overrides={'tenant_id': args.tenant_id})
    else:
        if args.school_id != '1' and not database.get_school_db_config(args.school_id):
            parser.error('Unknown --school-id; refusing to fall back to another database.')
        conn = database.get_db_connection(overrides={'school_id': args.school_id})
    if not conn: raise SystemExit('Database unavailable.')
    try:
        migrate(conn)
        print('Drive document tables are ready. Existing documents and backup tables were not changed.')
    finally: conn.close()
