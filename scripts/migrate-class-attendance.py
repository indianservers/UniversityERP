"""Upgrade existing working-day master tables with company maintenance credentials."""
import argparse
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"backend"))
import database
from InstituteWorkingDaysRouter import ensure_calendar_schema

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database",required=True,help="Explicit school database to upgrade")
    args=parser.parse_args()
    target=database.validate_database_name(args.database)
    with database.schema_maintenance():
        conn=database.get_provisioning_connection(target)
        try:
            ensure_calendar_schema(conn)
        finally:
            conn.close()
    print("Working-day master migration completed.")

if __name__=="__main__":
    main()
