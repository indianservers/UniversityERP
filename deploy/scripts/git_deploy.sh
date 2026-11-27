#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/erp-school}"
REPO_URL="${REPO_URL:-https://github.com/indianservers/AI-SchoolSoftware-Web.git}"
BRANCH="${BRANCH:-main}"
SERVICE_NAME="${SERVICE_NAME:-erp-backend}"
ENV_FILE="${ENV_FILE:-/etc/erp-school/erp-backend.env}"
APACHE_SITE_FILE="${APACHE_SITE_FILE:-/etc/apache2/sites-available/erp-school.conf}"

if [ "$(id -u)" -eq 0 ]; then
    SUDO=""
else
    SUDO="sudo"
fi

echo "Deploying ${REPO_URL} (${BRANCH}) to ${APP_DIR}"

if [ ! -d "${APP_DIR}/.git" ]; then
    ${SUDO} mkdir -p "$(dirname "${APP_DIR}")"
    ${SUDO} git clone --branch "${BRANCH}" "${REPO_URL}" "${APP_DIR}"
else
    ${SUDO} git -C "${APP_DIR}" fetch origin "${BRANCH}"
    ${SUDO} git -C "${APP_DIR}" checkout "${BRANCH}"
    ${SUDO} git -C "${APP_DIR}" pull --ff-only origin "${BRANCH}"
fi

${SUDO} chown -R www-data:www-data "${APP_DIR}"

if [ ! -d "${APP_DIR}/.venv" ]; then
    ${SUDO} -u www-data python3 -m venv "${APP_DIR}/.venv"
fi

${SUDO} -u www-data "${APP_DIR}/.venv/bin/python" -m pip install --upgrade pip
${SUDO} -u www-data "${APP_DIR}/.venv/bin/python" -m pip install -r "${APP_DIR}/backend/requirements.txt"

${SUDO} mkdir -p /etc/erp-school /var/log/erp-school
${SUDO} chown www-data:www-data /var/log/erp-school

if [ ! -f "${ENV_FILE}" ]; then
    ${SUDO} cp "${APP_DIR}/deploy/env/erp-backend.env.example" "${ENV_FILE}"
    ${SUDO} chown root:www-data "${ENV_FILE}"
    ${SUDO} chmod 640 "${ENV_FILE}"
    echo "Created ${ENV_FILE}. Edit it before starting production."
fi

${SUDO} cp "${APP_DIR}/deploy/systemd/erp-backend.service" /etc/systemd/system/erp-backend.service
${SUDO} systemctl daemon-reload

if systemctl list-unit-files | grep -q "^${SERVICE_NAME}.service"; then
    ${SUDO} systemctl enable "${SERVICE_NAME}" >/dev/null
    ${SUDO} systemctl restart "${SERVICE_NAME}"
fi

if command -v apache2ctl >/dev/null 2>&1; then
    ${SUDO} cp "${APP_DIR}/deploy/apache/erp-school.conf" "${APACHE_SITE_FILE}"
    ${SUDO} a2ensite "$(basename "${APACHE_SITE_FILE}")" >/dev/null
    ${SUDO} apache2ctl configtest
    ${SUDO} systemctl reload apache2
fi

echo "Done. Current commit:"
git -C "${APP_DIR}" --no-pager log -1 --oneline
