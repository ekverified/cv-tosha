'use strict';
(() => {
const C = window.CVT, { $, esc, api, toast } = C, P = C.pages;
const STEPS = ['Personal', 'Target Job', 'Experience', 'Education', 'Skills', 'Certifications', 'Additional', 'Template', 'Preview', 'Download'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'], LANGLV = ['Native', 'Fluent', 'Advanced', 'Intermediate', 'Basic'];
const CATS = ['Technical Skills', 'Soft Skills', 'Industry Skills', 'Tools & Software', 'Programming Languages'];
const NEW = {
  experience: () => ({ title: '', company: '', location: '', start: '', end: '', current: false, responsibilities: '', achievements: '' }),
  education: () => ({ institution: '', qualification: '', field: '', location: '', start: '', end: '', grade: '', coursework: '', achievements: '' }),
  skills: () => ({ name: '', category: 'Technical Skills', level: 'Intermediate' }),
  languages: () => ({ name: '', level: 'Fluent' }),
  certifications: () => ({ name: '', issuer: '', date: '', credentialId: '', url: '' }),
  achievements: () => ({ type: 'Award', text: '' }),
  references: () => ({ name: '', position: '', organization: '', phone: '', email: '', relationship: '' })
};
let W = null, timers = {};
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const set = (o, p, v) => { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { a = a[ks[i]]; if (a == null) return; } a[ks[ks.length - 1]] = v; };
const cfg = () => C.state.cfg;
const rules = () => (cfg().countries.find(c => c.slug === W.country) || { rules: {} }).rules;
const val = p => { const v = get(W.cv, p); return v == null ? '' : v; };
function inp(label, p, o = {}) {
  const id = 'f_' + p.replace(/\W/g, '_'), v = val(p), t = o.type || 'text', cls = o.full ? ' full' : '';
  if (t === 'textarea') return `<label class="fld${cls}"><span>${label}</span><textarea id="${id}" data-p="${p}" rows="${o.rows || 4}" placeholder="${esc(o.ph || '')}">${esc(v)}</textarea></label>`;
  if (t === 'select') return `<label class="fld${cls}"><span>${label}</span><select id="${id}" data-p="${p}">${o.opts.map(x => { const [ov, ol] = Array.isArray(x) ? x : [x, x || 'Select']; return `<option value="${esc(ov)}" ${ov === v ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select></label>`;
  if (t === 'checkbox') return `<label class="chk${cls}"><input type="checkbox" id="${id}" data-p="${p}" ${v ? 'checked' : ''}> <span>${label}</span></label>`;
  return `<label class="fld${cls}"><span>${label}</span><input id="${id}" type="${t}" data-p="${p}" value="${esc(v)}" placeholder="${esc(o.ph || '')}" autocomplete="${o.ac || 'off'}"></label>`;
}
function list(arr, title, fields, add, extra) {
  const items = W.cv[arr] || [];
  return `<div>${items.map((it, i) => `<div class="item"><div class="ih"><b>${title} ${i + 1}</b><button class="btn ghost sm" data-act="rm" data-arr="${arr}" data-i="${i}">Remove</button></div><div class="grid2">${fields(i)}</div>${extra ? extra(i) : ''}</div>`).join('')}<button class="btn ghost" data-act="add" data-arr="${arr}">+ ${add}</button></div>`;
}
// ---------- steps ----------
const S = [
  () => { const r = rules(), pe = r.personal || [];
    return `<h2>Personal information</h2><div class="alert info"><b>${esc(r.terminology || 'CV')}</b> for ${esc(C.cname(W.country))}: ${esc(r.length)}. ${(r.notes || []).map(esc).join(' ')}</div><div class="grid2">${inp('First name', 'personal.firstName', { ac: 'given-name' })}${inp('Middle name', 'personal.middleName')}${inp('Last name', 'personal.lastName', { ac: 'family-name' })}${inp('Professional name (optional)', 'personal.professionalName')}${inp('Email', 'personal.email', { type: 'email', ac: 'email' })}${inp('Phone', 'personal.phone', { type: 'tel', ac: 'tel' })}${inp('Country of residence', 'personal.country')}${inp('City', 'personal.city')}${inp('Address' + (r.showAddress ? '' : ' (not shown for this market)'), 'personal.address')}${inp('Professional title', 'personal.title', { ph: 'e.g. Network Engineer' })}${inp('LinkedIn', 'personal.linkedin')}${inp('Portfolio', 'personal.portfolio')}${inp('GitHub', 'personal.github')}${inp('Website', 'personal.website')}${pe.includes('dob') ? inp('Date of birth (optional)', 'personal.dob', { type: 'date' }) : ''}${pe.includes('nationality') ? inp('Nationality (optional)', 'personal.nationality') : ''}${pe.includes('gender') ? inp('Gender (optional)', 'personal.gender') : ''}${pe.includes('drivingLicence') ? inp('Driving licence (optional)', 'personal.drivingLicence', { ph: 'e.g. Class B' }) : ''}</div>${pe.length ? '<p class="muted">Optional fields shown are customary for this market. Only fill what you are comfortable sharing.</p>' : '<p class="muted">Date of birth, nationality, gender and marital status are intentionally not requested for this market.</p>'}`; },
  () => `<h2>What job are you applying for?</h2><div class="grid2">${inp('Target job title', 'target.job')}${inp('Industry', 'target.industry')}${inp('Target company (optional)', 'target.company')}${inp('Years of experience', 'target.years', { type: 'number' })}</div><div class="photoBox" style="margin-bottom:12px"><label class="fld" style="margin:0;flex:1;min-width:220px"><span>Job advert link (optional)</span><input id="jurl" type="url" placeholder="https://company.com/careers/job" inputmode="url"></label><button class="btn ghost" data-act="jobimport">Import from link</button></div><p id="jmsg" class="muted" role="alert"></p>${inp('Job description (paste the job advert)', 'target.jobDescription', { type: 'textarea', rows: 9, full: true })}<p><button class="btn ghost" data-act="analyze">Analyze job description</button> <button class="btn gold" data-act="tailor">Tailor my CV to this job</button></p><div id="kw">${W.tail ? tailHtml(W.tail) : ''}</div>`,
  () => `<h2>Work experience</h2>${list('experience', 'Position', i => `${inp('Job title', `experience.${i}.title`)}${inp('Company', `experience.${i}.company`)}${inp('Location', `experience.${i}.location`)}<div></div>${inp('Start (YYYY-MM)', `experience.${i}.start`, { type: 'month', ph: 'YYYY-MM' })}${inp('End (YYYY-MM)', `experience.${i}.end`, { type: 'month', ph: 'YYYY-MM' })}${inp('I currently work here', `experience.${i}.current`, { type: 'checkbox', full: true })}${inp('Responsibilities (one per line)', `experience.${i}.responsibilities`, { type: 'textarea', full: true })}${inp('Achievements (keep any numbers you have)', `experience.${i}.achievements`, { type: 'textarea', full: true, rows: 3 })}`, 'Add position', i => `<button class="btn gold sm" data-act="improve" data-i="${i}">IMPROVE THIS EXPERIENCE</button> <small class="muted">Rewrites your duties without inventing facts (Premium).</small>`)}`,
  () => `<h2>Education</h2>${list('education', 'Education', i => `${inp('Institution', `education.${i}.institution`)}${inp('Qualification', `education.${i}.qualification`, { ph: 'e.g. BSc' })}${inp('Field of study', `education.${i}.field`)}${inp('Location', `education.${i}.location`)}${inp('Start', `education.${i}.start`, { type: 'month', ph: 'YYYY-MM' })}${inp('End', `education.${i}.end`, { type: 'month', ph: 'YYYY-MM' })}${inp('Grade', `education.${i}.grade`)}${inp('Relevant coursework', `education.${i}.coursework`)}${inp('Academic achievements', `education.${i}.achievements`, { type: 'textarea', full: true, rows: 2 })}`, 'Add education')}`,
  () => `<h2>Skills</h2><p class="muted">Only list skills you genuinely have.</p><div class="card" style="margin-bottom:14px"><b>Not sure what to list?</b><p class="muted" style="margin:4px 0 10px">We can suggest skills based on your education, past jobs and target role. Tick only the ones you really have.</p><button class="btn gold sm" data-act="sugg">Suggest skills for me</button> <button class="btn ghost sm" data-act="sugg" data-ai="1">Add AI suggestions (Premium)</button><div id="sugg">${W.sugg ? suggHtml() : ''}</div></div>${list('skills', 'Skill', i => `${inp('Skill', `skills.${i}.name`)}${inp('Category', `skills.${i}.category`, { type: 'select', opts: CATS })}${inp('Proficiency', `skills.${i}.level`, { type: 'select', opts: LEVELS })}`, 'Add skill')}<h2 style="margin-top:20px">Languages</h2>${list('languages', 'Language', i => `${inp('Language', `languages.${i}.name`)}${inp('Level', `languages.${i}.level`, { type: 'select', opts: LANGLV })}`, 'Add language')}`,
  () => `<h2>Certifications</h2>${list('certifications', 'Certification', i => `${inp('Certification name', `certifications.${i}.name`)}${inp('Issuing organization', `certifications.${i}.issuer`)}${inp('Date', `certifications.${i}.date`, { type: 'month', ph: 'YYYY-MM' })}${inp('Credential ID', `certifications.${i}.credentialId`)}${inp('Credential URL', `certifications.${i}.url`, { full: true })}`, 'Add certification')}`,
  () => { const r = rules();
    return `<h2>Summary and additional sections</h2>${inp('Professional summary', 'summary', { type: 'textarea', rows: 5, full: true })}<p><button class="btn gold sm" data-act="gensum">Generate summary</button> <button class="btn ghost sm" data-act="polish">Fix grammar</button></p><p class="muted">Basic plans get a quick draft built from your details. Bronze and Gold write an AI summary tailored to your target job and job description.</p>${(r.sectionOrder || []).includes('objective') ? inp('Career objective (optional)', 'objective', { type: 'textarea', rows: 2, full: true }) : ''}
    <h2 style="margin-top:20px">Achievements, awards, memberships</h2>${list('achievements', 'Item', i => `${inp('Type', `achievements.${i}.type`, { type: 'select', opts: ['Award', 'Promotion', 'Project', 'Publication', 'Leadership', 'Volunteer', 'Membership', 'Other'] })}${inp('Details', `achievements.${i}.text`, { type: 'textarea', rows: 2 })}`, 'Add achievement')}
    <h2 style="margin-top:20px">References</h2>${inp('How should references appear?', 'options.referencesMode', { type: 'select', opts: [['', 'Use ' + C.cname(W.country) + ' default'], ['show', 'Show references'], ['request', 'References available upon request'], ['none', 'Leave out']] })}${list('references', 'Referee', i => `${inp('Name', `references.${i}.name`)}${inp('Position', `references.${i}.position`)}${inp('Organization', `references.${i}.organization`)}${inp('Phone', `references.${i}.phone`)}${inp('Email', `references.${i}.email`)}${inp('Relationship', `references.${i}.relationship`)}`, 'Add referee')}
    <h2 style="margin-top:20px">Photo</h2>${r.photo === 'no' ? '<div class="alert warn">A photo is not expected for this market. It is left off unless you tick the box below.</div>' : '<p class="muted">A photo is optional for this market. Use a clear, professional head-and-shoulders photo.</p>'}
    <div class="photoBox">${W.cv.photo ? `<img alt="Your photo" src="${W.cv.photo}"><div>${inp('Show photo on my CV', 'options.includePhoto', { type: 'checkbox' })}<button class="btn ghost sm" data-act="rmphoto">Remove photo</button></div>` : '<label class="fld" style="margin:0;flex:1"><span>Upload a photo (JPG, PNG or WebP)</span><input type="file" id="photo" accept="image/*"></label>'}</div><p id="pmsg" class="muted" role="alert"></p>
    ${r.consent ? `<h2 style="margin-top:20px">Data consent clause</h2>${inp('Include consent clause', 'options.consent', { type: 'checkbox' })}${inp('Consent text (edit or leave blank for default)', 'options.consentText', { type: 'textarea', rows: 3, full: true, ph: r.consent })}` : ''}`; },
  () => `<h2>Import (optional)</h2>
<div class="card"><p class="muted">Paste text from an old CV or LinkedIn. We only suggest fields — you confirm what is applied.</p>
<textarea id="imptext" rows="8" placeholder="Paste CV text here…"></textarea>
<button class="btn" data-act="importpaste" data-spin="1">Parse paste</button>
<div id="impout" style="margin-top:10px"></div></div>
<p class="muted">Or skip and fill the form manually.</p>
<h2>Choose a template</h2><div class="tpls">${(cfg().templates || []).slice().sort((a,b)=>{ const c=W.country||''; const ra=(a.countries||'').includes(c)?0:1; const rb=(b.countries||'').includes(c)?0:1; return ra-rb; }).map(t => `<div class="tplw"><button class="tpl ${W.cv.template === t.id ? 'on' : ''}" data-act="tpl" data-id="${t.id}"><i style="background:${esc(t.config.accent)}"></i><b>${esc(t.name)}</b><small>${esc(t.category)}</small><small>${t.premium_only ? 'Bronze / Gold' : 'Free'}${t.ats_compatible ? ' | ATS' : ''}${(t.countries||'').includes(W.country) ? ' · Recommended' : ''}</small></button><button class="btn ghost sm" data-act="tplview" data-id="${t.id}">View sample</button></div>`).join('')}</div><p class="muted">ATS templates are single-column with no tables or graphics. UN Junior / Medior / Senior use Inspira-style layout (LASTNAME first, references, duty stations). Bronze and Gold templates need a Premium credit to download.</p>`,
  () => '<h2>CV quality check</h2><div id="ats">Checking...</div>',
  () => '<h2>Generate and download</h2><div id="dl">Loading...</div>'
];
// ---------- core ----------
const setSaved = t => { const e = $('#saved'); if (e) e.textContent = t; };
async function save() {
  clearTimeout(timers.save);
  try { await api('/cvs/' + W.id, { method: 'PUT', body: { data: W.cv, country: W.country } }); setSaved('Saved'); backupLocal(); } catch (e) { setSaved('Not saved'); throw e; }
}
async function preview() {
  try { const r = await api('/preview', { method: 'POST', body: { cv: W.cv, country: W.country } }); const f = $('#pvf'); if (f) f.srcdoc = r.html; } catch {}
}
function localKey() { return 'cvt_draft_' + (W.id || 'new'); }
function backupLocal() {
  try { localStorage.setItem(localKey(), JSON.stringify({ cv: W.cv, country: W.country, at: Date.now() })); } catch (_) {}
}
function dirty() {
  setSaved('Saving…');
  backupLocal();
  clearTimeout(timers.save);
  timers.save = setTimeout(() => save().catch(() => {}), 1500);
  clearTimeout(timers.pv);
  timers.pv = setTimeout(preview, 700);
}
function tryRecover() {
  try {
    const raw = localStorage.getItem(localKey());
    if (!raw) return;
    const j = JSON.parse(raw);
    if (!j || !j.cv || !j.at) return;
    if (Date.now() - j.at > 7 * 864e5) { localStorage.removeItem(localKey()); return; }
    const bar = document.createElement('div');
    bar.className = 'alert warn';
    bar.id = 'recoverbar';
    bar.innerHTML = 'Unsaved work found from this browser. <button class="btn sm" type="button" data-act="recover">Restore it</button> <button class="btn ghost sm" type="button" data-act="recoverdismiss">Dismiss</button>';
    const main = document.querySelector('.wmain') || $('#wiz') || app();
    if (main && !document.getElementById('recoverbar')) main.prepend(bar);
    W._recover = j;
  } catch (_) {}
}
C.actions.recover = () => {
  if (!W._recover || !W._recover.cv) return;
  W.cv = W._recover.cv;
  if (W._recover.country) W.country = W._recover.country;
  const b = document.getElementById('recoverbar'); if (b) b.remove();
  paint(); preview(); dirty(); toast('Restored local draft. Review before downloading.');
};
C.actions.recoverdismiss = () => {
  try { localStorage.removeItem(localKey()); } catch (_) {}
  const b = document.getElementById('recoverbar'); if (b) b.remove();
};
function shell() {
  const names = cfg().countries.map(c => `<option value="${esc(c.name)}">`).join('');
  C.$('#app').innerHTML = `<section class="wrap"><div class="prog"><i id="prog"></i></div><div class="steps" id="steps"></div>
  <div class="wbar"><label class="fld"><span>Target country or region</span><input id="ctry" list="clist" value="${esc(C.cname(W.country))}" autocomplete="off"><datalist id="clist">${names}</datalist></label><span id="saved" class="muted">Saved</span><button class="btn ghost sm" data-act="saveexit">Save &amp; Continue Later</button></div>
  <div class="mtabs"><button class="btn ghost" data-act="tab" data-t="edit">EDIT</button><button class="btn ghost" data-act="tab" data-t="preview">PREVIEW</button></div>
  <div class="wgrid"><div id="form" class="pane on"></div><div id="pvp" class="pane pv"><iframe id="pvf" title="Live CV preview"></iframe></div></div>
  <div class="wnav"><button class="btn ghost" data-act="prev">Back</button><button class="btn" data-act="next" id="nextb">Continue</button></div></section>`;
}
function draw() {
  $('#steps').innerHTML = STEPS.map((s, i) => `<button class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}" data-act="step" data-i="${i}" ${i === W.step ? 'aria-current="step"' : ''}>${i + 1} ${s}</button>`).join('');
  $('#form').innerHTML = '<div id="hints"></div>' + S[W.step](); hints();
  $('#prog').style.width = ((W.step + 1) * 10) + '%';
  $('#nextb').style.display = W.step === 9 ? 'none' : '';
  if (W.step === 8) loadAts(); if (W.step === 9) loadDl();
}
const addBlankIfEmpty = () => { const m = { 2: 'experience', 3: 'education', 4: 'skills' }[W.step]; if (m && !(W.cv[m] || []).length) W.cv[m] = [NEW[m]()]; };
const go = i => { W.step = Math.max(0, Math.min(9, i)); addBlankIfEmpty(); draw(); window.scrollTo(0, 0); if (W.step < 8) { dirty(); } };

P.create = async q => {
  if (C.needAuth()) return;
  window.__pendingTpl = cfg().templates.some(t => t.id === q.template) ? q.template : '';
  if (!q.id && !q.country) {
    C.$('#app').innerHTML = `<section class="wrap" style="max-width:640px"><h1>WHERE DO YOU WANT TO WORK?</h1>${window.__pendingTpl ? `<div class="alert ok">Template selected: <b>${esc(cfg().templates.find(t => t.id === window.__pendingTpl).name)}</b></div>` : ''}<p class="muted">CV TOSHA applies the CV conventions of the country you choose.</p><label class="fld"><span>Search a country or region</span><input id="cpick" list="cl" placeholder="e.g. Canada" autocomplete="off"><datalist id="cl">${cfg().countries.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label><button class="btn" data-act="pick">CONTINUE</button> <a class="btn ghost" href="#/dashboard">Continue a saved draft</a><p class="muted">Free: 1 CV for life. Premium: ${C.money(cfg().price)} per CV.</p></section>`;
    return;
  }
  let r;
  if (q.id) { r = await api('/cvs/' + q.id); }
  else { r = await api('/cvs', { method: 'POST', body: { country: q.country || 'international' } }); if (q.template && cfg().templates.some(t => t.id === q.template)) r.data.template = q.template; history.replaceState(null, '', '#/create?id=' + r.id); C.track('start_create', r.target_country); }
  let startStep = 0;
  if (q.step === 'template') startStep = 7;
  else if (q.step === 'download') startStep = 9;
  else if (q.step === 'preview') startStep = 8;
  W = { id: r.id, cv: r.data, country: r.target_country, step: startStep };
  const cv = W.cv; cv.personal = cv.personal || {}; cv.target = cv.target || {}; cv.options = cv.options || {};
  ['experience', 'education', 'skills', 'certifications', 'achievements', 'languages', 'references'].forEach(k => { cv[k] = cv[k] || []; });
  cv.template = cv.template || 'ats-classic'; cv.photo = cv.photo || '';
  shell(); draw(); preview();
};
C.actions.pick = () => { const n = $('#cpick').value.trim().toLowerCase(), c = cfg().countries.find(x => x.name.toLowerCase() === n) || cfg().countries.find(x => x.name.toLowerCase().includes(n) && n.length > 2); if (!c) return toast('Please choose a country from the list.', true); C.track('country_select', c.slug); C.go('#/create?country=' + c.slug + (window.__pendingTpl ? '&template=' + window.__pendingTpl : '')); };
document.addEventListener('input', e => { const el = e.target.closest && e.target.closest('[data-p]'); if (!el || !W) return; set(W.cv, el.dataset.p, el.type === 'checkbox' ? el.checked : el.value); dirty(); });
document.addEventListener('change', e => {
  if (!W) return;
  if (e.target.id === 'ctry') { const c = cfg().countries.find(x => x.name === e.target.value); if (c) { W.country = c.slug; W.cv.targetCountry = c.slug; if (c.rules.photo === 'no') W.cv.options.includePhoto = false; C.track('country_select', c.slug); draw(); dirty(); } }
  if (e.target.dataset && e.target.dataset.ch && W.coachRes) { const d = e.target.dataset, c = W.coachRes; if (d.ch === 'sum') c.summary.on = e.target.checked; if (d.ch === 'exp') c.experience[+d.i].on = e.target.checked; if (d.ch === 'sk') c.skills[+d.i].on = e.target.checked; }
  if (e.target.dataset && e.target.dataset.sg !== undefined && W.sugg) W.sugg[+e.target.dataset.sg].on = e.target.checked;
  if (e.target.id === 'photo' && e.target.files[0]) loadPhoto(e.target.files[0]);
  if (e.target.closest && e.target.closest('#form')) hints();
});
function loadPhoto(f) {
  const msg = t => { const e = $('#pmsg'); if (e) { e.textContent = t; e.style.color = '#b42318'; } };
  if (!f.type.startsWith('image/')) return msg('That file is not an image. Please choose a JPG, PNG or WebP photo.');
  if (f.size > 25e6) return msg('That photo is larger than 25 MB. Please choose a smaller one.');
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => {
    const s = Math.min(img.width, img.height), cv = document.createElement('canvas'); cv.width = cv.height = 400;
    cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 400, 400);
    W.cv.photo = cv.toDataURL('image/jpeg', .85); W.cv.options.includePhoto = rules().photo !== 'no';
    URL.revokeObjectURL(url); draw(); dirty(); toast(rules().photo === 'no' ? 'Photo added. Tick "Show photo on my CV" to include it.' : 'Photo added to your CV.');
  };
  img.onerror = () => { URL.revokeObjectURL(url); msg('Your browser could not read this image (iPhone HEIC photos can fail). Save or export it as JPG or PNG and try again.'); };
  img.src = url;
}
function proofHtml(p) {
  if (!p) return '';
  const lv = { error: '&#10060;', warn: '&#9888;', info: '&#8505;' };
  return `<h3>Proofreading</h3>${p.fixed.length ? `<div class="alert ok"><b>Corrected automatically on your CV:</b><ul>${p.fixed.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${p.issues.length ? `<ul class="checks">${p.issues.map(i => `<li>${lv[i.level] || ''} <b>${esc(i.where)}:</b> ${esc(i.text)}</li>`).join('')}</ul>` : '<p>&#10003; No spelling, date or formatting problems found.</p>'}`;
}
const isPrem = () => !!((C.state.billing || {}).premium);
function coachShell() {
  return `<div class="card coach" style="margin-top:16px"><h3>AI CV Coach <span class="badge warn">Bronze / Gold</span></h3>${isPrem() ? '<p class="muted">The coach improves your summary and bullet points for the target job and suggests skills and tips. It never invents experience, and you choose what to apply.</p><button class="btn gold" data-act="coach">RUN AI CV COACH</button><div id="coachout">' + (W.coachRes ? coachHtml() : '') + '</div>' : '<p>Let AI write a sharper summary, rewrite your bullets for the job, and suggest more skills to strengthen your CV.</p><a class="btn gold" href="#/pay">GET BRONZE OR GOLD</a>'}</div>`;
}
function coachHtml() {
  const r = W.coachRes; if (!r) return '';
  return `<div class="alert info">${r.source === 'ai' ? 'AI suggestions ready.' : 'Basic suggestions (the AI service key is not configured on this server).'} Tick what you want to apply.</div>
  <label class="chk"><input type="checkbox" data-ch="sum" ${r.summary.on ? 'checked' : ''}> <span><b>Professional summary</b></span></label><p class="muted" style="margin:0">Now: ${esc(r.summary.before || '(empty)')}</p><p style="margin:4px 0 12px"><b>Suggested:</b> ${esc(r.summary.after)}</p>
  ${r.experience.map((e, i) => `<label class="chk"><input type="checkbox" data-ch="exp" data-i="${i}" ${e.on ? 'checked' : ''}> <span><b>${esc(W.cv.experience[e.index].title || 'Position ' + (e.index + 1))}: improved bullet points</b></span></label><ul>${e.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`).join('')}
  ${r.skills.length ? `<p><b>Skills to consider</b> <span class="muted">(tick only skills you genuinely have)</span></p>${r.skills.map((x, i) => `<label class="chk"><input type="checkbox" data-ch="sk" data-i="${i}" ${x.on ? 'checked' : ''}> <span>${esc(x.name)} <small class="muted">${esc(x.category)}</small></span></label>`).join('')}` : ''}
  ${r.tips.length ? `<p><b>Tips</b></p><ul>${r.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<button class="btn" data-act="coachapply">Apply selected changes</button>`;
}
const mdiff = (a, b) => a && b && a > b;
function hints() {
  const el = $('#hints'); if (!el) return; const cv = W.cv, p = cv.personal, h = [];
  if (W.step === 0) {
    if (!p.firstName || !p.lastName) h.push('Enter your first and last name.'); if (!p.email || !p.phone) h.push('Add your email and phone number so employers can reach you.');
    if (p.dob && (isNaN(new Date(p.dob)) || new Date(p.dob) > new Date(Date.now() - 15 * 31557600000))) h.push('Check your date of birth. It looks too recent.');
  }
  if (W.step === 1) { if (!cv.target.job) h.push('Enter the job title you are applying for.'); if (cv.target.jobDescription && cv.target.jobDescription.length < 60) h.push('Paste the full job advert for better keyword matching.'); }
  if (W.step === 2) cv.experience.forEach((e, i) => { const n = 'Position ' + (i + 1) + ': '; if ((e.title || e.company) && !e.start) h.push(n + 'add a start date.'); if (!e.current && mdiff(e.start, e.end)) h.push(n + 'the end date is before the start date.'); if ((e.title || e.company) && String(e.responsibilities || '').split(/\n/).filter(x => x.trim()).length < 2) h.push(n + 'write 2 to 5 lines about what you did, one per line.'); });
  if (W.step === 3) cv.education.forEach((e, i) => { if (!e.current && mdiff(e.start, e.end)) h.push('Education ' + (i + 1) + ': the end date is before the start date.'); });
  if (W.step === 4 && cv.skills.filter(s => s.name && s.name.trim().length > 1).length < 5) h.push('Add at least 5 skills you genuinely have (for example Excel, Customer Service, Python).');
  if (W.step === 6) { const n = (cv.summary || '').length; if (n && n < 40) h.push('Your summary is very short. Aim for 2 to 3 sentences.'); if (n > 700) h.push('Your summary is long. Aim for 3 to 4 lines.'); }
  el.innerHTML = h.map(x => `<div class="alert warn">${esc(x)}</div>`).join('');
}
const A = C.actions;
C.onTplPick = id => { W.cv.template = id; C.track('template_select', id); draw(); dirty(); toast('Template selected.'); };
A.coach = async a => {
  a.disabled = true; a.classList.add('is-loading'); const t = a.textContent; a.textContent = 'Coaching your CV...';
  try { await save().catch(() => {}); const r = await api('/coach', { method: 'POST', body: { cv: W.cv, country: W.country } }); W.coachRes = r; $('#coachout').innerHTML = coachHtml(); }
  catch (e) { toast(e.message, true); if (e.data && e.data.upgrade) setTimeout(() => C.go('#/pay'), 1500); } finally { a.disabled = false; a.classList.remove('is-loading'); a.textContent = t; }
};
A.coachapply = () => {
  const r = W.coachRes; let n = 0;
  if (r.summary.on) { W.cv.summary = r.summary.after; n++; }
  r.experience.forEach(e => { if (e.on) { W.cv.experience[e.index].responsibilities = e.bullets.join('\n'); n++; } });
  const have = new Set(W.cv.skills.map(s => String(s.name || '').trim().toLowerCase()));
  r.skills.forEach(x => { if (x.on && !have.has(x.name.toLowerCase())) { W.cv.skills.push({ name: x.name, category: x.category, level: 'Intermediate' }); n++; } });
  if (!n) return toast('Tick at least one suggestion first.');
  W.coachRes = null; dirty(); preview(); toast(`${n} change${n > 1 ? 's' : ''} applied. Re-run the check to see the updated result.`); loadAts();
};
document.addEventListener('cvt-billing', () => { if (W && W.step === 9 && $('#dl')) loadDl(); if (W && W.step === 8 && $('#ats')) loadAts(); });
const CATLIST = ['Technical Skills', 'Soft Skills', 'Industry Skills', 'Tools & Software', 'Programming Languages'];
function suggHtml() {
  if (!W.sugg || !W.sugg.length) return '<p class="muted">No more suggestions. Add some details about your education and jobs first.</p>';
  return `<p class="muted">Tick the skills you genuinely have, then add them.</p>${CATLIST.map(cat => { const l = W.sugg.map((x, i) => [x, i]).filter(([x]) => x.category === cat); return l.length ? `<p style="margin:10px 0 2px"><b>${cat}</b></p>${l.map(([x, i]) => `<label class="chk" title="${esc(x.reason)}"><input type="checkbox" data-sg="${i}" ${x.on ? 'checked' : ''}> <span>${esc(x.name)} <small class="muted">${esc(x.reason)}</small></span></label>`).join('')}` : ''; }).join('')}<button class="btn sm" data-act="sgadd">Add selected skills</button>`;
}
function tailHtml(r) {
  const chip = (k, cls, add) => `<span class="kw ${cls}">${esc(k)}${add ? ` <a href="#" data-act="kwadd" data-k="${esc(k)}" title="Add as a skill, only if you genuinely have it">+ I have this</a>` : ''}</span>`;
  return `<div class="alert ok">ATS MATCH OPTIMIZATION: your CV covers ${r.matching.length} of ${r.keywords.length} keywords found in the job description.</div><p><b>Matching skills</b><br>${r.matching.map(k => chip(k, '', false)).join('') || '<span class="muted">None yet</span>'}</p><p><b>Missing keywords</b> <span class="muted">(add one only if you genuinely have that skill)</span><br>${r.missing.map(k => chip(k, 'miss', true)).join('') || '<span class="muted">None</span>'}</p>
  ${r.summary ? `<div class="card"><b>Tailored summary (Premium)</b><p>${esc(r.summary)}</p><button class="btn sm" data-act="usesum">Use this summary</button></div>` : '<p class="muted">Bronze and Gold unlock an AI-tailored summary and a cover letter for this job.</p>'}
  ${r.analysis && r.analysis.required ? `<p class="muted"><b>Required:</b> ${esc((r.analysis.required || []).join(', '))}<br><b>Preferred:</b> ${esc((r.analysis.preferred || []).join(', '))}</p>` : ''}<p class="muted">Matching skills are moved to the top of your skills list when you tailor. Nothing is added without your confirmation.</p>`;
}
const norm = n => String(n || '').trim().toLowerCase();
A.sugg = async a => { W.sugg = null; a.disabled = true; try { const r = await api('/skills/suggest', { method: 'POST', body: { cv: W.cv, ai: !!a.dataset.ai } }); W.sugg = r.suggestions; $('#sugg').innerHTML = suggHtml(); if (a.dataset.ai && r.source !== 'ai') toast('AI suggestions need Premium and an AI key. Showing standard suggestions.'); } finally { a.disabled = false; } };
A.sgadd = () => { const have = new Set(W.cv.skills.map(s => norm(s.name))); let n = 0; W.cv.skills = W.cv.skills.filter(s => norm(s.name)); W.sugg.filter(x => x.on).forEach(x => { if (!have.has(norm(x.name))) { W.cv.skills.push({ name: x.name, category: x.category, level: 'Intermediate' }); n++; } }); W.sugg = W.sugg.filter(x => !x.on); draw(); dirty(); toast(n ? `${n} skill${n > 1 ? 's' : ''} added. Review the level of each.` : 'Tick at least one skill first.'); };
A.kwadd = a => { const k = a.dataset.k; if (!W.cv.skills.some(s => norm(s.name) === norm(k))) { W.cv.skills.push({ name: k.replace(/(^|[\s/-])(\p{L})/gu, (m, x, y) => x + y.toUpperCase()), category: 'Technical Skills', level: 'Intermediate' }); dirty(); toast('Added to your skills. Only keep it if it is true.'); } };
A.usesum = () => { W.cv.summary = W.tail.summary; dirty(); toast('Summary replaced. You can edit it in step 7.'); };
A.jobimport = async a => {
  const u = ($('#jurl').value || '').trim(), m = $('#jmsg'); if (!u) { m.textContent = 'Paste a job link first.'; m.style.color = '#b42318'; return; }
  a.disabled = true; m.style.color = ''; m.textContent = 'Reading the job page...';
  try { const r = await api('/job/fetch', { method: 'POST', body: { url: u } }); W.cv.target.jobDescription = r.text; if (!W.cv.target.job && r.title) W.cv.target.job = r.title.slice(0, 80); if (!W.cv.target.company && r.company) W.cv.target.company = r.company; W.tail = null; draw(); dirty(); $('#jmsg').textContent = 'Job description imported. Check it, then click Tailor my CV.'; }
  catch (e) { m.textContent = e.message; m.style.color = '#b42318'; } finally { a.disabled = false; }
};
A.tailor = async a => {
  a.disabled = true; a.classList.add('is-loading'); const t = a.textContent; a.textContent = 'Tailoring...';
  try {
    const r = await api('/tailor', { method: 'POST', body: { cv: W.cv, country: W.country } }); W.tail = r; W.kw = r.keywords;
    const m = new Set(r.matchedSkills.map(norm)); W.cv.skills = [...W.cv.skills.filter(s => m.has(norm(s.name))), ...W.cv.skills.filter(s => !m.has(norm(s.name)))];
    $('#kw').innerHTML = tailHtml(r); dirty(); toast('Skills matching the job were moved to the top.');
  } catch (e) { toast(e.message, true); } finally { a.disabled = false; a.classList.remove('is-loading'); a.textContent = t; }
};
A.cl = async a => {
  a.disabled = true; a.classList.add('is-loading'); const t = a.textContent; a.textContent = 'Writing...';
  try { const r = await api('/cover-letter', { method: 'POST', body: { cv: W.cv, recipient: ($('#clrec') || {}).value || '', company: ($('#clco') || {}).value || '' } }); W.cv.coverLetter = r.text; $('#cltext').value = r.text; dirty(); toast(r.source === 'ai' ? 'Cover letter ready. Review and edit it.' : 'Cover letter drafted from your details (no AI key set). Review and edit it.'); }
  catch (e) { toast(e.message, true); } finally { a.disabled = false; a.classList.remove('is-loading'); a.textContent = t; }
};
A.cldl = async a => {
  const r = await fetch('/api/cover-letter/download', { method: 'POST', credentials: 'same-origin', headers: C.headers, body: JSON.stringify({ cv: W.cv, text: W.cv.coverLetter, format: a.dataset.f, recipient: ($('#clrec') || {}).value || '', company: ($('#clco') || {}).value || '' }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Download failed'); }
  const b = await r.blob(), url = URL.createObjectURL(b), l = document.createElement('a'), cd = r.headers.get('content-disposition') || '';
  l.href = url; l.download = (cd.match(/filename="([^"]+)"/) || [, 'Cover_Letter.' + a.dataset.f])[1]; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
};
A.clcopy = async () => { await navigator.clipboard.writeText(W.cv.coverLetter || ''); toast('Copied.'); };
A.step = a => go(+a.dataset.i); A.next = () => go(W.step + 1); A.prev = () => go(W.step - 1);
A.tab = a => { $('#form').classList.toggle('on', a.dataset.t === 'edit'); $('#pvp').classList.toggle('on', a.dataset.t === 'preview'); if (a.dataset.t === 'preview') preview(); };
A.saveexit = async () => { await save(); toast('Saved. Continue anytime from My CV TOSHA.'); C.go('#/dashboard'); };
A.add = a => { W.cv[a.dataset.arr].push(NEW[a.dataset.arr]()); draw(); dirty(); };
A.rm = a => { W.cv[a.dataset.arr].splice(+a.dataset.i, 1); draw(); dirty(); };
A.rmphoto = () => { W.cv.photo = ''; W.cv.options.includePhoto = false; draw(); dirty(); };
A.tpl = a => { W.cv.template = a.dataset.id; C.track('template_select', a.dataset.id); draw(); dirty(); };
async function ai(btn, kind, body, apply) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = 'Working...';
  try { const r = await api('/ai/' + kind, { method: 'POST', body }); apply(r); draw(); dirty(); toast(r.paid === false ? 'Draft created from your details. Bronze and Gold use AI for a sharper result.' : r.source === 'ai' ? 'Done (AI)' : 'Done (basic rewrite, AI key not configured)'); }
  catch (e) { toast(e.message, true); if (e.data && e.data.upgrade) setTimeout(() => C.go('#/pay'), 1500); }
  finally { btn.disabled = false; btn.textContent = t; }
}
A.improve = a => { const e = W.cv.experience[+a.dataset.i]; return ai(a, 'experience', { title: e.title, company: e.company, current: e.current, text: e.responsibilities, jd: (W.cv.target.jobDescription || '').slice(0, 3000) }, r => { e.responsibilities = r.bullets.join('\n'); }); };
A.gensum = a => ai(a, 'summary', { cv: W.cv, keywords: W.kw || [] }, r => { W.cv.summary = r.text; });
A.polish = a => ai(a, 'polish', { text: W.cv.summary }, r => { W.cv.summary = r.text; });
const kwHtml = r => r.keywords.length ? `<div class="alert ok">ATS MATCH OPTIMIZATION: your CV covers ${r.matching.length} of ${r.keywords.length} keywords found in the job description.</div><p><b>Matching skills</b><br>${r.matching.map(k => `<span class="kw">${esc(k)}</span>`).join('') || '<span class="muted">None yet</span>'}</p><p><b>Missing skills</b> <span class="muted">(add only if you genuinely have them)</span><br>${r.missing.map(k => `<span class="kw miss">${esc(k)}</span>`).join('') || '<span class="muted">None</span>'}</p>` : '<p class="muted">Paste a longer job description to detect keywords.</p>';
A.analyze = async a => { const r = await api('/ats', { method: 'POST', body: { cv: W.cv, country: W.country } }); W.kw = r.keywords; $('#kw').innerHTML = kwHtml(r); };
async function loadAts() {
  await save().catch(() => {});
  const r = await api('/ats', { method: 'POST', body: { cv: W.cv, country: W.country } });
  W.kw = r.keywords;
  const el = $('#ats'); if (!el) return;
  el.innerHTML = `<h3>CV CHECK</h3><ul class="checks">${(r.checks || []).map(c => `<li>${c.status === 'ok' ? '&#10003;' : '&#9888;'} ${esc(c.msg)}</li>`).join('')}</ul>${typeof kwHtml === 'function' ? kwHtml(r) : ''}
  <div class="card agent-card" id="agentbox" style="margin-top:16px">
    <h3>Quick review</h3>
    <p class="muted">One click runs completeness, ATS, proofreading, job-match and a summary suggestion. You stay in control — nothing is applied until you accept.</p>
    <button class="btn gold" data-act="agent" data-spin="1">Check my CV</button>
    <div id="agentout" style="margin-top:12px"></div>
  <div style="margin-top:14px"><button class="btn ghost sm" data-act="versions">Version history</button>
  <div id="verlist" style="margin-top:8px"></div></div>
  </div>
  <p class="muted">${esc(r.note || '')}</p>`;
}
async function loadDl() {
  await save().catch(() => {});
  const d = await api('/dashboard'), el = $('#dl'); if (!el) return;
  if (cfg().freeMode || cfg().paymentsEnabled === false) { d.premium = true; d.freeAvailable = true; d.lifetime = true; d.credits = 999; }
  const tpl = cfg().templates.find(t => t.id === W.cv.template) || {};
  if (W.done) { const g = W.done; el.innerHTML = `<div class="alert ok">Your CV is ready for download.</div><p><a class="btn" href="/api/generations/${g.id}/download?format=pdf">Download PDF</a> ${g.type === 'premium' || cfg().docxFree ? `<a class="btn ghost" href="/api/generations/${g.id}/download?format=docx">Download DOCX</a>` : ''} <a class="btn ghost" href="/api/generations/${g.id}/view" target="_blank" rel="noopener">View</a></p><p><a href="#/dashboard">Saved in My CV TOSHA</a></p>`; return; }
  const pend = d.payments.some(p => p.status === 'PENDING'), canPrem = d.lifetime || d.credits > 0;
  el.innerHTML = `<p>Template: <b>${esc(tpl.name || '')}</b> ${tpl.premium_only ? '<span class="badge warn">Bronze / Gold</span>' : '<span class="badge ok">Free</span>'}</p>${pend ? '<div class="alert warn">Your payment is awaiting verification. We will notify you once your payment has been confirmed.</div>' : ''}${!d.freeAvailable ? '<div class="alert info">Your free CV has already been used. Upgrade to Premium to create another CV.</div>' : ''}
  <div class="grid g2"><div class="card"><h3>Free CV</h3><p>Status: <b>${d.freeAvailable ? 'Available' : 'Already Used'}</b></p><button class="btn" data-act="gen" data-type="free" ${!d.freeAvailable || tpl.premium_only ? 'disabled' : ''}>GENERATE FREE CV</button>${tpl.premium_only ? '<p class="muted">Choose a free template to use your free CV.</p>' : ''}</div>
  <div class="card pro"><h3>Premium CV</h3><p>${d.lifetime ? 'Lifetime Premium: <b>Unlimited</b>' : `Credits: <b>${d.credits}</b>`}</p>${canPrem ? `<button class="btn gold" data-act="gen" data-type="premium">${d.lifetime ? 'GENERATE PREMIUM CV' : 'USE 1 CREDIT AND GENERATE'}</button>` : '<a class="btn gold" href="#/pay">GET PREMIUM</a>'}</div></div>
  <div class="card" style="margin-top:16px"><h3>Cover letter ${d.premium ? '' : '<span class="badge warn">Premium</span>'}</h3>${d.premium ? `<p class="muted">Written from your CV details and the job advert. It never invents experience. Review and edit before sending.</p><div class="grid2"><label class="fld"><span>Recipient name (optional)</span><input id="clrec" placeholder="e.g. Ms Otieno"></label><label class="fld"><span>Company</span><input id="clco" value="${esc(W.cv.target.company || '')}"></label></div><button class="btn gold" data-act="cl">GENERATE COVER LETTER</button><label class="fld" style="margin-top:12px"><span>Your cover letter (editable)</span><textarea id="cltext" data-p="coverLetter" rows="14">${esc(W.cv.coverLetter || '')}</textarea></label><button class="btn ghost sm" data-act="cldl" data-f="pdf">Download PDF</button> <button class="btn ghost sm" data-act="cldl" data-f="docx">Download DOCX</button> <button class="btn ghost sm" data-act="clcopy">Copy text</button>` : '<p>Bronze and Gold members can generate a tailored cover letter you can download as PDF or DOCX.</p><a class="btn gold" href="#/pay">GET PREMIUM</a>'}</div><div class="card" style="margin-top:16px"><h3>Before you download</h3>
<p class="muted">Quick checklist so applications look intentional.</p>
<button class="btn ghost sm" data-act="checklist" data-spin="1">Run checklist</button>
<div id="chklist" style="margin-top:10px"></div></div>
<div class="card" style="margin-top:16px"><h3>Share a preview</h3>
<p class="muted">Send a watermarked link to a mentor or friend. Expires in 7 days. They cannot download your file.</p>
<button class="btn ghost sm" data-act="share" data-spin="1">Create share link</button>
<div id="shareout" style="margin-top:10px"></div></div>
<div class="card" style="margin-top:16px"><h3>Job outreach agent</h3>
<p class="muted">Draft a personalized application or LinkedIn message from your CV. You send it yourself — we never email employers for you.</p>
<div class="grid2"><label class="fld"><span>Recipient</span><input id="oclrec" placeholder="e.g. Ms Otieno"></label>
<label class="fld"><span>Role</span><input id="oclrole" value="${esc(W.cv.target.job || '')}"></label>
<label class="fld full"><span>Company</span><input id="oclco" value="${esc(W.cv.target.company || '')}"></label></div>
<button class="btn" data-act="outreach" data-ch="email" data-spin="1">Draft email</button>
<button class="btn ghost sm" data-act="outreach" data-ch="linkedin">LinkedIn note</button>
<button class="btn ghost sm" data-act="outreach" data-ch="followup">Follow-up</button>
<div id="oclout" style="margin-top:12px"></div></div>
<p class="muted">CV TOSHA does not guarantee interviews or employment.</p>`;
}

A.agent = async a => {
  const out = $('#agentout'); if (out) out.innerHTML = '<p class="muted">Checking your CV…</p>';
  try {
    await save().catch(() => {});
    const r = await api('/agent/run', { method: 'POST', body: { cv: W.cv, country: W.country } });
    W.agent = r;
    const stepHtml = (r.steps || []).map(s => `<div class="agent-step ${s.ok ? 'ok' : 'warn'}"><b>${s.ok ? '✓' : '!'} ${esc(s.title)}</b><div class="muted">${esc(s.detail)}</div>${(s.issues || s.flags || []).length ? `<ul>${(s.issues || s.flags || []).slice(0,5).map(x => `<li>${esc(typeof x === 'string' ? x : (x.text || x.msg || ''))}</li>`).join('')}</ul>` : ''}</div>`).join('');
    const tips = (r.tips || []).map(t => `<li>${esc(t)}</li>`).join('');
    const miss = (r.missing || []).slice(0, 8).map(k => `<span class="chip">${esc(k)}</span>`).join('');
    const match = (r.matching || []).slice(0, 8).map(k => `<span class="chip ok">${esc(k)}</span>`).join('');
    const sum = r.summarySuggestion && r.summarySuggestion.text
      ? `<div class="card" style="margin-top:10px"><b>Suggested summary</b> <span class="badge ${r.summarySuggestion.source === 'draft' ? 'warn' : 'ok'}">${esc(r.summarySuggestion.source)}</span>
          <p style="white-space:pre-wrap;margin:8px 0">${esc(r.summarySuggestion.text)}</p>
          <button class="btn sm" data-act="agentapply">Apply to my CV</button>
          <button class="btn ghost sm" data-act="agentcopy">Copy</button></div>`
      : '';
    if (out) out.innerHTML = `<div class="agent-steps">${stepHtml}</div>
      ${tips ? `<p><b>Tips</b></p><ul>${tips}</ul>` : ''}
      ${match ? `<p class="muted">Matching keywords</p><div class="chips">${match}</div>` : ''}
      ${miss ? `<p class="muted">Consider (only if true for you)</p><div class="chips">${miss}</div>` : ''}
      ${sum}
      <p class="muted" style="margin-top:10px">When ready, continue to Download and generate your CV. Verification email is optional.</p>`;
    toast('Review done. Glance at the notes below.');
  } catch (e) {
    if (out) out.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`;
    toast(e.message, true);
  }
};
A.agentapply = () => {
  if (!W.agent || !W.agent.summarySuggestion || !W.agent.summarySuggestion.text) return toast('Run the agent first.', true);
  W.cv.summary = W.agent.summarySuggestion.text;
  dirty(); toast('Summary applied. Review it on the Personal/Additional steps if needed.');
  preview();
};
A.agentcopy = async () => {
  const t = W.agent && W.agent.summarySuggestion && W.agent.summarySuggestion.text;
  if (!t) return;
  try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch { toast('Could not copy.', true); }
};


A.outreach = async a => {
  const company = ($('#oclco') && $('#oclco').value) || (W.cv.target && W.cv.target.company) || '';
  const role = ($('#oclrole') && $('#oclrole').value) || (W.cv.target && W.cv.target.job) || '';
  const recipient = ($('#oclrec') && $('#oclrec').value) || 'Hiring Manager';
  const channel = (a && a.dataset.ch) || 'email';
  try {
    await save().catch(() => {});
    const r = await api('/outreach/draft', { method: 'POST', body: { cv: W.cv, company, role, recipient, channel } });
    const box = $('#oclout');
    if (box) box.innerHTML = `<label class="fld"><span>Subject</span><input id="oclsub" value="${esc(r.subject)}"></label>
      <label class="fld"><span>Message (${esc(r.source)})</span><textarea id="oclbody" rows="12">${esc(r.body)}</textarea></label>
      <button class="btn ghost sm" data-act="oclcopy">Copy message</button>
      <p class="muted">${esc(r.note || '')}</p>`;
    toast('Outreach draft ready — edit before you send.');
  } catch (e) { toast(e.message, true); }
};
A.oclcopy = async () => {
  const t = ($('#oclbody') && $('#oclbody').value) || '';
  try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch { toast('Could not copy.', true); }
};


A.versions = async () => {
  try {
    const rows = await api('/cvs/' + W.id + '/versions');
    const el = $('#verlist');
    if (!el) return;
    if (!rows.length) { el.innerHTML = '<p class="muted">No saved versions yet. They appear as you edit.</p>'; return; }
    el.innerHTML = rows.map(v => `<div class="agent-step"><b>${esc(v.label || 'Save')}</b> <span class="muted">${new Date(v.created_at).toLocaleString()}</span>
      <button class="btn ghost sm" data-act="restorever" data-id="${v.id}">Restore</button></div>`).join('');
  } catch (e) { toast(e.message, true); }
};
A.restorever = async a => {
  if (!confirm('Restore this version? Your current text is kept as a version first.')) return;
  try {
    const r = await api('/cvs/' + W.id + '/versions/' + a.dataset.id + '/restore', { method: 'POST', body: {} });
    W.cv = r.data; paint(); preview(); toast('Version restored.');
  } catch (e) { toast(e.message, true); }
};
A.share = async () => {
  try {
    await save().catch(() => {});
    const r = await api('/cvs/' + W.id + '/share', { method: 'POST', body: { days: 7 } });
    const el = $('#shareout');
    if (el) el.innerHTML = `<p>Share this view-only link (watermarked, expires in ${r.expiresInDays} days):</p>
      <input readonly value="${esc(r.url || (location.origin + '/share/' + r.token))}" id="shareurl" style="width:100%">
      <button class="btn sm" data-act="sharecopy">Copy link</button>`;
    toast('Share link ready.');
  } catch (e) { toast(e.message, true); }
};
A.sharecopy = async () => {
  const i = $('#shareurl'); if (!i) return;
  try { await navigator.clipboard.writeText(i.value); toast('Link copied.'); } catch { i.select(); toast('Select and copy the link.'); }
};
A.checklist = async () => {
  try {
    const r = await api('/checklist', { method: 'POST', body: { cv: W.cv } });
    const el = $('#chklist');
    if (!el) return;
    el.innerHTML = `<ul class="checks">${r.items.map(i => `<li>${i.ok ? '✓' : '○'} ${esc(i.label)}</li>`).join('')}</ul>
      <p class="muted">Suggested file name: <b>${esc(r.suggestedFilename)}</b></p>
      <p class="muted">${esc(r.tip || '')}</p>
      ${r.ready ? '<p class="badge ok">Ready to download</p>' : '<p class="badge warn">Finish the open items before you apply</p>'}`;
  } catch (e) { toast(e.message, true); }
};
A.importpaste = async () => {
  const text = ($('#imptext') && $('#imptext').value) || '';
  try {
    const r = await api('/import/parse', { method: 'POST', body: { text } });
    W._import = r.suggested;
    const el = $('#impout');
    if (el) el.innerHTML = `<p class="muted">${esc(r.note)}</p>
      <pre style="white-space:pre-wrap;font-size:.85rem;max-height:180px;overflow:auto;background:var(--bg);padding:10px;border-radius:8px">${esc(JSON.stringify(r.suggested, null, 2))}</pre>
      <button class="btn" data-act="importapply">Apply suggested fields</button>`;
  } catch (e) { toast(e.message, true); }
};
A.importapply = () => {
  const s = W._import; if (!s) return;
  if (s.personal) Object.assign(W.cv.personal, s.personal);
  if (s.summary && !String(W.cv.summary || '').trim()) W.cv.summary = s.summary;
  if (s.skills && s.skills.length) W.cv.skills = [...(W.cv.skills || []), ...s.skills].slice(0, 30);
  if (s.experience && s.experience.length && !(W.cv.experience || []).some(e => e.title)) W.cv.experience = s.experience;
  paint(); dirty(); toast('Import applied — edit carefully, nothing was invented beyond what you pasted.');
};

A.gen = async a => {
  a.disabled = true; a.classList.add('is-loading'); const t = a.textContent; a.textContent = 'Preparing your PDF...';
  try { await save(); const r = await api(`/cvs/${W.id}/generate`, { method: 'POST', body: { type: a.dataset.type } }); W.done = r; toast('Your CV is ready for download.'); loadDl(); }
  catch (e) { toast(e.message, true); C.track('generation_failed'); a.disabled = false; a.classList.remove('is-loading'); a.textContent = t; if (e.data && e.data.upgrade) { const d = $('#dl'); if (d) d.insertAdjacentHTML('afterbegin', `<div class="alert warn">${esc(e.message)} <a class="btn sm gold" href="#/pay">CREATE PREMIUM CV - ${C.money(cfg().price)}</a></div>`); } }
};
})();
