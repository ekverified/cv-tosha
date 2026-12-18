const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { q, tx } = require('../db');
const { settings } = require('../settings');
const S = require('../security');
const { httpErr, h, userAuth, clientInfo } = S;
const { sanitizeCv, blankCv, fileName } = require('../cv');
const { allCountries, getCountry } = require('../rules');
const engine = require('../engine');
const { analyse } = require('../ats');
const ai = require('../ai');
const { mail, send, emailHtml, configured: emailConfigured } = require('../mailer');
const demo = require('../demo');
const plans = require('../plans');
const skills = require('../skills');
const { fetchJob } = require('../jobfetch');
const letter = require('../engine/letter');
const live = require('../live');
const mpesa = require('../mpesa');
const pay = require('../payments');
const paystack = require('../paystack');
const crypto2 = require('crypto');
const { proofread } = require('../proofread');
const r = express.Router();

const notifyN8n = (event, data) => {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) return;
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cvtosha-event': event }, body: JSON.stringify({ event, at: new Date().toISOString(), data }), signal: AbortSignal.timeout(8000) }).catch(() => {});
};

const BASE = () => (process.env.BASE_URL || '').replace(/\/$/, '');
const sendVerify = async (email, name, token) => { const url = `${BASE()}/api/auth/verify?token=${token}`; return send(email, 'Verify your CV TOSHA email', `Hi ${name},\n\nConfirm your email address to finish setting up your CV TOSHA account:\n${url}\n\nIf you did not create this account, ignore this message.`, emailHtml('Confirm your email', [`Hi ${name}, welcome to CV TOSHA.`, 'Please confirm your email address to finish setting up your account.'], 'Verify my email', url)); };
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const audit = (o) => q('insert into audit_logs(user_id,admin_id,action,metadata) values($1,$2,$3,$4)', [o.userId || null, o.adminId || null, o.action, o.meta || {}]).catch(() => {});
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

async function getTemplate(id) {
  const t = (await q('select * from templates where id=$1 and active', [id])).rows[0];
  return t ? { id: t.id, name: t.name, config: t.config, ats_compatible: t.ats_compatible, premium_only: t.premium_only } : null;
}
// ---- Free CV eligibility: account + device cookie + (fingerprint AND ip) + ip volume. Shared IPs are tolerated up to FREE_IP_LIMIT users.
async function freeCheck(db, uid, ci) {
  if (!(await paymentsOn())) return { ok: true, freeMode: true };
  if ((await db.query('select 1 from free_cv_usage where user_id=$1', [uid])).rowCount) return { ok: false, reason: 'account' };
  if ((await db.query('select 1 from free_cv_usage where device_hash=$1', [ci.deviceHash])).rowCount) return { ok: false, reason: 'device' };
  if (ci.fpHash && (await db.query('select 1 from free_cv_usage where fp_hash=$1 and ip_hash=$2', [ci.fpHash, ci.ipHash])).rowCount) return { ok: false, reason: 'fingerprint' };
  const n = +(await db.query('select count(*) c from free_cv_usage where ip_hash=$1', [ci.ipHash])).rows[0].c;
  if (n >= (+process.env.FREE_IP_LIMIT || 5)) return { ok: false, reason: 'ip' };
  return { ok: true };
}
const setAuth = (res, id) => res.cookie('tok', S.signUser(id), S.cookieOpts(30));

// ---------- public ----------
let configCache = { at: 0, data: null };
r.get('/config', h(async (req, res) => {
  if (configCache.data && Date.now() - configCache.at < 60000) return res.json(configCache.data);
  const s = await settings();
  const countries = (await allCountries()).filter(c => c.active).map(c => ({ slug: c.slug, name: c.name, region: c.region, rules: c.rules }));
  const templates = (await q('select id,name,category,config,ats_compatible,premium_only,countries from templates where active order by premium_only,name')).rows;
  let testimonials = []; try { testimonials = JSON.parse(s.testimonials || '[]'); } catch {}
  let social = {}; try { social = JSON.parse(s.social_links || '{}'); } catch {}
  const payload = { name: s.site_name, currency: s.currency, mpesa: { stk: mpesa.configured() }, emailConfigured: emailConfigured(), clarityId: process.env.CLARITY_ID || '', otherMethods: (() => { try { return JSON.parse(s.other_methods || '[]').slice(0, 10); } catch { return []; } })(), price: +s.premium_price, pricing: (() => {
    const usd = String(s.currency || 'KES').toUpperCase() === 'USD';
    const single = +(usd ? (s.single_price_usd || 15) : (s.single_price || 1500));
    const pack3 = +(usd ? (s.pack3_price_usd || 25) : (s.pack3_price || 2500));
    const monthly = +(usd ? (s.monthly_price_usd || 75) : (s.monthly_price || 7500));
    const yearly = +(usd ? (s.yearly_price_usd || 200) : (s.yearly_price || 30000));
    return { singlePrice: single, pack3Price: pack3, monthlyPrice: monthly, yearlyPrice: yearly, starterPrice: pack3, starterCredits: +(s.starter_credits || 3), extraPrice: single, lifetimePrice: yearly, lifetimeCap: +(s.lifetime_daily_cap || 20) };
  })(), paystack: require('../paystack').configured(), till: s.till_number, business: s.business_name, instructions: s.payment_instructions, support: { email: s.support_email, whatsapp: s.whatsapp }, docxFree: s.docx_free === 'true' || s.payments_enabled !== 'true', paymentsEnabled: s.payments_enabled === 'true', freeMode: s.payments_enabled !== 'true', terms: s.terms, privacy: s.privacy, testimonials, social, countries, templates };
  configCache = { at: Date.now(), data: payload };
  res.json(payload);
}));
r.get('/sample', h(async (req, res) => {
  const tpl = await getTemplate(String(req.query.tpl || 'ats-classic')) || await getTemplate('ats-classic');
  const country = await getCountry(String(req.query.country || 'kenya'));
  const cv = {
    ...demo,
    template: tpl.id,
    targetCountry: country.slug,
    options: { ...(demo.options || {}), referencesMode: 'show', includePhoto: false, consent: true },
    personal: { ...(demo.personal || {}), country: country.name, city: demo.personal?.city || 'Nairobi' }
  };
  res.set('Cache-Control', 'public, max-age=300').type('html').send(engine.html({ cv, rules: country.rules, tpl, watermark: false, mode: 'sample' }));
}));
const EVENTS = new Set(['visit', 'country_select', 'template_select', 'cv_download', 'generation_failed', 'start_create']);
r.post('/events', h(async (req, res) => {
  const n = String(req.body.name || '');
  if (EVENTS.has(n)) await q('insert into events(name,props) values($1,$2)', [n, { v: String(req.body.value || '').slice(0, 60) }]);
  res.json({ ok: true });
}));
r.post('/support', h(async (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || !emailOk(String(email || '')) || String(message || '').length < 5) throw httpErr(400, 'Please fill in your name, a valid email and a message.');
  await audit({ action: 'support_ticket', meta: { name: String(name).slice(0, 100), email: String(email).slice(0, 200), message: String(message).slice(0, 2000) } });
  const s = await settings(); if (s.support_email) await mail(s.support_email, 'CV TOSHA support request', `From: ${name} <${email}>\n\n${message}`);
  notifyN8n('support.ticket', { name, email, message: String(message).slice(0, 500) });
  res.json({ ok: true });
}));

