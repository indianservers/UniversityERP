"""Provision additive attendance workflows using company maintenance credentials.

Usage: .venv/Scripts/python scripts/migrate-faculty-attendance.py --database SCHOOL_DB
Existing attendance, leave, device and payroll records are never rewritten.
"""
import argparse
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import database
from faculty_attendance_migrations import provision_attendance


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',required=True)
    parser.add_argument('--host',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=3306)
    args=parser.parse_args()
    if not database.DB_NAME_PATTERN.fullmatch(args.database):parser.error('Invalid database identifier')
    with database.schema_maintenance():
        conn=database.get_provisioning_connection(args.database,host=args.host,port=args.port)
        if not conn:raise RuntimeError('Provisioning connection unavailable')
        try:
            cursor=conn.cursor();provision_attendance(cursor);conn.commit();cursor.close()
        finally:conn.close()
    print('Attendance workflow metadata provisioned. Existing records preserved.')


if __name__=='__main__':main()
