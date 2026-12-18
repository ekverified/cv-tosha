'use strict';
(() => {
const CVT = window.CVT = { state: { cfg: null, me: null }, pages: {}, actions: {}, forms: {} };
const $ = CVT.$ = (s, r = document) => r.querySelector(s);
const esc = CVT.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FP = btoa(unescape(encodeURIComponent([navigator.userAgent, screen.width + 'x' + screen.height, screen.colorDepth, Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language, navigator.hardwareConcurrency].join('|')))).slice(0, 220);
CVT.headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', 'X-FP': FP };
const api = CVT.api = async (path, o = {}) => {
  const r = await fetch('/api' + path, { method: o.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', 'X-FP': FP }, body: o.body ? JSON.stringify(o.body) : undefined });
  const j = (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  if (!r.ok) throw Object.assign(new Error((j && j.error) || 'Something went wrong. Please try again.'), { status: r.status, data: j || {} });
  return j;
};
const toast = CVT.toast = (m, bad) => { const d = document.createElement('div'); d.textContent = m; if (bad) d.className = 'bad'; $('#toast').appendChild(d); setTimeout(() => d.remove(), 5000); };
const cfg = () => CVT.state.cfg, me = () => CVT.state.me;
const money = CVT.money = n => `${cfg().currency} ${n}`;
CVT.track = (name, value) => api('/events', { method: 'POST', body: { name, value } }).catch(() => {});
const app = () => $('#app');
CVT.go = h => { location.hash = h; };
CVT.needAuth = () => { if (me()) return false; sessionStorage.setItem('next', location.hash); CVT.go('#/login'); return true; };
const fmt = d => new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
CVT.fmt = fmt;
const cname = slug => (cfg().countries.find(c => c.slug === slug) || { name: slug }).name;
CVT.cname = cname;

// ---------- chrome ----------
function chrome() {
  const loggedIn = !!me(), cur = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'home';
  const L = (h, t) => `<a href="#/${h}" class="${cur === (h || 'home') ? 'on' : ''}">${t}</a>`;
  $('#hdr').innerHTML = `<a class="brand" href="#/">CV <span>TOSHA</span></a><button class="btn ghost sm burger" data-act="menu" aria-label="Menu" aria-expanded="false">Menu</button>
  <nav id="nav" aria-label="Main">${L('', 'Home')}${L('create', 'Create CV')}${L('templates', 'Templates')}${L('pricing', 'Pricing')}${L('countries', 'Countries')}${L('how', 'How It Works')}${loggedIn ? '<span id="credpill"></span>' + L('dashboard', 'My CV TOSHA') + '<button class="lnk" data-act="logout">Logout</button>' : L('login', 'Login') + '<a class="btn sm" href="#/register">Register</a>'}</nav>`;
  CVT.updatePill();
  const s = cfg().support;
  $('#ftr').innerHTML = `<div class="wrap"><div><b style="color:#fff">CV TOSHA</b><p>Your CV. Your Country. Your Opportunity.</p><small>CV TOSHA helps you create a professionally structured CV tailored to your selected market. It does not guarantee interviews or employment.</small></div>
  <div><a href="/pricing">Pricing</a><a href="/countries">Countries</a><a href="/templates">Templates</a><a href="#/support">Support</a></div>
  <div><a href="/privacy">Privacy Policy</a><a href="/terms">Terms &amp; Conditions</a><a href="/cookies">Cookie Policy</a><a href="#/admin">Admin</a>${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ''}</div></div>`;
  const wa = String(s.whatsapp || '').replace(/\D/g, '');
  if (wa && !document.getElementById('wa')) document.body.insertAdjacentHTML('beforeend', `<a id="wa" class="wa" href="https://wa.me/${wa}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">WhatsApp</a>`);
  if (!localStorage.getItem('cc')) $('#cookie').innerHTML = `<div class="cb"><span>We use essential cookies to keep you signed in and prevent abuse of the free CV${cfg().clarityId ? ', and optional analytics (Microsoft Clarity) to improve the site' : ''}. <a href="/cookies">Cookie Policy</a></span><span><button class="btn gold sm" data-act="cookie" data-v="all">Accept all</button> <button class="btn ghost sm" data-act="cookie" data-v="essential">Essential only</button></span></div>`;
}
CVT.chrome = chrome;
CVT.actions.menu = b => { const n = $('#nav'); const o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o); };
CVT.actions.cookie = a => { localStorage.setItem('cc', a && a.dataset.v === 'all' ? 'all' : 'essential'); $('#cookie').innerHTML = ''; loadClarity(); };
function loadClarity() {
  const id = cfg().clarityId; if (!id || localStorage.getItem('cc') !== 'all' || window.__clarity) return; window.__clarity = 1;
  window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.clarity.ms/tag/' + encodeURIComponent(id); document.head.appendChild(s);
}
CVT.actions.logout = async () => { await api('/auth/logout', { method: 'POST' }); CVT.state.me = null; stopLive(); chrome(); CVT.go('#/'); };
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a && CVT.actions[a.dataset.act]) {
    e.preventDefault();
    const spinActs = ['gen','resend','cl','sugg','coach','tailor','sum','pay','stk','uforcev','uresetpw','ucodes','csave','c2breg'];
    const useSpin = a.classList.contains('btn') && (spinActs.includes(a.dataset.act) || a.dataset.spin === '1');
    if (useSpin) { a.classList.add('is-loading'); a.disabled = true; }
    Promise.resolve(CVT.actions[a.dataset.act](a, e))
      .catch(x => toast(x.message, true))
      .finally(() => { if (useSpin) { a.classList.remove('is-loading'); a.disabled = false; } });
  }
  const n = $('#nav'); if (n && e.target.closest('nav a')) n.classList.remove('open');
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (!f || !CVT.forms[f.dataset.form]) return;
  e.preventDefault();
  const btn = f.querySelector('button[type="submit"],button.btn:not([data-act])') || f.querySelector('button');
  const spin = el => { if (!el) return () => {}; el.classList.add('is-loading'); el.disabled = true; return () => { el.classList.remove('is-loading'); el.disabled = false; }; };
  const stop = spin(btn);
  Promise.resolve(CVT.forms[f.dataset.form](f)).catch(x => toast(x.message, true)).finally(stop);
});
const fv = (f, n) => f.elements[n] ? f.elements[n].value : '';
CVT.fv = fv;

// ---------- router ----------
async function route(keep) {
  const raw = location.hash.replace(/^#\/?/, ''), [p, qs] = raw.split('?');
  const name = p.split('/')[0] || 'home', query = Object.fromEntries(new URLSearchParams(qs || ''));
  CVT.cur = { name, query }; chrome(); app().setAttribute('data-clarity-mask', ['create', 'dashboard', 'pay', 'admin', 'login', 'register', 'forgot', 'reset'].includes(name) ? 'true' : 'false'); if (keep !== true) window.scrollTo(0, 0);
  const page = CVT.pages[name] || CVT.pages.notfound;
  try { await page(query); } catch (e) { app().innerHTML = `<section class="wrap"><div class="alert bad">${esc(e.message)}</div></section>`; }
  const h1 = $('h1', app()); document.title = (h1 ? h1.textContent + ' | ' : '') + 'CV TOSHA';
  app().classList.remove('pin'); void app().offsetWidth; app().classList.add('pin'); CVT.reveal(); CVT.fit(); setTimeout(() => CVT.fit(), 400); setTimeout(() => CVT.fit(), 1200);
  if (keep !== true) $('#app').focus({ preventScroll: true });
}
CVT.reveal = () => {
  const els = document.querySelectorAll('.sec, .card, .tpl2, .tcard, .plans > .card, details');
  els.forEach((el, i) => {
    if (el.classList.contains('revealed')) return;
    el.classList.add('reveal');
    el.style.transitionDelay = Math.min(i * 0.05, 0.45) + 's';
  });
  if (!window.__revIO) {
    window.__revIO = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add('revealed'); window.__revIO.unobserve(e.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  }
  document.querySelectorAll('.reveal:not(.revealed)').forEach(el => window.__revIO.observe(el));
};
document.addEventListener('load', e => { if (e.target.tagName === 'IFRAME') e.target.classList.add('ld'); }, true);
// ---------- live billing sync (SSE + polling fallback) ----------
let es = null, pollT = null, lastB = null;
const stopLive = () => { if (es) { es.close(); es = null; } clearInterval(pollT); lastB = null; CVT.state.billing = null; };
CVT.updatePill = () => {
  const el = document.getElementById('credpill'), b = CVT.state.billing; if (!el) return;
  el.innerHTML = !b ? '' : b.lifetime ? '<span class="pill gold"><i class="dot"></i>LIFETIME</span>' : b.subActive ? '<span class="pill gold"><i class="dot"></i>PREMIUM</span>' : b.credits > 0 ? `<span class="pill"><i class="dot"></i>${b.credits} CV credit${b.credits > 1 ? 's' : ''}</span>` : b.pending ? '<span class="pill warn"><i class="dot"></i>Payment pending</span>' : '';
};
async function refreshBilling(first, ev) {
  if (!me()) return;
  let b; try { b = await api('/billing'); } catch { return; }
  const prev = lastB; lastB = b; CVT.state.billing = b; CVT.updatePill();
  if (!prev) return;
  if (JSON.stringify(prev) === JSON.stringify(b)) return;
  const gained = b.credits > prev.credits || (b.lifetime && !prev.lifetime);
  if (gained) toast(b.lifetime && !prev.lifetime ? 'Payment verified! Gold Lifetime is now active.' : `Payment verified! You now have ${b.credits} Premium CV credit${b.credits > 1 ? 's' : ''}.`);
  else if ((ev && (ev.reason === 'rejected' || ev.reason === 'failed')) || (prev.pending > b.pending && !gained && b.credits >= prev.credits)) toast('We could not verify your payment. Please check your transaction code or contact support.', true);
  document.dispatchEvent(new Event('cvt-billing'));
  if (CVT.cur && ['dashboard', 'pay'].includes(CVT.cur.name)) route(true);
}
CVT.startLive = () => {
  stopLive(); if (!me()) return; refreshBilling(true);
  if (window.EventSource) { es = new EventSource('/api/live'); es.addEventListener('billing', e => { let d = {}; try { d = JSON.parse(e.data); } catch {} refreshBilling(false, d); }); }
  pollT = setInterval(() => refreshBilling(false), 20000);
};
CVT.stopLive = stopLive;
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshBilling(false); });
window.addEventListener('hashchange', route);

// ---------- pages ----------
const P = CVT.pages;
P.notfound = () => { app().innerHTML = '<section class="wrap center"><h1>Page not found</h1><a class="btn" href="#/">Go home</a></section>'; };
const plans = () => {
  if (cfg().freeMode || cfg().paymentsEnabled === false) {
    return `<div class="card" style="max-width:520px;margin:0 auto;text-align:center">
      <span class="tier">FREE LAUNCH</span>
      <div class="price">Free</div>
      <p class="muted">Payments are paused. Use every template and download PDF or DOCX while we reach our market goal.</p>
      <ul class="tick" style="text-align:left;display:inline-block"><li>Unlimited CVs</li><li>All templates</li><li>PDF and DOCX</li><li>CV check and draft tools</li></ul>
      <p><a class="btn gold" href="#/create">Create your CV</a></p></div>`;
  }
  const pr = cfg().pricing, cur = cfg().currency;
  return `<div class="grid g2 plans" style="max-width:960px;margin:0 auto">
 <div class="card"><span class="tier">BASIC</span><div class="price">FREE</div><p class="muted">1 CV for life</p><ul class="tick"><li>Country-specific formatting</li><li>Draft summary &amp; skill suggestions</li><li>ATS checks, basic templates, PDF</li></ul><a class="btn ghost" href="#/create">Create free CV</a></div>
 <div class="card pro"><span class="tier bronze">1 CV</span><div class="price">${cur} ${pr.singlePrice || pr.extraPrice}</div><p class="muted">One Premium CV generation</p><ul class="tick"><li>AI summary &amp; CV Coach</li><li>All templates, PDF + DOCX</li><li>Job advert tailoring</li></ul><a class="btn gold" href="#/pay?plan=single">Buy 1 CV</a></div>
 <div class="card pro"><span class="tier bronze">3 CVs</span><div class="price">${cur} ${pr.pack3Price || pr.starterPrice}</div><p class="muted">Use all at once or over time</p><ul class="tick"><li>Everything in 1 CV plan</li><li>3 Premium credits</li><li>Best value for active job search</li></ul><a class="btn gold" href="#/pay?plan=pack3">Buy 3 CVs</a></div>
 <div class="card gold"><span class="tier goldt">MONTHLY</span><div class="price">${cur} ${pr.monthlyPrice || 7500}</div><p class="muted">Unlimited Premium for 30 days</p><ul class="tick"><li>Unlimited Premium CVs</li><li>AI tools &amp; all templates</li><li>Fair use ${pr.lifetimeCap || 20}/day</li></ul><a class="btn" href="#/pay?plan=monthly">Go Monthly</a></div>
 <div class="card gold"><span class="tier goldt">YEARLY</span><div class="price">${cur} ${pr.yearlyPrice || pr.lifetimePrice}</div><p class="muted">Unlimited Premium for 12 months</p><ul class="tick"><li>Everything in Monthly</li><li>Best long-term value</li><li>Fair use ${pr.lifetimeCap || 20}/day</li></ul><a class="btn" href="#/pay?plan=yearly">Go Yearly</a></div></div>`; };
P.home = () => {
  const free = cfg().freeMode || cfg().paymentsEnabled === false;
  app().innerHTML = `
  <section class="hero">
    <div class="wrap heroGrid">
      <div>
        <p class="chip" style="margin-bottom:14px">Built for job seekers in Kenya &amp; beyond</p>
        <h1>Create a CV that recruiters actually read</h1>
        <p class="lead">Choose your target country, fill in real experience, and download a clean PDF. Simple steps — no noise, no invented jobs.</p>
        <div class="acts">
          <a class="btn gold" href="#/create">Start my CV — free</a>
          <a class="btn ghost" href="#how">See how it works</a>
        </div>
        <div class="chips">
          ${['ATS-friendly', 'Country-aware layouts', 'PDF & DOCX', free ? 'Unlimited while free' : 'One free CV'].map(x => `<span class="chip">${x}</span>`).join('')}
        </div>
      </div>
      <div class="heroPrev" aria-hidden="true">
        <span class="live">SAMPLE</span>
        <iframe title="Sample CV" tabindex="-1" src="/api/sample?tpl=professional&country=kenya"></iframe>
      </div>
    </div>
  </section>
  <div class="trust">
    <div class="card"><div class="stat">40+</div><p class="muted">Templates</p></div>
    <div class="card"><div class="stat">50+</div><p class="muted">Countries</p></div>
    <div class="card"><div class="stat">ATS</div><p class="muted">Friendly layouts</p></div>
    <div class="card"><div class="stat">${free ? 'Free' : 'KES'}</div><p class="muted">${free ? 'Launch offer' : 'Local payments'}</p></div>
  </div>
  <section class="sec wrap" id="how">
    <h2 class="center">How it works</h2>
    <p class="muted center" style="max-width:36em;margin:0 auto 28px">Four clear steps from blank page to download.</p>
    <div class="grid g4">
      ${[['1','Your details','Education, work history and skills — only what is true.'],['2','Your market','Pick the country or region you are applying in.'],['3','Layout','We format length and structure for that market.'],['4','Download','Export PDF (and DOCX) when you are ready.']].map(s => `<div class="card"><span class="num">${s[0]}</span><h3>${s[1]}</h3><p class="muted">${s[2]}</p></div>`).join('')}
    </div>
  </section>
  <section class="sec" style="background:#fff;border-top:1px solid var(--line);border-bottom:1px solid var(--line)">
    <div class="wrap">
      <h2>Why people use CV TOSHA</h2>
      <p class="muted">Built for real applications — not generic walls of text.</p>
      <div class="grid g3" style="margin-top:24px">
        ${[['🌍','Country-aware','Rules and section order shift with the market you choose.'],['📄','Clean templates','ATS single-column and modern two-column designs.'],['✋','You stay in control','No invented experience. You review every line.'],['📱','Works on phone','Build and download from a phone or laptop.'],['💬','Help when stuck','In-app tips and support for common questions.'],['🔒','Your data','Delete your account and data when you want.']].map(s => `<div class="card"><div class="icon-circle">${s[0]}</div><h3>${s[1]}</h3><p class="muted">${s[2]}</p></div>`).join('')}
      </div>
    </div>
  </section>
  <section class="sec wrap">
    <h2>Choose your destination</h2>
    <p class="muted">Start with a country — you can change it later.</p>
    <div class="chips" style="margin-top:14px">${cfg().countries.slice(0, 36).map(c => `<a class="chip dark" href="#/create?country=${c.slug}">${esc(c.name)}</a>`).join('')}</div>
    <p style="margin-top:14px"><a href="#/countries">See all countries →</a></p>
  </section>
  <section class="sec wrap center" style="padding-bottom:64px">
    <h2>Ready when you are</h2>
    <p class="muted" style="max-width:28em;margin:0 auto 20px">No account wall to explore. Create your CV in minutes.</p>
    <a class="btn gold" href="#/create">Start my CV</a>
  </section>`;
};
P.how = () => { P.home(); setTimeout(() => { const e = document.getElementById('how'); if (e) e.scrollIntoView(); }, 30); };
P.pricing = () => { app().innerHTML = `<section class="wrap"><h1 class="center">Pricing</h1>${plans()}<p class="muted center">Payment is by M-PESA Till Number and verified before your Premium credit is added.</p></section>`; };
P.countries = () => {
  const by = {}; cfg().countries.forEach(c => (by[c.region] = by[c.region] || []).push(c));
  app().innerHTML = `<section class="wrap"><h1>Where do you want to work?</h1>${Object.entries(by).map(([r, l]) => `<h2>${esc(r)}</h2><div class="grid g3">${l.map(c => `<div class="card"><b>${esc(c.name)}</b><div class="muted">${esc(c.rules.terminology)} | ${esc(c.rules.length)} | Photo: ${c.rules.photo === 'no' ? 'no' : 'optional'}</div><p><a class="btn sm" href="#/create?country=${c.slug}">Create</a> <a class="btn sm ghost" href="/cv-maker/${c.slug}">Guide</a></p></div>`).join('')}</div>`).join('')}</section>`;
};
P.templates = () => {
  app().innerHTML = `<section class="wrap"><h1>CV templates</h1><p class="muted">Click a template for a full-page sample. Samples are watermarked; your downloads are not.</p>
  <div class="tgrid">${cfg().templates.map(t => `
    <button type="button" class="tpl2" data-act="tplview" data-id="${t.id}" aria-label="View ${esc(t.name)} sample">
      <div class="tfit"><span class="skel"></span><iframe loading="lazy" sandbox title="${esc(t.name)} preview" tabindex="-1" src="/api/sample?tpl=${encodeURIComponent(t.id)}&country=kenya"></iframe></div>
      <b>${esc(t.name)}</b>
      <small>${esc(t.category)}${t.ats_compatible ? ' · ATS' : ''}${t.premium_only ? ' · Premium' : ' · Free'}</small>
    </button>`).join('')}</div></section>`;
  setTimeout(() => CVT.fit && CVT.fit(), 50);
  setTimeout(() => CVT.fit && CVT.fit(), 400);
};
// auth
const authForm = (title, kind, extra, btn, foot) => `<section class="wrap"><form class="form card" data-form="${kind}"><h1 style="font-size:1.8rem">${title}</h1>${extra}<button class="btn" style="width:100%">${btn}</button><p>${foot}</p></form></section>`;
const F = (l, n, t = 'text', ac = '') => `<label class="fld"><span>${l}</span><input name="${n}" type="${t}" autocomplete="${ac}" required></label>`;
P.login = () => { app().innerHTML = authForm('Login', 'login', F('Email', 'email', 'email', 'email') + F('Password', 'password', 'password', 'current-password'), 'LOGIN', '<a href="#/forgot">Forgot password?</a> | <a href="#/register">Create account</a>'); };
P.register = () => { app().innerHTML = authForm('Create your account', 'register', F('Full name', 'name', 'text', 'name') + F('Email', 'email', 'email', 'email') + F('Phone number', 'phone', 'tel', 'tel') + F('Password (8+ characters)', 'password', 'password', 'new-password') + '<label class="chk"><input type="checkbox" name="agree" required> <span>I agree to the <a href="#/terms">Terms</a> and <a href="#/privacy">Privacy Policy</a></span></label>', 'REGISTER', 'Already registered? <a href="#/login">Login</a>'); };
P.forgot = () => { app().innerHTML = authForm('Reset password', 'forgot',
  '<p class="muted">We will email a reset link. If email does not arrive, contact support — an admin can give you a <b>6-digit code</b> (valid 24 hours) that you enter on the reset page.</p>' +
  F('Email', 'email', 'email', 'email'),
  'SEND RESET LINK',
  '<a href="#/reset">I already have a code</a> · <a href="#/login">Back to login</a>'); };
P.reset = q => {
  const hasToken = !!(q && q.token);
  app().innerHTML = authForm('Choose a new password', 'reset',
    `<input type="hidden" name="token" value="${esc((q && q.token) || '')}">` +
    (hasToken ? '<p class="muted">You opened a valid reset link. Choose a new password below.</p>' :
      '<div class="alert info">Enter the <b>6-digit code</b> you received from support (or from an admin). Codes expire after 24 hours.</div>') +
    (hasToken ? '' : F('6-digit code', 'code', 'text', 'one-time-code')) +
    F('New password (8+ characters)', 'password', 'password', 'new-password') +
    F('Confirm password', 'password2', 'password', 'new-password'),
    'SAVE NEW PASSWORD',
    '<a href="#/forgot">Request a new link by email</a> · <a href="#/login">Back to login</a>');
};
const afterAuth = u => { CVT.state.me = u; CVT.startLive(); const n = sessionStorage.getItem('next'); sessionStorage.removeItem('next'); CVT.go(n || '#/dashboard'); };
CVT.forms.login = async f => afterAuth((await api('/auth/login', { method: 'POST', body: { email: fv(f, 'email'), password: fv(f, 'password') } })).user);
CVT.forms.register = async f => { const r = await api('/auth/register', { method: 'POST', body: { name: fv(f, 'name'), email: fv(f, 'email'), phone: fv(f, 'phone'), password: fv(f, 'password') } }); afterAuth(r.user); toast(r.emailSent ? `Account created. A verification link was sent to ${r.user.email} (optional — you can create CVs without verifying).` : 'Account created. You can start creating your CV right away.', false); };
CVT.forms.forgot = async f => { const r = await api('/auth/forgot', { method: 'POST', body: { email: fv(f, 'email') } }); toast(r.message); };
CVT.forms.reset = async f => {
  const pw = fv(f, 'password'), pw2 = fv(f, 'password2');
  if (pw2 && pw !== pw2) throw Object.assign(new Error('Passwords do not match.'), { status: 400 });
  await api('/auth/reset', { method: 'POST', body: { token: fv(f, 'token'), code: fv(f, 'code'), password: pw } });
  toast('Password updated. Please log in.'); CVT.go('#/login');
};

// dashboard
P.dashboard = async q => {
  if (CVT.needAuth()) return;
  if (q && q.verified) { history.replaceState(null, '', '#/dashboard'); if (q.verified === '1') { CVT.state.me = (await api('/auth/me')).user; toast('Email verified. Thank you!'); } else toast('That verification link is invalid or already used. Click Resend email to get a new one.', true); }
  const d = await api('/dashboard'), u = me(), dx = cfg().docxFree;
  const pend = d.payments.filter(p => p.status === 'PENDING').length;
  app().innerHTML = `<section class="wrap"><h1>My CV TOSHA</h1><p class="muted">Hello, ${esc(u.name)}</p>
  ${u.emailVerified ? '' : cfg().emailConfigured ? `<div class="alert info">Optional: verify <b>${esc(u.email)}</b> so we can recover your account if needed. You can still create and download CVs without verifying. <button class="btn sm ghost" data-act="resend">Resend email</button></div>` : '' }
  ${pend ? `<div class="alert warn">Your payment is awaiting verification. We will notify you once your payment has been confirmed.</div>` : ''}
  <div class="grid g3">${(cfg().freeMode || cfg().paymentsEnabled === false)
    ? `<div class="card"><div class="muted">Plan</div><div class="stat">Free</div><p class="muted">Payments paused — unlimited CVs</p></div><div class="card"><div class="muted">Downloads</div><div class="stat">PDF + DOCX</div></div>`
    : `<div class="card"><div class="muted">Free CV</div><div class="stat">${d.freeAvailable ? 'Available' : 'Already Used'}</div></div><div class="card"><div class="muted">${d.lifetime ? 'Gold Lifetime' : 'Premium CV Credits'}</div><div class="stat">${d.lifetime ? 'Unlimited' : d.credits}</div></div>`}
  <div class="card"><a class="btn" href="#/create">+ New CV</a> <a class="btn gold" href="${(cfg().freeMode || cfg().paymentsEnabled === false) ? '#/create' : '#/pay'}">${(cfg().freeMode || cfg().paymentsEnabled === false) ? 'Create CV' : (d.lifetime ? 'Plans' : 'Get Premium')}</a></div></div>
  <h2 style="margin-top:28px">CV history</h2><div class="tw card"><table><thead><tr><th>CV</th><th>Region</th><th>Date</th><th>Type</th><th>Status</th><th>Download</th></tr></thead><tbody>${d.generations.map(g => `<tr>
    <td>${esc([g.p && g.p.firstName, g.p && g.p.lastName].filter(Boolean).join(' ') || 'CV')}</td>
    <td>${esc(cname(g.country))}</td><td>${fmt(g.created_at)}</td>
    <td><span class="badge ${g.generation_type === 'premium' ? 'warn' : ''}">${g.generation_type}</span></td>
    <td><span class="badge ok">Ready</span></td>
    <td style="white-space:nowrap">
      <a class="btn sm gold" href="/api/generations/${g.id}/download?format=pdf">Download PDF</a>
      ${g.generation_type === 'premium' || dx ? ` <a class="btn sm ghost" href="/api/generations/${g.id}/download?format=docx">DOCX</a>` : ''}
      <a class="btn sm ghost" href="/api/generations/${g.id}/view" target="_blank" rel="noopener">View</a>
      ${g.cv_profile_id ? `<a class="btn sm ghost" href="#/create?id=${g.cv_profile_id}">Edit</a>` : ''}
      <button type="button" class="btn sm ghost" data-act="delgen" data-id="${g.id}">Delete</button>
    </td></tr>`).join('') || '<tr><td colspan="6" class="muted">No CVs generated yet.</td></tr>'}</tbody></table></div>
  <h2 style="margin-top:28px">My drafts</h2><div class="tw card"><table><thead><tr><th>Draft</th><th>Region</th><th>Updated</th><th>Actions</th></tr></thead><tbody>${d.cvs.map(c => `<tr>
    <td>${esc(c.title)}</td><td>${esc(cname(c.target_country))}</td><td>${fmt(c.updated_at)}</td>
    <td style="white-space:nowrap">
      <a class="btn sm" href="#/create?id=${c.id}">Edit CV</a>
      <a class="btn sm ghost" href="#/create?id=${c.id}&step=template">Edit template</a>
      <a class="btn sm gold" href="#/create?id=${c.id}&step=download">Download</a>
      <button type="button" class="btn sm ghost" data-act="dup" data-id="${c.id}">Duplicate</button>
      <button type="button" class="btn sm ghost" data-act="delcv" data-id="${c.id}">Delete</button>
    </td></tr>`).join('') || '<tr><td colspan="4" class="muted">No drafts.</td></tr>'}</tbody></table></div>
  <h2 style="margin-top:28px">Jobs for you</h2>
  <p class="muted">Matched to your latest saved CV. Add a target role and skills for better matches.</p>
  <div id="jobrec" class="card"><p class="muted">Loading recommendations…</p></div>
  <h2 style="margin-top:28px">Payments</h2><div class="tw card"><table><thead><tr><th>Code</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead><tbody>${d.payments.map(p => `<tr><td>${esc(p.transaction_code)}</td><td>${esc(p.currency)} ${p.amount}</td><td>${fmt(p.created_at)}</td><td><span class="badge ${p.status === 'PAID' ? 'ok' : p.status === 'PENDING' ? 'warn' : 'bad'}">${p.status}</span></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No payments.</td></tr>'}</tbody></table></div>
  <h2 style="margin-top:28px">Privacy</h2><p><a class="btn ghost sm" href="/api/me/export">Export my data</a> <button class="btn ghost sm" data-act="delmycvs">Delete my CV data</button> <button class="btn bad sm" data-act="delacct">Delete my account</button></p></section>`;
  loadJobRec();
};
async function loadJobRec() {
  const el = document.getElementById('jobrec'); if (!el) return;
  try {
    const r = await api('/jobs/recommended');
    if (!r.jobs || !r.jobs.length) {
      el.innerHTML = `<p class="muted">${esc(r.note || 'No matches yet.')}</p><p><a class="btn sm" href="#/create">Update my CV</a></p>`;
      return;
    }
    const insightMap = Object.fromEntries((r.insights || []).map(i => [i.key, i]));
    el.innerHTML = `<p class="muted" style="margin-bottom:10px">${esc(r.note || '')} Using CV: <b>${esc(r.cvTitle || '')}</b>${r.targetJob ? ' · Target: ' + esc(r.targetJob) : ''}
      ${r.onlineCount ? ` · <b>${r.onlineCount}</b> live online listings` : ''}
      ${r.aiAssisted ? ' · AI themes active' : ''}</p>
      ${r.themes && r.themes.length ? `<p class="chips">${r.themes.slice(0, 8).map(t => `<span class="chip dark">${esc(t)}</span>`).join('')}</p>` : ''}
      <div class="alert info" style="margin:10px 0">Apply opens the <b>official</b> application page. CV TOSHA does not log into employer sites or submit forms for you — you complete the application.</div>
      <div class="tw"><table><thead><tr><th>Role</th><th>Org</th><th>Location</th><th>Match</th><th>Actions</th></tr></thead><tbody>
      ${r.jobs.map(j => {
        const key = j.externalId || j.id || j.title;
        const ins = insightMap[key];
        const apply = j.applyUrl || j.url || '';
        return `<tr>
        <td><b>${esc(j.title)}</b>
          <div class="muted" style="font-size:.82rem">${esc(j.level || '')}${j.sector ? ' · ' + esc(j.sector) : ''}${j.source ? ' · ' + esc(j.source) : ''}</div>
          ${j.matchedKeywords && j.matchedKeywords.length ? `<div class="muted" style="font-size:.78rem">Keywords: ${j.matchedKeywords.slice(0, 6).map(esc).join(', ')}</div>` : ''}
          ${ins ? `<div class="muted" style="font-size:.78rem;margin-top:4px">${esc(ins.fit || '')}: ${esc(ins.reason || '')}</div>` : ''}
        </td>
        <td>${esc(j.organization || '—')}</td>
        <td>${esc(j.location || j.country || '—')}</td>
        <td><span class="badge ok" title="Match score">${Math.round(j.matchScore)}</span>${j.skillHits ? ` <span class="muted" style="font-size:.75rem">${j.skillHits} skills</span>` : ''}</td>
        <td style="white-space:nowrap">
          ${apply ? `<button type="button" class="btn sm gold" data-act="jobapply" data-url="${esc(apply)}" data-title="${esc(j.title)}" data-org="${esc(j.organization || '')}" data-ext="${esc(j.externalId || '')}" data-id="${j.id || ''}">Apply</button> ` : ''}
          <button type="button" class="btn sm ghost" data-act="jobprep" data-title="${esc(j.title)}" data-org="${esc(j.organization || '')}" data-desc="${esc((j.description || '').slice(0, 500))}" data-loc="${esc(j.location || '')}" data-cvid="${r.cvId || ''}">Prepare</button>
          ${j.id ? `<button type="button" class="btn sm ghost" data-act="jobsave" data-id="${j.id}" data-st="saved">Save</button>` : ''}
        </td>
      </tr>`;
      }).join('')}
      </tbody></table></div>
      <div id="jobprepout" style="margin-top:14px"></div>`;
  } catch (e) {
    el.innerHTML = `<p class="muted">Could not load job matches. ${esc(e.message || '')}</p>`;
  }
}
CVT.actions.jobapply = async a => {
  const url = a.dataset.url || '';
  try {
    const r = await api('/jobs/apply', { method: 'POST', body: {
      applyUrl: url, title: a.dataset.title, organization: a.dataset.org,
      externalId: a.dataset.ext, jobId: a.dataset.id ? +a.dataset.id : null
    }});
    toast(r.message || 'Application opened.');
    if (r.applyUrl) window.open(r.applyUrl, '_blank', 'noopener');
  } catch (e) { toast(e.message, true); }
};
CVT.actions.jobprep = async a => {
  const box = document.getElementById('jobprepout');
  if (box) box.innerHTML = '<p class="muted">Preparing match tips and cover draft…</p>';
  try {
    const r = await api('/jobs/prepare', { method: 'POST', body: {
      title: a.dataset.title, organization: a.dataset.org, description: a.dataset.desc,
      location: a.dataset.loc, cvId: a.dataset.cvid ? +a.dataset.cvid : null
    }});
    if (box) box.innerHTML = `<div class="card">
      <h3>Application prep — ${esc(a.dataset.title || '')}</h3>
      <p>Match score: <b>${Math.round(r.matchScore)}</b>${r.matchedKeywords && r.matchedKeywords.length ? ' · ' + r.matchedKeywords.map(esc).join(', ') : ''}</p>
      <ul class="tick">${(r.tips || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <p class="muted"><b>Checklist</b></p>
      <ul class="checks">${(r.checklist || []).map(c => `<li>○ ${esc(c)}</li>`).join('')}</ul>
      ${r.coverLetter ? `<p class="muted"><b>Cover letter draft</b> (edit before sending)</p><pre style="white-space:pre-wrap;font-size:.88rem;background:var(--bg);padding:12px;border-radius:8px;max-height:220px;overflow:auto">${esc(r.coverLetter)}</pre>` : '<p class="muted">Cover letter draft unavailable (AI optional).</p>'}
      <p class="muted">Submit only on the employer’s official page via <b>Apply</b>.</p>
    </div>`;
  } catch (e) { if (box) box.innerHTML = ''; toast(e.message, true); }
};
CVT.actions.jobsave = async a => {
  try {
    await api('/jobs/' + a.dataset.id + '/save', { method: 'POST', body: { status: a.dataset.st || 'saved' } });
    toast(a.dataset.st === 'applied' ? 'Marked as applied.' : 'Job saved.');
  } catch (e) { toast(e.message, true); }
};
CVT.actions.resend = async () => { const r = await api('/auth/resend', { method: 'POST' }); toast(r.already ? 'Your email is already verified.' : `Verification email sent to ${r.email}. Check your inbox and spam folder.`); };
  loadJobRec();
CVT.actions.delgen = async a => { if (confirm('Delete this generated CV? A used free CV is not restored.')) { await api('/generations/' + a.dataset.id, { method: 'DELETE' }); P.dashboard(); } };
CVT.actions.delcv = async a => { if (confirm('Delete this draft?')) { await api('/cvs/' + a.dataset.id, { method: 'DELETE' }); P.dashboard(); } };
CVT.actions.dup = async a => { await api('/cvs/' + a.dataset.id + '/duplicate', { method: 'POST' }); toast('Draft duplicated.'); P.dashboard(); };
CVT.actions.delmycvs = async () => { if (confirm('Permanently delete all your CV drafts and generated CVs?')) { await api('/me/cvs', { method: 'DELETE' }); toast('CV data deleted.'); P.dashboard(); } };
CVT.actions.delacct = async () => { const pw = prompt('Enter your password to permanently delete your account and data:'); if (!pw) return; await api('/me', { method: 'DELETE', body: { password: pw } }); CVT.state.me = null; stopLive(); toast('Account deleted.'); chrome(); CVT.go('#/'); };

// payment
P.pay = async q => {
  if (cfg().freeMode || cfg().paymentsEnabled === false) {
    app().innerHTML = `<section class="wrap"><h1>Pricing</h1>
      <div class="alert ok"><b>Everything is free for now.</b> Payments are paused while we grow. Create unlimited CVs, use all templates, and download PDF and DOCX at no cost. We will announce when paid plans return.</div>
      <p><a class="btn gold" href="#/create">Start my CV</a> <a class="btn ghost" href="#/">Home</a></p></section>`;
    return;
  }
  if (CVT.needAuth()) return;
  const c = cfg(), pays = await api('/payments'), pl = await api('/plans');
  if (q.paystack === 'success') toast('Payment confirmed! Your plan is active.');
  if (q.paystack === 'failed') toast(q.msg || 'Payment was not completed.', true);
  const sel = window.__plan = (pl.offers.find(o => o.id === (q.plan || window.__plan)) || pl.offers[0] || {}).id;
  const desc = o => o.description || (o.days ? `Unlimited for ${o.days} days` : `${o.credits} Premium CV credit(s)`);
  app().innerHTML = `<section class="wrap" style="max-width:760px"><h1>GET PREMIUM</h1>
  ${pl.lifetime ? '<div class="alert ok">You have Gold Lifetime. You can create unlimited Premium CVs.</div>' : `<p class="muted">Your Premium credits: <b>${pl.credits}</b></p>
  <div class="grid ${pl.offers.length > 1 ? 'g2' : ''}" role="radiogroup" aria-label="Choose a plan">${pl.offers.map(o => `<label class="card pro" style="cursor:pointer"><input type="radio" name="plan" value="${o.id}" data-act="plansel" ${o.id === sel ? 'checked' : ''} style="width:20px;height:20px;min-height:0"> <b>${esc(o.label)}</b><div class="price">${esc(pl.currency)} ${o.price}</div><div class="muted">${esc(desc(o))}</div></label>`).join('')}</div>
  ${pl.paystack ? `<div class="card" style="border:2px solid var(--accent);margin-top:16px"><h3>Pay with card / mobile money <span class="badge ok">Paystack</span></h3><p class="muted">Secure checkout powered by Paystack. Supports cards, M-PESA, and other mobile money where available. Your plan activates automatically after payment.</p><p>Amount: <b id="amt2">${esc(pl.currency)} ${(pl.offers.find(o=>o.id===sel)||{}).price || ''}</b></p><button type="button" class="btn gold" data-act="paystack">PAY WITH PAYSTACK</button></div>` : ''}
  ${c.mpesa && c.mpesa.stk ? `<form class="card" data-form="stk" style="border:2px solid var(--accent);margin-top:16px"><h3>Pay with an M-PESA prompt <span class="badge ok">Instant</span></h3><p class="muted">We send a payment request to your phone. Enter your PIN and your plan activates automatically within seconds. No transaction code needed.</p><label class="fld"><span>Safaricom number</span><input name="phone" type="tel" required inputmode="tel" value="${esc((me() && me().phone) || '')}" placeholder="0712345678"></label><button class="btn gold">SEND M-PESA PROMPT</button> <button type="button" class="btn ghost" data-act="stkcheck">I have paid, check now</button></form><h3 style="margin-top:18px">Or pay manually to our Till Number</h3>` : ''}
  ${c.till ? `<div class="card" style="border:2px solid var(--brand);margin-top:16px"><div class="muted">BUY GOODS / TILL NUMBER</div><div class="stat">${esc(c.till)}</div><div>${esc(c.business)}</div><p>Amount to pay: <b id="amt"></b></p></div>` : '<div class="alert warn">Payments are not yet configured. Please contact support.</div>'}
  <ol>${c.instructions.split('\n').map(l => `<li>${esc(l.replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol>
  ${(c.otherMethods || []).length ? `<div class="card" style="margin-top:16px"><h3>Other payment methods</h3>${c.otherMethods.map(m => `<p><b>${esc(m.name)}</b><br>${esc(m.instructions)}</p>`).join('')}<p class="muted">After paying, choose the method below and enter your payment reference. An admin verifies it.</p></div>` : ''}
  <form class="card" data-form="pay">${(c.otherMethods || []).length ? `<label class="fld"><span>Payment method</span><select name="method"><option value="MPESA_TILL">M-PESA Till</option>${c.otherMethods.map(m => `<option>${esc(m.name)}</option>`).join('')}</select></label>` : ''}<label class="fld"><span>Payment Reference / M-PESA Transaction Code</span><input name="code" required maxlength="12" placeholder="e.g. QGH7XXXXXX" style="text-transform:uppercase"></label><label class="fld"><span>M-PESA phone number used (optional)</span><input name="phone" type="tel"></label><button class="btn gold">SUBMIT PAYMENT</button><p class="muted">Pay the exact amount shown. Each transaction code can be used once. Your plan is activated only after we verify the payment.</p></form>`}
  <h2>Your payments</h2><div class="tw card"><table><tbody>${pays.map(p => `<tr><td>${esc(p.transaction_code)}</td><td>${esc(p.currency)} ${p.amount}</td><td>${fmt(p.created_at)}</td><td><span class="badge ${p.status === 'PAID' ? 'ok' : p.status === 'PENDING' ? 'warn' : 'bad'}">${p.status}</span></td></tr>`).join('') || '<tr><td class="muted">None yet.</td></tr>'}</tbody></table></div><p><a href="#/dashboard">Back to dashboard</a></p></section>`;
  window.__offers = pl.offers; CVT.actions.plansel();
};
CVT.actions.plansel = () => { const r = document.querySelector('input[name=plan]:checked'); if (!r) return; window.__plan = r.value; const o = (window.__offers || []).find(x => x.id === r.value); ['amt','amt2'].forEach(id => { const e = document.getElementById(id); if (e && o) e.textContent = `${cfg().currency} ${o.price}`; }); };
CVT.forms.pay = async f => { const r = await api('/payments', { method: 'POST', body: { transactionCode: fv(f, 'code'), phone: fv(f, 'phone'), plan: window.__plan, method: fv(f, 'method') || 'MPESA_TILL' } }); toast(r.message); P.pay({}); };
CVT.forms.stk = async f => { const r = await api('/payments/stk', { method: 'POST', body: { phone: fv(f, 'phone'), plan: window.__plan } }); toast(r.message); P.pay({}); };
CVT.actions.stkcheck = async () => { const r = await api('/payments/stk/check', { method: 'POST' }); toast(r.checked ? 'Checked with Safaricom. Your plan updates here automatically when payment is confirmed.' : 'No pending M-PESA prompts to check.'); };
CVT.actions.paystack = async () => {
  if (!window.__plan) { toast('Choose a plan first', true); return; }
  const r = await api('/payments/paystack/init', { method: 'POST', body: { plan: window.__plan } });
  if (r.authorization_url) { window.location.href = r.authorization_url; return; }
  toast(r.message || 'Could not start Paystack', true);
};

// support & legal
P.support = () => {
  const s = cfg().support;
  app().innerHTML = `<section class="wrap" style="max-width:720px"><h1>Support</h1><div class="grid g2">${s.whatsapp ? `<a class="card" href="https://wa.me/${esc(s.whatsapp.replace(/\D/g, ''))}" rel="noopener">WhatsApp: ${esc(s.whatsapp)}</a>` : ''}${s.email ? `<a class="card" href="mailto:${esc(s.email)}">Email: ${esc(s.email)}</a>` : ''}</div>
  <form class="card" data-form="support" style="margin-top:16px"><h2>Contact form</h2>${F('Name', 'name')}${F('Email', 'email', 'email')}<label class="fld"><span>Message</span><textarea name="message" required></textarea></label><button class="btn">SEND</button></form><p><a href="#/how">FAQ</a></p></section>`;
};
CVT.forms.support = async f => { await api('/support', { method: 'POST', body: { name: fv(f, 'name'), email: fv(f, 'email'), message: fv(f, 'message') } }); toast('Message sent. We will reply by email.'); f.reset(); };
const legal = (title, custom, body) => { app().innerHTML = `<section class="wrap" style="max-width:780px"><h1>${title}</h1>${custom ? `<div style="white-space:pre-wrap">${esc(custom)}</div>` : body}<p class="muted">Last updated by the site administrator. Admins can replace this text under Admin > Settings.</p></section>`; };
P.privacy = () => legal('Privacy Policy', cfg().privacy, `<p>CV TOSHA collects the information you enter (account details and CV content) only to create and store your CVs. We do not sell your CV data and we do not use it to train AI models unless you explicitly consent.</p><p>When you use AI features, the relevant CV text is sent to our AI provider to produce the result. Passwords are stored hashed. For abuse prevention of the free CV we store hashed IP and device identifiers.</p><p>You can export your data, delete your CV data or delete your account at any time from My CV TOSHA, or contact support. Payment records and hashed abuse-prevention records may be retained as required for accounting and fraud prevention. For EU/UK users we process data on the basis of contract and consent and support access, correction, export and deletion requests.</p><p><b>Draft policy. Have it reviewed by a qualified lawyer before launch.</b></p>`);
P.terms = () => legal('Terms &amp; Conditions', cfg().terms, `<p>CV TOSHA helps you create a professionally structured CV tailored to your selected market. It does not guarantee interviews or employment.</p><p>You are responsible for the accuracy of the information you provide and must not claim qualifications, skills or experience you do not have. Skill suggestions and AI rewrites are drafts that you must review.</p><p>One free CV is available per person for life. Pricing: Bronze is ${money(cfg().pricing.starterPrice)} for ${cfg().pricing.starterCredits} Premium CVs, each extra Premium CV is ${money(cfg().pricing.extraPrice)}, and Gold Lifetime is ${money(cfg().pricing.lifetimePrice)} (unlimited CVs, fair use of ${cfg().pricing.lifetimeCap} per day). Payment is by M-PESA Till Number and plans are activated after verification. Payments are non-refundable once a Premium CV has been generated, except where required by law.</p><p>We may suspend accounts that abuse the free CV allowance or the service.</p><p><b>Draft terms. Have them reviewed by a qualified lawyer before launch.</b></p>`);
P.cookies = () => legal('Cookie Policy', '', `<p>We use only essential cookies: a sign-in cookie, a device cookie used to prevent repeated claims of the free CV, and a local preference remembering this notice. We do not use advertising cookies. Basic anonymous usage events (such as page visits and downloads) are recorded without personal information.</p>`);

// ---------- template sample viewer ----------
CVT.fit = () => {
  const one = el => {
    if (el.classList.contains('big')) {
      el.style.removeProperty('--s');
      el.style.height = '';
      return;
    }
    let w = el.clientWidth;
    if (!w && el.parentElement) w = el.parentElement.clientWidth;
    if (!w) w = el.getBoundingClientRect().width;
    if (!w || w < 40) return;
    const k = w / 794;
    el.style.setProperty('--s', String(k));
    el.style.height = Math.round(1123 * k) + 'px';
  };
  document.querySelectorAll('.tfit').forEach(el => {
    one(el);
    el.querySelectorAll('iframe').forEach(ifr => {
      if (ifr.__fitBound) return;
      ifr.__fitBound = 1;
      const mark = () => { ifr.classList.add('ld'); one(el); };
      ifr.addEventListener('load', mark);
      if (ifr.contentDocument && ifr.contentDocument.readyState === 'complete') mark();
    });
    if (window.ResizeObserver && !el.__ro) {
      el.__ro = new ResizeObserver(() => one(el));
      el.__ro.observe(el);
    }
  });
};
let tIdx = 0, tCountry = 'canada', tFocus = null;
const SAMPLE_COUNTRIES = ['canada', 'usa', 'uk', 'kenya', 'germany', 'poland', 'australia', 'international'];
function tplModal() {
  const list = cfg().templates, t = list[tIdx], cs = cfg().countries.filter(c => SAMPLE_COUNTRIES.includes(c.slug));
  let m = document.getElementById('tplm');
  if (!m) { m = document.createElement('div'); m.id = 'tplm'; m.className = 'modal'; document.body.appendChild(m); document.body.style.overflow = 'hidden'; }
  m.innerHTML = `<div class="mback" data-act="tplclose"></div><div class="mpanel" role="dialog" aria-modal="true" aria-label="${esc(t.name)} sample CV">
    <div class="mhead"><div><b>${esc(t.name)}</b> <span class="badge ${t.premium_only ? 'warn' : 'ok'}">${t.premium_only ? 'Bronze / Gold' : 'Free'}</span> ${t.ats_compatible ? '<span class="badge ok">ATS</span>' : ''}<div class="muted">${esc(t.category)} &middot; ${tIdx + 1} of ${list.length}</div></div><button class="btn ghost sm" data-act="tplclose" id="tplx">Close</button></div>
    <div class="mbody"><div class="tfit big"><span class="skel"></span><iframe sandbox title="${esc(t.name)} sample CV" src="/api/sample?tpl=${t.id}&country=${tCountry}"></iframe></div></div>
    <div class="mfoot"><label>Sample for <select id="tplc">${cs.map(c => `<option value="${c.slug}" ${c.slug === tCountry ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><span class="macts"><button type="button" class="btn ghost sm" data-act="tplprev" aria-label="Previous template">&larr; Prev</button><button type="button" class="btn ghost sm" data-act="tplnext" aria-label="Next template">Next &rarr;</button><button type="button" class="btn ghost sm" data-act="tplgo" data-id="${t.id}">Edit with template</button><button type="button" class="btn gold" data-act="tplgo" data-id="${t.id}">Use &amp; create CV</button></span></div></div>`;
  CVT.fit(); const x = document.getElementById('tplx'); if (x) x.focus({ preventScroll: true });
}
const tplClose = () => { const m = document.getElementById('tplm'); if (m) { m.remove(); document.body.style.overflow = ''; if (tFocus && tFocus.focus) tFocus.focus({ preventScroll: true }); } };
CVT.actions.tplview = a => { tFocus = a; tIdx = Math.max(0, cfg().templates.findIndex(t => t.id === a.dataset.id)); tplModal(); CVT.track('template_select', a.dataset.id); };
CVT.actions.tplclose = tplClose;
CVT.actions.tplnext = () => { tIdx = (tIdx + 1) % cfg().templates.length; tplModal(); };
CVT.actions.tplprev = () => { tIdx = (tIdx - 1 + cfg().templates.length) % cfg().templates.length; tplModal(); };
CVT.actions.tplgo = a => { const id = a.dataset.id; tplClose(); if (CVT.onTplPick && CVT.cur && CVT.cur.name === 'create') CVT.onTplPick(id); else CVT.go('#/create?template=' + id); };
document.addEventListener('change', e => { if (e.target.id === 'tplc') { tCountry = e.target.value; tplModal(); } });
document.addEventListener('keydown', e => { if (!document.getElementById('tplm')) return; if (e.key === 'Escape') tplClose(); if (e.key === 'ArrowRight') CVT.actions.tplnext(); if (e.key === 'ArrowLeft') CVT.actions.tplprev(); });
window.addEventListener('resize', () => CVT.fit());

// ---------- boot ----------
(async () => {
  try {
    CVT.state.cfg = await api('/config');
    CVT.state.me = (await api('/auth/me')).user;
  } catch (e) { app().innerHTML = '<section class="wrap"><div class="alert bad">The CV TOSHA server is not running. Start it with: npm run dev, then open http://localhost:3000 (do not open index.html directly or with Live Server).</div></section>'; return; }
  document.dispatchEvent(new Event('cvt-ready'));
  CVT.startLive(); loadClarity();
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();

// ---- Self-help chatbot (FAQ + guided answers) ----
const BOT_QA = [
  { q: ['free', 'really free', 'cost nothing'], a: 'Yes. Every account gets one free CV for life. It includes a small "Created with CV TOSHA" footer. Premium removes the footer and unlocks more templates, AI tools and cover letters.' },
  { q: ['price', 'pricing', 'bronze', 'gold', 'cost', 'how much'], a: 'Basic = 1 free CV for life. Bronze buys a pack of Premium CVs. Gold is a one-time lifetime plan with unlimited Premium CVs (fair daily use). Pay via M-PESA Till and submit your transaction code; we activate after verification. See Pricing for current amounts.' },
  { q: ['verify', 'email', 'verification', 'confirm email', 'no email'], a: 'Email verification is optional for downloading your CV unless the site admin turns it on. If you never receive the verification or password-reset email, contact support or ask an admin — they can retrieve a 24-hour code for you from the Admin dashboard or mark you verified / set a temporary password.' },
  { q: ['password', 'reset', 'forgot', 'login'], a: 'Use Forgot password on the login page. If the reset email does not arrive, contact support. An admin can issue a 24-hour reset code or set a temporary password for you.' },
  { q: ['download', 'pdf', 'docx'], a: 'After you complete the wizard, generate your CV on the Download step. PDF is always available. DOCX is free or Premium depending on site settings. You do not need a verified email to download unless the admin requires it.' },
  { q: ['skill', 'suggest', 'ai', 'tailor', 'job'], a: 'We suggest skills from your education and past jobs — you only tick what you really have. Paste a job advert (or its link) to see matching and missing keywords. Bronze/Gold add AI rewriting, AI CV Coach, tailoring and cover letter generation. AI never invents experience.' },
  { q: ['job guarantee', 'guarantee', 'interview'], a: 'No. CV TOSHA helps you create a professionally structured CV for your target market. It does not guarantee interviews or employment.' },
  { q: ['make up', 'invent', 'fake', 'lie'], a: 'Never. The AI only rewrites what you provide. It will not invent employers, qualifications, achievements or numbers.' },
  { q: ['delete', 'data', 'privacy', 'gdpr'], a: 'Yes. From My CV TOSHA you can export or delete your CV data and delete your account. See the Privacy Policy for details.' },
  { q: ['template', 'ats', 'sample'], a: 'Browse Templates to preview samples filled with realistic demo data for each design. Free templates are ATS-friendly; some premium designs are more visual. Choose the one that fits your industry and country.' },
  { q: ['country', 'kenya', 'canada', 'usa', 'market'], a: 'Pick the country or market you are applying to. CV TOSHA adjusts terminology, length, photo rules, date format and section order for that market.' },
  { q: ['support', 'help', 'contact', 'whatsapp'], a: 'Use the Support form on the site, email info@cv-tosha.com, or ask here. For payment or account issues, include your registered email so support can help faster.' },
  { q: ['mpesa', 'payment', 'till', 'transaction'], a: 'Pay via Lipa na M-PESA > Buy Goods using the Till Number shown on the pricing page, or STK Push if available. Enter the transaction code if asked. Pending payments show on your dashboard until verified. Ask “payment status” while logged in for a live check.' },
  { q: ['agent', 'cv agent', 'coach', 'improve'], a: 'The CV Agent runs on the Preview step: completeness, ATS checklist, proofreading, job-keyword match and a summary suggestion. You review and apply changes — it never invents experience.' },
  { q: ['pending', 'payment status', 'my payment'], a: 'Log in and ask “payment status” here, or open My CV TOSHA. Pending M-PESA payments are verified automatically (STK) or by admin (Till code).' },
];
function botAnswer(text) {
  const t = String(text || '').toLowerCase();
  for (const row of BOT_QA) if (row.q.some(k => t.includes(k))) return row.a;
  return 'I can help with free vs Premium, pricing, the CV Agent, email verification, password reset, downloads, skills/AI, templates, countries, M-PESA payments, privacy and support. Try a suggested question, or open Support / FAQ.';
}
async function botAnswerAsync(text) {
  const t = String(text || '').toLowerCase();
  if ((t.includes('payment') || t.includes('pending') || t.includes('credit') || t.includes('paid') || t.includes('mpesa status')) && CVT.state.me) {
    try {
      const s = await api('/payments/status');
      return s.message + (s.recent && s.recent[0] ? ` Latest: ${s.recent[0].status} (${s.recent[0].transaction_code || 'STK'}).` : '');
    } catch { return botAnswer(text); }
  }
  if (t.includes('agent') || t.includes('coach') || t.includes('improve my cv')) {
    return 'Open Create CV and go to the Preview step. Click “Run CV Agent”. It checks completeness, ATS, proofreading, job-match keywords and suggests a summary. Nothing is applied until you accept.';
  }
  return botAnswer(text);
}
function ensureChatbot() {
  if (document.getElementById('chatbot')) return;
  const el = document.createElement('div');
  el.id = 'chatbot';
  el.innerHTML = `<button class="cbtn" type="button" aria-label="Open help chat" data-act="chattoggle">💬</button>
    <div class="cpanel" role="dialog" aria-label="CV TOSHA help">
      <div class="chead"><span>CV TOSHA Help</span><button type="button" class="btn ghost sm" style="color:#fff;border-color:rgba(255,255,255,.4)" data-act="chattoggle">✕</button></div>
      <div class="cmsgs" id="cmsgs"><div class="cmsg bot">Hi! Ask about free CVs, pricing, email verification, password reset, downloads, skills or payments. Codes from admin expire after 24 hours if email fails.</div></div>
      <div class="cqs">
        <button type="button" data-act="chatq" data-q="Is the free CV really free?">Free CV?</button>
        <button type="button" data-act="chatq" data-q="How does pricing work?">Pricing</button>
        <button type="button" data-act="chatq" data-q="No verification email arrived">No email</button>
        <button type="button" data-act="chatq" data-q="Forgot password">Password</button>
        <button type="button" data-act="chatq" data-q="How do I download my CV?">Download</button>
        <button type="button" data-act="chatq" data-q="What is the CV Agent?">CV Agent</button>
        <button type="button" data-act="chatq" data-q="Is my payment pending?">Payment status</button>
        <button type="button" data-act="chatq" data-q="How does M-PESA payment work?">M-PESA</button>
      </div>
      <form class="cinput" data-form="chat"><input name="q" placeholder="Type a question…" autocomplete="off"><button type="submit">Ask</button></form>
    </div>`;
  document.body.appendChild(el);
}
function botPush(role, text) {
  const box = document.getElementById('cmsgs'); if (!box) return;
  const d = document.createElement('div'); d.className = 'cmsg ' + role; d.textContent = text; box.appendChild(d); box.scrollTop = box.scrollHeight;
}
C.actions.chattoggle = () => { ensureChatbot(); document.getElementById('chatbot').classList.toggle('open'); };
C.actions.chatq = async a => { ensureChatbot(); document.getElementById('chatbot').classList.add('open'); botPush('user', a.dataset.q); botPush('bot', await botAnswerAsync(a.dataset.q)); };
C.forms.chat = async f => { const q = C.fv(f, 'q'); if (!q.trim()) return; botPush('user', q); botPush('bot', await botAnswerAsync(q)); f.reset(); };
const _boot = C.boot || (()=>{});
C.boot = async (...args) => { await _boot(...args); ensureChatbot(); };

})();