// ---------- auth ----------
r.post('/auth/register', h(async (req, res) => {
  const { name, email, phone, password } = req.body || {};
  if (!name || String(name).trim().length < 2) throw httpErr(400, 'Please enter your full name.');
  if (!emailOk(String(email || ''))) throw httpErr(400, 'Please enter a valid email address.');
  if (!/^\+?[0-9 ()-]{7,20}$/.test(String(phone || ''))) throw httpErr(400, 'Please enter a valid phone number.');
  if (String(password || '').length < 8) throw httpErr(400, 'Password must be at least 8 characters.');
  const em = String(email).toLowerCase().trim();
  if ((await q('select 1 from users where email=$1', [em])).rowCount) throw httpErr(400, 'An account with this email already exists. Try logging in.');
  const token = crypto.randomBytes(24).toString('hex');
  const code = String(Math.floor(100000 + Math.random() * 900000)); // 6-digit admin-retrievable code
  const u = (await q('insert into users(name,email,phone,password_hash,verify_token,verify_code,verify_code_expires) values($1,$2,$3,$4,$5,$6,now()+interval \'24 hours\') returning id,name,email', [String(name).trim().slice(0, 120), em, String(phone).trim(), await bcrypt.hash(password, 12), sha(token), code])).rows[0];
  await q('insert into premium_credits(user_id,credits) values($1,0)', [u.id]);
  const sent = await Promise.race([sendVerify(em, u.name, token), new Promise(r => setTimeout(() => r({ ok: false }), 9000))]);
  setAuth(res, u.id); notifyN8n('user.registered', { userId: u.id, email: u.email, name: u.name }); res.json({ user: { id: u.id, name: u.name, email: u.email, phone: String(phone).trim(), emailVerified: false }, emailSent: !!sent.ok });
}));
r.post('/auth/login', h(async (req, res) => {
  const u = (await q('select * from users where email=$1', [String(req.body.email || '').toLowerCase().trim()])).rows[0];
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) throw httpErr(401, 'Incorrect email or password.');
  setAuth(res, u.id); res.json({ user: { id: u.id, name: u.name, email: u.email, phone: u.phone, emailVerified: u.email_verified } });
}));
r.post('/auth/logout', (req, res) => { res.clearCookie('tok'); res.json({ ok: true }); });
r.get('/auth/me', h(async (req, res) => {
  try {
    const d = require('jsonwebtoken').verify(req.cookies.tok, S.SECRET);
    const u = (await q('select id,name,email,phone,email_verified from users where id=$1', [d.id])).rows[0];
    return res.json({ user: u ? { id: u.id, name: u.name, email: u.email, phone: u.phone, emailVerified: u.email_verified } : null });
  } catch { res.json({ user: null }); }
}));
r.get('/auth/verify', h(async (req, res) => {
  const t = String(req.query.token || '');
  const done = t ? (await q('update users set email_verified=true, verify_token=null where verify_token=$1', [sha(t)])).rowCount : 0;
  res.redirect('/#/dashboard?verified=' + (done ? '1' : '0'));
}));
r.post('/auth/resend', userAuth, h(async (req, res) => {
  const u = (await q('select name,email,email_verified from users where id=$1', [req.uid])).rows[0];
  if (u.email_verified) return res.json({ ok: true, already: true, email: u.email });
  if (!emailConfigured()) throw httpErr(503, 'Email sending is not set up on this site yet. Please contact support to verify your account.');
  const t = crypto.randomBytes(24).toString('hex');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await q("update users set verify_token=$1, verify_code=$2, verify_code_expires=now()+interval '24 hours' where id=$3", [sha(t), code, req.uid]);
  const out = await sendVerify(u.email, u.name, t);
  if (!out.ok) throw httpErr(502, 'We could not send the email right now. Please try again in a few minutes or contact support.');
  res.json({ ok: true, email: u.email });
}));
r.post('/auth/forgot', h(async (req, res) => {
  const em = String(req.body.email || '').toLowerCase().trim();
  const u = (await q('select id from users where email=$1', [em])).rows[0];
  if (u) { const t = crypto.randomBytes(24).toString('hex'); const code = String(Math.floor(100000 + Math.random() * 900000)); await q("update users set reset_token=$1, reset_expires=now()+interval '1 hour', reset_code=$2, reset_code_expires=now()+interval '24 hours' where id=$3", [sha(t), code, u.id]); { const url = `${BASE()}/#/reset?token=${t}`; mail(em, 'Reset your CV TOSHA password', `Reset your password (valid for 1 hour):\n${url}\n\nIf you did not ask for this, ignore this message.`, emailHtml('Reset your password', ['We received a request to reset your CV TOSHA password. The link works for 1 hour.'], 'Choose a new password', url)); } }
  res.json({ ok: true, message: 'If that email exists, a reset link has been sent.' });
}));
r.post('/auth/reset', h(async (req, res) => {
  const { token, password, code } = req.body || {};
  if (String(password || '').length < 8) throw httpErr(400, 'Password must be at least 8 characters.');
  let u = null;
  if (token) u = (await q('select id from users where reset_token=$1 and reset_expires>now()', [sha(token || '')])).rows[0];
  if (!u && code) u = (await q("select id from users where reset_code=$1 and reset_code_expires>now()", [String(code).trim()])).rows[0];
  if (!u) throw httpErr(400, 'This reset link or code is invalid or has expired.');
  await q('update users set password_hash=$1, reset_token=null, reset_expires=null, reset_code=null, reset_code_expires=null where id=$2', [await bcrypt.hash(password, 12), u.id]);
  res.json({ ok: true });
}));

// ---------- dashboard ----------
r.get('/dashboard', userAuth, h(async (req, res) => {
  const ci = clientInfo(req, res);
  const [credits, cvs, gens, pays] = await Promise.all([
    q('select credits from premium_credits where user_id=$1', [req.uid]),
    q('select id,title,target_country,template_id,updated_at from cv_profiles where user_id=$1 order by updated_at desc', [req.uid]),
    q('select id,cv_profile_id,generation_type,country,template,created_at,snapshot->\'cv\'->\'personal\' as p from cv_generations where user_id=$1 order by created_at desc', [req.uid]),
    q('select id,amount,currency,transaction_code,status,created_at from payments where user_id=$1 order by created_at desc', [req.uid])
  ]);
  const chk = await freeCheck({ query: q }, req.uid, ci);
  const bill = await plans.billing({ query: q }, req.uid);
  res.json({ lifetime: bill.lifetime, subActive: bill.subActive, premiumUntil: bill.premiumUntil, premium: await canUseAi(req.uid), freeAvailable: chk.ok, freeReason: chk.reason || null, credits: credits.rows[0] ? credits.rows[0].credits : 0, cvs: cvs.rows, generations: gens.rows, payments: pays.rows });
}));

// ---------- live billing sync ----------
async function billingState(uid) {
  const [c, u, p] = await Promise.all([
    q('select credits from premium_credits where user_id=$1', [uid]),
    q('select lifetime, premium_until from users where id=$1', [uid]),
    q("select count(*)::int n from payments where user_id=$1 and status='PENDING'", [uid])
  ]);
  const ur = u.rows[0] || {};
  const until = ur.premium_until ? new Date(ur.premium_until) : null;
  const subActive = !!(until && until > new Date());
  return {
    credits: c.rows[0] ? c.rows[0].credits : 0,
    lifetime: !!ur.lifetime,
    subActive,
    premiumUntil: subActive ? until.toISOString() : null,
    pending: p.rows[0].n,
    premium: await canUseAi(uid)
  };
}
r.get('/billing', userAuth, h(async (req, res) => res.json(await billingState(req.uid))));
r.get('/live', userAuth, (req, res) => live.subscribeUser(req.uid, req, res));

// ---------- CV profiles ----------
r.get('/cvs/:id', userAuth, h(async (req, res) => {
  const row = (await q('select id,target_country,data from cv_profiles where id=$1 and user_id=$2', [+req.params.id || 0, req.uid])).rows[0];
  if (!row) throw httpErr(404, 'CV not found.'); res.json(row);
}));
r.post('/cvs', userAuth, h(async (req, res) => {
  const country = await getCountry(String(req.body.country || 'international'));
  const u = (await q('select name,email,phone from users where id=$1', [req.uid])).rows[0];
  const data = blankCv(u, country.slug);
  const row = (await q('insert into cv_profiles(user_id,title,target_country,target_region,data,template_id) values($1,$2,$3,$4,$5,$6) returning id', [req.uid, 'Untitled CV', country.slug, country.region, data, 'ats-classic'])).rows[0];
  res.json({ id: row.id, target_country: country.slug, data });
}));
r.put('/cvs/:id', userAuth, h(async (req, res) => {
  const s = await settings(); const data = sanitizeCv(req.body.data, +s.max_photo_kb || 800);
  const country = await getCountry(String(req.body.country || data.targetCountry || 'international')); data.targetCountry = country.slug;
  const p = data.personal || {}; const title = [[p.firstName, p.lastName].filter(Boolean).join(' '), data.target && data.target.job].filter(Boolean).join(' — ') || 'Untitled CV';
  const id = +req.params.id || 0;
  const n = await q('update cv_profiles set data=$1,target_country=$2,target_region=$3,title=$4,template_id=$5,updated_at=now() where id=$6 and user_id=$7', [data, country.slug, country.region, title.slice(0, 200), data.template || 'ats-classic', id, req.uid]);
  if (!n.rowCount) throw httpErr(404, 'Draft not found.');
  // Version snapshot at most every 3 minutes (or always for explicit labels)
  if (!req.body.skipVersion) {
    const label = String(req.body.versionLabel || 'Autosave').slice(0, 80);
    const recent = (await q("select 1 from cv_versions where cv_profile_id=$1 and created_at>now()-interval '3 minutes' limit 1", [id])).rowCount;
    if (!recent || label !== 'Autosave') {
      await q('insert into cv_versions(cv_profile_id,user_id,data,label) values($1,$2,$3,$4)', [id, req.uid, data, label]);
      await q('delete from cv_versions where id in (select id from cv_versions where cv_profile_id=$1 order by created_at desc offset 5)', [id]);
    }
  }
  res.json({ ok: true, id, title, updatedAt: new Date().toISOString() });
}));
r.post('/cvs/:id/duplicate', userAuth, h(async (req, res) => {
  const row = (await q('select * from cv_profiles where id=$1 and user_id=$2', [+req.params.id || 0, req.uid])).rows[0];
  if (!row) throw httpErr(404, 'CV not found.');
  const n = (await q('insert into cv_profiles(user_id,title,target_country,target_region,target_job,data,template_id) values($1,$2,$3,$4,$5,$6,$7) returning id', [req.uid, (row.title || 'CV') + ' (copy)', row.target_country, row.target_region, row.target_job, row.data, row.template_id])).rows[0];
  res.json({ id: n.id });
}));
r.delete('/cvs/:id', userAuth, h(async (req, res) => { await q('delete from cv_profiles where id=$1 and user_id=$2', [+req.params.id || 0, req.uid]); res.json({ ok: true }); }));

