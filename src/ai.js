const { settings } = require('./settings');
const { extractKeywords } = require('./ats');
const RULES = `You write content for CVs. Hard rules: never invent employers, job titles, dates, qualifications, certifications, achievements, tools, skills or numbers. Use only facts supplied. Keep every number the user gave. If information is missing, do not guess. Avoid cliches such as hardworking, motivated, passionate, results-driven, dynamic. No first-person pronouns. Plain, professional language. Return only the requested output with no preamble.`;

async function llm(system, user, max = 700) {
  const key = process.env.AI_API_KEY; if (!key) return null;
  const S = await settings(); const prov = S.ai_provider || 'anthropic'; const model = S.ai_model || 'claude-sonnet-4-6';
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
  try {
    if (prov === 'openai') {
      const r = await fetch((process.env.AI_BASE_URL || 'https://api.openai.com/v1') + '/chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify({ model, max_tokens: max, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'AI error');
      return { text: (j.choices?.[0]?.message?.content || '').trim(), provider: prov, model };
    }
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: max, system, messages: [{ role: 'user', content: user }] }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'AI error');
    return { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim(), provider: prov, model };
  } finally { clearTimeout(t); }
}
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function ruleBullets(text) {
  return String(text || '').split(/\r?\n/).map(s => s.replace(/^[\s•\-*·]+/, '').trim()).filter(Boolean).map(s => {
    s = s.replace(/^responsible for\s+/i, 'Managed ').replace(/^(in charge of|tasked with)\s+/i, 'Led ');
    s = cap(s); return /[.!?]$/.test(s) ? s : s + '.';
  });
}
async function run(kind, input, opts = {}) {
  const facts = JSON.stringify(input);
  const L = (...a) => opts.rulesOnly ? null : llm(...a);
  try {
    if (kind === 'experience') {
      const r = await L(RULES, `Rewrite these job duties as 3 to 5 concise CV bullet points, one per line, each starting with a strong action verb (past tense, present tense if the role is current). Do not add facts.\nRole: ${input.title || ''} at ${input.company || ''}\nCurrent role: ${input.current ? 'yes' : 'no'}${input.jd ? `\nTarget job advert (emphasise matching keywords ONLY where the duties genuinely support them; never add duties that are not listed):\n${input.jd}` : ''}\nDuties:\n${input.text}`);
      if (r) return { bullets: r.text.split('\n').map(s => s.replace(/^[\s•\-*\d.)]+/, '').trim()).filter(Boolean), source: 'ai', ...r };
      return { bullets: ruleBullets(input.text), source: 'rules' };
    }
    if (kind === 'summary') {
      const r = await L(RULES, `Write a professional summary of at most 60 words (2 to 3 sentences) for a CV. Target role: ${input.job}. Target market: ${input.country}. Prefer measurable achievements only if present in the facts. Facts:\n${facts}`);
      if (r) return { text: r.text, source: 'ai', ...r };
      const text = ruleSummary(input);
      return { text, source: 'rules' };
    }
    if (kind === 'objective') {
      const r = await L(RULES, `Write a 1 to 2 sentence career objective for the target role "${input.job}" using only these facts:\n${facts}`, 200);
      if (r) return { text: r.text, source: 'ai', ...r };
      return { text: `Seeking a ${input.job || 'suitable'} role where my existing skills and experience can contribute to the organisation.`, source: 'rules' };
    }
    if (kind === 'polish') {
      const r = await L(RULES, `Correct grammar, spelling and clarity only. Do not change facts or add content. Text:\n${input.text}`);
      if (r) return { text: r.text, source: 'ai', ...r };
      return { text: String(input.text || '').replace(/\s+/g, ' ').trim(), source: 'rules' };
    }
    if (kind === 'skills') {
      const r = await L('You suggest CV skills. Return only JSON.', `Suggest up to 12 additional skills this person plausibly has given the facts. Skills only (no certifications, degrees or employers). Return a JSON array of {"name":"","category":"Technical Skills|Soft Skills|Industry Skills|Tools & Software|Programming Languages"}.\nFacts:\n${facts}`, 700);
      if (r) { try { const a = JSON.parse(r.text.replace(/```json|```/g, '')); return { skills: (Array.isArray(a) ? a : []).filter(x => x && x.name).slice(0, 12), source: 'ai', ...r }; } catch {} }
      return { skills: [], source: 'rules' };
    }
    if (kind === 'cover') {
      const r = await L(RULES + ' You write cover letters of 250 to 330 words in 4 short paragraphs: opening naming the role and company, relevant experience, relevant education and skills, closing with a call to action. Start with the salutation and end with the sign-off and name. Mention only facts supplied.', `Write a cover letter.\nCandidate name: ${input.name}\nTarget role: ${input.job}\nCompany: ${input.company || 'not specified'}\nRecipient: ${input.recipient || 'not specified (use Dear Hiring Manager)'}\nCountry/market: ${input.country}\nSign-off to use: ${input.closing}\nJob advert:\n${input.jd || 'not provided'}\nCandidate facts:\n${facts}`, 900);
      if (r) return { text: r.text, source: 'ai', ...r };
      return { text: ruleCover(input), source: 'rules' };
    }
    if (kind === 'job') {
      const r = await L('You analyse job ads. Return only JSON.', `Return JSON {"required":[],"preferred":[],"qualifications":[],"experience":"","keywords":[]} from this job ad. Short phrases only.\n${input.jd}`, 600);
      if (r) { try { return { ...JSON.parse(r.text.replace(/```json|```/g, '')), source: 'ai' }; } catch {} }
      return { keywords: extractKeywords(input.jd), source: 'rules' };
    }
  } catch (e) { console.error('AI fallback:', e.message); return { ...(await fallback(kind, input)), source: 'rules', aiError: true }; }
  throw new Error('Unknown AI task');
}
function ruleSummary(i) {
  const kw = (i.keywords || []).map(k => String(k).toLowerCase()), sk = (i.skills || []).filter(Boolean);
  const pri = [...sk.filter(x => kw.some(k => k === x.toLowerCase() || k.includes(x.toLowerCase()))), ...sk.filter(x => !kw.some(k => k === x.toLowerCase() || k.includes(x.toLowerCase())))].slice(0, 5);
  const last = (i.experience || [])[0], edu = (i.education || [])[0], role = i.job || 'Professional';
  const out = [`${role}${i.years ? ` with ${i.years} years of experience` : ' with relevant experience'}${i.industry ? ` in ${i.industry}` : ''}.`];
  if (last && last.title) out.push(`Most recently worked as ${last.title}${last.company ? ' at ' + last.company : ''}.`);
  if (pri.length) out.push(`Skilled in ${list(pri)}${kw.length ? `, matching the requirements of the ${role} role` : ''}.`);
  else if (edu && (edu.qualification || edu.field)) out.push(`Holds ${[edu.qualification, edu.field].filter(Boolean).join(' in ')}.`);
  return out.join(' ');
}
function ruleCover(i) {
  const last = (i.experience || [])[0], edu = (i.education || [])[0], sk = (i.matching && i.matching.length ? i.matching : i.skills || []).slice(0, 5);
  const duties = last && last.duties ? String(last.duties).split(/\n/).map(x => x.trim()).filter(Boolean).slice(0, 2).join(' and ').replace(/\.$/, '').toLowerCase() : '';
  const p = [`Dear ${i.recipient || 'Hiring Manager'},`,
    `I am writing to apply for the ${i.job || 'advertised'} position${i.company ? ' at ' + i.company : ''}.${i.years ? ` I have ${i.years} years of experience${i.industry ? ' in ' + i.industry : ''}.` : ''}`,
    last && last.title ? `Most recently, I worked as ${last.title}${last.company ? ' at ' + last.company : ''}${duties ? `, where my responsibilities included ${duties}` : ''}.` : '',
    [edu && (edu.qualification || edu.field) ? `I hold ${[edu.qualification, edu.field].filter(Boolean).join(' in ')}${edu.institution ? ' from ' + edu.institution : ''}.` : '', sk.length ? `My skills include ${list(sk)}, which are relevant to this role.` : ''].filter(Boolean).join(' '),
    `I would welcome the chance to discuss the role with you. Thank you for your time.`,
    `${i.closing},\n${i.name}`].filter(Boolean);
  return p.join('\n\n');
}
async function fallback(kind, input) {
  if (kind === 'cover') return { text: ruleCover(input) };
  if (kind === 'skills') return { skills: [] };
  if (kind === 'experience') return { bullets: ruleBullets(input.text) };
  if (kind === 'job') return { keywords: extractKeywords(input.jd) };
  if (kind === 'summary') { const sk = (input.skills || []).slice(0, 5); return { text: `${input.job || 'Professional'}${input.years ? ` with ${input.years} years of experience` : ''}.${sk.length ? ` Skilled in ${list(sk)}.` : ''}` }; }
  return { text: String(input.text || '') };
}
module.exports = { run };
