const express = require('express');
const bcrypt = require('bcryptjs');
const { q, tx } = require('../db');
const { settings, setSettings, DEFAULTS } = require('../settings');
const S = require('../security');
const { httpErr, h, adminAuth } = S;
const { clearRulesCache } = require('../rules');
const { mail } = require('../mailer');
const r = express.Router();
const notifyN8n = (event, data) => {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) return;
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cvtosha-event': event }, body: JSON.stringify({ event, at: new Date().toISOString(), data }), signal: AbortSignal.timeout(8000) }).catch(() => {});
};

const audit = (a, action, meta) => q('insert into audit_logs(admin_id,action,metadata) values($1,$2,$3)', [a.id, action, meta || {}]).catch(() => {});

r.post('/login', h(async (req, res) => {
  const a = (await q('select * from admin_users where email=$1', [String(req.body.email || '').toLowerCase().trim()])).rows[0];
  if (!a || !(await bcrypt.compare(String(req.body.password || ''), a.password_hash))) throw httpErr(401, 'Incorrect admin email or password.');
  res.cookie('atok', S.signAdmin(a), S.cookieOpts(1)); audit(a, 'admin_login');
  res.json({ admin: { id: a.id, email: a.email, role: a.role } });
}));
r.post('/logout', (req, res) => { res.clearCookie('atok'); res.json({ ok: true }); });
r.get('/me', (req, res) => {
  try { const d = require('jsonwebtoken').verify(req.cookies.atok, S.SECRET); if (d.k !== 'a') throw 0; res.json({ admin: { id: d.id, email: d.email, role: d.role } }); }
  catch { res.json({ admin: null }); }
});

r.get('/email', adminAuth(), h(async (req, res) => {
  const m = require('../mailer'); res.json({ provider: m.provider(), from: m.from(), baseUrl: process.env.BASE_URL || '', supportEmail: process.env.SUPPORT_EMAIL || '', notifyEmail: (await settings()).admin_notify_email || process.env.ADMIN_NOTIFY_EMAIL || '', recent: m.recent });
}));
r.post('/email/test', adminAuth(), h(async (req, res) => {
  if (req.admin.role !== 'super') throw httpErr(403, 'Only a super admin can send test emails.');
  const to = String(req.body.to || '').trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) throw httpErr(400, 'Enter a valid email address.');
  const m = require('../mailer'); const out = await m.send(to, 'CV TOSHA test email', 'This is a test email from your CV TOSHA admin panel. If you can read this, email sending works.', m.emailHtml('Test email', ['If you can read this, email sending works.'], '', ''));
  audit(req.admin, 'email_test', { to, ok: out.ok, provider: out.provider }); res.json(out);
}));
r.get('/live', adminAuth(), (req, res) => require('../live').subscribeAdmin(req, res));
r.get('/mpesa', adminAuth(), h(async (req, res) => {
  const m = require('../mpesa');
  res.json({ configured: m.configured(), env: m.prod() ? 'production' : 'sandbox', urls: m.configured() ? m.urls() : null, unclaimed: (await q('select trans_id,amount,msisdn,created_at from mpesa_transactions where claimed_payment_id is null order by id desc limit 25')).rows });
}));
r.post('/mpesa/register', adminAuth(), h(async (req, res) => {
  const m = require('../mpesa'); if (!m.configured()) throw httpErr(400, 'Set the MPESA_* variables in Render first.');
  const out = await m.registerC2B(); audit(req.admin, 'mpesa_register_c2b', { result: out }); res.json({ result: out });
}));
r.post('/indexnow', adminAuth('content'), h(async (req, res) => { const seo = req.app.locals.seo; const out = await seo.pingIndexNow(req); audit(req.admin, 'indexnow', out); res.json(out); }));
r.get('/stats', adminAuth(), h(async (req, res) => {
  const t = (await q(`select (select count(*)::int from users) users,(select count(*)::int from cv_generations) cvs,
    (select count(*)::int from cv_generations where generation_type='free') free_cvs,(select count(*)::int from cv_generations where generation_type='premium') premium_cvs,
    (select coalesce(sum(amount),0)::int from payments where status='PAID') revenue,(select count(*)::int from payments where status='PENDING') pending,
    (select count(*)::int from payments where status='PAID') verified,(select count(*)::int from payments where status='REJECTED') failed`)).rows[0];
  const [countries, jobs, daily, monthly, events] = await Promise.all([
    q('select country name,count(*)::int n from cv_generations group by 1 order by 2 desc limit 8'),
    q("select lower(target_job) name,count(*)::int n from cv_profiles where coalesce(target_job,'')<>'' group by 1 order by 2 desc limit 8"),
    q("select to_char(d,'MM-DD') as label,count(g.id)::int n from generate_series(current_date-29,current_date,'1 day') d left join cv_generations g on g.created_at::date=d::date group by d order by d"),
    q("select to_char(date_trunc('month',verified_at),'YYYY-MM') as label,sum(amount)::int total from payments where status='PAID' and verified_at>now()-interval '12 months' group by 1 order by 1"),
    q('select name,count(*)::int n from events group by 1 order by 2 desc')]);
  res.json({ totals: t, countries: countries.rows, jobs: jobs.rows, daily: daily.rows, monthly: monthly.rows, events: events.rows });
}));
r.get('/users', adminAuth('support', 'payment'), h(async (req, res) => res.json((await q(`select u.id,u.name,u.email,u.phone,u.email_verified,u.lifetime,u.created_at,coalesce(c.credits,0) credits,(select count(*)::int from cv_generations g where g.user_id=u.id) cvs,
  case when u.verify_code_expires > now() then true else false end as has_verify_code,
  case when u.reset_code_expires > now() then true else false end as has_reset_code
  from users u left join premium_credits c on c.user_id=u.id order by u.id desc limit 300`)).rows)));