// ---------- preview, ATS, AI ----------
r.post('/preview', userAuth, h(async (req, res) => {
  const s = await settings(); const cv = sanitizeCv(req.body.cv, +s.max_photo_kb || 800);
  const country = await getCountry(String(req.body.country || cv.targetCountry));
  const tpl = await getTemplate(cv.template || 'ats-classic') || await getTemplate('ats-classic');
  res.json({ html: engine.html({ cv, rules: country.rules, tpl, watermark: false, mode: 'preview' }) });
}));
r.post('/ats', userAuth, h(async (req, res) => {
  const cv = sanitizeCv(req.body.cv); const country = await getCountry(String(req.body.country || cv.targetCountry));
  res.json({ ...analyse(cv, country.rules, await getTemplate(cv.template || 'ats-classic')), proof: proofread(cv) });
}));
async function paymentsOn() {
  const s = await settings();
  return s.payments_enabled === 'true' || s.payments_enabled === true;
}
async function canUseAi(uid) {
  if (!(await paymentsOn())) return true;
  const s = await settings(); if (s.ai_free_access === 'true') return true;
  const c = (await q('select credits from premium_credits where user_id=$1', [uid])).rows[0];
  if (c && c.credits > 0) return true;
  const u = (await q('select lifetime, premium_until from users where id=$1', [uid])).rows[0];
  if (u && u.lifetime) return true;
  if (u && u.premium_until && new Date(u.premium_until) > new Date()) return true;
  return (await q("select 1 from payments where user_id=$1 and status='PAID' limit 1", [uid])).rowCount > 0;
}
r.post('/ai/:kind', userAuth, h(async (req, res) => {
  const kind = req.params.kind;
  if (!['experience', 'summary', 'objective', 'polish', 'job'].includes(kind)) throw httpErr(400, 'Unknown AI task.');
  const paid = await canUseAi(req.uid), basicOk = ['summary', 'objective', 'polish'].includes(kind);
  if (!paid && !basicOk) throw httpErr(402, 'AI writing assistance is a Bronze or Gold feature. Get Premium to unlock it.', { upgrade: true });
  const b = req.body || {}; let input;
  if (kind === 'experience') { if (String(b.text || '').trim().length < 5) throw httpErr(400, 'Write a few words about your duties first, then click Improve.'); input = { title: String(b.title || '').slice(0, 150), company: String(b.company || '').slice(0, 150), current: !!b.current, text: String(b.text).slice(0, 4000), jd: String(b.jd || '').slice(0, 3000) }; }
  else if (kind === 'job') { input = { jd: String(b.jd || '').slice(0, 15000) }; }
  else if (kind === 'summary' || kind === 'objective') {
    const cv = sanitizeCv(b.cv); const country = await getCountry(cv.targetCountry);
    input = { job: cv.target && cv.target.job, industry: cv.target && cv.target.industry, years: cv.target && cv.target.years, country: country.name, skills: (cv.skills || []).map(x => x.name).filter(Boolean), experience: (cv.experience || []).slice(0, 3).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 400), achievements: String(e.achievements || '').slice(0, 300) })), education: (cv.education || []).slice(0, 2).map(e => ({ qualification: e.qualification, field: e.field })), keywords: (b.keywords || []).slice(0, 15) };
  } else input = { text: String(b.text || '').slice(0, 4000) };
  const out = await ai.run(kind, input, { rulesOnly: !paid });
  out.paid = paid;
  await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, kind, out.provider || 'rules', out.model || '', !out.aiError]);
  res.json(out);
}));

