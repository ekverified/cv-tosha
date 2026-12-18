const STOP = new Set('the and for with that this are you your our will from have has was were been their they them can able also not but all any more most such than then there these those who what which when where while into over under about out per via etc job role work team years year experience required requirements responsibilities skills ability strong good including include within across must should would could may might want looking seeking join company candidate position apply applicants applicant using use used based like well new high level'.split(' '));
const HINTS = ['networking', 'cisco', 'linux', 'python', 'java', 'javascript', 'typescript', 'react', 'node.js', 'sql', 'postgresql', 'mysql', 'mongodb', 'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'git', 'agile', 'scrum', 'project management', 'stakeholder management', 'communication', 'leadership', 'teamwork', 'problem solving', 'customer service', 'sales', 'marketing', 'seo', 'excel', 'power bi', 'tableau', 'data analysis', 'machine learning', 'cybersecurity', 'firewall', 'vpn', 'tcp/ip', 'bgp', 'ospf', 'ccna', 'ccnp', 'itil', 'accounting', 'budgeting', 'forecasting', 'financial reporting', 'auditing', 'ifrs', 'nursing', 'patient care', 'teaching', 'curriculum', 'research', 'logistics', 'supply chain', 'procurement', 'recruitment', 'compliance', 'risk management', 'quality assurance', 'testing', 'devops', 'ci/cd', 'rest api', 'html', 'css', 'php', 'c++', 'c#', '.net', 'figma', 'ui/ux', 'content writing', 'social media', 'event planning', 'negotiation', 'reporting', 'monitoring and evaluation', 'grant writing', 'fundraising', 'community engagement', 'troubleshooting', 'automation', 'security', 'monitoring', 'documentation', 'training', 'mentoring', 'budget management', 'data entry', 'customer support', 'inventory management', 'safety', 'operations'];
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (text, kw) => new RegExp('(^|[^a-z0-9])' + esc(kw) + '($|[^a-z0-9])', 'i').test(text);

function extractKeywords(jd) {
  const t = String(jd || '').toLowerCase(); if (t.length < 20) return [];
  const found = HINTS.filter(k => has(t, k));
  const freq = {};
  (t.match(/[a-z][a-z+#.\-/]{2,}/g) || []).forEach(w => { w = w.replace(/[.\-/]+$/, ''); if (w.length > 3 && !STOP.has(w)) freq[w] = (freq[w] || 0) + 1; });
  const extra = Object.entries(freq).filter(([w, n]) => n >= 2 && !found.some(f => f.includes(w))).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
  return [...new Set([...found, ...extra])].slice(0, 30);
}
function cvText(cv) {
  const p = cv.personal || {};
  const parts = [cv.summary, cv.objective, p.title, cv.target?.job];
  (cv.experience || []).forEach(e => parts.push(e.title, e.company, e.responsibilities, e.achievements));
  (cv.education || []).forEach(e => parts.push(e.qualification, e.field, e.coursework));
  (cv.skills || []).forEach(s => parts.push(s.name));
  (cv.certifications || []).forEach(c => parts.push(c.name));
  (cv.achievements || []).forEach(a => parts.push(a.text));
  return parts.filter(Boolean).join(' \n ').toLowerCase();
}
function analyse(cv, rules, tpl) {
  const p = cv.personal || {}, text = cvText(cv), checks = [];
  const add = (ok, good, bad) => checks.push({ status: ok ? 'ok' : 'warn', msg: ok ? good : bad });
  add(p.email && /.+@.+\..+/.test(p.email) && p.phone, 'Contact information detected', 'Add a valid email and phone number');
  const job = (cv.target?.job || '').toLowerCase();
  add(job && text.includes(job), 'Target job title detected in your CV', job ? 'Use your target job title in your headline or summary (only if it honestly describes you)' : 'Enter a target job title');
  add((cv.summary || '').length > 40, 'Professional summary detected', 'Add a professional summary');
  const exp = (cv.experience || []).filter(e => e.title || e.company);
  add(exp.length > 0, 'Work experience detected', 'Add at least one work experience entry');
  add((cv.education || []).some(e => e.institution || e.qualification), 'Education detected', 'Add your education');
  add((cv.skills || []).filter(s => s.name).length >= 5, 'Skills section has enough entries', 'List at least 5 skills you genuinely have');
  const shortB = exp.flatMap(e => String(e.responsibilities || '').split(/\n/).map(s => s.trim()).filter(Boolean)).filter(s => s.length < 12);
  if (shortB.length) checks.push({ status: 'warn', msg: `Some bullet points are very short (for example "${shortB[0]}"). Write complete statements that say what you did and the result` });
  if (/hard[- ]?working|team player|self[- ]motivated|go-getter|honest/i.test(cv.summary || '')) checks.push({ status: 'warn', msg: 'Your summary uses generic phrases (such as "hard working"). Show proof with specific skills, results or numbers instead' });
  if (p.dob) { const d = new Date(p.dob); if (isNaN(d) || d > new Date(Date.now() - 15 * 31557600000)) checks.push({ status: 'warn', msg: 'Check your date of birth. It looks too recent' }); }
  if ((cv.skills || []).some(s => s.name && String(s.name).trim().length < 2)) checks.push({ status: 'warn', msg: 'Some skills have names that are too short to be useful' });
  if (exp.some(e => !e.start)) checks.push({ status: 'warn', msg: 'Some jobs are missing start dates' });
  if (exp.some(e => String(e.responsibilities || '').split(/\n/).filter(Boolean).length < 2 && !e.achievements)) checks.push({ status: 'warn', msg: 'Add 2 to 5 bullet points for each job' });
  if ((cv.summary || '').length > 700) checks.push({ status: 'warn', msg: 'Summary is long. Aim for 3 to 4 lines' });
  if (cv.photo && cv.options?.includePhoto && rules.photo === 'no') checks.push({ status: 'warn', msg: 'A photo is not expected for this country and may reduce ATS parsing quality' });
  if (tpl && tpl.ats_compatible === false) checks.push({ status: 'warn', msg: 'This template is not marked ATS-compatible. Use an ATS template for online applications' });
  else checks.push({ status: 'ok', msg: 'Single-column layout with no tables, graphics or header/footer text' });
  const keywords = extractKeywords(cv.target?.jobDescription);
  const matching = keywords.filter(k => has(text, k)), missing = keywords.filter(k => !has(text, k));
  if (keywords.length) {
    checks.push({ status: missing.length ? 'warn' : 'ok', msg: missing.length ? `Add skills mentioned in the job ad only if you genuinely have them: ${missing.slice(0, 5).join(', ')}` : 'All detected job keywords are covered' });
  }
  return { checks, keywords, matching, missing, note: 'This is a guidance checklist, not an ATS score or a guarantee.' };
}
module.exports = { extractKeywords, analyse, cvText, HINTS };
