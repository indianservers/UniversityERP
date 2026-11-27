"""Provision additive leave workflow tables with company maintenance credentials.

Usage: .venv/Scripts/python scripts/migrate-faculty-leaves.py --database SCHOOL_DB
Reads existing provisioning credentials; never prints credentials or changes records.
"""
import argparse
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import database
from faculty_leave_migrations import provision_leave_workflows


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',required=True)
    parser.add_argument('--host',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=3306)
    args=parser.parse_args()
    if not database.DB_NAME_PATTERN.fullmatch(args.database):
        parser.error('Invalid database identifier')
    with database.schema_maintenance():
        connection=database.get_provisioning_connection(args.database,host=args.host,port=args.port)
        if not connection:
            raise RuntimeError('Provisioning connection unavailable')
        try:
            cursor=connection.cursor()
            provision_leave_workflows(cursor)
            connection.commit();cursor.close()
        finally:
            connection.close()
    print('Provisioned additive leave workflow tables. Historical records unchanged.')


if __name__=='__main__':
    main()
