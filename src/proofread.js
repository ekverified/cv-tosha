// Proofreading: safe automatic fixes (known typos, spacing) plus warnings the user must resolve. Never changes facts.
const TYPOS = { recieve: 'receive', recieved: 'received', seperate: 'separate', definately: 'definitely', managment: 'management', experiance: 'experience', responsibilty: 'responsibility', responsibilites: 'responsibilities', adress: 'address', occured: 'occurred', untill: 'until', sucessful: 'successful', succesful: 'successful', sucessfully: 'successfully', acheive: 'achieve', acheived: 'achieved', acheivement: 'achievement', knowlegde: 'knowledge', knowlege: 'knowledge', profesional: 'professional', proffessional: 'professional', professinal: 'professional', comunication: 'communication', comunicate: 'communicate', enviroment: 'environment', goverment: 'government', bussiness: 'business', buisness: 'business', custmer: 'customer', costumer: 'customer', maintainance: 'maintenance', recomend: 'recommend', accomodate: 'accommodate', begining: 'beginning', calender: 'calendar', collegue: 'colleague', colleages: 'colleagues', existance: 'existence', foward: 'forward', grammer: 'grammar', independant: 'independent', liason: 'liaison', neccessary: 'necessary', necesary: 'necessary', occassion: 'occasion', persistant: 'persistent', priviledge: 'privilege', refered: 'referred', relevent: 'relevant', supervisior: 'supervisor', teh: 'the', adn: 'and', wich: 'which', becuase: 'because', thier: 'their', wiht: 'with', organisaton: 'organisation', organizaton: 'organization', developement: 'development', inventry: 'inventory', accomplishements: 'accomplishments', reponsible: 'responsible', responsable: 'responsible', lisence: 'licence' };
const matchCase = (o, r) => o === o.toUpperCase() && o.length > 1 ? r.toUpperCase() : o[0] === o[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r;
function fixText(s) {
  return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,;:!?])(?=[ \t]|$|[A-Za-z])/g, '$1').replace(/[ \t]+(\.)(?=[ \t]|$)/g, '$1').replace(/([,;])(?=[A-Za-z])/g, '$1 ')
    .replace(/\b([A-Za-z']+)\b/g, (m, w) => { const r = TYPOS[w.toLowerCase()]; return r ? matchCase(w, r) : m; })
    .replace(/\b([A-Za-z]{3,})[ \t]+\1\b/gi, (m, w) => /^(had|that|is)$/i.test(w) ? m : w);
}
const SOURCES = cv => {
  const out = [['Summary', cv.summary], ['Career objective', cv.objective]];
  (cv.experience || []).forEach((e, i) => { out.push([`Position ${i + 1} duties`, e.responsibilities], [`Position ${i + 1} achievements`, e.achievements]); });
  (cv.education || []).forEach((e, i) => out.push([`Education ${i + 1}`, [e.qualification, e.field, e.achievements].join(' ')]));
  (cv.achievements || []).forEach((a, i) => out.push([`Achievement ${i + 1}`, a.text]));
  return out;
};
function proofread(cv) {
  const issues = [], fixed = [], now = new Date();
  const add = (level, where, text) => issues.push({ level, where, text });
  for (const [where, t] of SOURCES(cv)) {
    const s = String(t || ''); if (!s.trim()) continue;
    const f = fixText(s); if (f !== s) { const ws = s.match(/\b[A-Za-z']+\b/g) || []; const ch = ws.filter(w => TYPOS[w.toLowerCase()]); fixed.push(`${where}: ${ch.length ? ch.map(w => `"${w}" to "${matchCase(w, TYPOS[w.toLowerCase()])}"`).slice(0, 3).join(', ') : 'spacing or repeated words corrected'}`); }
    if (/\b(I|my|me)\b/.test(s) && where !== 'Summary' && where !== 'Career objective') add('warn', where, 'Avoid first-person words (I, my, me) in CV bullet points');
    if (/[A-Z]{6,}/.test(s.replace(/\b(?:CCNA|CCNP|IFRS|ITIL|PRINCE|COMPTIA|AWS)\b/g, ''))) add('warn', where, 'Avoid writing words in ALL CAPS');
    const lines = s.split(/\n/).map(x => x.trim().toLowerCase()).filter(Boolean); if (new Set(lines).size < lines.length) add('warn', where, 'Some lines are repeated');
    if (/(.)\1{4,}/.test(s)) add('warn', where, 'Check for repeated characters');
  }
  const p = cv.personal || {};
  if (p.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(p.email)) add('error', 'Email', 'This email address does not look valid');
  if (/@(gmial|gamil|gmai|gmail\.co|hotmial|hotmail\.con|yahoo\.con|yaho)\./i.test(p.email || '') || /@gmail\.(co|con|cm)$/i.test(p.email || '')) add('error', 'Email', 'Check the email domain for a typo');
  const digits = String(p.phone || '').replace(/\D/g, ''); if (p.phone && (digits.length < 9 || digits.length > 15)) add('error', 'Phone', 'The phone number should have 9 to 15 digits (include the country code)');
  ['linkedin', 'portfolio', 'github', 'website'].forEach(k => { const v = String(p[k] || '').trim(); if (v && (!/\./.test(v) || /\s/.test(v))) add('warn', k[0].toUpperCase() + k.slice(1), 'This link does not look complete'); });
  const exp = (cv.experience || []).filter(e => e.title || e.company).map(e => ({ ...e, s: e.start && new Date(e.start + '-01'), e: e.current ? now : e.end && new Date(e.end + '-01') }));
  exp.forEach((e, i) => { if (e.s && e.e && e.s > e.e) add('error', `Position ${i + 1}`, 'The end date is before the start date'); if (e.s && e.s > new Date(now.getFullYear() + 1, 0, 1)) add('error', `Position ${i + 1}`, 'The start date is in the future'); });
  const dated = exp.filter(e => e.s && e.e).sort((a, b) => b.s - a.s);
  for (let i = 0; i < dated.length - 1; i++) { const gap = (dated[i].s - dated[i + 1].e) / 2629800000; if (gap > 12) add('info', 'Work history', `There is a gap of about ${Math.round(gap)} months between two jobs. Be ready to explain it, or add what you did (study, freelance, volunteering)`); }
  (cv.education || []).forEach((e, i) => { if (e.start && e.end && e.start > e.end) add('error', `Education ${i + 1}`, 'The end date is before the start date'); });
  if (p.dob) { const d = new Date(p.dob); if (isNaN(d) || d > new Date(now.getTime() - 15 * 31557600000)) add('error', 'Date of birth', 'This date of birth looks wrong'); }
  const names = (cv.skills || []).map(s => String(s.name || '').trim().toLowerCase()).filter(Boolean); if (new Set(names).size < names.length) add('warn', 'Skills', 'Some skills are listed twice');
  return { issues, fixed };
}
module.exports = { fixText, proofread, TYPOS };
