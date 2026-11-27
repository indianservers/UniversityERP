"""Additive, repeatable central ledger migration. Run from the repository root.

    .venv/Scripts/python.exe backend/migrations/20261106_platform_onboarding.py

Uses ERP_SIGNUP_DB / ERP_COMPANY_ACCESS_DB. Does not connect to school MySQL databases.
Existing applications are preserved with an empty legacy profile and version 1.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import PlatformOnboarding
import company_access

if __name__ == '__main__':
    db = PlatformOnboarding.store()
    db.close()
    with company_access.store():
        pass
    print('Central platform ledger migration complete; school databases unchanged.')
