const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { pool, q } = require('./src/db');
const { csrf } = require('./src/security');
const { seedCountries } = require('./src/rules');
const { TEMPLATES } = require('./src/engine');

const prod = process.env.NODE_ENV === 'production';
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
if (process.env.BEHIND_CLOUDFLARE === '1') app.use((req, res, next) => { const ip = req.get('cf-connecting-ip'); if (ip && /^[0-9a-f:.]{3,45}$/i.test(ip)) Object.defineProperty(req, 'ip', { value: ip, configurable: true }); next(); });
const cl = process.env.CLARITY_ID ? ['https://www.clarity.ms', 'https://scripts.clarity.ms', 'https://*.clarity.ms', 'https://c.bing.com'] : [], cf = process.env.BEHIND_CLOUDFLARE === '1' ? ['https://static.cloudflareinsights.com', 'https://cloudflareinsights.com'] : [];
app.use(helmet({ strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true }, referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", ...cl, ...cf], connectSrc: ["'self'", ...cl, ...cf], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', ...cl], frameSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'self'"], upgradeInsecureRequests: prod ? [] : null } } }));
app.use((req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'); next(); });
app.use(compression({ filter: (req, res) => !/\/live$/.test(req.path) && compression.filter(req, res) }));
// Paystack webhook needs the raw body for HMAC verification
app.post('/api/payments/paystack/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const paystack = require('./src/paystack');
    const { q, tx } = require('./src/db');
    const pay = require('./src/payments');
    const live = require('./src/live');
    const { mail } = require('./src/mailer');
    const sig = req.get('x-paystack-signature');
    const raw = req.body; // Buffer
    if (!paystack.verifySignature(raw, sig)) return res.status(401).send('invalid signature');
    const event = JSON.parse(raw.toString('utf8'));
    res.sendStatus(200); // acknowledge immediately
    if (event.event !== 'charge.success') return;
    const data = event.data || {};
    const reference = data.reference;
    if (!reference) return;
    const vAmount = (data.amount || 0) / 100;
    const row = (await q('select * from payments where provider_ref=$1 or transaction_code=$1', [reference])).rows[0];
    if (!row || row.status === 'PAID') return;
    if (Math.round(+vAmount) !== Math.round(+row.amount)) {
      await q('update payments set flag=$2 where id=$1', [row.id, `Webhook amount ${data.currency} ${vAmount} vs plan ${row.currency} ${row.amount}`]);
      return;
    }
    await tx(async c => {
      const locked = (await c.query("select * from payments where id=$1 for update", [row.id])).rows[0];
      if (!locked || locked.status === 'PAID') return;
      await c.query("update payments set status='PAID', auto_verified=true, verified_at=now(), admin_note=$2 where id=$1",
        [locked.id, `Paystack webhook ${data.channel || ''}`.slice(0, 200)]);
      await pay.grant(c, { ...locked, status: 'PAID' });
    });
    live.emitUser(row.user_id, 'billing', { reason: 'verified', plan: row.plan, auto: true });
    live.emitAdmins('payment', { id: row.id, status: 'PAID' });
    const u = (await q('select email from users where id=$1', [row.user_id])).rows[0];
    if (u) mail(u.email, 'Your CV TOSHA plan is active', 'Your Paystack payment was confirmed. Log in to create your Premium CV.');
  } catch (e) {
    console.error('paystack webhook', e);
    if (!res.headersSent) res.sendStatus(500);
  }
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.get('/healthz', (req, res) => res.send('ok'));
app.use('/api', rateLimit({ skip: req => req.path === '/sample', windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));
app.use('/api/admin/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
app.use(['/api/job', '/api/tailor', '/api/cover-letter', '/api/skills'], rateLimit({ windowMs: 10 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));
app.use('/api/ai', rateLimit({ windowMs: 10 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));
app.use('/api/mpesa', require('./src/routes/mpesa'));
app.use('/api', csrf);
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/user'));

// Public watermarked CV share links (no auth)
app.get('/share/:token', async (req, res, next) => {
  try {
    const { q } = require('./src/db');
    const engine = require('./src/engine');
    const { getCountry } = require('./src/rules');
    const token = String(req.params.token || '').slice(0, 64);
    const row = (await q('select s.*, c.data, c.template_id, c.target_country from cv_shares s join cv_profiles c on c.id=s.cv_profile_id where s.token=$1', [token])).rows[0];
    if (!row) return res.status(404).type('html').send('<!doctype html><meta charset=utf-8><title>Link not found</title><body style="font-family:system-ui;padding:2rem"><h1>Link not found</h1><p>This share link is invalid or was removed.</p></body>');
    if (new Date(row.expires_at) < new Date()) return res.status(410).type('html').send('<!doctype html><meta charset=utf-8><title>Link expired</title><body style="font-family:system-ui;padding:2rem"><h1>Link expired</h1><p>Ask the owner to create a new share link.</p></body>');
    await q('update cv_shares set views=views+1 where id=$1', [row.id]);
    const country = await getCountry(row.target_country || 'international');
    const { TEMPLATES } = require('./src/engine');
    // get template via db
    const tplRow = (await q('select id,name,config,ats_compatible,premium_only from templates where id=$1', [row.template_id || 'ats-classic'])).rows[0]
      || (await q("select id,name,config,ats_compatible,premium_only from templates where id='ats-classic'")).rows[0];
    const tpl = tplRow ? { id: tplRow.id, name: tplRow.name, config: tplRow.config, ats_compatible: tplRow.ats_compatible, premium_only: tplRow.premium_only } : null;
    const cv = { ...(row.data || {}), template: (tpl && tpl.id) || 'ats-classic' };
    const html = engine.html({ cv, rules: country.rules, tpl, watermark: true, mode: 'sample' });
    res.type('html').send(html);
  } catch (e) { next(e); }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
const seo = require('./src/routes/seo');
app.use(seo);
app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: prod ? '30d' : 0, setHeaders: (res, p) => { if (/\.(html)$|sw\.js$|manifest\.json$/.test(p)) res.setHeader('Cache-Control', 'no-cache'); } }));
app.use((req, res) => (req.method === 'GET' ? seo.notFound(req, res) : res.status(404).end()));
app.locals.seo = seo;
app.use((err, req, res, next) => {
  const s = err.status || 500; if (s >= 500) console.error(err);
  res.status(s).json({ error: err.status ? err.message : 'Something went wrong. Please try again.', ...(err.extra || {}) });
});

async function init() {
  if (prod && !process.env.BASE_URL) console.warn('WARNING: BASE_URL is not set. Email links and M-PESA callbacks will not work.');
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await seedCountries();
  // Ensure email verification is not required for CV download unless admin opts in
  await q("insert into settings(key,value) values('require_email_verification','false') on conflict(key) do nothing");
  // Launch free: suspend paid plans until market target. Admin can set payments_enabled=true later.
  await q("insert into settings(key,value) values('payments_enabled','false') on conflict(key) do nothing");
  for (const t of TEMPLATES) await q('insert into templates(id,name,category,config,ats_compatible,premium_only,active) values($1,$2,$3,$4,$5,$6,true) on conflict(id) do update set name=excluded.name, category=excluded.category, config=excluded.config, ats_compatible=excluded.ats_compatible, premium_only=excluded.premium_only', [t.id, t.name, t.category, t.config, t.ats, t.premium]);
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD && !(await q('select 1 from admin_users where email=$1', [ADMIN_EMAIL.toLowerCase()])).rowCount) {
    await q("insert into admin_users(email,password_hash,role) values($1,$2,'super') on conflict(email) do nothing", [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 12)]);
    console.log('Super admin created:', ADMIN_EMAIL);
  }
}
// Safety net: if a Safaricom callback is lost, ask Safaricom about STK payments that are still pending
function startPoller() {
  const mpesa = require('./src/mpesa'), pay = require('./src/payments');
  if (!mpesa.configured() || mpesa.mock()) return;
  q("select checkout_request_id id from payments where status='PENDING' and checkout_request_id is not null and created_at>now()-interval '30 minutes'").then(r => r.rows.forEach(x => pay.trackStk(x.id))).catch(() => {});
  setInterval(async () => {
    for (const [id, at] of [...pay.pendingStk]) {
      if (Date.now() - at > 30 * 60 * 1000) { pay.pendingStk.delete(id); continue; }
      if (Date.now() - at < 40 * 1000) continue;
      try { const r = await mpesa.stkQuery(id); if (r) await pay.applyStk({ id, code: r.resultCode, desc: r.desc }); } catch (e) { console.error('stk poller:', e.message); }
    }
  }, 60000).unref();
}
if (require.main === module) {
  init().then(() => app.listen(process.env.PORT || 3000, () => { startPoller(); if (prod && process.env.INDEXNOW_KEY) setTimeout(() => seo.pingIndexNow({ protocol: 'https', get: () => '' }).catch(e => console.error('indexnow:', e.message)), 60000).unref(); console.log('CV TOSHA running on port ' + (process.env.PORT || 3000)); })).catch(e => { console.error('Startup failed:', e); process.exit(1); });
}
module.exports = { app, init };