r.get('/cvs', adminAuth('support', 'content'), h(async (req, res) => res.json((await q('select g.id,u.email,g.generation_type,g.country,g.template,g.created_at from cv_generations g left join users u on u.id=g.user_id order by g.id desc limit 300')).rows)));
r.get('/credits', adminAuth('payment'), h(async (req, res) => res.json((await q('select u.id,u.email,c.credits,c.updated_at from premium_credits c join users u on u.id=c.user_id where c.credits>0 order by c.updated_at desc')).rows)));
r.post('/credits', adminAuth('payment'), h(async (req, res) => {
  const uid = +req.body.userId, d = Math.max(-20, Math.min(20, +req.body.delta || 0));
  if (!uid || !d) throw httpErr(400, 'Enter a user id and a non-zero credit change.');
  await tx(async c => {
    await c.query('insert into premium_credits(user_id,credits) values($1,0) on conflict do nothing', [uid]);
    const cur = (await c.query('select credits from premium_credits where user_id=$1 for update', [uid])).rows[0];
    if (cur.credits + d < 0) throw httpErr(400, 'Credits cannot go below zero.');
    await c.query('update premium_credits set credits=credits+$2,updated_at=now() where user_id=$1', [uid, d]);
  });
  audit(req.admin, 'credits_adjusted', { uid, delta: d }); require('../live').emitUser(uid, 'billing', { reason: 'credits' }); res.json({ ok: true });
}));
r.post('/lifetime', adminAuth('payment'), h(async (req, res) => {
  const uid = +req.body.userId; if (!uid) throw httpErr(400, 'Enter a user id.');
  await q('update users set lifetime=$2 where id=$1', [uid, !!req.body.value]); audit(req.admin, 'lifetime_set', { uid, value: !!req.body.value }); require('../live').emitUser(uid, 'billing', { reason: 'credits' }); res.json({ ok: true });
}));
r.get('/payments', adminAuth('payment'), h(async (req, res) => {
  const st = ['PENDING', 'PAID', 'REJECTED'].includes(req.query.status) ? req.query.status : null;
  res.json((await q('select p.id,p.amount,p.plan,p.credits_granted,p.flag,p.auto_verified,p.payment_method,p.currency,p.transaction_code,p.phone,p.status,p.note,p.admin_note,p.created_at,p.verified_at,u.name,u.email,u.phone user_phone from payments p left join users u on u.id=p.user_id where ($1::text is null or p.status=$1) order by p.id desc limit 300', [st])).rows);
}));
async function decide(req, res, to) {
  const out = await tx(async c => {
    const p = (await c.query('select * from payments where id=$1 for update', [+req.params.id || 0])).rows[0];
    if (!p) throw httpErr(404, 'Payment not found.');
    if (p.status !== 'PENDING') throw httpErr(400, 'This payment has already been ' + p.status.toLowerCase() + '.');
    await c.query('update payments set status=$2,verified_by=$3,verified_at=now() where id=$1', [p.id, to, req.admin.id]);
    if (to === 'PAID' && p.user_id) await require('../payments').grant(c, p);
    return p;
  });
  audit(req.admin, to === 'PAID' ? 'payment_verified' : 'payment_rejected', { id: out.id, code: out.transaction_code });
  require('../live').emitUser(out.user_id, 'billing', { reason: to === 'PAID' ? 'verified' : 'rejected', plan: out.plan });
  if (to === 'PAID') notifyN8n('payment.verified', { paymentId: out.id, userId: out.user_id, plan: out.plan, amount: out.amount });
  if (to === 'REJECTED') notifyN8n('payment.rejected', { paymentId: out.id, userId: out.user_id });
  require('../live').emitAdmins('payment', { id: out.id, status: to });
  const u = out.user_id ? (await q('select email from users where id=$1', [out.user_id])).rows[0] : null;
  if (u) mail(u.email, to === 'PAID' ? 'Your Premium CV credit is ready' : 'Your payment could not be verified', to === 'PAID' ? 'Your Premium CV credit is ready. Log in to My CV TOSHA to create your CV.' : 'We could not verify this payment. Please check your transaction code or contact support.');
  res.json({ ok: true });
}
r.post('/payments/:id/verify', adminAuth('payment'), h((req, res) => decide(req, res, 'PAID')));
r.post('/payments/:id/reject', adminAuth('payment'), h((req, res) => decide(req, res, 'REJECTED')));

