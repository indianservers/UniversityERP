# DigitalOcean Apache MySQL Deployment

This ERP is easiest to deploy as:

- Apache serves `frontend/` as static files.
- Apache reverse-proxies `/api` to FastAPI on `127.0.0.1:8000`.
- FastAPI runs with `systemd`.
- MySQL runs locally on the Droplet or as a DigitalOcean Managed MySQL database.

If you want the frontend on Render/Netlify/Vercel and only the backend on DigitalOcean, also follow `docs/SPLIT_FRONTEND_BACKEND_DEPLOYMENT.md`.

## 1. Server Packages

```bash
sudo apt update
sudo apt install -y apache2 mysql-server python3-venv python3-pip git curl
sudo a2enmod proxy proxy_http headers rewrite ssl
sudo systemctl restart apache2
```

## 2. Copy Project

Recommended production path:

```bash
sudo mkdir -p /var/www/erp-school
sudo rsync -a --delete ./backend ./frontend ./deploy /var/www/erp-school/
sudo chown -R www-data:www-data /var/www/erp-school
```

Do not deploy local `.venv`, `node_modules`, `backups`, or old `version_*_backup_*` folders.

## 3. Python Environment

```bash
cd /var/www/erp-school
sudo -u www-data python3 -m venv .venv
sudo -u www-data .venv/bin/python -m pip install --upgrade pip
sudo -u www-data .venv/bin/python -m pip install -r backend/requirements.txt
```

## 4. MySQL

Create a dedicated user. Avoid `root` in production.

```bash
sudo mysql
```

```sql
CREATE DATABASE IF NOT EXISTS management_software CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS erp_master CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'erp_user'@'localhost' IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';
GRANT ALL PRIVILEGES ON management_software.* TO 'erp_user'@'localhost';
GRANT ALL PRIVILEGES ON erp_master.* TO 'erp_user'@'localhost';
FLUSH PRIVILEGES;
```

Import schema if this is a fresh server:

```bash
mysql -u erp_user -p management_software < /var/www/erp-school/backend/management_software_schema.sql
```

## 5. Environment File

```bash
sudo mkdir -p /etc/erp-school
sudo cp /var/www/erp-school/deploy/env/erp-backend.env.example /etc/erp-school/erp-backend.env
sudo nano /etc/erp-school/erp-backend.env
sudo chown root:www-data /etc/erp-school/erp-backend.env
sudo chmod 640 /etc/erp-school/erp-backend.env
```

Set:

- `ERP_AUTH_SECRET`
- `ERP_BOOTSTRAP_ADMIN_USERNAME` and `ERP_BOOTSTRAP_ADMIN_PASSWORD` if you want a different first-login account
- `ERP_DB_PASSWORD`
- `ERP_MASTER_DB_PASSWORD`
- `ERP_CORS_ORIGINS=https://your-domain.com`

## 6. systemd Backend

```bash
sudo cp /var/www/erp-school/deploy/systemd/erp-backend.service /etc/systemd/system/erp-backend.service
sudo mkdir -p /var/log/erp-school
sudo chown www-data:www-data /var/log/erp-school
sudo systemctl daemon-reload
sudo systemctl enable --now erp-backend
sudo systemctl status erp-backend --no-pager
```

Backend logs:

```bash
sudo journalctl -u erp-backend -f
sudo tail -f /var/log/erp-school/backend.log
sudo tail -f /var/log/erp-school/backend-error.log
```

## 7. Apache Site

```bash
sudo cp /var/www/erp-school/deploy/apache/erp-school.conf /etc/apache2/sites-available/erp-school.conf
sudo nano /etc/apache2/sites-available/erp-school.conf
sudo a2ensite erp-school.conf
sudo apache2ctl configtest
sudo systemctl reload apache2
```

Replace `school.example.com` with your real domain.

If `/install.html` or `/reinstall.html` returns 404 after a Git deploy, Apache is serving files case-sensitively. The shipped Apache config redirects those lowercase URLs to `Install.html` and `Reinstall.html`; re-copy the config and reload Apache:

```bash
sudo cp /var/www/erp-school/deploy/apache/erp-school.conf /etc/apache2/sites-available/erp-school.conf
sudo nano /etc/apache2/sites-available/erp-school.conf
sudo apache2ctl configtest
sudo systemctl reload apache2
```

Keep your real `ServerName` when editing the copied config.

## 8. HTTPS

After DNS points to the Droplet:

```bash
sudo apt install -y certbot python3-certbot-apache
sudo certbot --apache -d your-domain.com
```

After enabling HTTPS, edit `/etc/erp-school/erp-backend.env`:

```bash
ERP_CORS_ORIGINS=https://your-domain.com
```

Then:

```bash
sudo systemctl restart erp-backend
```

## 9. Deployment Check

```bash
sudo bash /var/www/erp-school/deploy/scripts/deploy_check.sh
```

If your domain is live:

```bash
sudo DOMAIN=your-domain.com bash /var/www/erp-school/deploy/scripts/deploy_check.sh
```

## 10. Important Production Notes

- Frontend now prefers same-origin `/api`, so Apache reverse proxy is the clean production path.
- Do not expose FastAPI port `8000` publicly. Keep it bound to `127.0.0.1`.
- Use a strong MySQL password and a dedicated `erp_user`.
- Keep `/etc/erp-school/erp-backend.env` out of git.
- Back up both MySQL databases daily.
- Keep `frontend/vendor/` deployed because many pages use offline JS/CSS libraries.
- After changing backend Python files, run `sudo systemctl restart erp-backend`.
- After changing frontend files, Apache usually needs no restart.

## Quick Backup Commands

```bash
mkdir -p ~/erp-backups
mysqldump -u erp_user -p management_software | gzip > ~/erp-backups/management_software_$(date +%F_%H%M).sql.gz
mysqldump -u erp_user -p erp_master | gzip > ~/erp-backups/erp_master_$(date +%F_%H%M).sql.gz
tar -czf ~/erp-backups/frontend_backend_$(date +%F_%H%M).tar.gz /var/www/erp-school/frontend /var/www/erp-school/backend
```
