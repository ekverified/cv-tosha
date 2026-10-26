// Integration test. Needs a running server and a database:  BASE=http://localhost:3000 ADMIN_EMAIL=.. ADMIN_PASSWORD=.. node test/integration.js
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3000';
function client() {
  const jar = {};
  const fn = async (method, path, body, raw) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', 'X-FP': 'test-fp', Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
    (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach(c => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    if (raw) return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), headers: r.headers };
    let j = null; try { j = await r.json(); } catch {} return { ...j, status: r.status };
  };
  fn.cookie = () => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
  return fn;
}
const demo = require('../src/demo');
(async () => {
  const u = client(), a = client(), email = `t${Date.now()}@test.com`;
  let r = await u('POST', '/api/auth/register', { name: 'John Mwangi', email, phone: '0700000000', password: 'password123' }); assert.equal(r.status, 200); assert.equal(r.emailSent, false, 'with no email provider the site must NOT claim an email was sent'); r = await u('POST', '/api/auth/resend'); assert.equal(r.status, 503, 'resend is honest when email is not configured'); assert((await (await fetch(BASE + '/api/config')).json()).emailConfigured === false);
  r = await a('POST', '/api/admin/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }); assert.equal(r.status, 200, 'admin login');
  r = await u('POST', '/api/cvs', { country: 'kenya' }); const id = r.id;
  const data = JSON.parse(JSON.stringify(demo)); data.template = 'ats-classic'; data.targetCountry = 'kenya';
  assert.equal((await u('PUT', '/api/cvs/' + id, { data, country: 'kenya' })).status, 200);
  // free CV works once
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'free' })).status, 200);
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'free' })).status, 402);
  // premium blocked without credits, premium features gated
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 402);
  assert.equal((await u('POST', '/api/cover-letter', { cv: data })).status, 402, 'cover letter gated');
  r = await u('POST', '/api/ai/summary', { cv: data }); assert.equal(r.status, 200, 'free users get a basic summary'); assert.equal(r.source, 'rules'); assert.equal(r.paid, false); assert(r.text.length > 20);
  assert.equal((await u('POST', '/api/ai/experience', { title: 'x', company: 'y', text: 'responsible for things' })).status, 402, 'AI bullets are paid');
  assert.equal((await u('POST', '/api/coach', { cv: data })).status, 402, 'coach gated');
  r = await u('POST', '/api/ats', { cv: { ...data, summary: 'i recieve teh the best' } }); assert(r.proof && r.proof.fixed.length, 'proofreading reports auto-fixes');
  const ac = new AbortController(), sres = await fetch(BASE + '/api/live', { headers: { Cookie: u.cookie() }, signal: ac.signal }), reader = sres.body.getReader(); let buf = '';
  const got = new Promise(res => { (async () => { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += Buffer.from(value).toString(); if (/event: billing\ndata: [^\n]*verified/.test(buf)) { res(true); break; } } })().catch(() => {}); setTimeout(() => res(false), 8000); });
  // free features: skills + tailor keyword matching
  r = await u('POST', '/api/skills/suggest', { cv: data }); assert(r.suggestions.length > 5);
  r = await u('POST', '/api/tailor', { cv: data, country: 'kenya' }); assert(r.keywords.length && r.summary === null);
  // job link: internal addresses refused
  r = await u('POST', '/api/job/fetch', { url: 'http://127.0.0.1:3000/healthz' }); assert.equal(r.status, 400);
  // plans: first offer is starter 500 + lifetime 4000
  r = await u('GET', '/api/plans'); assert.deepEqual(r.offers.map(o => o.id + ':' + o.price), ['starter:500', 'lifetime:6000']);
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'AAAA111111', plan: 'single' })).status, 400, 'single not offered yet');
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'AAAA111111', plan: 'starter', amount: 1 })).status, 200);
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'aaaa111111', plan: 'lifetime' })).status, 409, 'duplicate code');
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'BBBB222222', plan: 'starter' })).status, 400, 'second starter blocked');
  const rawList = async st => JSON.parse((await a('GET', '/api/admin/payments' + (st ? '?status=' + st : ''), null, true)).buf.toString());
  let p = (await rawList('PENDING')).find(x => x.transaction_code === 'AAAA111111'); assert.equal(p.amount, 500); assert.equal(p.plan, 'starter'); assert.equal(p.credits_granted, 3);
  assert.equal((await a('POST', `/api/admin/payments/${p.id}/verify`)).status, 200);
  assert.equal((await a('POST', `/api/admin/payments/${p.id}/verify`)).status, 400, 'cannot verify twice');
  assert(await got, 'user was pushed a live billing event without refreshing'); ac.abort();
  r = await u('GET', '/api/billing'); assert.equal(r.credits, 3); assert.equal(r.premium, true);
  r = await u('GET', '/api/dashboard'); assert.equal(r.credits, 3); assert.equal(r.premium, true);
  // 3 premium CVs then blocked
  for (let i = 0; i < 3; i++) assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 200, 'premium ' + i);
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 402, '4th blocked');
  assert.equal((await u('GET', '/api/dashboard')).credits, 0);
  // now KES 300 per extra CV, or lifetime
  r = await u('GET', '/api/plans'); assert.deepEqual(r.offers.map(o => o.id + ':' + o.price), ['single:300', 'lifetime:6000']);
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'CCCC333333', plan: 'single' })).status, 200);
  p = (await rawList('PENDING')).find(x => x.transaction_code === 'CCCC333333'); assert.equal(p.amount, 300);
  assert.equal((await a('POST', `/api/admin/payments/${p.id}/verify`)).status, 200);
  assert.equal((await u('GET', '/api/dashboard')).credits, 1);
  assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 200);
  // rejected payment grants nothing
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'DDDD444444', plan: 'single' })).status, 200);
  p = (await rawList('PENDING')).find(x => x.transaction_code === 'DDDD444444'); assert.equal((await a('POST', `/api/admin/payments/${p.id}/reject`)).status, 200); assert.equal((await u('GET', '/api/dashboard')).credits, 0);
  // lifetime
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'EEEE555555', plan: 'lifetime' })).status, 200);
  p = (await rawList('PENDING')).find(x => x.transaction_code === 'EEEE555555'); assert.equal(p.amount, 6000);
  assert.equal((await a('POST', `/api/admin/payments/${p.id}/verify`)).status, 200);
  r = await u('GET', '/api/dashboard'); assert.equal(r.lifetime, true);
  assert.deepEqual((await u('GET', '/api/plans')).offers, []);
  for (let i = 0; i < 3; i++) assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'premium' })).status, 200, 'lifetime ' + i);
  assert.equal((await u('GET', '/api/dashboard')).credits, 0, 'lifetime does not use credits');
  // premium features now available
  r = await u('POST', '/api/cover-letter', { cv: data, recipient: 'Ms Otieno', company: 'Acme Ltd' }); assert.equal(r.status, 200); assert(r.text.includes('Ms Otieno') && r.text.includes('John Mwangi'), 'letter text');
  let d = await u('POST', '/api/cover-letter/download', { cv: data, text: r.text, format: 'pdf' }, true); assert.equal(d.status, 200); assert.equal(d.buf.slice(0, 4).toString(), '%PDF');
  d = await u('POST', '/api/cover-letter/download', { cv: data, text: r.text, format: 'docx' }, true); assert.equal(d.buf.slice(0, 2).toString(), 'PK');
  r = await u('POST', '/api/tailor', { cv: data, country: 'kenya' }); assert(typeof r.summary === 'string' && r.summary.length > 20);
  r = await u('POST', '/api/coach', { cv: data, country: 'kenya' }); assert.equal(r.status, 200); assert(r.summary.after.length > 20 && Array.isArray(r.experience) && r.experience.length && r.skills.length && r.tips && r.proof, 'coach output');
  r = await u('POST', '/api/ai/experience', { title: 'Network Engineer', company: 'X', text: 'responsible for routers\nmonitoring links', jd: 'Cisco network engineer' }); assert(r.bullets.length >= 2);
  const g = (await u('GET', '/api/dashboard')).generations.find(x => x.generation_type === 'premium');
  d = await u('GET', `/api/generations/${g.id}/download?format=docx`, null, true); assert.equal(d.status, 200);
  // other users cannot read my CV
  const o = client(); await o('POST', '/api/auth/register', { name: 'Other User', email: 'o' + email, phone: '0711111111', password: 'password123' });
  assert.equal((await o('GET', '/api/cvs/' + id)).status, 404); assert.equal((await o('GET', `/api/generations/${g.id}/view`, null, true)).status, 404);
  assert.equal((await o('POST', '/api/payments', { transactionCode: 'FFFF666666', plan: 'single' })).status, 400);
  console.log('INTEGRATION OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
