// Offline smoke test (no database needed): rendering, ATS, skills, job extraction, SSRF guard, cover letters, pricing offers.
const assert = require('assert');
const { BASE, defaults } = require('../src/rules');
const engine = require('../src/engine');
const { analyse } = require('../src/ats');
const demo = require('../src/demo');
const skills = require('../src/skills');
const { extractJob, isPrivate, fetchJob } = require('../src/jobfetch');
const letter = require('../src/engine/letter');
const plans = require('../src/plans');
const { HINTS } = require('../src/ats');
(async () => {
  const want = ['kenya', 'usa', 'canada', 'uk', 'germany', 'poland', 'australia', 'international'];
  const cs = defaults().filter(c => want.includes(c.slug)); let n = 0;
  for (const c of cs) for (const t of engine.TEMPLATES) {
    const snap = { cv: JSON.parse(JSON.stringify(demo)), rules: { ...BASE, ...c.rules_json }, tpl: { id: t.id, name: t.name, config: t.config }, watermark: t.id === 'ats-classic', country: c, type: 'free' };
    const pdf = await engine.pdf(snap), docx = await engine.docx(snap), html = engine.html(snap);
    assert.equal(pdf.slice(0, 4).toString(), '%PDF'); assert.equal(docx.slice(0, 2).toString(), 'PK'); assert(html.includes('John Mwangi')); n++;
  }
  const a = analyse(demo, BASE, { ats_compatible: true }); assert(a.keywords.length && a.matching.length);
  // skills
  const sample = { education: [{ qualification: 'BSc', field: 'Computer Science' }], experience: [{ title: 'Soldier', responsibilities: 'Used Excel and Python for reports' }], skills: [{ name: 'Python' }], target: { job: 'Network Engineer' }, personal: {} };
  const sg = skills.suggest(sample, HINTS); assert(sg.length >= 10); assert(!sg.some(x => x.name.toLowerCase() === 'python')); assert(sg.some(x => x.name === 'Excel')); assert(sg.some(x => /Networking/.test(x.name)));
  assert(skills.suggest({ skills: [], education: [], experience: [], personal: {}, target: {} }, HINTS).length >= 5);
  // job extraction
  const jpHtml = `<html><head><title>x</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Network Engineer","hiringOrganization":{"@type":"Organization","name":"Acme Ltd"},"description":"<p>We need a <b>Network Engineer</b> to manage Cisco networks.</p><ul><li>Configure routers and switches</li><li>Linux administration and Python automation</li></ul><p>${'Experience with firewalls and VPN is an advantage. '.repeat(4)}</p>"}</script></head><body>menu</body></html>`;
  const j = extractJob(jpHtml); assert.equal(j.title, 'Network Engineer'); assert.equal(j.company, 'Acme Ltd'); assert(j.text.includes('- Configure routers')); assert(!j.text.includes('<'));
  const plain = extractJob(`<html><title>Job</title><body><nav>menu</nav><main><h1>Driver</h1><p>${'Valid licence and 3 years driving experience. '.repeat(8)}</p></main><script>evil()</script></body></html>`); assert(plain.text.includes('Driver') && !plain.text.includes('evil'));
  // SSRF guard
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '169.254.169.254', '172.20.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1', '100.64.0.1']) assert(isPrivate(ip), ip);
  assert(!isPrivate('8.8.8.8'));
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'ftp://example.com/', 'http://example.com:8080/', 'http://user:pw@example.com/', 'not a url']) { let blocked = false; try { await fetchJob(u); } catch (e) { blocked = true; } assert(blocked, 'should block ' + u); }
  // cover letter
  const L = { name: 'John Mwangi', contact: ['john@example.com'], recipient: 'Ms Otieno', company: 'Acme Ltd', text: 'Dear Ms Otieno,\n\nFirst paragraph.\n\nSecond paragraph.\n\nYours sincerely,\nJohn Mwangi' };
  assert.equal((await letter.pdf(L)).slice(0, 4).toString(), '%PDF'); assert.equal((await letter.docx(L)).slice(0, 2).toString(), 'PK');
  // pricing offers
  const S = { premium_price: '500', starter_credits: '3', extra_price: '300', lifetime_price: '4000' };
  const ids = b => plans.offers(S, b).map(o => o.id + ':' + o.price).join(',');
  assert.equal(ids({}), 'starter:500,lifetime:4000');
  assert.equal(ids({ pendingStarter: true }), 'lifetime:4000');
  assert.equal(ids({ paidStarter: true }), 'single:300,lifetime:4000');
  assert.equal(ids({ paidStarter: true, pendingLifetime: true }), 'single:300');
  assert.equal(ids({ lifetime: true }), '');
  console.log(`OK: ${n} render combos, skills (${sg.length}), job extraction, SSRF guard, cover letters, pricing offers`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
// mailer: provider selection and request shape (fetch is mocked, nothing is sent)
(async () => {
  const assert = require('assert'); const calls = []; const real = global.fetch;
  global.fetch = async (url, o) => { calls.push({ url, o }); return { ok: true, status: 200, text: async () => '' }; };
  Object.assign(process.env, { RESEND_API_KEY: 're_test', MAIL_FROM: 'CV TOSHA <info@cv-tosha.com>', SUPPORT_EMAIL: 'info@cv-tosha.com' });
  delete require.cache[require.resolve('../src/mailer')]; let m = require('../src/mailer');
  assert(await m.mail('a@b.com', 'Hi', 'Body')); assert.equal(calls[0].url, 'https://api.resend.com/emails'); const rb = JSON.parse(calls[0].o.body); assert.equal(rb.from, 'CV TOSHA <info@cv-tosha.com>'); assert.deepEqual(rb.to, ['a@b.com']); assert.equal(calls[0].o.headers.Authorization, 'Bearer re_test');
  delete process.env.RESEND_API_KEY; process.env.BREVO_API_KEY = 'bk'; delete require.cache[require.resolve('../src/mailer')]; m = require('../src/mailer');
  assert(await m.mail('a@b.com', 'Hi', 'Body')); const bb = JSON.parse(calls[1].o.body); assert.equal(calls[1].url, 'https://api.brevo.com/v3/smtp/email'); assert.equal(bb.sender.email, 'info@cv-tosha.com'); assert.equal(bb.sender.name, 'CV TOSHA'); assert.equal(calls[1].o.headers['api-key'], 'bk');
  global.fetch = async () => ({ ok: false, status: 403, text: async () => 'domain not verified' }); assert.equal(await m.mail('a@b.com', 'x', 'y'), false, 'failures return false, never throw');
  global.fetch = real; console.log('MAILER OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
