"""Provision additive attendance workflows for an explicitly named school database."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import database


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', required=True)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=3306)
    args = parser.parse_args()
    if not database.DB_NAME_PATTERN.fullmatch(args.database):
        parser.error('Invalid database identifier')
    with database.schema_maintenance():
        conn = database.get_provisioning_connection(args.database, host=args.host, port=args.port)
        if not conn:
            raise RuntimeError('Provisioning connection unavailable')
        try:
            from AttendanceIntelligenceRouter import provision
            provision(conn)
        finally:
            conn.close()
    print('Provisioned attendance workflows. Existing attendance records unchanged.')


if __name__ == '__main__':
    main()
