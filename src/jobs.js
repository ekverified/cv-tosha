// Online job search + CV matching. Apply = open official URL (no third-party form spam).
const https = require('https');
const http = require('http');

const STOP = new Set('the and for with from that this are was were been being have has had not but you your our their they them will can may should about into over under than then also only very just more most other some such any all each few both same role job work team using based within across including related etc'.split(' '));

function tokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9+#.\s/-]/g, ' ').split(/[\s/]+/).filter(w => w.length > 2 && !STOP.has(w));
}
function phrases(text) {
  const w = tokens(text); const out = [];
  for (let i = 0; i < w.length - 1; i++) out.push(w[i] + ' ' + w[i + 1]);
  return out;
}

function cvProfile(cv, country) {
  const skills = (cv.skills || []).map(s => s.name).filter(Boolean);
  const titles = (cv.experience || []).map(e => e.title).filter(Boolean);
  const duties = (cv.experience || []).map(e => String(e.responsibilities || '') + ' ' + String(e.achievements || '')).join(' ').slice(0, 600);
  const edu = (cv.education || []).map(e => [e.qualification, e.field].filter(Boolean).join(' ')).filter(Boolean);
  const job = (cv.target && cv.target.job) || '';
  const industry = (cv.target && cv.target.industry) || '';
  const jd = (cv.target && cv.target.jobDescription) || '';
  const blob = [job, industry, skills.join(' '), titles.join(' '), edu.join(' '), duties, (cv.summary || '').slice(0, 500), jd.slice(0, 400)].join(' ');
  return {
    job, industry, skills, titles, edu, duties, jd,
    country: country || cv.targetCountry || (cv.personal && cv.personal.country) || '',
    bag: new Set(tokens(blob)),
    skillSet: new Set(skills.map(s => String(s).toLowerCase().trim()).filter(s => s.length > 1)),
    titleSet: new Set(titles.map(t => String(t).toLowerCase().trim()).filter(Boolean)),
    phraseSet: new Set([...phrases(job), ...skills.flatMap(s => phrases(s)), ...phrases(titles.join(' '))]),
    summary: String(cv.summary || '').slice(0, 400)
  };
}

function jaccard(a, b) {
  if (!a.length || !b.length) return 0;
  const A = new Set(a), B = new Set(b);
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter || 1);
}

