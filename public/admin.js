'use strict';
(() => {
const C = window.CVT, { $, esc, api, toast, fmt } = C, P = C.pages, A = C.actions;
const TABS = [['dashboard', 'Dashboard'], ['users', 'Users'], ['cvs', 'CVs'], ['payments', 'Payments'], ['mpesa', 'M-PESA'], ['email', 'Email'], ['credits', 'Premium Credits'], ['templates', 'Templates'], ['countries', 'Countries'], ['pricing', 'Pricing'], ['settings', 'Settings'], ['ai', 'AI Usage'], ['reports', 'Reports'], ['audit', 'Audit Logs'], ['admins', 'Admins']];
let AD = null, tab = 'dashboard', pf = '', aes = null;
const body = h => { $('#abody').innerHTML = h; };
const tbl = (cols, rows) => `<div class="tw card"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${cols.length}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`;
const bars = (rows, k, l) => { const m = Math.max(1, ...rows.map(r => r[k])); return `<div class="bars" role="img" aria-label="chart">${rows.map(r => `<div title="${esc(r[l])}: ${r[k]}" style="height:${Math.max(2, r[k] / m * 100)}%"></div>`).join('')}</div>`; };
const badge = s => `<span class="badge ${s === 'PAID' ? 'ok' : s === 'PENDING' ? 'warn' : 'bad'}">${s}</span>`;

P.admin = async () => {
  AD = (await api('/admin/me')).admin;
  if (!AD) { C.$('#app').innerHTML = `<section class="wrap"><form class="form card" data-form="adminlogin"><h1 style="font-size:1.6rem">Admin login</h1><label class="fld"><span>Email</span><input name="email" type="email" required></label><label class="fld"><span>Password</span><input name="password" type="password" required></label><button class="btn" style="width:100%">LOGIN</button></form></section>`; return; }
  C.$('#app').innerHTML = `<section class="wrap"><h1>Admin</h1><p class="muted">${esc(AD.email)} (${esc(AD.role)}) <button class="btn ghost sm" data-act="adminout">Logout</button></p><div class="tabs">${TABS.map(t => `<button data-act="atab" data-t="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div id="abody"></div></section>`;
  load(); startAdminLive();
};
C.forms.adminlogin = async f => { await api('/admin/login', { method: 'POST', body: { email: C.fv(f, 'email'), password: C.fv(f, 'password') } }); P.admin(); };
function startAdminLive() {
  if (aes || !window.EventSource) return; aes = new EventSource('/api/admin/live');
  aes.addEventListener('payment', ev => {
    let d = {}; try { d = JSON.parse(ev.data); } catch {}
    if (d.plan || d.flag) { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); o.stop(c.currentTime + .25); } catch {} if ('Notification' in window && Notification.permission === 'granted') new Notification(d.flag ? 'Payment needs review' : 'New payment to verify', { body: 'Open the CV TOSHA admin panel.' }); } if (!$('#abody')) { aes.close(); aes = null; return; } toast('Payment update received.'); if (['payments', 'dashboard', 'credits', 'users'].includes(tab)) load(); });
}
window.addEventListener('hashchange', () => { if (aes && !/^#\/admin/.test(location.hash)) { aes.close(); aes = null; } });
A.notif = async () => { if (!('Notification' in window)) return toast('Not supported in this browser.', true); const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Alerts enabled for this browser.' : 'Alerts were not allowed.'); };
A.indexnow = async () => { const r = await api('/admin/indexnow', { method: 'POST' }); toast('IndexNow: ' + JSON.stringify(r)); };
A.adminout = async () => { if (aes) { aes.close(); aes = null; }; await api('/admin/logout', { method: 'POST' }); P.admin(); };
A.atab = a => { tab = a.dataset.t; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab)); load(); };
async function load() {
  body('Loading...');
  try { await V[tab](); } catch (e) { body(`<div class="alert bad">${esc(e.message)}</div>`); }
}
const V = {
  async dashboard() {
    const s = await api('/admin/stats'), t = s.totals;
    const card = (l, v) => `<div class="card"><div class="muted">${l}</div><div class="stat">${v}</div></div>`;
    const ev = Object.fromEntries(s.events.map(e => [e.name, e.n]));
    body(`<div class="grid g4">${card('Total Users', t.users)}${card('Total CVs', t.cvs)}${card('Free CVs', t.free_cvs)}${card('Premium CVs', t.premium_cvs)}${card('Revenue (KES)', t.revenue)}${card('Pending Payments', t.pending)}${card('Verified Payments', t.verified)}${card('Failed Payments', t.failed)}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Daily CV generations (30 days)</h3>${bars(s.daily, 'n', 'label')}</div><div class="card"><h3>Monthly revenue</h3>${s.monthly.length ? bars(s.monthly, 'total', 'label') : '<p class="muted">No revenue yet.</p>'}</div>
    <div class="card"><h3>Most popular countries</h3>${tbl(['Country', 'CVs'], s.countries.map(c => `<tr><td>${esc(c.name)}</td><td>${c.n}</td></tr>`))}</div><div class="card"><h3>Most popular job categories</h3>${tbl(['Job', 'CVs'], s.jobs.map(c => `<tr><td>${esc(c.name)}</td><td>${c.n}</td></tr>`))}</div>
    <div class="card"><h3>Analytics events</h3>${tbl(['Event', 'Count'], s.events.map(c => `<tr><td>${esc(c.name)}</td><td>${c.n}</td></tr>`))}<p class="muted">Registrations ${t.users}, free CVs ${t.free_cvs}, premium purchases ${t.verified}, failed generations ${ev.generation_failed || 0}.</p></div></div>`);
  },
  async users() {
    const r = await api('/admin/users');
    body(`<div class="card" style="margin-bottom:12px"><p class="muted">When verification or password-reset emails fail to arrive, use the actions below. Codes expire after <b>24 hours</b>. You can also mark a user verified or set a temporary password.</p></div>` +
      tbl(['ID', 'Name', 'Email', 'Verified', 'Codes', 'Credits', 'Life', 'CVs', 'Joined', 'Actions'], r.map(u => {
        const codes = [u.has_verify_code ? 'verify' : '', u.has_reset_code ? 'reset' : ''].filter(Boolean).join(', ') || '—';
        return `<tr><td>${u.id}</td><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.email_verified ? '<span class="badge ok">Yes</span>' : '<span class="badge warn">No</span>'}</td><td>${codes}</td><td>${u.credits}</td><td>${u.lifetime ? 'Yes' : ''}</td><td>${u.cvs}</td><td>${fmt(u.created_at)}</td>
        <td style="white-space:nowrap">
          <button class="btn ghost sm" data-act="ucodes" data-id="${u.id}" title="View / issue codes">Codes</button>
          ${u.email_verified ? '' : `<button class="btn ghost sm" data-act="uforcev" data-id="${u.id}">Mark verified</button>`}
          <button class="btn ghost sm" data-act="uresetpw" data-id="${u.id}">Set password</button>
        </td></tr>`;
      })));
  },
  async cvs() { const r = await api('/admin/cvs'); body(tbl(['ID', 'User', 'Type', 'Country', 'Template', 'Date'], r.map(g => `<tr><td>${g.id}</td><td>${esc(g.email)}</td><td>${g.generation_type}</td><td>${esc(g.country)}</td><td>${esc(g.template)}</td><td>${fmt(g.created_at)}</td></tr>`))); },
  async payments() {
    if (!pf) pf = 'PENDING';
    const r = await api('/admin/payments' + (pf ? '?status=' + pf : ''));
    let dig = {};
    try { dig = await api('/admin/digest'); } catch (_) {}
    body(`<div class="card" style="margin-bottom:12px"><b>Queue</b> · Pending default. ${dig.pendingPayments != null ? `<span class="muted">Last 7 days: ${dig.newUsers} new users, ${dig.paidCount} paid (KES ${dig.paidAmount}), ${dig.pendingPayments} pending now, ${dig.generations} CVs generated.</span> <button class="btn ghost sm" data-act="digestpush">Push digest to n8n</button>` : ''}</div>
    <p><button class="btn ghost sm" data-act="notif">Enable desktop alerts and sound</button> <button class="btn ghost sm" data-act="indexnow">Ping search engines (IndexNow)</button></p>
    <p><select id="pf" data-chg="pfilter" style="max-width:220px">${['PENDING', 'PAID', 'REJECTED', ''].map(s => `<option value="${s}" ${s === pf ? 'selected' : ''}>${s || 'All payments'}</option>`).join('')}</select></p>` +
    tbl(['User', 'Email', 'Phone', 'Plan', 'Amount', 'Code', 'Date', 'Status / note', 'Action'], r.map(p => `<tr>
      <td>${esc(p.name)}</td><td>${esc(p.email)}</td><td>${esc(p.phone || p.user_phone)}</td>
      <td>${esc(p.plan)}${p.plan === 'starter' ? ' (+' + p.credits_granted + ')' : ''}</td>
      <td>${esc(p.currency)} ${p.amount}</td><td><b>${esc(p.transaction_code)}</b></td><td>${fmt(p.created_at)}</td>
      <td>${badge(p.status)}${p.auto_verified ? ' <span class="badge ok">auto</span>' : ''}${p.flag ? `<div class="alert warn" style="margin:6px 0 0;padding:6px 10px">${esc(p.flag)}</div>` : ''}
        <div class="muted" style="margin-top:4px;font-size:.85rem">${esc(p.admin_note || '')}</div>
        ${p.status === 'PENDING' ? `<input class="paynote" data-id="${p.id}" placeholder="Admin note…" value="${esc(p.admin_note || '')}" style="margin-top:4px;min-height:36px;width:100%">` : ''}
      </td>
      <td style="white-space:nowrap">${p.status === 'PENDING' ? `<button class="btn sm" data-act="pay" data-d="verify" data-id="${p.id}">Verify</button> <button class="btn bad sm" data-act="pay" data-d="reject" data-id="${p.id}">Reject</button> <button class="btn ghost sm" data-act="paynote" data-id="${p.id}">Save note</button>` : '—'}</td></tr>`)));
  },
  async email() {
    const m = await api('/admin/email'), ok = m.provider !== 'none';
    body(`<div class="card"><h3>Email delivery</h3><p>Provider: ${ok ? `<span class="badge ok">${esc(m.provider)}</span>` : '<span class="badge bad">Not configured</span>'}</p><p class="muted">From: ${esc(m.from)}<br>Reply-to / support: ${esc(m.supportEmail || '(not set)')}<br>Payment alerts go to: ${esc(m.notifyEmail || '(not set)')}<br>Site address used in links: ${esc(m.baseUrl || '(NOT SET: set BASE_URL in Render)')}</p>${ok ? '' : '<div class="alert warn">Verification and reset emails cannot be sent. In Render > Environment set RESEND_API_KEY and MAIL_FROM, then redeploy.</div>'}<form data-form="emailtest" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input name="to" type="email" required placeholder="Send a test email to..." style="flex:1;min-width:220px"><button class="btn">SEND TEST</button></form><div id="etest"></div></div><h3 style="margin-top:16px">Recent sends (this server session)</h3>${tbl(['Time', 'To', 'Subject', 'Result'], m.recent.map(x => `<tr><td>${new Date(x.at).toLocaleTimeString()}</td><td>${esc(x.to)}</td><td>${esc(x.subject)}</td><td>${x.ok ? '<span class="badge ok">sent</span>' : `<span class="badge bad">failed</span> <small>${esc(x.error)}</small>`}</td></tr>`))}`);
  },
  async mpesa() {
    const m = await api('/admin/mpesa');
    body(`<div class="card"><h3>Automatic M-PESA verification</h3><p>Status: ${m.configured ? '<span class="badge ok">Configured</span>' : '<span class="badge bad">Not configured</span>'} Environment: <b>${esc(m.env)}</b></p>${m.configured ? `<p class="muted">Safaricom callback URLs (keep private):</p><pre style="white-space:pre-wrap;word-break:break-all;background:#f6f8fa;padding:10px;border-radius:8px">STK: ${esc(m.urls.stk)}\nC2B confirmation: ${esc(m.urls.c2bConfirmation)}\nC2B validation: ${esc(m.urls.c2bValidation)}</pre><button class="btn" data-act="c2breg">Register C2B URLs with Safaricom</button> <span class="muted">Needed so manual Till payments are confirmed automatically.</span>` : '<p>Add the MPESA_* variables in Render (see DARAJA_SETUP.md), then redeploy.</p>'}</div><h3 style="margin-top:16px">Safaricom payments not yet matched to a user</h3>${tbl(['Transaction code', 'Amount', 'Phone', 'Received'], m.unclaimed.map(t => `<tr><td>${esc(t.trans_id)}</td><td>${t.amount}</td><td>${esc(t.msisdn)}</td><td>${fmt(t.created_at)}</td></tr>`))}`);
  },
  async credits() {
    const r = await api('/admin/credits');
    body(`<form class="card" data-form="credit" style="max-width:420px;margin-bottom:14px"><h3>Adjust credits</h3><label class="fld"><span>User ID</span><input name="uid" type="number" required></label><label class="fld"><span>Change (+1, -1)</span><input name="delta" type="number" required></label><button class="btn">APPLY</button></form><form class="card" data-form="lifetime" style="max-width:420px;margin-bottom:14px"><h3>Lifetime Premium</h3><label class="fld"><span>User ID</span><input name="uid" type="number" required></label><label class="fld"><span>Status</span><select name="val"><option value="1">Grant lifetime</option><option value="0">Remove lifetime</option></select></label><button class="btn">SAVE</button></form>` + tbl(['User ID', 'Email', 'Credits', 'Updated'], r.map(c => `<tr><td>${c.id}</td><td>${esc(c.email)}</td><td>${c.credits}</td><td>${fmt(c.updated_at)}</td></tr>`)));
  },
  async templates() {
    const r = await api('/admin/templates');
    body(tbl(['ID', 'Name', 'Category', 'Active', 'Premium only', 'ATS', 'Recommended for (country slugs)'], r.map(t => `<tr><td>${esc(t.id)}</td><td>${esc(t.name)}</td><td>${esc(t.category)}</td>${['active', 'premium_only', 'ats_compatible'].map(k => `<td><input type="checkbox" data-chg="tplflag" data-id="${t.id}" data-k="${k}" ${t[k] ? 'checked' : ''} style="width:22px;height:22px;min-height:0"></td>`).join('')}<td><input value="${esc(t.countries)}" data-chg="tplc" data-id="${t.id}" placeholder="kenya,canada"></td></tr>`)));
  },
  async countries() {
    const r = await api('/admin/countries'); window.__ctry = r;
    body(`<div class="card"><label class="fld"><span>Country</span><select id="cs" data-chg="cpick">${r.map(c => `<option value="${c.slug}">${esc(c.region)} / ${esc(c.name)}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" id="cactive"> <span>Active</span></label><label class="fld"><span>Rules JSON (terminology, length, photo, dateFormat, personal, sectionOrder, titles, references, consent, notes)</span><textarea id="cjson" rows="16" style="font-family:monospace"></textarea></label><button class="btn" data-act="csave">SAVE COUNTRY</button></div>
    <form class="card" data-form="newcountry" style="margin-top:14px"><h3>Add a country</h3><div class="grid2"><label class="fld"><span>Slug</span><input name="slug" placeholder="brazil" required></label><label class="fld"><span>Name</span><input name="name" required></label><label class="fld"><span>Region</span><input name="region" required></label></div><button class="btn ghost">ADD (copies International rules)</button></form>`);
    A.cpick();
  },
  async pricing() { await settingsForm(['currency', 'premium_price', 'starter_credits', 'extra_price', 'lifetime_price', 'lifetime_daily_cap', 'till_number', 'admin_notify_email', 'other_methods', 'business_name', 'payment_instructions', 'payment_verification', 'watermark_premium', 'docx_free', 'ai_free_access', 'payments_enabled', 'payments_enabled'], 'Pricing and payment (premium_price = starter bundle price)'); },
  async settings() { await settingsForm(['site_name', 'support_email', 'whatsapp', 'free_cv_policy', 'max_cv_pages', 'max_photo_kb', 'ai_provider', 'ai_model', 'require_email_verification', 'file_storage', 'logo_url', 'terms', 'privacy', 'testimonials', 'social_links'], 'Site settings'); },
  async ai() { const r = await api('/admin/ai-usage'); body(tbl(['Task', 'Provider', 'Calls', 'Fell back'], r.by.map(x => `<tr><td>${x.kind}</td><td>${x.provider}</td><td>${x.n}</td><td>${x.failed}</td></tr>`)) + '<h3>Recent</h3>' + tbl(['ID', 'User', 'Task', 'Model', 'OK', 'Date'], r.recent.map(x => `<tr><td>${x.id}</td><td>${x.user_id}</td><td>${x.kind}</td><td>${esc(x.model)}</td><td>${x.ok}</td><td>${fmt(x.created_at)}</td></tr>`))); },
  async reports() { const s = await api('/admin/stats'); body(`<div class="grid g2"><div class="card"><h3>Monthly revenue</h3>${tbl(['Month', 'KES'], s.monthly.map(m => `<tr><td>${m.label}</td><td>${m.total}</td></tr>`))}</div><div class="card"><h3>Daily generations</h3>${tbl(['Day', 'CVs'], s.daily.slice(-14).map(m => `<tr><td>${m.label}</td><td>${m.n}</td></tr>`))}</div></div>`); },
  async audit() { const r = await api('/admin/audit'); body(tbl(['ID', 'User', 'Admin', 'Action', 'Details', 'Date'], r.map(a => `<tr><td>${a.id}</td><td>${a.user_id || ''}</td><td>${a.admin_id || ''}</td><td>${esc(a.action)}</td><td><small>${esc(JSON.stringify(a.metadata || {}).slice(0, 160))}</small></td><td>${fmt(a.created_at)}</td></tr>`))); },
  async admins() { body(`<form class="card" data-form="newadmin" style="max-width:420px"><h3>Add admin (super admin only)</h3><label class="fld"><span>Email</span><input name="email" type="email" required></label><label class="fld"><span>Password (10+ chars)</span><input name="password" type="password" required></label><label class="fld"><span>Role</span><select name="role"><option value="payment">Payment admin</option><option value="content">Content admin</option><option value="support">Support admin</option><option value="super">Super admin</option></select></label><button class="btn">CREATE</button></form>`); }
};
async function settingsForm(keys, title) {
  const s = await api('/admin/settings'), long = ['other_methods', 'payment_instructions', 'terms', 'privacy', 'testimonials', 'social_links'];
  body(`<form class="card" data-form="settings" style="max-width:760px"><h3>${title}</h3>${keys.map(k => `<label class="fld"><span>${k.replace(/_/g, ' ')}${['watermark_premium', 'docx_free', 'ai_free_access', 'payments_enabled', 'require_email_verification'].includes(k) ? ' (true / false)' : ''}</span>${long.includes(k) ? `<textarea name="${k}" rows="5">${esc(s[k])}</textarea>` : `<input name="${k}" value="${esc(s[k])}">`}</label>`).join('')}<button class="btn">SAVE</button></form>`);
}
C.forms.emailtest = async f => { const r = await api('/admin/email/test', { method: 'POST', body: { to: C.fv(f, 'to') } }); document.getElementById('etest').innerHTML = r.ok ? `<div class="alert ok">Accepted by ${esc(r.provider)}. Check the inbox and spam folder of that address.</div>` : `<div class="alert bad"><b>Failed.</b> ${esc(r.error)}</div>`; };
C.forms.settings = async f => { const o = {}; [...f.elements].forEach(e => { if (e.name) o[e.name] = e.value; }); await api('/admin/settings', { method: 'PUT', body: o }); C.state.cfg = await api('/config'); toast('Settings saved.'); };
C.forms.credit = async f => { await api('/admin/credits', { method: 'POST', body: { userId: +C.fv(f, 'uid'), delta: +C.fv(f, 'delta') } }); toast('Credits updated.'); load(); };
C.forms.lifetime = async f => { await api('/admin/lifetime', { method: 'POST', body: { userId: +C.fv(f, 'uid'), value: C.fv(f, 'val') === '1' } }); toast('Updated.'); load(); };
C.forms.newcountry = async f => { await api('/admin/countries', { method: 'POST', body: { slug: C.fv(f, 'slug'), name: C.fv(f, 'name'), region: C.fv(f, 'region') } }); toast('Country added.'); C.state.cfg = await api('/config'); load(); };
C.forms.newadmin = async f => { await api('/admin/admins', { method: 'POST', body: { email: C.fv(f, 'email'), password: C.fv(f, 'password'), role: C.fv(f, 'role') } }); toast('Admin created.'); f.reset(); };
A.c2breg = async () => { const r = await api('/admin/mpesa/register', { method: 'POST' }); alert('Safaricom replied: ' + JSON.stringify(r.result)); };
A.pay = async a => { if (!confirm(a.dataset.d === 'verify' ? 'Check the amount and code in your M-PESA statement, then verify? This activates the plan.' : 'Reject this payment?')) return; await api(`/admin/payments/${a.dataset.id}/${a.dataset.d}`, { method: 'POST' }); toast('Done.'); load(); };
A.paynote = async a => {
  const inp = document.querySelector('input.paynote[data-id="' + a.dataset.id + '"]');
  const note = inp ? inp.value : '';
  await api('/admin/payments/' + a.dataset.id + '/note', { method: 'POST', body: { note } });
  toast('Note saved.');
};
A.digestpush = async () => {
  const d = await api('/admin/digest?push=1');
  toast('Digest: ' + d.newUsers + ' users, ' + d.pendingPayments + ' pending.');
};
document.addEventListener('change', async e => {
  const t = e.target; if (!t.dataset || !t.dataset.chg || !$('#abody')) return;
  try {
    if (t.dataset.chg === 'pfilter') { pf = t.value; load(); }
    if (t.dataset.chg === 'tplflag') { await api('/admin/templates/' + t.dataset.id, { method: 'PUT', body: { [t.dataset.k]: t.checked } }); toast('Template updated.'); }
    if (t.dataset.chg === 'tplc') { await api('/admin/templates/' + t.dataset.id, { method: 'PUT', body: { countries: t.value } }); toast('Template updated.'); }
    if (t.dataset.chg === 'cpick') A.cpick();
  } catch (x) { toast(x.message, true); }
});
A.cpick = () => { const c = window.__ctry.find(x => x.slug === $('#cs').value); $('#cjson').value = JSON.stringify(c.rules_json, null, 2); $('#cactive').checked = c.active; };
A.csave = async () => { await api('/admin/countries/' + $('#cs').value, { method: 'PUT', body: { rules_json: $('#cjson').value, active: $('#cactive').checked } }); C.state.cfg = await api('/config'); toast('Country rules saved.'); };
A.ucodes = async a => {
  const id = a.dataset.id;
  const d = await api('/admin/users/' + id + '/codes');
  const msg = [`User: ${d.name} <${d.email}>`, `Verified: ${d.emailVerified ? 'Yes' : 'No'}`,
    d.verifyCode ? `Verify code (valid until ${d.verifyCodeExpires}): ${d.verifyCode}` : 'No active verify code',
    d.resetCode ? `Reset code (valid until ${d.resetCodeExpires}): ${d.resetCode}` : 'No active reset code',
    '', 'Issue a new code?', '(OK = issue verify code, Cancel = issue reset code, or close)'].join('\n');
  if (confirm(msg + '\n\nClick OK to ISSUE a new VERIFY code, Cancel to stop.')) {
    const r = await api('/admin/users/' + id + '/issue-verify-code', { method: 'POST' });
    alert('New verify code for ' + r.email + ': ' + r.verifyCode + ' (24h)');
  } else if (confirm('Issue a new RESET code for this user?')) {
    const r = await api('/admin/users/' + id + '/issue-reset-code', { method: 'POST' });
    alert('New reset code for ' + r.email + ': ' + r.resetCode + ' (24h)\n' + (r.note || ''));
  }
  load();
};
A.uforcev = async a => {
  if (!confirm('Mark this user as email-verified without the email link?')) return;
  await api('/admin/users/' + a.dataset.id + '/verify', { method: 'POST' });
  toast('User marked verified.'); load();
};
A.uresetpw = async a => {
  const pw = prompt('Enter a temporary password for this user (min 8 characters). Share it securely with them.');
  if (!pw) return;
  if (pw.length < 8) { toast('Password too short', true); return; }
  await api('/admin/users/' + a.dataset.id + '/reset-password', { method: 'POST', body: { password: pw } });
  toast('Password updated. Share it with the user.'); load();
};

})();
