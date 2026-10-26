// SEO, headers, Cloudflare IP handling and admin alert checks. Server env: INDEXNOW_KEY=abc12345abcd CLARITY_ID=testclarity BEHIND_CLOUDFLARE=1 ADMIN_NOTIFY_EMAIL=info@cv-tosha.com BASE_URL=http://localhost:3060 ; LOG_FILE=/tmp/srv.log DATABASE_URL=...
const assert = require('assert'), fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:3060';
const get = async (p, h = {}) => { const r = await fetch(BASE + p, { headers: h }); return { status: r.status, headers: r.headers, text: await r.text() }; };
function client(extra = {}) { const jar = {}; return async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', ...extra, Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: b ? JSON.stringify(b) : undefined }); (r.headers.getSetCookie() || []).forEach(c => { const [kv] = c.split(';'), i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }); let j = {}; try { j = await r.json(); } catch {} return { ...j, status: r.status }; }; }
(async () => {
  let r = await get('/'); assert(r.text.includes('<h1>Create a CV that fits your destination</h1>') && r.text.includes('rel="canonical"') && r.text.includes('application/ld+json') && r.text.includes('"@type":"FAQPage"') && r.text.includes('"@type":"WebApplication"') && r.text.includes('og:image'), 'home is crawlable'); assert(/\/app\.js\?v=/.test(r.text), 'assets are versioned'); assert(!r.text.includes('Loading CV TOSHA...'));
  const ldBlocks = [...r.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])); assert.equal(ldBlocks.length, 4, 'JSON-LD parses');
  for (const p of ['/pricing', '/how-it-works', '/countries', '/templates', '/privacy', '/terms', '/cookies']) { r = await get(p); assert.equal(r.status, 200, p); assert(/<h1>/.test(r.text) && /<title>/.test(r.text) && r.text.includes(`rel="canonical" href="http://localhost:3060${p}"`), p + ' meta'); }
  r = await get('/pricing'); assert(r.text.includes('KES 500') && r.text.includes('KES 6000') && r.text.includes('KES 300'), 'pricing from settings');
  r = await get('/cv-maker/kenya'); assert(r.text.includes('Kenya CV Maker') && r.text.includes('BreadcrumbList') && r.text.includes('FAQPage') && r.text.includes('Referees')); r = await get('/cv-maker/usa'); assert(r.text.includes('USA Resume Maker') && r.text.includes('not recommended'));
  assert.equal((await get('/cv-maker/atlantis')).status, 404); r = await get('/no-such-page'); assert.equal(r.status, 404); assert(r.text.includes('noindex'));
  r = await get('/sitemap.xml'); assert(r.text.includes('/pricing') && r.text.includes('/cv-maker/canada') && r.text.includes('<lastmod>')); r = await get('/robots.txt'); assert(r.text.includes('Sitemap:') && r.text.includes('Disallow: /api/'));
  assert.equal((await get('/abc12345abcd.txt')).text, 'abc12345abcd', 'IndexNow key file'); assert.equal((await get('/wrongkey123.txt')).status, 404); assert((await get('/.well-known/security.txt')).text.includes('Contact:'));
  r = await get('/'); const h = r.headers; assert(/max-age=31536000/.test(h.get('strict-transport-security'))); assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin'); assert(/camera=\(\)/.test(h.get('permissions-policy'))); assert(/clarity\.ms/.test(h.get('content-security-policy')) && /frame-ancestors 'self'/.test(h.get('content-security-policy')) && !/unsafe-eval/.test(h.get('content-security-policy')));
  assert.equal(h.get('x-powered-by'), null); assert.equal((await get('/app.js')).headers.get('cache-control').includes('max-age'), true);
  const cfg = await (await fetch(BASE + '/api/config')).json(); assert.equal(cfg.clarityId, 'testclarity');
  // Cloudflare: real visitor IP is used (not the proxy's) so the free-CV IP limit and rate limits work per visitor
  const demo = require('../src/demo'); const { Pool } = require('pg'), db = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
  const ips = ['203.0.113.7', '198.51.100.9'], hashes = [];
  for (const ip of ips) { const u = client({ 'CF-Connecting-IP': ip }); await u('POST', '/api/auth/register', { name: 'Cf Tester', email: `cf${Date.now()}${ip}@t.com`, phone: '0700000000', password: 'password123' }); const id = (await u('POST', '/api/cvs', { country: 'canada' })).id; await u('PUT', '/api/cvs/' + id, { data: { ...demo, template: 'ats-classic' }, country: 'canada' }); assert.equal((await u('POST', `/api/cvs/${id}/generate`, { type: 'free' })).status, 200); }
  hashes.push(...(await db.query('select distinct ip_hash from free_cv_usage order by ip_hash')).rows.map(x => x.ip_hash)); assert(new Set(hashes).size >= 2, 'different visitors behind Cloudflare have different IP hashes');
  // admin gets an email the moment a payment is submitted
  const u = client(); await u('POST', '/api/auth/register', { name: 'Pay Tester', email: `pay${Date.now()}@t.com`, phone: '0711111111', password: 'password123' });
  const code = 'AL' + Math.random().toString(36).slice(2, 10).toUpperCase(); assert.equal((await u('POST', '/api/payments', { transactionCode: code, plan: 'starter' })).status, 200);
  await new Promise(r => setTimeout(r, 500)); const log = fs.readFileSync(process.env.LOG_FILE || '/tmp/srv.log', 'utf8'); assert(log.includes(`to=info@cv-tosha.com subject="[CV TOSHA] Verify now: KES 500 starter (${code})"`), 'admin alert email sent');
  // other payment methods
  assert.equal((await u('POST', '/api/payments', { transactionCode: 'ZZ99999999', plan: 'lifetime', method: 'Bitcoin' })).status, 400, 'unknown method refused');
  await db.end(); console.log('SEO OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
