# ✅ Pre-Deployment Checklist

Quick checklist before deploying RichieBot to production (Render, Railway, or any platform).

## 1️⃣ Environment Configuration

### Required Variables
- [ ] `DISCORD_TOKEN` - Your bot token from Discord Developer Portal
- [ ] `CLIENT_ID` - Your Discord application client ID
- [ ] `OWNER_IDS` - Your Discord user ID (17-19 digits, comma-separated if multiple)
- [ ] `POSTGRES_URL` - PostgreSQL connection string (provided by hosting platform)
- [ ] `NODE_ENV=production`

### Security Variables
- [ ] `POSTGRES_SSL=true` (REQUIRED in production)
- [ ] `CORS_ORIGIN` - Your domain (NOT `*` in production!)
- [ ] `LOG_LEVEL=warn` or `error` (not `debug`)

### Optional but Recommended
- [ ] `SENTRY_DSN` - For error tracking (highly recommended)
- [ ] `MULTI_GUILD=true` - If bot will be in multiple servers

## 2️⃣ Discord Bot Setup

- [ ] Bot created in [Discord Developer Portal](https://discord.com/developers/applications)
- [ ] Bot token copied (keep it secret!)
- [ ] CLIENT_ID noted
- [ ] Bot invited to server with proper permissions:
  - [ ] Manage Channels
  - [ ] Manage Roles
  - [ ] Send Messages
  - [ ] Embed Links
  - [ ] Use Slash Commands
  - [ ] Read Message History

## 3️⃣ Database Setup

### For Render:
- [ ] PostgreSQL instance created
- [ ] Internal Database URL copied
- [ ] Database accessible from web service

### For Railway:
- [ ] PostgreSQL plugin added
- [ ] DATABASE_URL automatically configured

### For Self-Hosted:
- [ ] PostgreSQL 13+ installed
- [ ] Database created: `CREATE DATABASE richiebot;`
- [ ] User created with permissions
- [ ] Connection string formatted correctly

## 4️⃣ Code Preparation

- [ ] Latest code pulled from repository
- [ ] `.env.example` copied to `.env` and configured
- [ ] All environment variables set
- [ ] Dependencies installed: `npm ci --omit=dev`
- [ ] No sensitive files committed to git (check `.gitignore`)

## 5️⃣ Platform-Specific Setup

### Render:
- [ ] Web Service created and connected to GitHub
- [ ] Build Command: `npm ci --omit=dev`
- [ ] Start Command: `npm start`
- [ ] Environment variables configured in dashboard
- [ ] Health check path: `/health`
- [ ] Auto-deploy enabled

### Railway:
- [ ] Project created
- [ ] PostgreSQL plugin added
- [ ] GitHub repo connected
- [ ] Environment variables added
- [ ] Auto-deploy on push enabled

### Docker:
- [ ] Docker installed
- [ ] `.env` file created
- [ ] `docker-compose.yml` configured
- [ ] Ready to run: `docker-compose up -d`

### VPS:
- [ ] Node.js 18+ installed
- [ ] PostgreSQL installed and configured
- [ ] PM2 installed: `npm install -g pm2`
- [ ] Nginx configured (optional)
- [ ] SSL certificate (optional, via Let's Encrypt)

## 6️⃣ Database Migration

- [ ] Migrations applied: `npm run migrate`
- [ ] Schema version verified: `npm run migrate:status`
- [ ] No schema mismatch errors

## 7️⃣ Security Verification

### Critical Security Checks:
- [ ] ✅ `CORS_ORIGIN` is NOT `*` in production
- [ ] ✅ `POSTGRES_SSL=true` in production
- [ ] ✅ `OWNER_IDS` contains only valid Discord IDs (17-19 digits)
- [ ] ✅ `.env` file is in `.gitignore` (NOT committed)
- [ ] ✅ `NODE_ENV=production` set
- [ ] ✅ `LOG_LEVEL=warn` or `error` (not debug)

### Additional Security:
- [ ] Bot token never exposed in logs or code
- [ ] Database password secure and not default
- [ ] Hosting platform uses HTTPS
- [ ] Health check endpoint doesn't expose sensitive data

## 8️⃣ Post-Deployment Verification

### Immediately After Deploy:
- [ ] Check hosting platform logs for "ONLINE ✅"
- [ ] Bot shows as online in Discord
- [ ] Health endpoint accessible: `https://your-bot.com/health`
- [ ] Response: `{"status":"healthy",...}`

### Test Commands:
```
/ping              - Should respond with latency
/help              - Should show command list
/stats             - Should show bot statistics
```

### Database Check:
- [ ] Bot connected to PostgreSQL (not degraded mode)
- [ ] No "DEGRADED MODE" warnings in logs
- [ ] Data persists after bot restart

### Command Registration:
- [ ] Slash commands appear in Discord (may take up to 1 hour for global)
- [ ] For instant testing, use `GUILD_ID` for single-server deployment

## 9️⃣ Monitoring Setup

- [ ] Uptime monitoring configured (UptimeRobot, Pingdom, etc.)
- [ ] Error tracking enabled (Sentry or similar)
- [ ] Log monitoring setup (optional but recommended)
- [ ] Database backup scheduled

## 🔟 Final Checks

- [ ] Bot responds to commands in Discord
- [ ] No errors in hosting platform logs
- [ ] Database queries working (test with `/leveling` or similar)
- [ ] All critical features tested
- [ ] Documentation updated (if customized)
- [ ] Team/users notified of deployment

---

## 🚨 Common Issues

### Bot Not Responding
1. Check logs for errors
2. Verify `DISCORD_TOKEN` is correct
3. Ensure bot has proper Discord permissions
4. Check if bot is online in Discord

### Database Connection Failed
1. Verify `POSTGRES_URL` is correct
2. Check `POSTGRES_SSL=true` is set
3. Ensure database is accessible from bot server
4. Verify credentials are correct

### Slash Commands Not Appearing
1. Global commands take up to 1 hour to propagate
2. Use `GUILD_ID` for instant testing in one server
3. Check bot has `applications.commands` scope
4. Verify `CLIENT_ID` is correct

### CORS Errors
1. Ensure `CORS_ORIGIN` is set to your domain
2. Not using `*` in production
3. Multiple domains separated by commas
4. Include protocol: `https://domain.com`

### Schema Version Mismatch
1. Run `npm run migrate` to apply migrations
2. Check `SCHEMA_VERSION` in environment matches codebase
3. Verify database connection during migration

---

## 📞 Support Resources

- **Deployment Guide**: See `DEPLOYMENT.md`
- **Security Policy**: See `SECURITY.md`
- **Security Fixes**: See `SECURITY_FIXES.md`
- **Environment Template**: See `.env.production.example`

---

## 🎉 Ready to Deploy!

Once all checkboxes are checked, you're ready to deploy:

### For Render/Railway:
1. Push to GitHub
2. Platform auto-deploys
3. Monitor logs for successful startup

### For Docker:
```bash
docker-compose up -d
docker-compose logs -f bot
```

### For VPS:
```bash
npm start  # or pm2 start npm --name richiebot -- start
```

---

**Good luck with your deployment!** 🚀

If you encounter issues, check the logs first and refer to `DEPLOYMENT.md` troubleshooting section.
