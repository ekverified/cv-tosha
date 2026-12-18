// End-to-end email test against a local mock of the email provider.
// Start the mock-backed server first:
//   PORT=3061 BASE_URL=http://localhost:3061 RESEND_API_KEY=re_x RESEND_API_URL=http://localhost:3999/emails MAIL_FROM="CV TOSHA <info@cv-tosha.com>" node server.js
const assert = require('assert'), http = require('http');
const BASE = process.env.BASE || 'http://localhost:3061';
const inbox = [];
const mock = http.createServer((req, res) => { let b = ''; req.on('data', d => (b += d)); req.on('end', () => { const j = JSON.parse(b || '{}'); assert.equal(req.headers.authorization, 'Bearer re_x'); if ((j.to || [])[0].startsWith('fail')) { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"message":"The domain is not verified"}'); } inbox.push(j); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"1"}'); }); }).listen(3999);
function client() { const jar = {}; return async (m, p, b) => { const r = await fetch(BASE + p, { method: m, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: b ? JSON.stringify(b) : undefined }); (r.headers.getSetCookie() || []).forEach(c => { const [kv] = c.split(';'), i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }); let j = {}; try { j = await r.json(); } catch {} return { ...j, status: r.status, location: r.headers.get('location') }; }; }
(async () => {
  const u = client(), email = `v${Date.now()}@test.com`;
  assert.equal((await (await fetch(BASE + '/api/config')).json()).emailConfigured, true);
  let r = await u('POST', '/api/auth/register', { name: 'Verify Me', email, phone: '0700000000', password: 'password123' }); assert.equal(r.status, 200); assert.equal(r.emailSent, true, 'register reports a real send');
  const mail = inbox.find(m => m.to[0] === email); assert(mail, 'provider received the verification email'); assert.equal(mail.from, 'CV TOSHA <info@cv-tosha.com>'); assert(/Verify/i.test(mail.subject));
  const link = mail.text.match(/http:\/\/localhost:3061\/api\/auth\/verify\?token=[a-f0-9]+/); assert(link, 'plain text has the link'); assert(mail.html.includes(link[0]) && mail.html.includes('Verify my email'), 'HTML has button and fallback link');
  assert.equal((await u('GET', '/api/auth/me')).user.emailVerified, false);
  // the real link verifies the account and lands on the dashboard with a success flag
  let v = await fetch(link[0].replace('http://localhost:3061', BASE), { redirect: 'manual' }); assert.equal(v.status, 302); assert.equal(v.headers.get('location'), '/#/dashboard?verified=1');
  assert.equal((await u('GET', '/api/auth/me')).user.emailVerified, true, 'account is now verified');
  v = await fetch(link[0].replace('http://localhost:3061', BASE), { redirect: 'manual' }); assert.equal(v.headers.get('location'), '/#/dashboard?verified=0', 'a used link is reported as invalid');
  assert.equal((await fetch(BASE + '/api/auth/verify?token=nonsense', { redirect: 'manual' })).headers.get('location'), '/#/dashboard?verified=0');
  // resend: new link replaces the old one; already-verified users are told so
  const u2 = client(), em2 = `r${Date.now()}@test.com`; await u2('POST', '/api/auth/register', { name: 'Resend Me', email: em2, phone: '0700000000', password: 'password123' });
  const before = inbox.filter(m => m.to[0] === em2).length; r = await u2('POST', '/api/auth/resend'); assert.equal(r.status, 200); assert.equal(r.email, em2); const mails = inbox.filter(m => m.to[0] === em2); assert.equal(mails.length, before + 1);
  const oldTok = mails[0].text.match(/token=([a-f0-9]+)/)[1], newTok = mails[1].text.match(/token=([a-f0-9]+)/)[1]; assert.notEqual(oldTok, newTok);
  assert.equal((await fetch(`${BASE}/api/auth/verify?token=${oldTok}`, { redirect: 'manual' })).headers.get('location'), '/#/dashboard?verified=0', 'old link no longer works');
  assert.equal((await fetch(`${BASE}/api/auth/verify?token=${newTok}`, { redirect: 'manual' })).headers.get('location'), '/#/dashboard?verified=1');
  assert.equal((await u2('POST', '/api/auth/resend')).already, true);
  // provider rejects (for example an unverified domain): the user is told the truth, not "sent"
  const u3 = client(); r = await u3('POST', '/api/auth/register', { name: 'Fail Case', email: `fail${Date.now()}@test.com`, phone: '0700000000', password: 'password123' }); assert.equal(r.status, 200); assert.equal(r.emailSent, false, 'failed send is reported');
  r = await u3('POST', '/api/auth/resend'); assert.equal(r.status, 502); assert(/could not send/i.test(r.error));
  // password reset email uses the same pipe
  await u('POST', '/api/auth/forgot', { email }); await new Promise(x => setTimeout(x, 300)); const rs = inbox.filter(m => m.to[0] === email && /Reset/.test(m.subject)).pop(); assert(rs && /#\/reset\?token=[a-f0-9]+/.test(rs.text) && rs.html.includes('Choose a new password'));
  // admin diagnostics show the provider and the recent failure, and a test email can be sent
  const a = client(); assert.equal((await a('POST', '/api/admin/login', { email: process.env.ADMIN_EMAIL || 'admin@test.com', password: process.env.ADMIN_PASSWORD || 'adminpass1234' })).status, 200);
  const st = await a('GET', '/api/admin/email'); assert.equal(st.provider, 'resend'); assert(st.recent.some(x => !x.ok && /403/.test(x.error)), 'failure recorded with the provider message'); assert(!JSON.stringify(st).includes('re_x'), 'API key is never shown');
  assert.equal((await a('POST', '/api/admin/email/test', { to: 'inbox@test.com' })).ok, true); assert(inbox.some(m => m.to[0] === 'inbox@test.com'));
  const bad = await a('POST', '/api/admin/email/test', { to: 'fail@test.com' }); assert.equal(bad.ok, false); assert(/not verified/.test(bad.error), 'admin sees the real provider error');
  assert.equal((await client()('GET', '/api/admin/email')).status, 401);
  mock.close(); console.log('EMAIL END-TO-END OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