function scoreJob(profile, job) {
  const title = String(job.title || '');
  const req = String(job.requirements || '');
  const desc = String(job.description || '');
  const meta = [job.organization, job.location, job.sector, job.level].join(' ');
  const titleTok = tokens(title), reqTok = tokens(req), descTok = tokens(desc + ' ' + meta);
  const allTok = [...titleTok, ...reqTok, ...descTok];
  const titleL = title.toLowerCase(), reqL = req.toLowerCase(), descL = (desc + ' ' + meta).toLowerCase();
  let score = 0; const matched = [];
  const addMatch = m => { if (m && matched.length < 14 && !matched.includes(m)) matched.push(m); };

  const targetTok = tokens(profile.job);
  if (targetTok.length) {
    const overlap = targetTok.filter(t => titleTok.includes(t));
    score += overlap.length * 6; overlap.forEach(addMatch);
    if (profile.job && titleL.includes(profile.job.toLowerCase().slice(0, 40))) score += 12;
    for (const ph of profile.phraseSet) { if (ph.length > 4 && titleL.includes(ph)) { score += 8; addMatch(ph); } }
  }
  for (const t of profile.titleSet) {
    if (t.length > 3 && (titleL.includes(t) || jaccard(tokens(t), titleTok) > 0.4)) { score += 5; addMatch(t); }
  }
  let skillHits = 0;
  for (const sk of profile.skillSet) {
    if (sk.length < 2) continue;
    if (reqL.includes(sk)) { score += 5; skillHits++; addMatch(sk); }
    else if (titleL.includes(sk)) { score += 4; skillHits++; addMatch(sk); }
    else if (descL.includes(sk)) { score += 2; skillHits++; addMatch(sk); }
  }
  if (skillHits >= 3) score += 4;
  if (skillHits >= 5) score += 4;
  const seen = new Set(); let bagHits = 0;
  for (const w of allTok) {
    if (profile.bag.has(w) && !seen.has(w)) {
      seen.add(w); bagHits++;
      score += titleTok.includes(w) ? 2 : reqTok.includes(w) ? 1.5 : 0.5;
      addMatch(w);
    }
  }
  score += Math.min(8, bagHits * 0.3);
  if (profile.industry) {
    const ind = profile.industry.toLowerCase();
    if (descL.includes(ind) || String(job.sector || '').toLowerCase().includes(ind)) score += 4;
  }
  for (const e of (profile.edu || [])) {
    for (const w of tokens(e)) {
      if (w.length > 3 && (reqL.includes(w) || descL.includes(w))) { score += 1.5; addMatch(w); }
    }
  }
  const jc = String(job.country || job.location || '').toLowerCase();
  const pc = String(profile.country || '').toLowerCase();
  if (pc && jc) {
    if (jc.includes('remote') || jc.includes('worldwide') || jc.includes('anywhere')) score += 1;
    else if (jc.includes(pc) || pc.includes(jc.split(',')[0].trim())) score += 6;
  }
  const unish = /humanitarian|programme|program associate|united nations|monitoring|evaluation|ngo|donor/.test([profile.job, ...profile.titles].join(' ').toLowerCase());
  const techish = /software engineer|full.?stack|devops|react native|ios developer/.test(titleL);
  if (unish && techish) score *= 0.35;
  score = Math.round(score * 10) / 10;
  return { score, matched, skillHits };
}

function rankJobs(profile, jobs, limit = 25) {
  const minScore = profile.job || profile.skills.length ? 3 : 1.5;
  return jobs.map(j => {
    const r = scoreJob(profile, j);
    return { ...j, matchScore: r.score, matchedKeywords: r.matched, skillHits: r.skillHits };
  }).filter(j => j.matchScore >= minScore)
    .sort((a, b) => b.matchScore - a.matchScore || (b.skillHits || 0) - (a.skillHits || 0))
    .slice(0, limit);
}

