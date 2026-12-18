# Migrating CV TOSHA off Render (free tier sleep / DB limits)

This app is a single **Node 20 + Express** process with **PostgreSQL**. Payments now use **Paystack** (Daraja STK is off unless `ENABLE_DARAJA=1`).

## 1. Choose a host (no sleep on free tier)

| Platform | Notes |
|----------|--------|
| **Railway** | Easiest from Render. Free trial credits; Postgres add-on. |
| **Fly.io** | Always-on friendly; can attach Postgres or use Neon. |
| **Render Starter** | Paid (~$7+) — stops sleeping. |
| **VPS + Coolify** | Hetzner/DigitalOcean ~$4–6/mo, full control. |

Recommended first move: **Railway** or **Fly.io**.

## 2. Database

### Export from Render Postgres

In Render shell or locally with the Render `DATABASE_URL`:

```bash
pg_dump "$DATABASE_URL" --no-owner --no-acl -F c -f cvtosha.dump
# or plain SQL:
pg_dump "$DATABASE_URL" --no-owner --no-acl -f cvtosha.sql
```

### Import on the new host

```bash
# new DATABASE_URL from Railway / Fly / Neon / etc.
pg_restore --no-owner --no-acl -d "$NEW_DATABASE_URL" cvtosha.dump
# or:
psql "$NEW_DATABASE_URL" -f cvtosha.sql
```

On first boot the app also runs `schema.sql` (safe `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`), so a **fresh empty DB** also works if you do not need old user data.

## 3. Environment variables

Copy from Render → new host. Minimum:

```bash
NODE_ENV=production
PORT=3000
BASE_URL=https://your-new-domain.com
DATABASE_URL=postgres://...
DATABASE_SSL=true
AUTH_SECRET=          # long random: openssl rand -hex 32
ADMIN_EMAIL=
ADMIN_PASSWORD=

# Paystack (required for paid plans)
PAYSTACK_SECRET_KEY=sk_live_...
PAYSTACK_PUBLIC_KEY=pk_live_...
PAYSTACK_CURRENCY=KES

# Email (Render free blocked SMTP — use Resend or Brevo)
RESEND_API_KEY=
# or BREVO_API_KEY=
MAIL_FROM=CV TOSHA <info@yourdomain.com>
ADMIN_NOTIFY_EMAIL=

# Optional
AI_API_KEY=
AI_PROVIDER=anthropic
SUPPORT_EMAIL=
```

**Do not set** `ENABLE_DARAJA=1` unless you intentionally still want Safaricom STK.

In Admin after deploy: set **`payments_enabled=true`**.

### Pricing defaults

| Plan | KES | USD (set currency=USD in Admin) |
|------|-----|----------------------------------|
| 1 CV | 1,500 | 15 |
| 3 CVs | 2,500 | 25 |
| Monthly | 7,500 | 75 |
| Yearly | 30,000 | 200 |

## 4. Deploy commands

```bash
npm install --omit=dev
npm start
```

Build is only `npm install` (no frontend build step).

Health check path: **`/healthz`**

## 5. Paystack dashboard

1. **Settings → API Keys** — copy secret + public keys  
2. **Webhooks** URL: `https://your-new-domain.com/api/payments/paystack/webhook`  
3. Event: **`charge.success`**  
4. Callback URL is set automatically from `BASE_URL`

## 6. DNS

Point your domain A/CNAME from the old Render URL to the new service. Keep `BASE_URL` in sync.

## 7. Railway quick path

1. New project → Deploy from GitHub `ekverified/cv-tosha`  
2. Add **PostgreSQL** plugin → `DATABASE_URL` is injected  
3. Set env vars above  
4. Generate domain or attach custom domain  
5. Import dump if you need existing users  

## 8. Fly.io quick path

```bash
fly launch
fly postgres create
fly postgres attach
fly secrets set AUTH_SECRET=... PAYSTACK_SECRET_KEY=... PAYSTACK_PUBLIC_KEY=... BASE_URL=https://....fly.dev
fly deploy
```

## 9. After go-live

- [ ] `/healthz` returns `ok`  
- [ ] Admin login works  
- [ ] Test Paystack **test keys** then switch to live  
- [ ] Turn on `payments_enabled`  
- [ ] Remove old Render service when traffic is stable  
