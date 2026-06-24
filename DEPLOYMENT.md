# 🚀 Deployment Guide

## Prerequisites

- Node.js 18+ installed
- PostgreSQL 13+ database
- Discord Bot Token ([Discord Developer Portal](https://discord.com/developers/applications))
- Hosting platform account (Render, Railway, Heroku, VPS, etc.)

## Quick Start (Local Development)

1. **Clone and Install**
```bash
git clone <your-repo-url>
cd RichieBot
npm install
```

2. **Configure Environment**
```bash
cp .env.example .env
# Edit .env with your credentials
```

3. **Setup Database**
```bash
# Ensure PostgreSQL is running
npm run migrate
```

4. **Start Bot**
```bash
npm start
```

## Production Deployment

### Option 1: Render (Recommended)

#### Step 1: Create PostgreSQL Database
1. Go to [Render Dashboard](https://dashboard.render.com/)
2. Click "New +" → "PostgreSQL"
3. Configure:
   - **Name**: `richiebot-db`
   - **Database**: `richiebot`
   - **User**: `richiebot` (auto-generated)
   - **Region**: Choose closest to your users
   - **Plan**: Free or Starter ($7/mo)
4. Click "Create Database"
5. Copy the **Internal Database URL** (starts with `postgresql://`)

#### Step 2: Create Web Service
1. Click "New +" → "Web Service"
2. Connect your GitHub repository
3. Configure:
   - **Name**: `richiebot`
   - **Region**: Same as database
   - **Branch**: `main`
   - **Root Directory**: Leave blank
   - **Runtime**: `Node`
   - **Build Command**: `npm ci --omit=dev`
   - **Start Command**: `npm start`
   - **Plan**: Free or Starter ($7/mo)

#### Step 3: Environment Variables
Add these environment variables in Render:

```bash
# Required
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_discord_client_id_here
OWNER_IDS=your_discord_user_id_here

# Database (paste from Step 1)
POSTGRES_URL=postgresql://richiebot:***@***-postgres:5432/richiebot

# Configuration
NODE_ENV=production
LOG_LEVEL=warn
PORT=3000

# Security
CORS_ORIGIN=https://your-custom-domain.com
POSTGRES_SSL=true

# Optional
SENTRY_DSN=your_sentry_dsn_here
MULTI_GUILD=true
```

#### Step 4: Deploy
1. Click "Create Web Service"
2. Wait for deployment (3-5 minutes)
3. Check logs for "ONLINE ✅"

#### Step 5: Health Check Configuration
Render auto-configures health checks:
- **Path**: `/health`
- **Expected Status**: `200 OK`

### Option 2: Railway

#### Step 1: Create Project
1. Go to [Railway](https://railway.app/)
2. Click "New Project" → "Deploy PostgreSQL"
3. Add your GitHub repository: "New" → "GitHub Repo"

#### Step 2: Configure Variables
Railway auto-generates `DATABASE_URL`. Add these:

```bash
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_discord_client_id_here
OWNER_IDS=your_discord_user_id_here
NODE_ENV=production
LOG_LEVEL=warn
CORS_ORIGIN=https://your-domain.com
MULTI_GUILD=true
```

#### Step 3: Deploy
Railway automatically deploys on git push. Check logs for successful startup.

### Option 3: Docker (Self-Hosted)

#### Using Docker Compose (Recommended)

1. **Configure Environment**
```bash
cp .env.example .env
# Edit .env with your credentials
```

2. **Start Services**
```bash
docker-compose up -d
```

3. **View Logs**
```bash
docker-compose logs -f bot
```

4. **Stop Services**
```bash
docker-compose down
```

#### Using Docker Only

1. **Build Image**
```bash
docker build -t richiebot:latest .
```

2. **Run Container**
```bash
docker run -d \
  --name richiebot \
  --env-file .env \
  -p 3000:3000 \
  --restart unless-stopped \
  richiebot:latest
```

### Option 4: VPS (DigitalOcean, Linode, AWS EC2)

#### Step 1: Setup Server
```bash
# SSH into your server
ssh user@your-server-ip

# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Install PostgreSQL
sudo apt install -y postgresql postgresql-contrib

# Install PM2 (process manager)
sudo npm install -g pm2
```

#### Step 2: Setup PostgreSQL
```bash
sudo -u postgres psql

CREATE DATABASE richiebot;
CREATE USER richiebot WITH PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE richiebot TO richiebot;
\q
```

#### Step 3: Deploy Bot
```bash
# Clone repository
git clone <your-repo-url> /opt/richiebot
cd /opt/richiebot

# Install dependencies
npm ci --omit=dev

# Create .env file
nano .env
# Add your configuration (see below)

# Run migrations
npm run migrate

# Start with PM2
pm2 start npm --name richiebot -- start
pm2 save
pm2 startup
```

#### Step 4: Configure Nginx (Optional - for web dashboard)
```bash
sudo apt install -y nginx

sudo nano /etc/nginx/sites-available/richiebot
```

Add configuration:
```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable site:
```bash
sudo ln -s /etc/nginx/sites-available/richiebot /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

#### Step 5: SSL with Let's Encrypt (Optional)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

## Environment Configuration

### Minimum Required Variables
```bash
DISCORD_TOKEN=your_discord_bot_token
CLIENT_ID=your_discord_client_id
OWNER_IDS=your_discord_user_id
POSTGRES_URL=postgresql://user:pass@host:5432/db
NODE_ENV=production
```

### Complete Production Configuration
```bash
# Discord Bot Configuration
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_discord_client_id_here
GUILD_ID=  # Optional: for testing in single server
OWNER_IDS=123456789012345678,987654321098765432  # Comma-separated
MULTI_GUILD=true  # Enable for all servers

# Runtime
NODE_ENV=production
LOG_LEVEL=warn  # Options: error, warn, info, debug
LOG_TO_FILE=false  # Set true if you want file logging
SENTRY_DSN=  # Optional: error tracking

# Web/API
PORT=3000
WEB_HOST=0.0.0.0
PORT_RETRY_ATTEMPTS=5
CORS_ORIGIN=https://yourdomain.com  # ⚠️ NEVER use * in production!

# PostgreSQL
POSTGRES_URL=postgresql://user:password@host:5432/database
POSTGRES_SSL=true
POSTGRES_SSL_REJECT_UNAUTHORIZED=  # Leave empty or true for production
POSTGRES_HOST=localhost  # Only if not using POSTGRES_URL
POSTGRES_PORT=5432
POSTGRES_DB=richiebot
POSTGRES_USER=richiebot
POSTGRES_PASSWORD=your_secure_password

# PostgreSQL Connection Pool
POSTGRES_MAX_CONNECTIONS=20  # Adjust based on hosting plan
POSTGRES_MIN_CONNECTIONS=2
POSTGRES_CONNECTION_TIMEOUT=10000
POSTGRES_IDLE_TIMEOUT=30000
POSTGRES_RETRIES=3
POSTGRES_BACKOFF_BASE=100
POSTGRES_BACKOFF_MULTIPLIER=2

# Migration & Schema
AUTO_MIGRATE=true
POSTGRES_MIGRATION_TABLE=schema_migrations
SCHEMA_VERSION=1
SCHEMA_VERSION_LABEL=baseline-v1

# Backup Configuration
BACKUP_DIR=./backups
BACKUP_RETENTION_DAYS=14
POSTGRES_RESTORE_URL=  # Optional: different DB for restore

# Optional API Keys
TMDB_API_KEY=  # For movie search features
```

## Database Management

### Run Migrations
```bash
npm run migrate
```

### Check Migration Status
```bash
npm run migrate:status
```

### Verify Schema Version
```bash
npm run migrate:check
```

### Backup Database
```bash
npm run backup:db
```

### Restore Database
```bash
npm run restore:db -- --confirm --input ./backups/richiebot-backup-20260624.dump
```

### Restore Drill (Test Backups)
```bash
npm run backup:drill
```

## Post-Deployment Checklist

### 1. Verify Bot is Online
- Check hosting logs for "ONLINE ✅" message
- Bot should appear online in Discord
- Test with `/ping` command

### 2. Configure Discord Bot Permissions
Invite URL:
```
https://discord.com/api/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=8&scope=bot%20applications.commands
```

Recommended Permissions:
- Manage Channels
- Manage Roles
- Manage Messages
- Send Messages
- Embed Links
- Read Message History
- Add Reactions
- Use Slash Commands

### 3. Test Core Features
```
/ping              - Check bot latency
/help              - View available commands
/config            - Configure bot settings (admin only)
/stats             - View bot statistics
```

### 4. Configure Guild Settings
```
/config prefix !            - Set command prefix
/config modrole @Moderator  - Set moderator role
/welcome setup              - Configure welcome messages
/leveling setup             - Enable XP system
```

### 5. Monitor Health
- Visit `https://your-bot-url.com/health`
- Should return: `{"status":"healthy",...}`

### 6. Setup Monitoring (Optional)
- Configure Sentry for error tracking
- Setup uptime monitoring (UptimeRobot, Pingdom)
- Enable log aggregation (Logtail, Papertrail)

## Troubleshooting

### Bot Not Starting

**Check Logs:**
```bash
# Render/Railway: Check dashboard logs
# VPS with PM2:
pm2 logs richiebot
```

**Common Issues:**
1. **Invalid DISCORD_TOKEN**: Regenerate token in Discord Developer Portal
2. **Database Connection Failed**: Check POSTGRES_URL and SSL settings
3. **Schema Version Mismatch**: Run `npm run migrate`
4. **Missing Permissions**: Ensure bot has required Discord permissions

### Database Issues

**Connection Timeout:**
- Increase `POSTGRES_CONNECTION_TIMEOUT`
- Check database is accessible from bot server
- Verify SSL settings match your PostgreSQL configuration

**Schema Version Mismatch:**
```bash
npm run migrate:status  # Check current version
npm run migrate         # Apply migrations
```

**Data Not Persisting:**
- Check logs for "DEGRADED MODE" warning
- Verify PostgreSQL connection successful
- Check database credentials

### Slash Commands Not Appearing

**Global Commands (takes up to 1 hour):**
```bash
# Set MULTI_GUILD=true
# Wait 1 hour for Discord to propagate commands globally
```

**Guild-Specific Commands (instant):**
```bash
# Set GUILD_ID=your_test_server_id
# Commands appear immediately in that server
```

**Force Re-register:**
1. Set `deleteCommands: true` in `src/config/bot.js`
2. Restart bot
3. Set back to `false`
4. Restart again

### Performance Issues

**High Memory Usage:**
- Reduce `POSTGRES_MAX_CONNECTIONS`
- Enable database connection pooling
- Check for memory leaks in custom commands

**Slow Response Times:**
- Add database indexes for frequent queries
- Enable caching for guild configs
- Reduce `LOG_LEVEL` to `warn` or `error`

**Rate Limited by Discord:**
- Implement longer cooldowns for heavy commands
- Use bulk operations where possible
- Check abuse protection logs

## Maintenance

### Regular Tasks

**Daily:**
- Monitor error logs
- Check bot uptime
- Verify health endpoint

**Weekly:**
- Review usage statistics
- Check database size
- Review failed command attempts

**Monthly:**
- Update dependencies (`npm audit fix`)
- Rotate database backups
- Review and prune old data

### Updates

**Update Bot Code:**
```bash
git pull origin main
npm ci --omit=dev
npm run migrate  # If schema changed
pm2 restart richiebot  # or restart hosting service
```

**Update Dependencies:**
```bash
npm update
npm audit fix
npm run migrate:check  # Verify compatibility
```

### Scaling

**Vertical Scaling (Recommended):**
- Upgrade hosting plan for more CPU/RAM
- Increase database connection pool
- Add Redis for caching (future feature)

**Horizontal Scaling (Advanced):**
- Not currently supported
- Would require Redis for shared state
- Load balancer for multiple instances

## Support

- **Documentation**: Check README.md and SECURITY.md
- **Issues**: Open GitHub issue for bugs
- **Discord**: Join support server (if available)

---

**Last Updated**: June 2026
**Bot Version**: 2.1.0
