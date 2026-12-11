# DEPIORO AI — Production Deployment, Backup & Integration Guide

## 1. Environment Configuration
Copy `server/.env.example` to `server/.env` (or configure environment variables in your host platform). Never commit real credentials to version control.

### Required Core Variables
- `NODE_ENV=production`
- `PORT=4000`
- `DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/depioro?sslmode=require`
- `JWT_SECRET=<64-char random hex>` (`openssl rand -hex 32`)
- `WEB_URL=https://app.depioro9.in`
- `PUBLIC_API_URL=https://app.depioro9.in`
- `UPLOAD_DIR=/data/uploads` (mount a persistent volume in production)
- `ADMIN_PHONES=9999999999` (comma-separated Super Admin mobile numbers)

### Optional / External Integrations
- **Gemini AI (Text, Chat, Studio)**: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`
- **Anthropic Claude (Fallback / AI Studio)**: `ANTHROPIC_API_KEY`, `AI_MODEL=claude-opus-4-5`, `AI_MAX_CALLS_PER_HOUR=60`
- **Razorpay Subscriptions & Webhooks**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
  - Webhook URL: `https://<your-domain>/api/billing/webhook`
  - Events: `payment.captured`, `payment.failed`, `refund.processed`
- **Google Places & Google Business Profile**: `GOOGLE_PLACES_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - OAuth Callback: `https://<your-domain>/api/google/oauth/callback`
- **WhatsApp Cloud API**: `WHATSAPP_PROVIDER=meta`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`
- **SMS / Voice (Twilio)**: `SMS_PROVIDER=twilio`, `VOICE_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
- **Email (Resend / SMTP)**: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`

---

## 2. Database Migration & Initial Seed

```bash
# 1. Apply schema migrations safely in production
npm --prefix server run db:deploy

# 2. Seed initial subscription plans & system settings (idempotent)
npm --prefix server run db:seed
```

---

## 3. Build & Run

### Docker
```bash
docker build -t depioro-ai .
docker run -d \
  --name depioro-ai \
  -p 4000:4000 \
  --env-file server/.env \
  -v depioro_uploads:/data/uploads \
  depioro-ai
```

### Node.js (Bare Metal / VM)
```bash
npm --prefix server ci
npm --prefix web ci
npm --prefix web run build
npm --prefix server run build
npm --prefix server run start:prod
```

Verify health endpoint:
```bash
curl -fsS https://<your-domain>/api/health
# Expected: {"ok":true,"db":"ok","uptimeSeconds":...,"timestamp":"..."}
```

---

## 4. Backup & Disaster Recovery

### Automated Daily PostgreSQL Backup
Run via cron or managed database snapshots:
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="/backups/depioro_$(date +%F).dump"
```
Also back up the `UPLOAD_DIR` (`/data/uploads`) volume daily so generated posters and uploaded media remain intact.

### Restore Procedure
```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" /backups/depioro_YYYY-MM-DD.dump
```

---

## 5. Security & Operational Checklist
1. Ensure `NODE_ENV=production` so stack traces are suppressed, structured JSON logs are emitted, and strict Razorpay signature enforcement is active.
2. Rotate `JWT_SECRET` and API keys immediately if compromised.
3. Restrict `ADMIN_PHONES` strictly to authorized Super Admin operators.
4. Confirm HTTPS termination at your reverse proxy / load balancer with `trust proxy` enabled (already configured in `server/src/app.ts`).
5. Monitor `/api/health` (returns HTTP `503` if PostgreSQL is unreachable).
