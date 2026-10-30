// Turns structured CV data + country rules into a neutral document model used by the HTML, PDF and DOCX renderers.
const { fixText } = require('./../proofread');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const T = { summary: 'Professional Summary', objective: 'Career Objective', experience: 'Professional Experience', education: 'Education', certifications: 'Certifications', skills: 'Skills', languages: 'Languages', achievements: 'Achievements', memberships: 'Professional Memberships', publications: 'Publications', references: 'References', consent: 'Data Consent' };
const CATS = ['Technical Skills', 'Industry Skills', 'Tools & Software', 'Programming Languages', 'Soft Skills'];
const c = s => String(s == null ? '' : s).trim();
const capFirst = s => String(s || '').replace(/(^|,\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const sentences = s => fixText(String(s || '')).replace(/(^|[.!?]\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b(?=[\s,.'])/g, 'I');
const smartName = s => (/[a-z]/.test(s) && /[A-Z]/.test(s)) ? s : s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
function fmtDate(v, f) {
  v = c(v); if (!v) return '';
  const m = v.match(/^(\d{4})(?:-(\d{2}))?/); if (!m) return v;
  if (!m[2]) return m[1];
  if (f === 'MM/YYYY') return `${m[2]}/${m[1]}`;
  if (f === 'MM.YYYY') return `${m[2]}.${m[1]}`;
  return `${MON[+m[2] - 1] || m[2]} ${m[1]}`;
}
const range = (s, e, cur, f) => [fmtDate(s, f), cur ? 'Present' : fmtDate(e, f)].filter(Boolean).join(' - ');
const lines = t => c(t).split(/\r?\n/).map(s => s.replace(/^[\s•\-*·]+/, '').trim()).filter(Boolean).map(x => capFirst(fixText(x))).filter((x, i, a) => a.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i);
const join = (a, s = ', ') => a.map(c).filter(Boolean).join(s);

function build(cv, rules, tpl, opts = {}) {
  const p = cv.personal || {}, cfg = (tpl && tpl.config) || {}, f = rules.dateFormat;
  const last = c(p.lastName); const first = c(p.firstName); const mid = c(p.middleName);
  let name;
  if (cfg.un) {
    name = [last ? last.toUpperCase() : '', [first, mid].filter(Boolean).join(' ')].filter(Boolean).join(', ') || c(p.professionalName) || 'Curriculum Vitae';
  } else {
    name = [first, mid, last].filter(Boolean).join(' ') || c(p.professionalName) || 'Curriculum Vitae';
  }
  const contact = [p.email, p.phone, rules.showAddress && p.address ? join([p.address, p.city, p.country]) : join([p.city, p.country]), p.linkedin, p.portfolio, p.github, p.website].map(c).filter(Boolean);
  const details = [];
  const allowed = rules.personal || [];
  if (allowed.includes('dob') && c(p.dob)) { const m = c(p.dob).match(/^(\d{4})-(\d{2})-(\d{2})/); details.push('Date of birth: ' + (m ? `${m[3]}/${m[2]}/${m[1]}` : p.dob)); }
  if (allowed.includes('nationality') && c(p.nationality)) details.push('Nationality: ' + c(p.nationality));
  if (allowed.includes('gender') && c(p.gender)) details.push('Gender: ' + c(p.gender));
  if (allowed.includes('drivingLicence') && c(p.drivingLicence)) details.push('Driving licence: ' + c(p.drivingLicence));
  const photo = cv.options && cv.options.includePhoto && cv.photo ? cv.photo : '';
  const titles = { ...T, ...(rules.titles || {}) };
  const S = {};
  if (c(cv.summary)) S.summary = [{ t: 'para', text: sentences(c(cv.summary)) }];
  if (c(cv.objective)) S.objective = [{ t: 'para', text: sentences(c(cv.objective)) }];
  const exp = (cv.experience || []).filter(e => c(e.title) || c(e.company));
  if (exp.length) S.experience = exp.map(e => ({ t: 'entry', title: c(e.title) || c(e.company), sub: c(e.title) ? join([e.company, e.location]) : c(e.location), date: range(e.start, e.end, e.current, f), bullets: [...lines(e.responsibilities), ...lines(e.achievements)] }));
  const edu = (cv.education || []).filter(e => c(e.institution) || c(e.qualification));
  if (edu.length) S.education = edu.map(e => {
    const b = []; if (c(e.grade)) b.push('Grade: ' + c(e.grade)); if (c(e.coursework)) b.push('Relevant coursework: ' + c(e.coursework)); b.push(...lines(e.achievements));
    return { t: 'entry', title: join([e.qualification, e.field]) || c(e.institution), sub: c(e.qualification) || c(e.field) ? join([e.institution, e.location]) : c(e.location), date: range(e.start, e.end, false, f), bullets: b };
  });
  const certs = (cv.certifications || []).filter(x => c(x.name));
  if (certs.length) S.certifications = certs.map(x => ({ t: 'entry', title: c(x.name), sub: c(x.issuer), date: fmtDate(x.date, f), bullets: [], note: join([x.credentialId && 'Credential ID: ' + c(x.credentialId), x.url], ' | ') }));
  const groups = {};
  (cv.skills || []).filter(s => c(s.name)).forEach(s => { const k = CATS.includes(s.category) ? s.category : 'Technical Skills'; (groups[k] = groups[k] || []).push(s); });
  const sk = CATS.filter(k => groups[k]).map(k => ({ t: 'kv', label: k, value: groups[k].map(s => c(s.name) + (cfg.showLevels && s.level ? ` (${s.level})` : '')).join(', ') }));
  if (sk.length) S.skills = sk;
  const langs = (cv.languages || []).filter(l => c(l.name));
  if (langs.length) S.languages = [{ t: 'para', text: langs.map(l => c(l.name) + (l.level ? ` (${l.level})` : '')).join('  |  ') }];
  const ach = (cv.achievements || []).filter(a => c(a.text));
  const pick = fn => ach.filter(fn).map(a => (a.type && !['Other', 'Award', 'Membership', 'Publication'].includes(a.type) ? a.type + ': ' : '') + c(a.text));
  const a1 = pick(a => !['Membership', 'Publication'].includes(a.type)), a2 = pick(a => a.type === 'Membership'), a3 = pick(a => a.type === 'Publication');
  if (a1.length) S.achievements = [{ t: 'bullets', bullets: a1 }];
  if (a2.length) S.memberships = [{ t: 'bullets', bullets: a2 }];
  if (a3.length) S.publications = [{ t: 'bullets', bullets: a3 }];
  const mode = cfg.un ? 'show' : ((cv.options && cv.options.referencesMode) || (rules.references === 'show' ? 'show' : rules.references === 'omit' ? 'none' : 'request'));
  const refs = (cv.references || []).filter(r => c(r.name));
  if (mode === 'show' && refs.length) S.references = refs.map(r => ({ t: 'entry', title: c(r.name), sub: join([r.position, r.organization]), date: '', bullets: [], note: join([r.relationship, r.phone, r.email], ' | ') }));
  else if (mode === 'request') S.references = [{ t: 'para', text: (titles.references === 'Referees' ? 'Referees' : 'References') + ' available upon request.' }];
  if (rules.consent && !(cv.options && cv.options.consent === false)) S.consent = [{ t: 'para', text: c(cv.options && cv.options.consentText) || rules.consent }];
  const order = [...(rules.sectionOrder || [])];
  Object.keys(S).forEach(k => { if (!order.includes(k)) order.push(k); });
  const sections = order.filter(k => S[k] && S[k].length).map(k => ({ key: k, title: titles[k] || T[k] || k, items: S[k].map(it => it.t === 'entry' ? { ...it, title: capFirst(it.title), sub: capFirst(it.sub || '') } : it) }));
  return { name, title: capFirst(c(p.title) || c(cv.target && cv.target.job)), contact, details, photo, sections, footer: opts.watermark ? 'Created with CV TOSHA' : '' };
}
module.exports = { build, fmtDate };