// ---------- generation ----------
r.post('/cvs/:id/generate', userAuth, h(async (req, res) => {
  const type = req.body.type === 'premium' ? 'premium' : 'free';
  const row = (await q('select * from cv_profiles where id=$1 and user_id=$2', [+req.params.id || 0, req.uid])).rows[0];
  if (!row) throw httpErr(404, 'CV not found.');
  const s = await settings();
  // Email verification is optional for CV download/generation (admin can still set require_email_verification for other flows).
  const cv = sanitizeCv(row.data, +s.max_photo_kb || 800);
  const p = cv.personal || {};
  const fullName = [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ').trim() || (p.professionalName || '').trim();
  const em = String(p.email || '').trim();
  if (!fullName || fullName.length < 2 || !emailOk(em)) throw httpErr(400, 'Please complete your name and a valid email before generating your CV.');
  if (!(cv.experience || []).some(e => e.title || e.company) && !(cv.education || []).some(e => e.institution || e.qualification)) throw httpErr(400, 'Add at least one work experience or education entry.');
  const country = await getCountry(row.target_country);
  const tpl = await getTemplate(cv.template || 'ats-classic'); if (!tpl) throw httpErr(400, 'Please choose a template.');
  const ci = clientInfo(req, res);
  try {
    const gid = await tx(async c => {
      await c.query('select pg_advisory_xact_lock($1)', [req.uid]);
      const urow = (await c.query('select lifetime, premium_until from users where id=$1', [req.uid])).rows[0] || {};
      const lifetime = !!urow.lifetime;
      const subActive = !!(urow.premium_until && new Date(urow.premium_until) > new Date());
      const unlimited = lifetime || subActive;
      const payOn = (await settings()).payments_enabled === 'true';
      if (!payOn) {
        // Fully free launch mode: all templates, no usage/credit debit
      } else if (type === 'free') {
        if (tpl.premium_only) throw httpErr(402, 'This template is Premium only. Choose a free template or use a Premium credit.', { upgrade: true });
        const chk = await freeCheck(c, req.uid, ci);
        if (!chk.ok) throw httpErr(402, 'Your free CV has already been used. Upgrade to Premium to create another CV.', { upgrade: true });
      } else {
        if (unlimited) {
          const cap = +s.lifetime_daily_cap || 20;
          const n = +(await c.query("select count(*) c from cv_generations where user_id=$1 and generation_type='premium' and created_at>now()-interval '1 day'", [req.uid])).rows[0].c;
          if (n >= cap) throw httpErr(429, `Fair-use limit reached: ${cap} Premium CVs per 24 hours. Please try again tomorrow.`);
        } else {
          const cr = (await c.query('select credits from premium_credits where user_id=$1 for update', [req.uid])).rows[0];
          if (!cr || cr.credits < 1) throw httpErr(402, 'You have no Premium credits. Get Premium to create another CV.', { upgrade: true });
        }
      }
      const snapshot = { cv, rules: country.rules, tpl, watermark: type === 'free' || s.watermark_premium === 'true', country: { slug: country.slug, name: country.name }, type };
      await engine.pdf(snapshot); // render must succeed before anything is consumed
      const g = (await c.query('insert into cv_generations(user_id,cv_profile_id,generation_type,country,template,snapshot) values($1,$2,$3,$4,$5,$6) returning id', [req.uid, row.id, type, country.slug, tpl.id, snapshot])).rows[0];
      if (payOn) {
        if (type === 'free') await c.query('insert into free_cv_usage(user_id,ip_hash,device_hash,fp_hash) values($1,$2,$3,$4)', [req.uid, ci.ipHash, ci.deviceHash, ci.fpHash]);
        else if (!unlimited) await c.query('update premium_credits set credits=credits-1, updated_at=now() where user_id=$1', [req.uid]);
      }
      return g.id;
    });
    live.emitUser(req.uid, 'billing', { reason: 'generated' });
    audit({ userId: req.uid, action: 'cv_generated', meta: { type, country: country.slug, gid } });
    res.json({ id: gid, type });
  } catch (e) {
    if (!e.status) { q('insert into events(name,props) values($1,$2)', ['generation_failed', { v: String(e.message).slice(0, 80) }]).catch(() => {}); console.error(e); throw httpErr(500, "We couldn't generate your CV at the moment. Your CV credit has not been deducted. Please try again."); }
    throw e;
  }
}));
async function myGen(req) {
  const g = (await q('select * from cv_generations where id=$1 and user_id=$2', [+req.params.id || 0, req.uid])).rows[0];
  if (!g) throw httpErr(404, 'CV not found.'); return g;
}
r.get('/generations/:id/view', userAuth, h(async (req, res) => { const g = await myGen(req); res.type('html').send(engine.html(g.snapshot)); }));
r.get('/generations/:id/download', userAuth, h(async (req, res) => {
  const g = await myGen(req); const s = await settings(); const fmt = req.query.format === 'docx' ? 'docx' : 'pdf';
  if (fmt === 'docx' && g.generation_type !== 'premium' && s.docx_free !== 'true' && s.payments_enabled === 'true') throw httpErr(402, 'DOCX download is a Premium feature.', { upgrade: true });
  const buf = await engine[fmt](g.snapshot);
  res.set({ 'Content-Type': fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${fileName(g.snapshot.cv, g.snapshot.rules, g.snapshot.country, fmt)}"`, 'Cache-Control': 'private, no-store' }).send(buf);
}));
r.delete('/generations/:id', userAuth, h(async (req, res) => { await q('delete from cv_generations where id=$1 and user_id=$2', [+req.params.id || 0, req.uid]); res.json({ ok: true }); }));


// ---------- CV Agent: one-shot guided improve (analyse + tips + optional AI summary) ----------
r.post('/agent/run', userAuth, h(async (req, res) => {
  const s = await settings();
  const cv = sanitizeCv(req.body.cv, +s.max_photo_kb || 800);
  const country = await getCountry(String(req.body.country || cv.targetCountry || 'international'));
  const tpl = await getTemplate(cv.template || 'ats-classic') || await getTemplate('ats-classic');
  const ats = analyse(cv, country.rules, tpl);
  const proof = proofread(cv);
  const paid = await canUseAi(req.uid);
  const job = (cv.target && cv.target.job) || '';
  const jd = String((cv.target && cv.target.jobDescription) || '').slice(0, 8000);
  const skills = (cv.skills || []).map(x => x.name).filter(Boolean);
  const steps = [];
  const p = cv.personal || {};
  const nameOk = !!(String(p.firstName || '').trim() || String(p.professionalName || '').trim()) && !!(String(p.lastName || '').trim() || String(p.professionalName || '').trim());
  const emailOk2 = !!(p.email && emailOk(String(p.email)));
  const hasExp = (cv.experience || []).some(e => e.title || e.company);
  const hasEdu = (cv.education || []).some(e => e.institution || e.qualification);
  steps.push({ id: 'complete', title: 'Profile completeness', ok: nameOk && emailOk2 && (hasExp || hasEdu),
    detail: !nameOk ? 'Add your full name.' : !emailOk2 ? 'Add a valid email on the Personal step.' : !(hasExp || hasEdu) ? 'Add at least one job or education entry.' : 'Name, email and experience/education look ready.' });
  const checks = ats.checks || [];
  const warnChecks = checks.filter(c => c.status !== 'ok');
  steps.push({ id: 'ats', title: 'ATS readiness', ok: warnChecks.length === 0,
    detail: warnChecks.length ? `${warnChecks.length} checklist item(s) need attention.` : 'Structure looks solid for ATS scanning.',
    issues: warnChecks.map(c => c.msg).slice(0, 8) });
  const flagList = (proof.issues || []).slice(0, 8);
  steps.push({ id: 'proof', title: 'Proofreading', ok: flagList.length === 0,
    detail: flagList.length ? `${flagList.length} item(s) to review.` : 'No major proofreading flags.',
    flags: flagList.map(i => (i.text || i.where || JSON.stringify(i))) });
  let matching = ats.matching || [], missing = ats.missing || [];
  if (jd.trim().length > 20 && !matching.length && !missing.length) {
    try {
      const { extractKeywords } = require('../ats');
      const kw = extractKeywords(jd);
      const skLower = skills.map(x => x.toLowerCase());
      matching = (kw || []).filter(k => skLower.some(s => s.includes(String(k).toLowerCase()) || String(k).toLowerCase().includes(s))).slice(0, 15);
      missing = (kw || []).filter(k => !matching.includes(k)).slice(0, 12);
    } catch (_) {}
  }
  steps.push({ id: 'match', title: 'Job match', ok: !jd || matching.length > 0,
    detail: !jd ? 'Paste a job advert on the Target Job step for keyword matching.' : (matching.length ? `${matching.length} matching keywords.` : 'Few skill overlaps with the advert — add relevant skills you really have.'),
    matching, missing });
  let summarySuggestion = null;
  try {
    const input = { job, industry: cv.target && cv.target.industry, years: cv.target && cv.target.years, country: country.name, skills, experience: cv.experience || [], education: cv.education || [], keywords: matching };
    const r = await ai.run('summary', input);
    summarySuggestion = { text: r.text || r, source: paid ? (r.provider || 'ai') : 'draft' };
    await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'agent_summary', r.provider || 'rules', r.model || '', true]).catch(() => {});
  } catch (e) { summarySuggestion = null; }
  steps.push({ id: 'summary', title: 'Summary suggestion', ok: !!summarySuggestion,
    detail: summarySuggestion ? (summarySuggestion.source === 'draft' ? 'Free draft from your details (Premium unlocks full AI rewrite).' : 'AI suggestion ready — review before applying.') : 'Could not build a summary suggestion.' });
  const tips = [];
  if (!job) tips.push('Set a target job title so summaries and tailoring are more accurate.');
  if (!(cv.summary || '').trim() && summarySuggestion) tips.push('Add a professional summary (you can apply the suggestion below).');
  if (skills.length < 4) tips.push('List at least 4–6 real skills relevant to the role.');
  if (missing.length) tips.push('Only add missing keywords that match skills you actually have.');
  if ((cv.experience || []).some(e => !(e.responsibilities || '').trim())) tips.push('Add duty bullets under each role — empty experience entries weaken ATS scores.');
  res.json({
    agent: 'CV TOSHA Agent',
    premium: paid,
    country: { slug: country.slug, name: country.name },
    steps,
    tips: tips.slice(0, 6),
    summarySuggestion,
    matching, missing,
    ats: { checks: checks.slice(0, 12), matching, missing, note: ats.note },
    proof: { issues: flagList }
  });
}));

r.get('/payments/status', userAuth, h(async (req, res) => {
  const rows = (await q("select id,amount,currency,transaction_code,status,created_at,plan from payments where user_id=$1 order by created_at desc limit 5", [req.uid])).rows;
  const pending = rows.filter(p => p.status === 'PENDING');
  const paid = rows.filter(p => p.status === 'PAID');
  const bill = await billingState(req.uid);
  res.json({
    pending: pending.length,
    lastPaid: paid[0] || null,
    recent: rows,
    credits: bill.credits,
    lifetime: bill.lifetime,
    message: pending.length
      ? `You have ${pending.length} payment(s) awaiting verification. We will activate Premium once confirmed (often within a few hours during business time).`
      : (bill.lifetime ? 'Gold Lifetime is active.' : (bill.credits > 0 ? `You have ${bill.credits} Premium credit(s).` : 'No pending payments. Use Pricing to upgrade.'))
  });
}));




// ---------- versions ----------
r.get('/cvs/:id/versions', userAuth, h(async (req, res) => {
  const id = +req.params.id || 0;
  const own = (await q('select id from cv_profiles where id=$1 and user_id=$2', [id, req.uid])).rowCount;
  if (!own) throw httpErr(404, 'Draft not found.');
  const rows = (await q('select id,label,created_at from cv_versions where cv_profile_id=$1 order by created_at desc limit 5', [id])).rows;
  res.json(rows);
}));
r.post('/cvs/:id/versions/:vid/restore', userAuth, h(async (req, res) => {
  const id = +req.params.id || 0, vid = +req.params.vid || 0;
  const own = (await q('select id from cv_profiles where id=$1 and user_id=$2', [id, req.uid])).rowCount;
  if (!own) throw httpErr(404, 'Draft not found.');
  const v = (await q('select data from cv_versions where id=$1 and cv_profile_id=$2 and user_id=$3', [vid, id, req.uid])).rows[0];
  if (!v) throw httpErr(404, 'Version not found.');
  // snapshot current before restore
  const cur = (await q('select data from cv_profiles where id=$1', [id])).rows[0];
  if (cur) {
    await q('insert into cv_versions(cv_profile_id,user_id,data,label) values($1,$2,$3,$4)', [id, req.uid, cur.data, 'Before restore']);
    await q('delete from cv_versions where id in (select id from cv_versions where cv_profile_id=$1 order by created_at desc offset 5)', [id]);
  }
  await q('update cv_profiles set data=$1,updated_at=now() where id=$2 and user_id=$3', [v.data, id, req.uid]);
  res.json({ ok: true, data: v.data });
}));

// ---------- share links ----------
function shareToken() {
  const a = require('crypto').randomBytes(18).toString('base64url');
  return a;
}
r.post('/cvs/:id/share', userAuth, h(async (req, res) => {
  const id = +req.params.id || 0;
  const own = (await q('select id,data,template_id,target_country from cv_profiles where id=$1 and user_id=$2', [id, req.uid])).rows[0];
  if (!own) throw httpErr(404, 'Draft not found.');
  const days = Math.min(14, Math.max(1, +(req.body.days || 7)));
  const token = shareToken();
  await q('insert into cv_shares(token,cv_profile_id,user_id,expires_at) values($1,$2,$3,now()+($4||\' days\')::interval)', [token, id, req.uid, String(days)]);
  const base = process.env.BASE_URL || '';
  res.json({ token, url: (base ? base.replace(/\/$/, '') : '') + '/share/' + token, expiresInDays: days, note: 'Anyone with the link can view a watermarked preview until it expires.' });
}));
r.get('/share/:token', h(async (req, res) => {
  const token = String(req.params.token || '').slice(0, 64);
  const row = (await q('select s.*, c.data, c.template_id, c.target_country from cv_shares s join cv_profiles c on c.id=s.cv_profile_id where s.token=$1', [token])).rows[0];
  if (!row) return res.status(404).type('html').send('<!doctype html><title>Link expired</title><p>This share link is invalid or has been removed.</p>');
  if (new Date(row.expires_at) < new Date()) return res.status(410).type('html').send('<!doctype html><title>Link expired</title><p>This share link has expired.</p>');
  await q('update cv_shares set views=views+1 where id=$1', [row.id]);
  const country = await getCountry(row.target_country || 'international');
  const tpl = await getTemplate(row.template_id || 'ats-classic') || await getTemplate('ats-classic');
  const cv = { ...(row.data || {}), template: row.template_id || 'ats-classic' };
  const html = engine.html({ cv, rules: country.rules, tpl, watermark: true, mode: 'sample' });
  res.type('html').send(html);
}));
r.get('/cvs/:id/shares', userAuth, h(async (req, res) => {
  const id = +req.params.id || 0;
  const rows = (await q('select token,expires_at,views,created_at from cv_shares where cv_profile_id=$1 and user_id=$2 order by created_at desc limit 10', [id, req.uid])).rows;
  const base = (process.env.BASE_URL || '').replace(/\/$/, '');
  res.json(rows.map(r => ({ ...r, url: base ? base + '/share/' + r.token : '/share/' + r.token, expired: new Date(r.expires_at) < new Date() })));
}));

// ---------- paste import (user confirms mapping) ----------
r.post('/import/parse', userAuth, h(async (req, res) => {
  const text = String(req.body.text || '').slice(0, 30000);
  if (text.trim().length < 40) throw httpErr(400, 'Paste more of your existing CV text (at least a few lines).');
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const email = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || '';
  const phone = (text.match(/(?:\+?\d[\d\s\-()]{7,}\d)/) || [])[0] || '';
  const summary = lines.slice(0, 8).join(' ').slice(0, 800);
  // naive section split
  const skills = [];
  const skillBlock = text.match(/skills?[:\n]([\s\S]{0,800}?)(?:\n\s*\n|experience|education|employment|$)/i);
  if (skillBlock) skillBlock[1].split(/[,•\n|]/).map(s => s.trim()).filter(s => s.length > 1 && s.length < 40).slice(0, 20).forEach(n => skills.push({ name: n, category: 'Technical Skills' }));
  const experience = [];
  const expHints = text.split(/\n(?=\d{4}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i).slice(0, 6);
  expHints.forEach(block => {
    const title = (block.match(/^([A-Z][^\n|]{3,60})/) || [])[1];
    if (title && !/skills|education|summary/i.test(title)) {
      experience.push({ title: title.slice(0, 80), company: '', location: '', start: '', end: '', current: false, responsibilities: block.split('\n').slice(1, 6).join('\n').slice(0, 1000), achievements: '' });
    }
  });
  res.json({
    note: 'Review every field before applying. Nothing is saved until you confirm.',
    suggested: {
      personal: { email, phone },
      summary: summary.slice(0, 500),
      skills,
      experience: experience.slice(0, 4)
    }
  });
}));

// ---------- application checklist helper ----------
r.post('/checklist', userAuth, h(async (req, res) => {
  const cv = sanitizeCv(req.body.cv || {});
  const p = cv.personal || {};
  const items = [];
  const name = [p.firstName, p.lastName].filter(Boolean).join(' ');
  items.push({ id: 'name', ok: !!name, label: 'Full name filled in' });
  items.push({ id: 'email', ok: !!(p.email && emailOk(String(p.email))), label: 'Valid email' });
  items.push({ id: 'job', ok: !!(cv.target && cv.target.job), label: 'Target job title set' });
  items.push({ id: 'summary', ok: String(cv.summary || '').trim().length > 40, label: 'Professional summary (40+ characters)' });
  items.push({ id: 'exp', ok: (cv.experience || []).some(e => e.title || e.company), label: 'At least one work experience entry' });
  items.push({ id: 'bullets', ok: (cv.experience || []).some(e => String(e.responsibilities || '').trim().length > 20), label: 'Duty bullets under experience' });
  items.push({ id: 'skills', ok: (cv.skills || []).filter(s => s.name).length >= 4, label: 'At least 4 skills listed' });
  items.push({ id: 'edu', ok: (cv.education || []).some(e => e.institution || e.qualification), label: 'Education entry' });
  const role = (cv.target && cv.target.job) || 'Role';
  const company = (cv.target && cv.target.company) || 'Company';
  const safe = x => String(x || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const suggestedName = [safe(p.firstName), safe(p.lastName), safe(role), safe(company)].filter(Boolean).join('_') || 'CV';
  res.json({ items, ready: items.every(i => i.ok), suggestedFilename: suggestedName + '.pdf', tip: 'Name your file like Name_Role_Company.pdf when you save the download.' });
}));



const jobsLib = require('../jobs');
r.get('/jobs', userAuth, h(async (req, res) => {
  const limit = Math.min(50, Math.max(5, +(req.query.limit || 20)));
  res.json((await q('select id,title,organization,location,country,sector,level,description,requirements,url,source,posted_at from jobs where active order by posted_at desc limit $1', [limit])).rows);
}));
r.get('/jobs/recommended', userAuth, h(async (req, res) => {
  const cvId = +req.query.cv || 0;
  let cvRow = cvId ? (await q('select * from cv_profiles where id=$1 and user_id=$2', [cvId, req.uid])).rows[0] : null;
  if (!cvRow) cvRow = (await q('select * from cv_profiles where user_id=$1 order by updated_at desc limit 1', [req.uid])).rows[0];
  if (!cvRow) return res.json({ jobs: [], note: 'Save a CV draft first so we can match roles to your experience.' });
  let open = (await q('select id,title,organization,location,country,sector,level,description,requirements,url,source,posted_at from jobs where active order by posted_at desc limit 80')).rows;
  if (!open.length) {
    for (const j of jobsLib.SEED) {
      await q('insert into jobs(title,organization,location,country,sector,level,description,requirements,url,source) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [j.title, j.organization, j.location, j.country, j.sector, j.level, j.description, j.requirements, j.url, j.source]);
    }
    open = (await q('select id,title,organization,location,country,sector,level,description,requirements,url,source,posted_at from jobs where active order by posted_at desc limit 80')).rows;
  }
  const profile = jobsLib.cvProfile(cvRow.data || {}, cvRow.target_country);
  let online = [];
  try {
    let ai = null; try { ai = require('../ai'); } catch {}
    const queries = await jobsLib.aiSearchQueries(profile, ai);
    const q0 = queries[0] || profile.job || 'officer';
    online = await (jobsLib.fetchOnlineJobsMulti ? jobsLib.fetchOnlineJobsMulti(queries, 12) : jobsLib.fetchOnlineJobs(q0, 20));
  } catch {}
  const merged = [...open, ...online];
  const ranked = jobsLib.rankJobs(profile, merged, 25);
  let assist = { insights: [], ai: false };
  try {
    let ai = null; try { ai = require('../ai'); } catch {}
    assist = await jobsLib.aiMatchAssist(profile, ranked, ai);
  } catch {}
  const saved = (await q('select job_id,status from job_saves where user_id=$1', [req.uid])).rows;
  const sm = Object.fromEntries(saved.map(x => [x.job_id, x.status]));
  res.json({
    cvId: cvRow.id, cvTitle: cvRow.title,
    targetJob: (cvRow.data && cvRow.data.target && cvRow.data.target.job) || cvRow.target_job || '',
    jobs: ranked.map(j => ({ ...j, status: j.id ? (sm[j.id] || null) : null })),
    onlineCount: online.length,
    insights: assist.insights || [],
    themes: assist.themes || [],
    aiAssisted: !!assist.ai,
    note: ranked.length
      ? `Ranked against your saved CV${online.length ? ' (includes live remote listings)' : ''}.`
      : 'No strong matches yet. Add a target job title and skills on your CV.'
  });
}));

r.post('/jobs/apply', userAuth, h(async (req, res) => {
  const b = req.body || {};
  const applyUrl = String(b.applyUrl || b.url || '').trim();
  const title = String(b.title || '').slice(0, 200);
  const organization = String(b.organization || '').slice(0, 200);
  const externalId = String(b.externalId || '').slice(0, 200);
  const jobId = b.jobId ? +b.jobId : null;
  if (!applyUrl && !jobId) throw httpErr(400, 'No application link for this role. Open the listing when a URL is available.');
  // We never auto-submit forms to third-party sites — open official apply URL only.
  if (jobId) {
    await q('insert into job_saves(user_id,job_id,status) values($1,$2,$3) on conflict(user_id,job_id) do update set status=excluded.status', [req.uid, jobId, 'applied']);
  }
  await q('insert into job_applications(user_id,job_id,external_id,title,organization,apply_url,status,notes) values($1,$2,$3,$4,$5,$6,$7,$8)',
    [req.uid, jobId, externalId || null, title, organization, applyUrl || null, 'opened', String(b.notes || '').slice(0, 500)]);
  res.json({
    ok: true,
    applyUrl: applyUrl || null,
    message: applyUrl
      ? 'Opening the official application page. Complete and submit the form yourself — CV TOSHA does not log into employer sites or submit applications for you.'
      : 'Marked as applied. No public apply link was available for this listing.'
  });
}));
r.post('/jobs/prepare', userAuth, h(async (req, res) => {
  const b = req.body || {};
  const cvId = +b.cvId || 0;
  let cvRow = cvId ? (await q('select * from cv_profiles where id=$1 and user_id=$2', [cvId, req.uid])).rows[0] : null;
  if (!cvRow) cvRow = (await q('select * from cv_profiles where user_id=$1 order by updated_at desc limit 1', [req.uid])).rows[0];
  if (!cvRow) throw httpErr(400, 'Save a CV first.');
  const cv = cvRow.data || {};
  const jobTitle = String(b.title || '').slice(0, 200);
  const org = String(b.organization || '').slice(0, 200);
  const desc = String(b.description || b.requirements || '').slice(0, 4000);
  const profile = jobsLib.cvProfile(cv, cvRow.target_country);
  const fakeJob = { title: jobTitle, organization: org, description: desc, requirements: desc, location: b.location || '', country: b.country || '' };
  const scored = jobsLib.scoreJob(profile, fakeJob);
  let cover = null;
  try {
    const ai = require('../ai');
    cover = await ai.run('cover', {
      job: jobTitle,
      company: org,
      skills: profile.skills.slice(0, 8),
      experience: (cv.experience || []).slice(0, 2).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 200) })),
      education: (cv.education || []).slice(0, 1).map(e => ({ qualification: e.qualification, field: e.field, institution: e.institution })),
      years: cv.target && cv.target.years
    });
  } catch {}
  res.json({
    matchScore: scored.score,
    matchedKeywords: scored.matched,
    skillHits: scored.skillHits,
    tips: [
      scored.score >= 15 ? 'Strong keyword overlap — emphasize matching skills near the top of your CV.' : 'Moderate fit — tailor your summary to the job title and required skills.',
      profile.job && jobTitle && !jobTitle.toLowerCase().includes(tokens(profile.job)[0] || '___')
        ? 'Consider aligning your target job title wording with this vacancy title.'
        : 'Target title looks aligned.',
      'Download your PDF, then complete the official application on the employer site.'
    ],
    coverLetter: cover && cover.text ? cover.text : null,
    checklist: [
      'Download an up-to-date PDF of your CV',
      'Paste or attach the cover letter draft (edit first)',
      'Open the official apply link and submit yourself',
      'Mark the role as Applied in My CV TOSHA'
    ]
  });
}));

