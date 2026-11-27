"""Compatibility entrypoint for older runbooks and services.

The FastAPI application now lives in main.py. Keep this shim so any existing
`uvicorn FeeReports:app` command continues to work until deployments are updated.
"""

from main import app

