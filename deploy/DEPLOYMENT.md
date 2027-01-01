# Warden-PG Production VPS Deployment Runbook

## 1. Prerequisites (Ubuntu 22.04 / 24.04 Single Linux VPS)
- Node.js 22+ LTS
- Local MongoDB 7+ (`mongod` + `mongodb-database-tools` for `mongodump` / `mongorestore`)
- Nginx + Certbot (Let's Encrypt HTTPS)
- PM2 (`npm install -g pm2`)

## 2. Directory Setup (Uploads Outside Application Repo)
```bash
sudo mkdir -p /var/www/pg-app/current /var/www/pg-app/uploads /var/www/pg-app/tmp-backups
sudo chown -R $USER:$USER /var/www/pg-app
```

## 3. Environment Configuration
Copy `.env.example` to `/var/www/pg-app/current/.env` and generate strong secrets:
```bash
openssl rand -hex 32 # JWT_SECRET
openssl rand -hex 32 # KYC_ENCRYPTION_KEY
openssl rand -hex 32 # BACKUP_ENCRYPTION_KEY
```
Configure `MONGODB_URI=mongodb://127.0.0.1:27017/pg_manager`, `UPLOAD_ROOT=/var/www/pg-app/uploads`, `SMTP_*` (Gmail App Password), and `CLOUDINARY_*`.

## 4. Build, Bootstrap Owner & Start PM2
```bash
cd /var/www/pg-app/current
npm ci
npm run build
SEED_OWNER_PHONE=9876543210 SEED_OWNER_PIN=1234 npm run seed
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

## 5. Nginx & HTTPS
```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/warden-pg
sudo ln -s /etc/nginx/sites-available/warden-pg /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d pg.example.com
```

## 6. Encrypted Backup Verification & Restore Procedure
1. Download the `.gz.enc` backup from Cloudinary `warden-pg/db-backups/`.
2. Verify integrity without overwriting data:
   ```bash
   node scripts/restore-backup.js /path/to/pg_manager-YYYY-MM-DD.gz.enc --verify-only
   ```
3. Restore to local MongoDB:
   ```bash
   node scripts/restore-backup.js /path/to/pg_manager-YYYY-MM-DD.gz.enc --drop
   ```