r.post('/jobs/:id/save', userAuth, h(async (req, res) => {
  const id = +req.params.id || 0;
  const status = ['saved', 'applied', 'dismissed'].includes(req.body.status) ? req.body.status : 'saved';
  await q('insert into job_saves(user_id,job_id,status) values($1,$2,$3) on conflict(user_id,job_id) do update set status=excluded.status', [req.uid, id, status]);
  res.json({ ok: true, status });
}));

// ---------- Job outreach agent: personalized application emails (user-controlled) ----------
r.post('/outreach/draft', userAuth, h(async (req, res) => {
  const s = await settings();
  const cv = sanitizeCv(req.body.cv || {}, +s.max_photo_kb || 800);
  const company = String(req.body.company || (cv.target && cv.target.company) || '').slice(0, 120);
  const role = String(req.body.role || (cv.target && cv.target.job) || '').slice(0, 120);
  const recipient = String(req.body.recipient || 'Hiring Manager').slice(0, 80);
  const channel = ['email', 'linkedin', 'followup'].includes(req.body.channel) ? req.body.channel : 'email';
  const p = cv.personal || {};
  const name = [p.firstName, p.lastName].filter(Boolean).join(' ') || p.professionalName || 'Candidate';
  const skills = (cv.skills || []).map(x => x.name).filter(Boolean).slice(0, 6);
  const last = (cv.experience || [])[0];
  const paid = await canUseAi(req.uid);
  let text = '', source = 'rules';
  const facts = {
    name, role, company, recipient, channel,
    years: cv.target && cv.target.years,
    skills,
    lastTitle: last && last.title,
    lastCompany: last && last.company,
    summary: String(cv.summary || '').slice(0, 600),
    jd: String((cv.target && cv.target.jobDescription) || '').slice(0, 2000)
  };
  if (paid && process.env.AI_API_KEY) {
    try {
      const r = await ai.run('cover', {
        name, job: role, company, recipient,
        years: facts.years, industry: cv.target && cv.target.industry,
        skills, matching: skills,
        experience: (cv.experience || []).slice(0, 2).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 300) })),
        education: (cv.education || []).slice(0, 1).map(e => ({ qualification: e.qualification, field: e.field, institution: e.institution })),
        closing: 'Kind regards'
      });
      text = r.text; source = r.source || 'ai';
      await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'outreach', r.provider || 'rules', r.model || '', true]).catch(() => {});
    } catch (_) {}
  }
  if (!text) {
    const skillLine = skills.length ? ` My background includes ${skills.slice(0, 4).join(', ')}.` : '';
    const expLine = last && last.title ? ` Most recently I worked as ${last.title}${last.company ? ' at ' + last.company : ''}.` : '';
    if (channel === 'linkedin') {
      text = `Hi ${recipient},\n\nI noticed the ${role || 'open role'}${company ? ' at ' + company : ''} and believe my experience is a strong fit.${expLine}${skillLine}\n\nI would welcome a short conversation about how I can contribute. Happy to share my CV.\n\nBest regards,\n${name}`;
    } else if (channel === 'followup') {
      text = `Dear ${recipient},\n\nI am following up on my application for the ${role || 'position'}${company ? ' at ' + company : ''}. I remain very interested and would be glad to provide any further information.\n\nThank you for your time.\n\nKind regards,\n${name}`;
    } else {
      text = `Dear ${recipient},\n\nI am writing to express interest in the ${role || 'advertised role'}${company ? ' at ' + company : ''}.${expLine}${skillLine}\n\nI have attached my CV and would welcome the opportunity to discuss how I can support your team.\n\nKind regards,\n${name}${p.email ? '\\n' + p.email : ''}${p.phone ? '\\n' + p.phone : ''}`;
    }
    source = 'rules';
  }
  res.json({
    subject: role ? `Application: ${role}${company ? ' — ' + company : ''}` : 'Job application',
    body: text,
    source,
    premium: paid,
    note: 'Review and edit before sending. CV TOSHA does not send emails to employers for you.'
  });
}));

