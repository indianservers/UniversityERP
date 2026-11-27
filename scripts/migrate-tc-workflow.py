"""Explicit schema upgrade for production safe-mode deployments."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import database
from TransferCertificateRouter import ensure_transfer_certificate_tables
conn = database.get_db_connection()
if not conn:
    raise SystemExit("Database connection failed")
try:
    ensure_transfer_certificate_tables(conn, force=True)
    print("TC workflow schema is ready.")
finally:
    conn.close()