r.post('/payments/:id/note', adminAuth('payment'), h(async (req, res) => {
  const note = String(req.body.note || '').slice(0, 1000);
  const id = +req.params.id || 0;
  const r0 = await q('update payments set admin_note=$1 where id=$2 returning id', [note, id]);
  if (!r0.rowCount) throw httpErr(404, 'Payment not found.');
  res.json({ ok: true });
}));
r.get('/digest', adminAuth('support', 'super', 'payment'), h(async (req, res) => {
  const [users, pending, paid, failed, gens] = await Promise.all([
    q("select count(*)::int n from users where created_at>now()-interval '7 days'"),
    q("select count(*)::int n from payments where status='PENDING'"),
    q("select count(*)::int n, coalesce(sum(amount),0)::int total from payments where status='PAID' and verified_at>now()-interval '7 days'"),
    q("select count(*)::int n from payments where status='REJECTED' and created_at>now()-interval '7 days'"),
    q("select count(*)::int n from cv_generations where created_at>now()-interval '7 days'"),
  ]);
  const digest = {
    period: 'last_7_days',
    newUsers: users.rows[0].n,
    pendingPayments: pending.rows[0].n,
    paidCount: paid.rows[0].n,
    paidAmount: paid.rows[0].total,
    rejectedPayments: failed.rows[0].n,
    generations: gens.rows[0].n,
    at: new Date().toISOString()
  };
  // also emit to n8n if configured
  const url = process.env.N8N_WEBHOOK_URL;
  if (url && req.query.push === '1') {
    fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cvtosha-event': 'admin.digest' }, body: JSON.stringify({ event: 'admin.digest', at: digest.at, data: digest }) }).catch(() => {});
  }
  res.json(digest);
}));


