// Adversarial checks against a running server. BASE=http://localhost:3060 ADMIN_EMAIL=.. ADMIN_PASSWORD=.. DATABASE_URL=.. node test/security.js
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3060';
function client(hdr = { 'X-Requested-With': 'cvtosha' }) { const jar = {}; const fn = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...hdr, Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: b ? JSON.stringify(b) : undefined }); (r.headers.getSetCookie() || []).forEach(c => { const [kv] = c.split(';'), i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }); let j = {}; try { j = await r.json(); } catch {} return { ...j, status: r.status }; }; return fn; }
const demo = require('../src/demo');
(async () => {
  const u = client(), em = `s${Date.now()}@t.com`;
  await u('POST', '/api/auth/register', { name: 'Sec Tester', email: em, phone: '0700000000', password: 'password123' });
  const id = (await u('POST', '/api/cvs', { country: 'canada' })).id;
  // stored XSS through the photo field must be rejected
  const evil = JSON.parse(JSON.stringify(demo)); evil.photo = 'data:image/jpeg;base64,/9j/4AAQ"onerror="alert(1)'; evil.personal.firstName = '<script>alert(1)</script>';
  await u('PUT', '/api/cvs/' + id, { data: evil, country: 'canada' });
  const got = await u('GET', '/api/cvs/' + id); assert(!got.data.photo, 'malicious photo must be dropped');
  const pv = await u('POST', '/api/preview', { cv: evil, country: 'canada' }); assert(!pv.html.includes('<script>alert(1)') && pv.html.includes('&lt;script&gt;'), 'names are escaped');
  const ok = JSON.parse(JSON.stringify(demo)); ok.photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ'; ok.options.includePhoto = true;
  assert((await u('POST', '/api/preview', { cv: ok, country: 'kenya' })).status === 200);
  // CSRF: state-changing request without the header is refused
  assert.equal((await client({})('POST', '/api/auth/login', { email: em, password: 'password123' })).status, 403);
  // anonymous and normal users cannot reach admin
  for (const p of ['/api/admin/stats', '/api/admin/payments', '/api/admin/users', '/api/admin/settings', '/api/admin/mpesa']) { assert.equal((await client()('GET', p)).status, 401, p); assert.equal((await u('GET', p)).status, 401, 'user cookie on ' + p); }
  assert.equal((await u('POST', '/api/admin/payments/1/verify')).status, 401);
  assert.equal((await client()('GET', '/api/dashboard')).status, 401); assert.equal((await client()('GET', '/api/live')).status, 401);
  // premium template cannot be used for the free CV; premium type needs credits
  const d2 = JSON.parse(JSON.stringify(demo)); d2.template = 'modern'; await u('PUT', '/api/cvs/' + id, { data: d2, country: 'canada' });
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'free' })).status, 402);
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 402);
  // mass assignment on payments: client cannot choose amount, credits or plan outside the offer
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'SEC1234567', plan: 'single', credits_granted: 99, amount: 1 })).status, 400);
  const r = await u('POST', '/api/payments', { transactionCode: 'SEC7654321', plan: 'starter', credits_granted: 99, amount: 1 }); assert.equal(r.status, 200);
  // tokens are stored hashed, wrong reset token is refused
  const { Pool } = require('pg'), db = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
  await u('POST', '/api/auth/forgot', { email: em }); const row = (await db.query('select reset_token, verify_token from users where email=$1', [em])).rows[0];
  assert.equal(row.reset_token.length, 64); assert.equal(row.verify_token.length, 64);
  assert.equal((await client()('POST', '/api/auth/reset', { token: row.reset_token, password: 'hacked12345' })).status, 400, 'a leaked hash is not a valid token');
  const pay = (await db.query("select amount, credits_granted, plan from payments where transaction_code='SEC7654321'")).rows[0]; assert.equal(pay.amount, 500); assert.equal(pay.credits_granted, 3);
  // typo fixer must not damage technical terms
  const { fixText } = require('../src/proofread');
  for (const t of ['Configured AWS IAM roles', 'Supported IM and email tools', 'Managed C# and .NET services', 'Wrote Python,Java and SQL', 'Used Cisco ASA\n.NET apps']) assert.equal(fixText(t.split('\n')[0]), t.split('\n')[0] === 'Wrote Python,Java and SQL' ? 'Wrote Python, Java and SQL' : t.split('\n')[0], t);
  assert.equal(fixText('I recieve teh report  untill friday ,ok'), 'I receive the report until friday, ok');
  await db.end(); console.log('SECURITY OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
