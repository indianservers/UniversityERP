#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/erp-school}"
DOMAIN="${DOMAIN:-localhost}"

echo "== ERP deploy check =="
echo "App dir: ${APP_DIR}"
echo "Domain: ${DOMAIN}"

echo "-- Files"
test -f "${APP_DIR}/frontend/index.html"
test -f "${APP_DIR}/backend/main.py"
test -f "${APP_DIR}/backend/requirements.txt"

echo "-- Python"
"${APP_DIR}/.venv/bin/python" --version
"${APP_DIR}/.venv/bin/python" -m pip show fastapi uvicorn mysql-connector-python >/dev/null

echo "-- Backend import"
cd "${APP_DIR}/backend"
"${APP_DIR}/.venv/bin/python" - <<'PY'
from main import app
print("FastAPI app import OK", app.title)
PY

echo "-- Service"
systemctl is-enabled erp-backend.service || true
systemctl --no-pager --full status erp-backend.service || true

echo "-- Apache redirects"
if [ -d /etc/apache2 ]; then
    if grep -RInE 'RewriteRule .*(login|install|reinstall)\.html.*(Login|Install|Reinstall)\.html.*\[R=302,L,NC\]' /etc/apache2/sites-enabled /etc/apache2/sites-available 2>/dev/null; then
        echo "ERROR: Apache has a case-insensitive canonical HTML redirect that can self-loop."
        exit 1
    fi
fi

echo "-- HTTP"
curl -fsS "http://127.0.0.1:8000/api/auth/verify" -o /dev/null || true
curl -I "http://${DOMAIN}/" || true
curl -fsSIL --max-redirs 3 "http://${DOMAIN}/Login.html" -o /dev/null
curl -fsSIL --max-redirs 3 "http://${DOMAIN}/login.html" -o /dev/null
curl -I "http://${DOMAIN}/api/auth/verify" || true

echo "Deploy check finished."