r.get('/templates', adminAuth('content'), h(async (req, res) => res.json((await q('select * from templates order by premium_only,name')).rows)));
r.put('/templates/:id', adminAuth('content'), h(async (req, res) => {
  const b = req.body || {};
  await q('update templates set name=coalesce($2,name),active=coalesce($3,active),premium_only=coalesce($4,premium_only),ats_compatible=coalesce($5,ats_compatible),countries=coalesce($6,countries) where id=$1', [req.params.id, b.name || null, b.active ?? null, b.premium_only ?? null, b.ats_compatible ?? null, b.countries ?? null]);
  audit(req.admin, 'template_updated', { id: req.params.id }); res.json({ ok: true });
}));
r.post('/templates', adminAuth('content'), h(async (req, res) => {
  const b = req.body || {}; if (!/^[a-z0-9-]{3,40}$/.test(b.id || '')) throw httpErr(400, 'Template id must be lowercase letters, numbers and dashes.');
  let cfg = {}; try { cfg = typeof b.config === 'string' ? JSON.parse(b.config) : (b.config || {}); } catch { throw httpErr(400, 'Config must be valid JSON.'); }
  await q('insert into templates(id,name,category,config,ats_compatible,premium_only) values($1,$2,$3,$4,$5,$6)', [b.id, b.name || b.id, b.category || 'CUSTOM', cfg, b.ats_compatible !== false, !!b.premium_only]);
  audit(req.admin, 'template_created', { id: b.id }); res.json({ ok: true });
}));
r.get('/countries', adminAuth('content'), h(async (req, res) => res.json((await q('select id,slug,name,region,rules_json,active from countries order by region,name')).rows)));
r.put('/countries/:slug', adminAuth('content'), h(async (req, res) => {
  let rules = req.body.rules_json; try { if (typeof rules === 'string') rules = JSON.parse(rules); } catch { throw httpErr(400, 'Rules must be valid JSON.'); }
  await q('update countries set rules_json=coalesce($2,rules_json),active=coalesce($3,active),name=coalesce($4,name),region=coalesce($5,region) where slug=$1', [req.params.slug, rules || null, req.body.active ?? null, req.body.name || null, req.body.region || null]);
  clearRulesCache(); audit(req.admin, 'country_updated', { slug: req.params.slug }); res.json({ ok: true });
}));
r.post('/countries', adminAuth('content'), h(async (req, res) => {
  const b = req.body || {}; if (!/^[a-z0-9-]{2,40}$/.test(b.slug || '') || !b.name || !b.region) throw httpErr(400, 'Provide slug (lowercase), name and region.');
  const base = (await q("select rules_json from countries where slug='international'")).rows[0];
  await q('insert into countries(slug,name,region,rules_json) values($1,$2,$3,$4)', [b.slug, b.name, b.region, base ? base.rules_json : {}]);
  clearRulesCache(); audit(req.admin, 'country_created', { slug: b.slug }); res.json({ ok: true });
}));
r.get('/settings', adminAuth(), h(async (req, res) => res.json(await settings(true))));
r.put('/settings', adminAuth('payment'), h(async (req, res) => {
  const pricingKeys = ['admin_notify_email', 'other_methods', 'currency', 'single_price', 'pack3_price', 'monthly_price', 'yearly_price', 'single_price_usd', 'pack3_price_usd', 'monthly_price_usd', 'yearly_price_usd', 'premium_price', 'starter_credits', 'extra_price', 'lifetime_price', 'lifetime_daily_cap', 'till_number', 'business_name', 'payment_instructions', 'payment_verification'];
  const body = req.body || {};
  if (req.admin.role !== 'super') for (const k of Object.keys(body)) if (!pricingKeys.includes(k)) delete body[k];
  await setSettings(body); audit(req.admin, 'settings_updated', { keys: Object.keys(body) }); res.json({ ok: true });
}));
r.get('/ai-usage', adminAuth(), h(async (req, res) => {
  const by = (await q('select kind,provider,count(*)::int n,sum(case when ok then 0 else 1 end)::int failed from ai_usage group by 1,2 order by 3 desc')).rows;
  const recent = (await q('select id,user_id,kind,provider,model,ok,created_at from ai_usage order by id desc limit 100')).rows; res.json({ by, recent });
}));
r.get('/audit', adminAuth(), h(async (req, res) => res.json((await q('select id,user_id,admin_id,action,metadata,created_at from audit_logs order by id desc limit 300')).rows)));
r.post('/admins', adminAuth(), h(async (req, res) => {
  if (req.admin.role !== 'super') throw httpErr(403, 'Only a super admin can add admins.');
  const { email, password, role } = req.body || {};
  if (!/^.+@.+\..+$/.test(email || '') || String(password || '').length < 10 || !['super', 'payment', 'content', 'support'].includes(role)) throw httpErr(400, 'Provide a valid email, a role and a password of at least 10 characters.');
  await q('insert into admin_users(email,password_hash,role) values($1,$2,$3)', [email.toLowerCase(), await bcrypt.hash(password, 12), role]);
  audit(req.admin, 'admin_created', { email, role }); res.json({ ok: true });
}));
r.get('/keys', adminAuth(), (req, res) => res.json({ keys: Object.keys(DEFAULTS) }));