// ---------- n8n / automation webhooks (signed outbound events) ----------
r.post('/hooks/n8n/test', userAuth, h(async (req, res) => {
  // User-triggered test ping to their configured webhook is admin-only in practice; here we document payload shape
  res.json({
    ok: true,
    samplePayload: {
      event: 'cvtosha.test',
      at: new Date().toISOString(),
      data: { message: 'Connect this URL in n8n Webhook node. Server also POSTs payment.verified, support.ticket, user.registered when N8N_WEBHOOK_URL is set.' }
    }
  });
}));


// ---------- payments ----------
r.get('/payments', userAuth, h(async (req, res) => res.json((await q('select id,amount,currency,transaction_code,status,created_at from payments where user_id=$1 order by created_at desc', [req.uid])).rows)));
r.get('/plans', userAuth, h(async (req, res) => {
  const s = await settings(), b = await plans.billing({ query: q }, req.uid);
  if (s.payments_enabled !== 'true') return res.json({ lifetime: true, credits: 999, offers: [], currency: s.currency, freeMode: true, message: 'Payments are paused. Everything is free for now.' });
  const c = (await q('select credits from premium_credits where user_id=$1', [req.uid])).rows[0];
  res.json({
    lifetime: b.lifetime,
    subActive: b.subActive,
    premiumUntil: b.premiumUntil,
    credits: c ? c.credits : 0,
    offers: plans.offers(s, b),
    currency: s.currency,
    paystack: paystack.configured(),
    paystackPublicKey: paystack.configured() ? paystack.PUBLIC() : null
  });
}));
r.post('/payments', userAuth, h(async (req, res) => {
  if (!(await paymentsOn())) throw httpErr(503, 'Payments are temporarily paused. All CV features are free right now.');
  const code = String(req.body.transactionCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8,12}$/.test(code)) throw httpErr(400, 'Enter the M-PESA transaction code exactly as it appears in your confirmation SMS (for example QGH7XXXXXX).');
  const phone = String(req.body.phone || '').trim().slice(0, 20);
  const s = await settings();
  let methods = []; try { methods = JSON.parse(s.other_methods || '[]'); } catch {}
  const method = String(req.body.method || 'MPESA_TILL').slice(0, 40);
  if (method !== 'MPESA_TILL' && !methods.some(m => m.name === method)) throw httpErr(400, 'That payment method is not available.');
  if (method === 'MPESA_TILL' && !s.till_number) throw httpErr(503, 'Payments are not yet configured. Please contact support.');
  const offer = plans.offers(s, await plans.billing({ query: q }, req.uid)).find(o => o.id === req.body.plan);
  if (!offer) throw httpErr(400, 'That plan is not available for your account. Please refresh the page and choose again.');
  if (+(await q("select count(*) c from payments where user_id=$1 and status='PENDING'", [req.uid])).rows[0].c >= 5) throw httpErr(429, 'You have several payments awaiting verification. Please wait for them to be reviewed.');
  try {
    const p = (await q('insert into payments(user_id,amount,currency,payment_method,till_number,transaction_code,phone,note,plan,credits_granted,days_granted) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id', [req.uid, offer.price, s.currency, method, s.till_number, code, phone, String(req.body.note || '').slice(0, 200), offer.id, offer.credits || 0, offer.days || 0])).rows[0];
    audit({ userId: req.uid, action: 'payment_submitted', meta: { id: p.id, code, plan: offer.id } });
    const u = (await q('select email from users where id=$1', [req.uid])).rows[0];
    mail(u.email, 'We received your payment verification request', `We received your payment verification request for code ${code} (${offer.label}, ${s.currency} ${offer.price}). Your payment is awaiting verification. We will notify you once it has been confirmed.`);
    live.emitUser(req.uid, 'billing', { reason: 'submitted' }); live.emitAdmins('payment', { id: p.id, plan: offer.id });
    const auto = method === 'MPESA_TILL' ? await pay.autoVerifyByCode(code) : null;
    if (!(auto && auto.paid)) pay.adminAlert({ id: p.id, user_id: req.uid, plan: offer.id, amount: offer.price, currency: s.currency, transaction_code: code, payment_method: method }, 'submitted');
    if (auto && auto.paid) return res.json({ id: p.id, status: 'PAID', message: 'Payment verified automatically. Your plan is active.' });
    res.json({ id: p.id, status: 'PENDING', message: `Your payment is awaiting verification. We will notify you once your ${s.currency} ${offer.price} payment has been confirmed.` });
  } catch (e) {
    if (e.code === '23505') throw httpErr(409, 'This transaction code has already been used. Please check the code or contact support.');
    throw e;
  }
}));

const normPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (/^0[17]\d{8}$/.test(d)) d = '254' + d.slice(1); else if (/^[17]\d{8}$/.test(d)) d = '254' + d; return /^254[17]\d{8}$/.test(d) ? d : null; };
r.post('/payments/stk', userAuth, h(async (req, res) => {
  if (!(await paymentsOn())) throw httpErr(503, 'Payments are temporarily paused. All CV features are free right now.');
  if (!mpesa.configured()) throw httpErr(503, 'Instant M-PESA payment is not available yet. Please pay to the Till Number and enter your transaction code.');
  const phone = normPhone(req.body.phone); if (!phone) throw httpErr(400, 'Enter a valid Safaricom number, for example 0712345678.');
  const s = await settings(), offer = plans.offers(s, await plans.billing({ query: q }, req.uid)).find(o => o.id === req.body.plan);
  if (!offer) throw httpErr(400, 'That plan is not available for your account. Please refresh the page and choose again.');
  if (+(await q("select count(*) c from payments where user_id=$1 and status='PENDING'", [req.uid])).rows[0].c >= 5) throw httpErr(429, 'You have several payments awaiting verification. Please wait for them to finish.');
  const placeholder = 'STK' + crypto2.randomBytes(5).toString('hex').toUpperCase();
  const row = (await q('insert into payments(user_id,amount,currency,payment_method,till_number,transaction_code,phone,plan,credits_granted,days_granted) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', [req.uid, offer.price, s.currency, 'MPESA_STK', s.till_number, placeholder, phone, offer.id, offer.credits || 0, offer.days || 0])).rows[0];
  try {
    const r2 = await mpesa.stkPush({ amount: offer.price, phone, ref: 'CVTOSHA', desc: offer.id === 'lifetime' ? 'Gold plan' : 'CV credits' });
    await q('update payments set checkout_request_id=$2 where id=$1', [row.id, r2.checkoutId]); pay.trackStk(r2.checkoutId);
  } catch (e) { await q('delete from payments where id=$1', [row.id]); console.error('stk push failed:', e.message); throw httpErr(502, 'We could not send the M-PESA prompt. Check the number and try again, or pay to the Till Number manually.'); }
  live.emitAdmins('payment', { id: row.id, plan: offer.id });
  res.json({ id: row.id, status: 'PENDING', message: 'Check your phone and enter your M-PESA PIN. Your plan activates automatically within seconds.' });
}));
r.post('/payments/stk/check', userAuth, h(async (req, res) => {
  const rows = (await q("select checkout_request_id id from payments where user_id=$1 and status='PENDING' and checkout_request_id is not null", [req.uid])).rows;
  let changed = 0;
  for (const x of rows) { try { const st = await mpesa.stkQuery(x.id); if (st) { const o = await pay.applyStk({ id: x.id, code: st.resultCode, desc: st.desc }); if (o.paid || o.failed) changed++; } } catch {} }
  res.json({ checked: rows.length, changed });
}));

