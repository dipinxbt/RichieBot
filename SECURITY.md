# 🔒 Security Policy

## Reporting Security Vulnerabilities

If you discover a security vulnerability in RichieBot, please report it privately to the maintainers. Do not open a public issue.

## Security Features

### 1. **Environment Variable Protection**
- All sensitive credentials stored in `.env` files (not committed to git)
- Discord tokens, database passwords, and API keys isolated from codebase
- Owner IDs validated to ensure they are valid Discord snowflakes (17-19 digit IDs)

### 2. **SQL Injection Prevention**
- **Parameterized Queries**: All database queries use parameterized statements (`$1`, `$2`, etc.)
- **Identifier Allowlisting**: Table names validated against allowlist before use
- **Input Validation**: User inputs validated with Zod schemas

### 3. **Permission System**
- Multi-level authorization (owner, admin, moderator)
- Per-command permission checks
- Guild owner bypass for critical operations
- Role-based access control (RBAC)

### 4. **Rate Limiting & Abuse Protection**
- Command cooldowns for risky operations
- Automatic detection of abuse patterns
- Anomaly detection for repeated cooldown breaches
- In-memory rate limiting for web endpoints

### 5. **SSL/TLS Security**
- **Production Default**: SSL certificate validation enabled by default
- Certificate validation can only be disabled with explicit environment variable
- Support for custom CA certificates via `POSTGRES_SSL_CA`

### 6. **CORS Protection**
- Wildcard CORS (`*`) blocked in production environments
- Must specify allowed origins explicitly in production
- Enforced at application startup

### 7. **Input Sanitization**
- Embed text sanitization (emoji removal, whitespace normalization)
- URL protocol validation (only `http:` and `https:` allowed)
- Channel name length enforcement (100 character limit)
- Command input length limits (2000 characters for strings)

### 8. **Path Traversal Prevention**
- Backup directory validation ensures paths stay within project root
- Forbidden directory protection (`.git`, `node_modules`, etc.)
- Resolved paths checked against project root

### 9. **Docker Security**
- Container runs as non-root user (`nodejs:1001`)
- Minimal attack surface with Alpine Linux base
- Production dependencies only (`npm ci --omit=dev`)

### 10. **Error Handling**
- Structured error types with user-friendly messages
- Stack traces hidden in production
- Trace IDs for debugging without exposing internals
- Graceful degradation on failures

## Security Best Practices

### Environment Configuration

#### Required Variables (Production)
```bash
# Discord Configuration
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_application_client_id
OWNER_IDS=your_discord_user_id  # Must be valid Discord snowflake(s)

# Database Configuration
POSTGRES_URL=postgresql://user:password@host:5432/database
POSTGRES_SSL=true
# Only set to false for local development, NEVER in production:
# POSTGRES_SSL_REJECT_UNAUTHORIZED=false

# Runtime Configuration
NODE_ENV=production
LOG_LEVEL=warn

# CORS Security
# ⚠️ IMPORTANT: Do NOT use * in production!
CORS_ORIGIN=https://yourdomain.com
```

#### Optional but Recommended
```bash
# Error Tracking
SENTRY_DSN=your_sentry_dsn

# Custom SSL Certificate Authority
POSTGRES_SSL_CA=/path/to/ca-certificate.crt

# Backup Configuration
BACKUP_DIR=./backups
BACKUP_RETENTION_DAYS=14
```

### Database Security

1. **Use SSL/TLS Connections**: Always enable SSL for PostgreSQL in production
2. **Connection Pooling**: Limit max connections based on your hosting plan
3. **Schema Versioning**: Ensure schema version matches before starting
4. **Regular Backups**: Use `npm run backup:db` to create backups regularly

### Hosting Platform Configuration

#### Render
```bash
# Render provides DATABASE_URL automatically with SSL
# Your bot will use it automatically via POSTGRES_URL fallback

# Additional settings:
NODE_ENV=production
OWNER_IDS=123456789012345678
CORS_ORIGIN=https://yourdomain.com
LOG_LEVEL=warn
```

#### Railway
```bash
# Railway provides POSTGRES_URL with SSL parameters
# The bot detects Railway environment automatically

RAILWAY_ENVIRONMENT=production  # Set automatically
NODE_ENV=production
OWNER_IDS=123456789012345678
```

#### Docker Deployment
```bash
# Use docker-compose.yml for local deployment
# Ensure environment variables are set properly

docker-compose up -d
```

### Network Security

1. **Health Check Endpoint**: Available at `/health` and `/ready`
2. **Rate Limiting**: 100 requests per 60 seconds per IP (configurable)
3. **CORS Restrictions**: Only specified origins allowed in production
4. **No XSS Vectors**: Embed content properly sanitized

### Permission Guidelines

1. **Bot Permissions**: Grant minimum required permissions
2. **Owner IDs**: Only add trusted users as bot owners
3. **Moderator Roles**: Configure per-guild moderator roles via `/config`
4. **Command Permissions**: Use Discord's built-in permission system

### Audit Logging

- All risky commands logged with trace IDs
- Failed permission checks logged
- Database errors logged (without exposing credentials)
- Rate limit violations tracked

## Known Limitations

1. **In-Memory Rate Limiting**: Rate limits reset on bot restart and don't sync across multiple instances
2. **No Redis Support**: Currently uses in-memory storage for rate limiting
3. **PostgreSQL Only**: No support for other databases
4. **Single-Instance Deployment**: Not designed for horizontal scaling

## Compliance

### Data Privacy
- User data stored: Discord IDs, usernames, XP/levels, birthdays
- Guild data stored: Configuration, counters, tickets
- No PII collected beyond Discord's provided data
- Data deletion available via `/wipedata` command

### GDPR Considerations
- Users can request data deletion
- Data retention policies configurable
- Audit trails maintained for compliance

## Security Checklist (Pre-Deployment)

- [ ] `DISCORD_TOKEN` set and valid
- [ ] `OWNER_IDS` contains only trusted Discord user IDs
- [ ] `POSTGRES_URL` uses SSL connection string
- [ ] `CORS_ORIGIN` set to specific domain(s), not `*`
- [ ] `NODE_ENV=production` set
- [ ] `LOG_LEVEL=warn` or `error` to reduce noise
- [ ] `.env` file NOT committed to git
- [ ] Database backups scheduled
- [ ] Health checks configured on hosting platform
- [ ] Error tracking (Sentry) configured
- [ ] Bot permissions reviewed and minimized

## Updates and Patching

1. Keep dependencies updated: `npm audit fix`
2. Review dependency vulnerabilities: `npm audit`
3. Monitor Discord.js security advisories
4. Update PostgreSQL client (`pg`) regularly
5. Check Docker base image updates

## Incident Response

If a security breach occurs:

1. **Immediate Actions**:
   - Regenerate Discord bot token immediately
   - Rotate database passwords
   - Review audit logs for unauthorized access
   - Disable affected features

2. **Investigation**:
   - Check logs for suspicious activity
   - Review recent code changes
   - Identify attack vector

3. **Remediation**:
   - Apply security patches
   - Update affected systems
   - Monitor for recurrence

4. **Communication**:
   - Notify affected users if PII was exposed
   - Document incident and response
   - Update security measures

## Contact

For security concerns, contact the maintainers directly.

---

Last Updated: June 2026