// ---- Member support: retrieve codes (24h) + reset password when email fails ----
r.get('/users/:id/codes', adminAuth('support', 'super'), h(async (req, res) => {
  const u = (await q(`select id,name,email,email_verified,
    case when verify_code_expires > now() then verify_code else null end as verify_code,
    verify_code_expires,
    case when reset_code_expires > now() then reset_code else null end as reset_code,
    reset_code_expires
    from users where id=$1`, [+req.params.id])).rows[0];
  if (!u) throw httpErr(404, 'User not found.');
  audit(req.admin, 'view_user_codes', { uid: u.id });
  res.json({
    id: u.id, name: u.name, email: u.email, emailVerified: u.email_verified,
    verifyCode: u.verify_code, verifyCodeExpires: u.verify_code_expires,
    resetCode: u.reset_code, resetCodeExpires: u.reset_code_expires
  });
}));

r.post('/users/:id/verify', adminAuth('support', 'super'), h(async (req, res) => {
  const uid = +req.params.id;
  const r0 = await q('update users set email_verified=true, verify_token=null, verify_code=null, verify_code_expires=null where id=$1 returning email', [uid]);
  if (!r0.rowCount) throw httpErr(404, 'User not found.');
  audit(req.admin, 'force_verify', { uid });
  res.json({ ok: true, email: r0.rows[0].email });
}));

r.post('/users/:id/reset-password', adminAuth('support', 'super'), h(async (req, res) => {
  const uid = +req.params.id;
  const password = String(req.body.password || '');
  if (password.length < 8) throw httpErr(400, 'Password must be at least 8 characters.');
  const r0 = await q('update users set password_hash=$1, reset_token=null, reset_expires=null, reset_code=null, reset_code_expires=null where id=$2 returning email,name', [await bcrypt.hash(password, 12), uid]);
  if (!r0.rowCount) throw httpErr(404, 'User not found.');
  audit(req.admin, 'admin_reset_user_password', { uid });
  res.json({ ok: true, email: r0.rows[0].email, name: r0.rows[0].name });
}));

r.post('/users/:id/issue-reset-code', adminAuth('support', 'super'), h(async (req, res) => {
  const uid = +req.params.id;
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const token = require('crypto').randomBytes(24).toString('hex');
  const sha = t => require('crypto').createHash('sha256').update(String(t)).digest('hex');
  const r0 = await q("update users set reset_token=$1, reset_expires=now()+interval '1 hour', reset_code=$2, reset_code_expires=now()+interval '24 hours' where id=$3 returning email,name", [sha(token), code, uid]);
  if (!r0.rowCount) throw httpErr(404, 'User not found.');
  audit(req.admin, 'issue_reset_code', { uid });
  res.json({ ok: true, email: r0.rows[0].email, name: r0.rows[0].name, resetCode: code, expiresInHours: 24, note: 'Share this 6-digit code with the member. They can use it with the reset form, or you can set a temporary password for them.' });
}));

r.post('/users/:id/issue-verify-code', adminAuth('support', 'super'), h(async (req, res) => {
  const uid = +req.params.id;
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const token = require('crypto').randomBytes(24).toString('hex');
  const sha = t => require('crypto').createHash('sha256').update(String(t)).digest('hex');
  const r0 = await q("update users set verify_token=$1, verify_code=$2, verify_code_expires=now()+interval '24 hours' where id=$3 returning email,name", [sha(token), code, uid]);
  if (!r0.rowCount) throw httpErr(404, 'User not found.');
  audit(req.admin, 'issue_verify_code', { uid });
  res.json({ ok: true, email: r0.rows[0].email, name: r0.rows[0].name, verifyCode: code, expiresInHours: 24 });
}));

// Admin self password change
r.post('/change-password', adminAuth(), h(async (req, res) => {
  const { current, password } = req.body || {};
  if (String(password || '').length < 10) throw httpErr(400, 'New password must be at least 10 characters.');
  const a = (await q('select * from admin_users where id=$1', [req.admin.id])).rows[0];
  if (!a || !(await bcrypt.compare(String(current || ''), a.password_hash))) throw httpErr(401, 'Current password is incorrect.');
  await q('update admin_users set password_hash=$1 where id=$2', [await bcrypt.hash(password, 12), a.id]);
  audit(req.admin, 'admin_change_password');
  res.json({ ok: true });
}));

module.exports = r;

