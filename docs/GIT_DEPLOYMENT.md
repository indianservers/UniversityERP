# Git Deployment

This repo is now meant to deploy from:

```text
https://github.com/indianservers/AI-SchoolSoftware-Web.git
```

## DigitalOcean Backend

Run these once on a fresh Ubuntu server:

```bash
sudo apt update
sudo apt install -y apache2 mysql-server python3-venv python3-pip git curl
sudo a2enmod proxy proxy_http headers rewrite ssl
```

Clone and prepare the app:

```bash
curl -fsSL https://raw.githubusercontent.com/indianservers/AI-SchoolSoftware-Web/main/deploy/scripts/git_deploy.sh -o /tmp/erp-git-deploy.sh
sudo REPO_URL=https://github.com/indianservers/AI-SchoolSoftware-Web.git APP_DIR=/var/www/erp-school bash /tmp/erp-git-deploy.sh
```

Edit production secrets:

```bash
sudo nano /etc/erp-school/erp-backend.env
```

At minimum set:

```env
ERP_AUTH_SECRET=CHANGE_ME_LONG_RANDOM_SECRET
ERP_DB_PASSWORD=CHANGE_ME_DB_PASSWORD
ERP_MASTER_DB_PASSWORD=CHANGE_ME_MASTER_DB_PASSWORD
ERP_CORS_ORIGINS=https://your-frontend-domain.com
```

Then restart:

```bash
sudo systemctl restart erp-backend
```

## Update Backend After Git Push

After pushing new code to GitHub, SSH into the server and run:

```bash
cd /var/www/erp-school
sudo git pull --ff-only origin main
sudo -u www-data .venv/bin/python -m pip install -r backend/requirements.txt
sudo cp deploy/apache/erp-school.conf /etc/apache2/sites-available/erp-school.conf
sudo apache2ctl configtest
sudo systemctl reload apache2
sudo systemctl restart erp-backend
```

Or run the helper script:

```bash
sudo APP_DIR=/var/www/erp-school bash /var/www/erp-school/deploy/scripts/git_deploy.sh
```

Check status and logs:

```bash
sudo systemctl status erp-backend --no-pager
sudo journalctl -u erp-backend -f
```

## Frontend on Render

Connect Render to:

```text
https://github.com/indianservers/AI-SchoolSoftware-Web
```

Use these static-site settings:

```text
Branch: main
Root Directory: frontend
Build Command: leave empty
Publish Directory: .
```

Open the frontend once with your backend API:

```text
https://your-render-url.onrender.com/index.html?apiOrigin=https://api.yourdomain.com
```

That stores the backend API origin in the browser.

## Important

- Do not edit production files directly on the server.
- Change code locally, commit, push, then pull on the server.
- Keep `/etc/erp-school/erp-backend.env` only on the server.
- Keep port `8000` private; expose the backend through Apache or Nginx HTTPS.