function httpGetJson(url, timeout = 9000) {
  return new Promise(resolve => {
    let u; try { u = new URL(url); } catch { return resolve(null); }
    if (!['http:', 'https:'].includes(u.protocol)) return resolve(null);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(u, { timeout, headers: { Accept: 'application/json', 'User-Agent': 'CVTOSHA/1.1 (job-match; +https://cv-tosha.com)' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return httpGetJson(new URL(res.headers.location, u).toString(), timeout).then(resolve);
      }
      let buf = '';
      res.on('data', c => { buf += c; if (buf.length > 3e6) { req.destroy(); resolve(null); } });
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Remotive — remote jobs worldwide */
async function fromRemotive(query, limit = 20) {
  const q = encodeURIComponent(String(query || 'officer').slice(0, 80));
  const data = await httpGetJson(`https://remotive.com/api/remote-jobs?search=${q}&limit=${limit}`);
  if (!data || !Array.isArray(data.jobs)) return [];
  return data.jobs.slice(0, limit).map(j => ({
    externalId: 'remotive:' + (j.id || j.url),
    title: j.title || 'Role',
    organization: j.company_name || '',
    location: j.candidate_required_location || 'Remote',
    country: 'remote',
    sector: String(j.category || ''),
    level: '',
    description: stripHtml(j.description).slice(0, 1500),
    requirements: '',
    url: j.url || j.job_url || '',
    source: 'remotive',
    posted_at: j.publication_date || null,
    external: true,
    applyUrl: j.url || j.job_url || ''
  }));
}

/** Arbeitnow — public job board API (EU-heavy + remote) */
async function fromArbeitnow(query, limit = 20) {
  const q = encodeURIComponent(String(query || '').slice(0, 60));
  const data = await httpGetJson(`https://www.arbeitnow.com/api/job-board-api?search=${q}`);
  const list = (data && data.data) || [];
  return list.slice(0, limit).map(j => ({
    externalId: 'arbeitnow:' + (j.slug || j.url),
    title: j.title || 'Role',
    organization: j.company_name || '',
    location: j.location || (j.remote ? 'Remote' : ''),
    country: j.location || (j.remote ? 'remote' : ''),
    sector: (j.tags || []).slice(0, 3).join(', '),
    level: '',
    description: stripHtml(j.description).slice(0, 1500),
    requirements: '',
    url: j.url || '',
    source: 'arbeitnow',
    posted_at: j.created_at || null,
    external: true,
    applyUrl: j.url || ''
  }));
}

/** RemoteOK — public JSON feed */
async function fromRemoteOK(query, limit = 20) {
  const data = await httpGetJson('https://remoteok.com/api');
  if (!Array.isArray(data)) return [];
  const q = String(query || '').toLowerCase();
  const words = tokens(q);
  const jobs = data.filter(j => j && j.position).filter(j => {
    if (!words.length) return true;
    const hay = [j.position, j.company, ...(j.tags || [])].join(' ').toLowerCase();
    return words.some(w => hay.includes(w));
  }).slice(0, limit);
  return jobs.map(j => ({
    externalId: 'remoteok:' + (j.id || j.slug),
    title: j.position || 'Role',
    organization: j.company || '',
    location: j.location || 'Remote',
    country: 'remote',
    sector: (j.tags || []).slice(0, 4).join(', '),
    level: '',
    description: stripHtml(j.description).slice(0, 1500),
    requirements: '',
    url: j.url || (j.slug ? 'https://remoteok.com/remote-jobs/' + j.slug : ''),
    source: 'remoteok',
    posted_at: j.date || null,
    external: true,
    applyUrl: j.apply_url || j.url || ''
  }));
}

/** Optional Adzuna (country-specific) when ADZUNA_APP_ID + ADZUNA_APP_KEY set */
async function fromAdzuna(query, countrySlug, limit = 20) {
  const id = process.env.ADZUNA_APP_ID, key = process.env.ADZUNA_APP_KEY;
  if (!id || !key) return [];
  const cc = ({ kenya: 'gb', uganda: 'gb', tanzania: 'gb', 'south-africa': 'za', nigeria: 'gb', ghana: 'gb', canada: 'ca', usa: 'us', 'united-states': 'us', uk: 'gb', 'united-kingdom': 'gb', germany: 'de', france: 'fr', netherlands: 'nl', india: 'in', australia: 'au', 'new-zealand': 'nz' })[String(countrySlug || '').toLowerCase()] || 'gb';
  const q = encodeURIComponent(String(query || 'officer').slice(0, 80));
  const data = await httpGetJson(`https://api.adzuna.com/v1/api/jobs/${cc}/search/1?app_id=${id}&app_key=${key}&results_per_page=${limit}&what=${q}&content-type=application/json`);
  const list = (data && data.results) || [];
  return list.map(j => ({
    externalId: 'adzuna:' + j.id,
    title: j.title || 'Role',
    organization: (j.company && j.company.display_name) || '',
    location: (j.location && j.location.display_name) || '',
    country: cc,
    sector: (j.category && j.category.label) || '',
    level: '',
    description: stripHtml(j.description).slice(0, 1500),
    requirements: '',
    url: j.redirect_url || j.adref || '',
    source: 'adzuna',
    posted_at: j.created || null,
    external: true,
    applyUrl: j.redirect_url || ''
  }));
}

async function fetchOnlineJobsMulti(queries, opts = {}) {
  const list = (queries || []).filter(Boolean).slice(0, 3);
  if (!list.length) list.push('officer');
  const country = opts.country || '';
  const tasks = [];
  for (const q of list) {
    tasks.push(fromRemotive(q, 15));
    tasks.push(fromArbeitnow(q, 15));
    tasks.push(fromRemoteOK(q, 15));
    if (process.env.ADZUNA_APP_ID) tasks.push(fromAdzuna(q, country, 15));
  }
  const batches = await Promise.all(tasks.map(p => p.catch(() => [])));
  const seen = new Set();
  const out = [];
  for (const batch of batches) {
    for (const j of batch) {
      const key = String(j.externalId || j.url || j.title + j.organization).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(j);
    }
  }
  return out;
}

async function aiSearchQueries(profile, ai) {
  const base = [profile.job, ...profile.skills.slice(0, 4)].filter(Boolean);
  if (!ai || !ai.run) return base.slice(0, 5);
  try {
    const out = await ai.run('skills', {
      target: profile.job || 'professional role',
      education: (profile.edu || []).slice(0, 2).map(e => ({ q: e, f: '' })),
      jobs: profile.titles.slice(0, 3).map(t => ({ t, d: '' })),
      have: profile.skills.slice(0, 12)
    });
    const extra = [];
    if (out && Array.isArray(out.skills)) extra.push(...out.skills.map(s => s.name || s).filter(Boolean).slice(0, 5));
    if (out && Array.isArray(out.suggested)) extra.push(...out.suggested.slice(0, 5));
    return [...new Set([profile.job, ...extra, ...profile.skills.slice(0, 4)].filter(Boolean))].slice(0, 6);
  } catch { return base.slice(0, 5); }
}

/** AI match assistant: rank top jobs + short reasons (uses rule fallback if no AI key). */
async function aiMatchAssist(profile, rankedJobs, ai) {
  const top = (rankedJobs || []).slice(0, 8);
  if (!top.length) return { insights: [], ranked: rankedJobs };
  if (!ai || !ai.run || !process.env.AI_API_KEY) {
    return {
      insights: top.map(j => ({
        key: j.externalId || j.id || j.title,
        reason: j.matchedKeywords && j.matchedKeywords.length
          ? `Overlap on: ${j.matchedKeywords.slice(0, 5).join(', ')}.`
          : 'Partial keyword overlap with your CV.',
        fit: j.matchScore >= 20 ? 'strong' : j.matchScore >= 10 ? 'moderate' : 'stretch'
      })),
      ranked: rankedJobs,
      ai: false
    };
  }
  try {
    const payload = {
      target: profile.job,
      skills: profile.skills.slice(0, 15),
      titles: profile.titles.slice(0, 5),
      country: profile.country,
      jobs: top.map((j, i) => ({
        i,
        title: j.title,
        org: j.organization,
        location: j.location,
        score: j.matchScore,
        keywords: (j.matchedKeywords || []).slice(0, 8)
      }))
    };
    // Reuse cover/summary style via raw path: use skills runner isn't ideal — call llm via run job keywords
    const out = await ai.run('job', {
      jd: `Candidate targets: ${profile.job}. Skills: ${profile.skills.slice(0, 12).join(', ')}. Past titles: ${profile.titles.slice(0, 4).join(', ')}. Country: ${profile.country}.\n\nJobs to rank:\n` +
        top.map((j, i) => `${i + 1}. ${j.title} @ ${j.organization} (${j.location}) score=${j.matchScore} keys=${(j.matchedKeywords || []).slice(0, 6).join('/')}`).join('\n')
    });
    const keywords = (out && out.keywords) || [];
    return {
      insights: top.map((j, i) => ({
        key: j.externalId || j.id || j.title,
        reason: keywords.length
          ? `Aligned themes: ${keywords.slice(0, 6).join(', ')}. Heuristic score ${j.matchScore}.`
          : `Match score ${j.matchScore}` + (j.matchedKeywords?.length ? `; shared: ${j.matchedKeywords.slice(0, 5).join(', ')}` : ''),
        fit: j.matchScore >= 20 ? 'strong' : j.matchScore >= 10 ? 'moderate' : 'stretch'
      })),
      ranked: rankedJobs,
      ai: true,
      themes: keywords.slice(0, 12)
    };
  } catch {
    return {
      insights: top.map(j => ({
        key: j.externalId || j.id || j.title,
        reason: j.matchedKeywords?.length ? `Shared: ${j.matchedKeywords.slice(0, 5).join(', ')}` : `Score ${j.matchScore}`,
        fit: j.matchScore >= 20 ? 'strong' : j.matchScore >= 10 ? 'moderate' : 'stretch'
      })),
      ranked: rankedJobs,
      ai: false
    };
  }
}

const SEED = [
  { title: 'Programme Associate', organization: 'UN agency (sample)', location: 'Nairobi, Kenya', country: 'kenya', sector: 'Programme', level: 'G-6 / Junior', description: 'Support programme coordination, reporting and partner follow-up.', requirements: 'Bachelor degree, 2 years experience, English, MS Office, stakeholder coordination', url: 'https://careers.un.org', applyUrl: 'https://careers.un.org', source: 'sample' },
  { title: 'Monitoring & Evaluation Officer', organization: 'International NGO (sample)', location: 'Kampala, Uganda', country: 'uganda', sector: 'M&E', level: 'NO-B / Medior', description: 'Design indicators, manage data quality and evidence for decisions.', requirements: 'Degree social sciences, 3-5 years M&E, Excel, survey tools, English', url: '', applyUrl: '', source: 'sample' },
  { title: 'Humanitarian Affairs Officer', organization: 'OCHA-style role (sample)', location: 'Geneva / Remote', country: 'switzerland', sector: 'Humanitarian', level: 'P-3 / Medior', description: 'Coordinate inter-agency response and briefings.', requirements: 'Advanced degree, 5 years humanitarian coordination, English French preferred', url: 'https://careers.un.org', applyUrl: 'https://careers.un.org', source: 'sample' },
  { title: 'Senior Project Manager', organization: 'Development partner (sample)', location: 'Nairobi, Kenya', country: 'kenya', sector: 'Project management', level: 'P-4 / Senior', description: 'Lead multi-year portfolio, budgets and donor reporting.', requirements: '7+ years project management, budget oversight, English', url: '', applyUrl: '', source: 'sample' },
  { title: 'ICT Support Assistant', organization: 'UN field mission (sample)', location: 'Multiple duty stations', country: 'international', sector: 'ICT', level: 'G-5 / Junior', description: 'User support, hardware inventory and troubleshooting.', requirements: 'IT diploma, 2 years support, ticketing systems', url: '', applyUrl: '', source: 'sample' },
  { title: 'Finance Officer', organization: 'NGO regional office (sample)', location: 'Dar es Salaam, Tanzania', country: 'tanzania', sector: 'Finance', level: 'NO-A', description: 'Accounts payable, reconciliations and grant compliance.', requirements: 'Accounting degree, 2-4 years, Excel', url: '', applyUrl: '', source: 'sample' },
  { title: 'Communications Specialist', organization: 'Multilateral organization (sample)', location: 'Addis Ababa, Ethiopia', country: 'ethiopia', sector: 'Communications', level: 'P-3', description: 'Content, media relations and advocacy products.', requirements: '5 years communications, English, digital media', url: '', applyUrl: '', source: 'sample' },
  { title: 'Data Analyst', organization: 'Research unit (sample)', location: 'Remote / Kenya', country: 'kenya', sector: 'Data', level: 'Medior', description: 'Datasets, dashboards and analytical briefs.', requirements: 'Statistics or CS, Python or R, SQL, visualisation', url: '', applyUrl: '', source: 'sample' }
];

module.exports = {
  cvProfile, scoreJob, rankJobs, SEED, tokens,
  fetchOnlineJobs: fromRemotive, fetchOnlineJobsMulti, aiSearchQueries, aiMatchAssist,
  fromRemotive, fromArbeitnow, fromRemoteOK, fromAdzuna
};