// ---------- skills, job link, tailoring, cover letter ----------
r.post('/skills/suggest', userAuth, h(async (req, res) => {
  const cv = sanitizeCv(req.body.cv);
  const { HINTS } = require('../ats');
  let list = skills.suggest(cv, HINTS), source = 'rules';
  if (req.body.ai && process.env.AI_API_KEY && await canUseAi(req.uid)) {
    const out = await ai.run('skills', { target: cv.target && cv.target.job, education: (cv.education || []).slice(0, 3).map(e => ({ q: e.qualification, f: e.field })), jobs: (cv.experience || []).slice(0, 4).map(e => ({ t: e.title, d: String(e.responsibilities || '').slice(0, 300) })), have: (cv.skills || []).map(x => x.name) });
    await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'skills', out.provider || 'rules', out.model || '', !out.aiError]);
    const seen = new Set([...list.map(x => x.name.toLowerCase()), ...(cv.skills || []).map(x => String(x.name || '').toLowerCase())]);
    const cats = ['Technical Skills', 'Soft Skills', 'Industry Skills', 'Tools & Software', 'Programming Languages'];
    (out.skills || []).forEach(x => { const n = String(x.name).trim().slice(0, 60); if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); list.unshift({ name: n, category: cats.includes(x.category) ? x.category : 'Technical Skills', reason: 'AI suggestion based on your background' }); source = 'ai'; } });
  }
  res.json({ suggestions: list.slice(0, 30), source, note: 'Only add skills you genuinely have.' });
}));
r.post('/job/fetch', userAuth, h(async (req, res) => {
  const j = await fetchJob(String(req.body.url || '').trim().slice(0, 2000));
  res.json(j);
}));
r.post('/tailor', userAuth, h(async (req, res) => {
  const cv = sanitizeCv(req.body.cv); const country = await getCountry(String(req.body.country || cv.targetCountry));
  const a = analyse(cv, country.rules, null);
  if (!a.keywords.length) throw httpErr(400, 'Add a job description (paste it or import it from a link) first.');
  const rel = (n, k) => n === k || n.includes(k) || k.includes(n);
  const matchedSkills = (cv.skills || []).map(x => String(x.name || '')).filter(n => n && a.keywords.some(k => rel(n.toLowerCase(), k)));
  const out = { keywords: a.keywords, matching: a.matching, missing: a.missing, matchedSkills, summary: null, analysis: null, source: 'rules' };
  if (await canUseAi(req.uid)) {
    const sm = await ai.run('summary', { job: cv.target && cv.target.job, industry: cv.target && cv.target.industry, years: cv.target && cv.target.years, country: country.name, skills: (cv.skills || []).map(x => x.name).filter(Boolean), experience: (cv.experience || []).slice(0, 3).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 400), achievements: String(e.achievements || '').slice(0, 300) })), education: (cv.education || []).slice(0, 2).map(e => ({ qualification: e.qualification, field: e.field })), keywords: a.matching.slice(0, 15) });
    out.summary = sm.text; out.source = sm.source;
    await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'tailor', sm.provider || 'rules', sm.model || '', !sm.aiError]);
    if (process.env.AI_API_KEY) { const an = await ai.run('job', { jd: String(cv.target.jobDescription || '').slice(0, 8000) }); if (an.source === 'ai') out.analysis = an; }
  }
  res.json(out);
}));
r.post('/coach', userAuth, h(async (req, res) => {
  if (!(await canUseAi(req.uid))) throw httpErr(402, 'The AI CV Coach is a Bronze and Gold feature. Get Premium to unlock it.', { upgrade: true });
  const cv = sanitizeCv(req.body.cv); const country = await getCountry(String(req.body.country || cv.targetCountry)); const t = cv.target || {};
  if (!t.job) throw httpErr(400, 'Enter your target job title first (step 2).');
  const an = analyse(cv, country.rules, null), { HINTS } = require('../ats');
  const facts = { job: t.job, industry: t.industry, years: t.years, country: country.name, skills: (cv.skills || []).map(x => x.name).filter(Boolean), experience: (cv.experience || []).slice(0, 3).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 400), achievements: String(e.achievements || '').slice(0, 300) })), education: (cv.education || []).slice(0, 2).map(e => ({ qualification: e.qualification, field: e.field })), keywords: an.matching.slice(0, 15) };
  const sm = await ai.run('summary', facts);
  const exp = [];
  for (const [i, e] of (cv.experience || []).entries()) {
    if (i > 3 || String(e.responsibilities || '').trim().length < 5) continue;
    const o = await ai.run('experience', { title: e.title, company: e.company, current: e.current, text: String(e.responsibilities).slice(0, 3000), jd: String(t.jobDescription || '').slice(0, 3000) });
    exp.push({ index: i, before: e.responsibilities, bullets: o.bullets });
  }
  let sk = skills.suggest(cv, HINTS);
  if (process.env.AI_API_KEY) {
    const o = await ai.run('skills', { target: t.job, education: facts.education, jobs: facts.experience.map(e => ({ t: e.title, d: e.duties })), have: facts.skills });
    const seen = new Set([...sk.map(x => x.name.toLowerCase()), ...facts.skills.map(x => x.toLowerCase())]);
    (o.skills || []).forEach(x => { const n = String(x.name).trim().slice(0, 60); if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); sk.unshift({ name: n, category: ['Technical Skills', 'Soft Skills', 'Industry Skills', 'Tools & Software', 'Programming Languages'].includes(x.category) ? x.category : 'Technical Skills', reason: 'AI suggestion based on your background' }); } });
  }
  const tips = [];
  if (!(cv.experience || []).some(e => /\d/.test(String(e.responsibilities || '') + String(e.achievements || '')))) tips.push('Add at least one number to your achievements (for example team size, customers served, percentage improved), but only if it is true.');
  if (!(cv.certifications || []).length) tips.push('Add any certifications, short courses or training you have completed.');
  if (!t.jobDescription) tips.push('Paste the job advert in step 2 so the coach can match keywords.');
  if (an.missing.length) tips.push(`The job advert mentions: ${an.missing.slice(0, 6).join(', ')}. Add them to your skills only if you genuinely have them.`);
  if (!(cv.languages || []).length) tips.push('List the languages you speak and your level.');
  await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'coach', sm.provider || 'rules', sm.model || '', !sm.aiError]);
  res.json({ summary: { before: cv.summary || '', after: sm.text }, experience: exp, skills: sk.slice(0, 20), tips, proof: proofread(cv), source: sm.source });
}));
const closingFor = (slug, named) => ['usa', 'canada'].includes(slug) ? 'Sincerely' : named ? 'Yours sincerely' : 'Yours faithfully';
r.post('/cover-letter', userAuth, h(async (req, res) => {
  if (!(await canUseAi(req.uid))) throw httpErr(402, 'Cover letters are a Premium feature. Get Premium to unlock them.', { upgrade: true });
  const cv = sanitizeCv(req.body.cv); const country = await getCountry(cv.targetCountry); const p = cv.personal || {};
  const recipient = String(req.body.recipient || '').trim().slice(0, 80), company = String(req.body.company || (cv.target && cv.target.company) || '').trim().slice(0, 100);
  if (!(cv.target && cv.target.job)) throw httpErr(400, 'Enter your target job title first (step 2).');
  const a = analyse(cv, country.rules, null);
  const out = await ai.run('cover', { name: [p.firstName, p.lastName].filter(Boolean).join(' '), job: cv.target.job, company, recipient, country: country.name, closing: closingFor(country.slug, !!recipient), jd: String((cv.target && cv.target.jobDescription) || '').slice(0, 6000), years: cv.target.years, industry: cv.target.industry, matching: a.matching, skills: (cv.skills || []).map(x => x.name).filter(Boolean), experience: (cv.experience || []).slice(0, 3).map(e => ({ title: e.title, company: e.company, duties: String(e.responsibilities || '').slice(0, 400) })), education: (cv.education || []).slice(0, 2).map(e => ({ qualification: e.qualification, field: e.field, institution: e.institution })) });
  await q('insert into ai_usage(user_id,kind,provider,model,ok) values($1,$2,$3,$4,$5)', [req.uid, 'cover', out.provider || 'rules', out.model || '', !out.aiError]);
  res.json({ text: out.text, source: out.source });
}));
r.post('/cover-letter/download', userAuth, h(async (req, res) => {
  if (!(await canUseAi(req.uid))) throw httpErr(402, 'Cover letters are a Premium feature.', { upgrade: true });
  const cv = sanitizeCv(req.body.cv), p = cv.personal || {}, fmt = req.body.format === 'docx' ? 'docx' : 'pdf';
  const text = String(req.body.text || '').slice(0, 8000); if (text.trim().length < 30) throw httpErr(400, 'Generate or write your cover letter first.');
  const d = { name: [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Applicant', contact: [p.email, p.phone, [p.city, p.country].filter(Boolean).join(', ')].filter(Boolean), recipient: String(req.body.recipient || '').slice(0, 80), company: String(req.body.company || '').slice(0, 100), text };
  const buf = await letter[fmt](d); const safe = x => String(x || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  res.set({ 'Content-Type': fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${[safe(p.firstName), safe(p.lastName)].filter(Boolean).join('_') || 'My'}_Cover_Letter.${fmt}"`, 'Cache-Control': 'private, no-store' }).send(buf);
}));

// ---------- privacy ----------
r.get('/me/export', userAuth, h(async (req, res) => {
  const [u, cvs, gens, pays] = await Promise.all([
    q('select id,name,email,phone,email_verified,created_at from users where id=$1', [req.uid]), q('select * from cv_profiles where user_id=$1', [req.uid]),
    q('select id,generation_type,country,template,created_at,snapshot from cv_generations where user_id=$1', [req.uid]), q('select amount,currency,transaction_code,status,created_at from payments where user_id=$1', [req.uid])]);
  res.set('Content-Disposition', 'attachment; filename="cvtosha-my-data.json"').json({ user: u.rows[0], cvs: cvs.rows, generations: gens.rows, payments: pays.rows });
}));
r.delete('/me/cvs', userAuth, h(async (req, res) => { await q('delete from cv_generations where user_id=$1', [req.uid]); await q('delete from cv_profiles where user_id=$1', [req.uid]); res.json({ ok: true }); }));
r.delete('/me', userAuth, h(async (req, res) => {
  const u = (await q('select password_hash from users where id=$1', [req.uid])).rows[0];
  if (!(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) throw httpErr(401, 'Incorrect password.');
  audit({ action: 'account_deleted', meta: { user: req.uid } });
  await q('delete from users where id=$1', [req.uid]); res.clearCookie('tok'); res.json({ ok: true });
}));

// ---------- Paystack ----------
r.post('/payments/paystack/init', userAuth, h(async (req, res) => {
  if (!(await paymentsOn())) throw httpErr(503, 'Payments are temporarily paused. All CV features are free right now.');
  if (!paystack.configured()) throw httpErr(503, 'Card / Paystack payments are not configured yet. Please use M-PESA or contact support.');
  const s = await settings();
  const offer = plans.offers(s, await plans.billing({ query: q }, req.uid)).find(o => o.id === req.body.plan);
  if (!offer) throw httpErr(400, 'That plan is not available. Please refresh and choose again.');
  const u = (await q('select email,name from users where id=$1', [req.uid])).rows[0];
  if (!u || !u.email) throw httpErr(400, 'Your account needs a valid email before paying with Paystack.');
  const ref = `CVT_${req.uid}_${offer.id}_${Date.now().toString(36)}`.toUpperCase().slice(0, 50);
  const days = offer.days || 0;
  const credits = offer.credits || 0;
  const row = (await q(
    `insert into payments(user_id,amount,currency,payment_method,transaction_code,plan,credits_granted,days_granted,provider_ref,status)
     values($1,$2,$3,'PAYSTACK',$4,$5,$6,$7,$4,'PENDING') returning id`,
    [req.uid, offer.price, s.currency, ref, offer.id, credits, days]
  )).rows[0];
  try {
    const init = await paystack.initialize({
      email: u.email,
      amount: offer.price,
      reference: ref,
      plan: offer.id,
      userId: req.uid,
      currency: s.currency,
      callbackUrl: `${(process.env.BASE_URL || '').replace(/\/$/, '')}/api/payments/paystack/callback`
    });
    audit({ userId: req.uid, action: 'paystack_init', meta: { id: row.id, plan: offer.id, ref } });
    live.emitAdmins('payment', { id: row.id, plan: offer.id, method: 'PAYSTACK' });
    res.json({
      id: row.id,
      reference: init.reference,
      authorization_url: init.authorization_url,
      access_code: init.access_code,
      publicKey: paystack.PUBLIC(),
      amount: offer.price,
      currency: s.currency,
      plan: offer.id,
      label: offer.label
    });
  } catch (e) {
    await q("update payments set status='REJECTED', admin_note=$2 where id=$1", [row.id, String(e.message || e).slice(0, 300)]);
    throw httpErr(502, e.message || 'Could not start Paystack payment.');
  }
}));

// Browser redirect after Paystack checkout
r.get('/payments/paystack/callback', h(async (req, res) => {
  const reference = String(req.query.reference || req.query.trxref || '').trim();
  const base = (process.env.BASE_URL || '').replace(/\/$/, '') || '';
  const fail = (msg) => res.redirect(`${base}/#/pay?paystack=failed&msg=${encodeURIComponent(msg || 'Payment was not completed')}`);
  if (!reference) return fail('Missing payment reference');
  try {
    const result = await settlePaystackReference(reference);
    if (result.paid) return res.redirect(`${base}/#/pay?paystack=success`);
    return fail(result.message || 'Payment not successful');
  } catch (e) {
    console.error('paystack callback', e);
    return fail('Could not verify payment');
  }
}));

// Explicit verify (frontend can poll after popup close)
r.post('/payments/paystack/verify', userAuth, h(async (req, res) => {
  const reference = String(req.body.reference || '').trim();
  if (!reference) throw httpErr(400, 'Missing payment reference.');
  const result = await settlePaystackReference(reference, req.uid);
  if (result.paid) return res.json({ status: 'PAID', message: 'Payment confirmed. Your plan is active.' });
  if (result.pending) return res.json({ status: 'PENDING', message: 'Payment is still processing. We will update your account shortly.' });
  res.json({ status: 'FAILED', message: result.message || 'Payment was not successful.' });
}));

async function settlePaystackReference(reference, expectUid) {
  const v = await paystack.verify(reference);
  const row = (await q('select * from payments where provider_ref=$1 or transaction_code=$1', [reference])).rows[0];
  if (!row) return { paid: false, message: 'Payment record not found' };
  if (expectUid && row.user_id !== expectUid) return { paid: false, message: 'Payment does not belong to this account' };
  if (row.status === 'PAID') return { paid: true, p: row };

  if (!v.ok) {
    if (v.status === 'abandoned' || v.status === 'failed') {
      await q("update payments set status='REJECTED', admin_note=$2 where id=$1 and status='PENDING'", [row.id, `Paystack: ${v.status}`]);
      live.emitUser(row.user_id, 'billing', { reason: 'failed' });
    }
    return { paid: false, pending: v.status === 'ongoing' || v.status === 'pending', message: `Paystack status: ${v.status}` };
  }

  // Amount check (major units)
  if (Math.round(+v.amount) !== Math.round(+row.amount)) {
    await q("update payments set flag=$2 where id=$1", [row.id, `Paystack paid ${v.currency} ${v.amount} but plan costs ${row.currency} ${row.amount}`]);
    pay.adminAlert(row, 'review', 'Paystack amount mismatch');
    return { paid: false, message: 'Paid amount does not match plan price. Support will review.' };
  }

  const out = await tx(async c => {
    const locked = (await c.query("select * from payments where id=$1 for update", [row.id])).rows[0];
    if (!locked || locked.status === 'PAID') return { paid: locked && locked.status === 'PAID', p: locked };
    await c.query("update payments set status='PAID', auto_verified=true, verified_at=now(), admin_note=$2 where id=$1",
      [locked.id, `Paystack ${v.channel || 'charge'} ${v.paidAt || ''}`.slice(0, 200)]);
    const p2 = { ...locked, status: 'PAID', days_granted: locked.days_granted, credits_granted: locked.credits_granted };
    await pay.grant(c, p2);
    return { paid: true, p: p2 };
  });

  if (out.paid) {
    live.emitUser(row.user_id, 'billing', { reason: 'verified', plan: row.plan, auto: true });
    live.emitAdmins('payment', { id: row.id, status: 'PAID' });
    const u = (await q('select email from users where id=$1', [row.user_id])).rows[0];
    if (u) mail(u.email, 'Your CV TOSHA plan is active', 'Your Paystack payment was confirmed. Log in to create your Premium CV.');
    pay.adminAlert(out.p, 'auto');
  }
  return out;
}


module.exports = r;
